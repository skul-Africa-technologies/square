import { describe, expect, it, vi } from 'vitest';
import type {
  BackendConfig,
  DatabaseService,
  RedisRateLimiter,
  RedisService,
} from '@square/kernel';
import { parseBackendConfig } from '@square/kernel';
import { IdentityController } from '../src/identity.controller';
import {
  googlePkceChallenge,
  signGoogleStateCookie,
  verifyGoogleStateCookie,
  type GoogleIdentity,
} from '../src/google-oauth';

const pepper = 'p'.repeat(32);

function makeReply() {
  const headers: Record<string, string | string[]> = {};
  const reply = {
    headers,
    header(name: string, value: string | string[]) {
      headers[name] = value;
      return this;
    },
    getHeader(name: string) {
      return headers[name];
    },
    code() {
      return this;
    },
    send() {
      return this;
    },
    redirect(url: string) {
      headers.location = url;
      return this;
    },
  };
  return reply;
}

function googleConfig(): BackendConfig {
  return parseBackendConfig({
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
    AUTH_CODE_PEPPER: pepper,
    AUTH_DEV_BYPASS: 'true',
    AUTH_GOOGLE_ENABLED: 'true',
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    AUTH_REDIRECT_BASE: 'http://localhost:3000',
    CORS_ORIGINS: 'http://localhost:3000',
  });
}

function stateCookie(reply: ReturnType<typeof makeReply>): string {
  const values = reply.headers['Set-Cookie'];
  const cookies = Array.isArray(values) ? values : [values];
  const cookie = cookies.find((value) => value.startsWith('__Host-sq_google_state='));
  if (!cookie) throw new Error('OAuth state cookie not found');
  return cookie.split(';', 1)[0].split('=', 2)[1] ?? '';
}

function makeController(
  poolQuery: ReturnType<typeof vi.fn>,
  transaction = vi.fn(async (work: (client: unknown) => Promise<unknown>) =>
    work({
      query: vi.fn(async () => ({ rows: [], rowCount: 1 })),
    })
  ),
  exchangeCode = vi.fn(async () => 'verified-id-token'),
  identity: GoogleIdentity = {
    sub: 'google-subject',
    email: 'member@example.edu',
    name: 'Google Member',
    picture: 'https://example.edu/avatar.png',
    hostedDomain: 'example.edu',
  }
) {
  let stateKey = '';
  let stateConsumed = false;
  const redisSet = vi.fn(async (key: string, ..._args: unknown[]) => {
    if (key.startsWith('auth:google:state:')) stateKey = key;
    return 'OK';
  });
  const redisGetdel = vi.fn(async (key: string) => {
    if (key === stateKey && !stateConsumed) {
      stateConsumed = true;
      return '1';
    }
    return null;
  });
  const redis = {
    client: {
      set: redisSet,
      getdel: redisGetdel,
      del: vi.fn(async () => 1),
    },
  } as unknown as RedisService;
  const limiter = {
    consume: vi.fn(async () => ({ allowed: true, limit: 20, remaining: 19, retryAfterMs: 0 })),
  } as unknown as RedisRateLimiter;
  const consumeLimit = (limiter as unknown as { consume: ReturnType<typeof vi.fn> }).consume;
  const verifyIdToken = vi.fn(async () => identity);
  const controller = new IdentityController(
    { pool: { query: poolQuery }, transaction } as unknown as DatabaseService,
    redis,
    limiter,
    googleConfig(),
    undefined,
    { exchangeCode, verifyIdToken } as never
  );
  return {
    controller,
    redisSet,
    redisGetdel,
    exchangeCode,
    verifyIdToken,
    transaction,
    consumeLimit,
  };
}

describe('Google auth controller flow', () => {
  it('uses state, nonce and PKCE, issues a signup ticket only after callback, and consumes state once', async () => {
    const poolQuery = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    const setup = makeController(poolQuery);
    const startReply = makeReply();
    await setup.controller.startGoogle('signup', { ip: '127.0.0.1' } as never, startReply as never);

    const authorization = new URL(String(startReply.headers.location));
    const stateCookieValue = decodeURIComponent(stateCookie(startReply));
    const signedState = verifyGoogleStateCookie(stateCookieValue, pepper);
    expect(signedState?.state).toBe(authorization.searchParams.get('state'));
    expect(signedState?.nonce).toBe(authorization.searchParams.get('nonce'));
    expect(authorization.searchParams.get('code_challenge')).toBe(
      googlePkceChallenge(signedState!.codeVerifier)
    );
    expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
    const stateSetCookie = String(startReply.headers['Set-Cookie']);
    expect(stateSetCookie).toContain('Path=/');
    expect(stateSetCookie).toContain('Secure');
    expect(stateSetCookie).toContain('SameSite=Lax');
    expect(stateSetCookie).toContain('HttpOnly');
    expect(stateSetCookie).toContain('Max-Age=300');
    expect(poolQuery).not.toHaveBeenCalled();

    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      signedState!.state,
      undefined,
      {
        ip: '127.0.0.1',
        headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` },
      } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toContain('/signup/setup#');
    expect(String(callbackReply.headers.location)).toContain('signupTicket=');
    expect(setup.verifyIdToken).toHaveBeenCalledOnce();
    const issuedTicket = setup.redisSet.mock.calls.find(([key]) =>
      String(key).startsWith('auth:ticket:')
    );
    expect(issuedTicket).toBeDefined();
    expect(String(issuedTicket?.[1])).toContain('google-subject');
    expect(issuedTicket?.slice(2)).toEqual(['EX', 900, 'NX']);
    expect(setup.transaction).not.toHaveBeenCalled();

    const replayReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      signedState!.state,
      undefined,
      {
        ip: '127.0.0.1',
        headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` },
      } as never,
      replayReply as never
    );
    expect(String(replayReply.headers.location)).toContain('error=state_expired');
    expect(setup.verifyIdToken).toHaveBeenCalledOnce();
    expect(setup.redisGetdel).toHaveBeenCalledTimes(2);
  });

  it('links a verified Google email to an existing account and creates a session without setup', async () => {
    const profile = {
      id: 'existing-account',
      email: 'member@example.edu',
      username: 'existing-member',
      school_id: 'fut-minna',
      school_name: 'FUT Minna',
      education_status: 'student',
      verified_student: false,
      joined_at: new Date('2025-01-01T00:00:00.000Z'),
    };
    const poolQuery = vi.fn(async (sql: string) => {
      if (sql.includes('FROM identity.google_identities google')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM identity.accounts account')) {
        return {
          rows: [{ id: 'existing-account', status: 'active', deleted_at: null }],
          rowCount: 1,
        };
      }
      if (sql.includes('SELECT profile.id, profile.username'))
        return { rows: [profile], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const transaction = vi.fn(async (work: (client: unknown) => Promise<unknown>) =>
      work({
        query: vi.fn(async () => ({ rows: [], rowCount: 1 })),
      })
    );
    const setup = makeController(poolQuery, transaction);
    const startReply = makeReply();
    await setup.controller.startGoogle('login', { ip: '127.0.0.1' } as never, startReply as never);
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      state.state,
      undefined,
      {
        ip: '127.0.0.1',
        headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` },
      } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toBe('http://localhost:3000/home');
    expect(transaction).toHaveBeenCalledOnce();
    expect(setup.verifyIdToken).toHaveBeenCalledOnce();
    const setCookies = callbackReply.headers['Set-Cookie'];
    const cookies = Array.isArray(setCookies) ? setCookies : [setCookies];
    const sessionCookies = cookies.filter((cookie) =>
      /^__Host-sq_(access|csrf|refresh)=/.test(cookie)
    );
    expect(sessionCookies).toHaveLength(2);
    expect(sessionCookies.every((cookie) =>
      cookie.includes('Path=/') &&
      cookie.includes('Secure') &&
      cookie.includes('SameSite=Lax')
    )).toBe(true);
  });

  it('requires a fresh Google identity for sensitive-action reauthentication', async () => {
    const poolQuery = vi.fn(async (sql: string) => {
      if (sql.includes('FROM identity.google_identities google')) {
        return {
          rows: [{ id: 'existing-account', status: 'active', deleted_at: null }],
          rowCount: 1,
        };
      }
      if (sql.includes('UPDATE identity.sessions')) return { rows: [], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const setup = makeController(poolQuery, undefined, undefined, {
      sub: 'google-subject',
      email: 'member@example.edu',
      authTime: Math.floor(Date.now() / 1000),
    });
    const startReply = makeReply();
    await setup.controller.startGoogleReauthentication(
      '/communities/example?tab=settings',
      { ip: '127.0.0.1', user: { id: 'existing-account', sessionId: 'session-1' } } as never,
      startReply as never
    );
    const authorization = new URL(String(startReply.headers.location));
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    expect(authorization.searchParams.get('prompt')).toBe('login');
    expect(authorization.searchParams.get('max_age')).toBe('0');
    expect(state.mode).toBe('reauth');
    expect(state.sessionId).toBe('session-1');

    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      state.state,
      undefined,
      {
        ip: '127.0.0.1',
        headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` },
      } as never,
      callbackReply as never
    );

    expect(String(callbackReply.headers.location)).toContain(
      '/communities/example?tab=settings&reauth=complete'
    );
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('SET last_reauthenticated_at = now()'),
      ['session-1', 'existing-account']
    );
  });

  it('rejects a Google reauthentication identity without a fresh auth_time', async () => {
    const setup = makeController(
      vi.fn(async () => ({ rows: [], rowCount: 0 })),
      undefined,
      undefined,
      {
        sub: 'google-subject',
        email: 'member@example.edu',
        authTime: Math.floor(Date.now() / 1000) - 301,
      }
    );
    const startReply = makeReply();
    await setup.controller.startGoogleReauthentication(
      '/home',
      { ip: '127.0.0.1', user: { id: 'existing-account', sessionId: 'session-1' } } as never,
      startReply as never
    );
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    const callbackReply = makeReply();

    await setup.controller.googleCallback(
      'authorization-code',
      state.state,
      undefined,
      {
        ip: '127.0.0.1',
        headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` },
      } as never,
      callbackReply as never
    );

    expect(String(callbackReply.headers.location)).toContain('reauth=failed');
    expect(setup.verifyIdToken).toHaveBeenCalledOnce();
    expect(setup.transaction).not.toHaveBeenCalled();
  });

  it('rejects expired state and does not exchange its authorization code', async () => {
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    const startReply = makeReply();
    await setup.controller.startGoogle('signup', { ip: '127.0.0.1' } as never, startReply as never);
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    const expiredCookie = signGoogleStateCookie(
      { ...state, issuedAt: Date.now() - 300_001 },
      pepper
    );
    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      state.state,
      undefined,
      { ip: '127.0.0.1', headers: { cookie: `__Host-sq_google_state=${expiredCookie}` } } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toContain('error=state_expired');
    expect(setup.exchangeCode).not.toHaveBeenCalled();
  });

  it('rate-limits Google sign-in starts before storing state', async () => {
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    setup.consumeLimit.mockResolvedValue({
      allowed: false,
      limit: 15,
      remaining: 0,
      retryAfterMs: 1000,
    });
    const reply = makeReply();
    await setup.controller.startGoogle('signup', { ip: '127.0.0.1' } as never, reply as never);
    expect(String(reply.headers.location)).toContain('/signup?error=rate_limited');
    expect(setup.redisSet).not.toHaveBeenCalled();
  });

  it('blocks banned accounts and rate-limited callbacks with a generic redirect', async () => {
    const poolQuery = vi.fn(async () => ({
      rows: [{ id: 'banned-account', status: 'banned', deleted_at: null }],
      rowCount: 1,
    }));
    const banned = makeController(poolQuery);
    const startReply = makeReply();
    await banned.controller.startGoogle('login', { ip: '127.0.0.1' } as never, startReply as never);
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    const callbackReply = makeReply();
    await banned.controller.googleCallback(
      'authorization-code',
      state.state,
      undefined,
      {
        ip: '127.0.0.1',
        headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` },
      } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toContain('/login?error=callback_failed');
    expect(banned.transaction).not.toHaveBeenCalled();

    const limited = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    const limitedStartReply = makeReply();
    await limited.controller.startGoogle(
      'login',
      { ip: '127.0.0.1' } as never,
      limitedStartReply as never
    );
    const limitedState = verifyGoogleStateCookie(
      decodeURIComponent(stateCookie(limitedStartReply)),
      pepper
    )!;
    limited.consumeLimit.mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterMs: 1000,
    });
    const limitedReply = makeReply();
    await limited.controller.googleCallback(
      'authorization-code',
      limitedState.state,
      undefined,
      {
        ip: '127.0.0.1',
        headers: { cookie: `__Host-sq_google_state=${stateCookie(limitedStartReply)}` },
      } as never,
      limitedReply as never
    );
    expect(String(limitedReply.headers.location)).toContain('/login?error=rate_limited');
    expect(limited.exchangeCode).not.toHaveBeenCalled();
  });

  it('callback without state cookie logs state_missing with request id and redirects with error code', async () => {
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    const warn = vi.spyOn((setup.controller as any).logger, 'warn');
    const startReply = makeReply();
    await setup.controller.startGoogle('login', { id: 'req-1', ip: '127.0.0.1', headers: {} } as never, startReply as never);
    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      undefined,
      undefined,
      { id: 'req-1', ip: '127.0.0.1', headers: {} } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toContain('/login?error=state_missing');
    expect(warn).toHaveBeenCalledWith(
      'google.auth reason=google.callback.state_missing requestId=req-1'
    );
    warn.mockRestore();
  });

  it('callback with mismatched state logs state_mismatch and redirects with error code', async () => {
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    const warn = vi.spyOn((setup.controller as any).logger, 'warn');
    const startReply = makeReply();
    await setup.controller.startGoogle('login', { id: 'req-2', ip: '127.0.0.1', headers: {} } as never, startReply as never);
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      'x'.repeat(40),
      undefined,
      { id: 'req-2', ip: '127.0.0.1', headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` } } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toContain('/login?error=state_mismatch');
    expect(warn).toHaveBeenCalledWith(
      'google.auth reason=google.callback.state_mismatch requestId=req-2'
    );
    warn.mockRestore();
  });

  it('callback returned by Google with an error logs code_missing and does not exchange', async () => {
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    const warn = vi.spyOn((setup.controller as any).logger, 'warn');
    const startReply = makeReply();
    await setup.controller.startGoogle('login', { id: 'req-3', ip: '127.0.0.1', headers: {} } as never, startReply as never);
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      undefined,
      state.state,
      'access_denied',
      { id: 'req-3', ip: '127.0.0.1', headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` } } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toContain('/login?error=google_denied');
    expect(setup.exchangeCode).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'google.auth reason=google.callback.google_denied requestId=req-3'
    );
    warn.mockRestore();
  });

  it('callback whose code exchange fails logs exchange_failed with request id', async () => {
    const exchangeCode = vi.fn(async () => {
      throw new Error('upstream google token endpoint unreachable');
    });
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })), undefined, exchangeCode);
    const warn = vi.spyOn((setup.controller as any).logger, 'warn');
    const startReply = makeReply();
    await setup.controller.startGoogle('login', { id: 'req-4', ip: '127.0.0.1', headers: {} } as never, startReply as never);
    const state = verifyGoogleStateCookie(decodeURIComponent(stateCookie(startReply)), pepper)!;
    const callbackReply = makeReply();
    await setup.controller.googleCallback(
      'authorization-code',
      state.state,
      undefined,
      { id: 'req-4', ip: '127.0.0.1', headers: { cookie: `__Host-sq_google_state=${stateCookie(startReply)}` } } as never,
      callbackReply as never
    );
    expect(String(callbackReply.headers.location)).toContain('/login?error=exchange_failed');
    expect(warn).toHaveBeenCalledWith(
      'google.auth reason=google.callback.exchange_failed requestId=req-4'
    );
    warn.mockRestore();
  });

  it('start logs ok with request id on success', async () => {
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    const warn = vi.spyOn((setup.controller as any).logger, 'warn');
    const debug = vi.spyOn((setup.controller as any).logger, 'debug');
    const reply = makeReply();
    await setup.controller.startGoogle('login', { id: 'req-5', ip: '127.0.0.1', headers: {} } as never, reply as never);
    expect(warn).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalledWith(
      'google.auth reason=google.start.ok requestId=req-5 mode=login'
    );
    warn.mockRestore();
    debug.mockRestore();
  });

  it('logs state storage failure with request id and redirects with a short code', async () => {
    const setup = makeController(vi.fn(async () => ({ rows: [], rowCount: 0 })));
    setup.redisSet.mockRejectedValueOnce(new Error('redis unavailable'));
    const warn = vi.spyOn((setup.controller as any).logger, 'warn');
    const reply = makeReply();
    await setup.controller.startGoogle(
      'login',
      { id: 'req-state-store', ip: '127.0.0.1', headers: {} } as never,
      reply as never
    );
    expect(String(reply.headers.location)).toContain('/login?error=state_store');
    expect(warn).toHaveBeenCalledWith(
      'google.auth reason=google.start.state_storage_failed requestId=req-state-store'
    );
    warn.mockRestore();
  });
});
