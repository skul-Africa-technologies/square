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
  )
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
  const exchangeCode = vi.fn(async () => 'verified-id-token');
  const verifyIdToken = vi.fn(async () => ({
    sub: 'google-subject',
    email: 'member@example.edu',
    name: 'Google Member',
    picture: 'https://example.edu/avatar.png',
    hostedDomain: 'example.edu',
  }));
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
    expect(String(startReply.headers['Set-Cookie'])).toContain('HttpOnly');
    expect(String(startReply.headers['Set-Cookie'])).toContain('Max-Age=300');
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
    expect(String(replayReply.headers.location)).toContain('google_error=failed');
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
    expect(String(callbackReply.headers['Set-Cookie'])).toContain('__Host-sq_access=');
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
    expect(String(callbackReply.headers.location)).toContain('google_error=failed');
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
    expect(String(reply.headers.location)).toContain('/signup?google_error=failed');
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
    expect(String(callbackReply.headers.location)).toContain('/login?google_error=failed');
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
    expect(String(limitedReply.headers.location)).toContain('/login?google_error=failed');
    expect(limited.exchangeCode).not.toHaveBeenCalled();
  });
});
