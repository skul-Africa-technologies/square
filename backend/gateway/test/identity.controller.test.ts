import { createHmac, generateKeyPairSync } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseService, RedisRateLimiter, RedisService } from '@square/kernel';
import { parseBackendConfig } from '@square/kernel';
import { IdentityController } from '../src/identity.controller';

function makeRefreshHarness(history: Record<string, unknown>) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const config = parseBackendConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
    AUTH_CODE_PEPPER: 'p'.repeat(32),
    REFRESH_TOKEN_SECRET: 'r'.repeat(32),
    JWT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    JWT_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    SESSION_REFRESH_TTL_DAYS: '400',
  });
  const transactionQuery = vi.fn(async (sql: string, _values?: unknown[]) => {
    if (sql.includes('SELECT history.session_id')) {
      return { rows: [history], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  });
  const poolQuery = vi.fn(async () => ({
    rows: [{
      id: 'account-1',
      username: 'session-member',
      joined_at: new Date('2025-01-01T00:00:00.000Z'),
      verified_student: false,
    }],
    rowCount: 1,
  }));
  const database = {
    pool: { query: poolQuery },
    transaction: (work: (client: { query: typeof transactionQuery }) => Promise<unknown>) =>
      work({ query: transactionQuery }),
  } as unknown as DatabaseService;
  const limiter = {
    consume: vi.fn(async () => ({ allowed: true, limit: 30, remaining: 29, retryAfterMs: 0 })),
  } as unknown as RedisRateLimiter;
  const controller = new IdentityController(database, {} as RedisService, limiter, config);
  const headers: Record<string, string | string[]> = {};
  const reply = {
    header(name: string, value: string | string[]) {
      headers[name] = value;
      return this;
    },
    getHeader(name: string) {
      return headers[name];
    },
  };
  const request = {
    ip: '127.0.0.1',
    headers: {
      cookie: '__Host-sq_refresh=old-refresh-token',
      'user-agent': 'Test Browser',
    },
  };
  return { controller, transactionQuery, headers, request, reply };
}

describe('IdentityController auth codes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('generates a random six-digit code and stores only its HMAC', async () => {
    const query = vi.fn(async (..._args: unknown[]) => ({
      rows: [] as Record<string, unknown>[],
      rowCount: 1,
    }));
    const set = vi.fn(async (..._args: unknown[]) => 'OK');
    const logger = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const database = { pool: { query } } as unknown as DatabaseService;
    const redis = {
      client: {
        set,
        del: vi.fn(async () => 1),
      },
    } as unknown as RedisService;
    const limiter = {
      consume: vi.fn(async () => ({ allowed: true, limit: 5, remaining: 4, retryAfterMs: 0 })),
    } as unknown as RedisRateLimiter;
    const controller = new IdentityController(
      database,
      redis,
      limiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DEV_EXPOSE_AUTH_CODE: 'true',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.requestCode({ email: 'student@example.com' }, { ip: '127.0.0.1' } as never)
    ).resolves.toEqual({ ok: true });

    const codeCall = set.mock.calls.find(([key]) => String(key).startsWith('auth:code:'));
    expect(codeCall).toBeDefined();
    const stored = JSON.parse(String(codeCall?.[1])) as { hash: string };
    expect(stored.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(String(codeCall?.[1])).not.toContain('123456');
    expect(logger.mock.calls.flat().join(' ')).toMatch(/\d{6}/);
    expect(limiter.consume).toHaveBeenCalledTimes(2);
  });

  it('returns 410 for email-code and email-change operations when the feature flag is off', async () => {
    const controller = new IdentityController(
      {} as DatabaseService,
      {} as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        AUTH_EMAIL_CODE_ENABLED: 'false',
      })
    );
    await expect(
      controller.requestCode({ email: 'member@example.com' }, { ip: '127.0.0.1' } as never)
    ).rejects.toMatchObject({ status: 410, code: 'auth_method_disabled' });
    await expect(
      controller.verifyCode(
        { email: 'member@example.com', code: '123456' },
        {} as never,
        {} as never
      )
    ).rejects.toMatchObject({ status: 410, code: 'auth_method_disabled' });
    await expect(
      controller.startEmailChange({ email: 'new@example.com' }, { user: { id: 'user-1' } } as never)
    ).rejects.toMatchObject({ status: 410, code: 'auth_method_disabled' });
    await expect(
      controller.verifyEmailChange({ code: '123456' }, { user: { id: 'user-1' } } as never)
    ).rejects.toMatchObject({ status: 410, code: 'auth_method_disabled' });
  });

  it('never returns the verification code in the request-code response', async () => {
    let sentBody: { text?: string; html?: string } | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: { body?: string }) => {
        sentBody = JSON.parse(String(init?.body)) as { text?: string; html?: string };
        return {
          ok: true,
          status: 200,
          text: async () => '',
          json: async () => ({}),
        } as unknown as Response;
      })
    );
    const set = vi.fn(async (..._args: unknown[]) => 'OK');
    const database = {
      pool: { query: vi.fn(async () => ({ rows: [] as Record<string, unknown>[], rowCount: 1 })) },
    } as unknown as DatabaseService;
    const redis = {
      client: { set, del: vi.fn(async () => 1) },
    } as unknown as RedisService;
    const limiter = {
      consume: vi.fn(async () => ({ allowed: true, limit: 5, remaining: 4, retryAfterMs: 0 })),
    } as unknown as RedisRateLimiter;
    const controller = new IdentityController(
      database,
      redis,
      limiter,
      parseBackendConfig({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        AUTH_CODE_PEPPER: 'p'.repeat(32),
        RESEND_API_KEY: 're_test_key',
        RESEND_SENDER_EMAIL: 'auth@square.app',
      })
    );

    const response = await controller.requestCode({ email: 'student@example.com' }, {
      ip: '127.0.0.1',
    } as never);

    expect(response).toEqual({ ok: true });
    const serialized = JSON.stringify(response);
    expect(serialized).not.toMatch(/[0-9]{6}/);
    // The code is delivered by email only, never in the HTTP response.
    const emailedCode = String(sentBody?.text ?? '').match(/[0-9]{6}/)?.[0] ?? '';
    expect(emailedCode).toMatch(/^[0-9]{6}$/);
    expect(serialized).not.toContain(emailedCode);
    expect(sentBody?.html).toContain(emailedCode);
    expect(limiter.consume).toHaveBeenCalledTimes(2);
  });

  it('blocks requests when the email rate limit is exceeded', async () => {
    const set = vi.fn(async () => 'OK');
    const database = {
      pool: { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) },
    } as unknown as DatabaseService;
    const redis = { client: { set, del: vi.fn() } } as unknown as RedisService;
    const limiter = {
      consume: vi.fn(async () => ({ allowed: false, limit: 5, remaining: 0, retryAfterMs: 1000 })),
    } as unknown as RedisRateLimiter;
    const controller = new IdentityController(
      database,
      redis,
      limiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.requestCode({ email: 'student@example.com' }, { ip: '127.0.0.1' } as never)
    ).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
    expect(limiter.consume).toHaveBeenCalled();
  });

  it('does not consume the rate limit when a delivery cooldown is active', async () => {
    const set = vi.fn(async () => null);
    const database = {
      pool: { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) },
    } as unknown as DatabaseService;
    const redis = { client: { set, del: vi.fn() } } as unknown as RedisService;
    const limiter = {
      consume: vi.fn(async () => ({ allowed: true, limit: 5, remaining: 4, retryAfterMs: 0 })),
    } as unknown as RedisRateLimiter;
    const controller = new IdentityController(
      database,
      redis,
      limiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.requestCode({ email: 'student@example.com' }, { ip: '127.0.0.1' } as never)
    ).resolves.toEqual({ ok: true });
    expect(limiter.consume).not.toHaveBeenCalled();
  });

  it('uses the deterministic code only when explicit test mode is enabled', async () => {
    const logger = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const controller = new IdentityController(
      {
        pool: { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) },
      } as unknown as DatabaseService,
      {
        client: { set: vi.fn(async () => 'OK'), del: vi.fn(async () => 1) },
      } as unknown as RedisService,
      {
        consume: vi.fn(async () => ({ allowed: true, limit: 5, remaining: 4, retryAfterMs: 0 })),
      } as unknown as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        AUTH_TEST_MODE: 'true',
        DEV_EXPOSE_AUTH_CODE: 'true',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await controller.requestCode({ email: 'parity@example.com' }, { ip: '127.0.0.1' } as never);

    expect(logger.mock.calls.flat().join(' ')).toContain('123456');
  });

  it('reports invalid codes and locks further attempts after five failures', async () => {
    let attempts = 0;
    const query = vi.fn(async () => ({ rows: [], rowCount: 1 }));
    const redis = {
      client: {
        get: vi.fn(async () => null),
        incr: vi.fn(async () => ++attempts),
        expire: vi.fn(async () => 1),
        del: vi.fn(async () => 1),
      },
    } as unknown as RedisService;
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      redis,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );
    const request = { ip: '127.0.0.1' } as never;
    const reply = { header: vi.fn() } as never;

    await expect(
      controller.verifyCode({ email: 'student@example.com', code: '123456' }, request, reply)
    ).rejects.toMatchObject({ status: 400, code: 'code_invalid' });

    for (let attempt = 2; attempt < 5; attempt++) {
      await expect(
        controller.verifyCode({ email: 'student@example.com', code: '123456' }, request, reply)
      ).rejects.toMatchObject({ status: 400, code: 'code_invalid' });
    }

    await expect(
      controller.verifyCode({ email: 'student@example.com', code: '123456' }, request, reply)
    ).rejects.toMatchObject({ status: 429, code: 'too_many_attempts', retryAfterSeconds: 600 });
    expect(attempts).toBe(5);
  });
});

describe('IdentityController blocks', () => {
  it('prevents a user from blocking their own account', async () => {
    const query = vi.fn(async () => ({ rows: [{ id: 'user-1' }], rowCount: 1 }));
    const database = { pool: { query } } as unknown as DatabaseService;
    const redis = { client: {} } as unknown as RedisService;
    const limiter = { consume: vi.fn() } as unknown as RedisRateLimiter;
    const controller = new IdentityController(
      database,
      redis,
      limiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.blockUser({ username: 'user-1' }, {
        user: { id: 'user-1', sessionId: 'session-1', trustLevel: 1, sessionVersion: 1 },
      } as never)
    ).rejects.toMatchObject({ status: 400, code: 'validation_failed' });
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('IdentityController public profiles', () => {
  it("includes the signed-in member's email in /me without adding it to public profiles", async () => {
    const query = vi.fn(async (..._args: unknown[]) => ({
      rows: [
        {
          id: 'user-1',
          email: 'member@example.test',
          username: 'member-one',
          joined_at: new Date('2026-01-01T00:00:00.000Z'),
          verified_student: true,
          birthday_opt_in: false,
          skills: [],
          links: [],
        },
      ],
      rowCount: 1,
    }));
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {} as RedisService,
      { consume: vi.fn() } as unknown as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(controller.me({ user: { id: 'user-1' } } as never)).resolves.toMatchObject({
      id: 'user-1',
      email: 'member@example.test',
    });
    expect(query.mock.calls[0]?.[0]).toContain('JOIN identity.accounts account');
  });

  it('includes only the public rank key and excludes rank progress data', async () => {
    const query = vi.fn(async () => ({
      rows: [
        {
          id: 'user-1',
          username: 'ranked-user',
          verified_student: true,
          joined_at: new Date('2025-01-01T00:00:00.000Z'),
          birthday_opt_in: false,
          birthday_md: new Intl.DateTimeFormat('en-US', {
            timeZone: 'Africa/Lagos',
            month: '2-digit',
            day: '2-digit',
          })
            .formatToParts(new Date())
            .filter((part) => part.type === 'month' || part.type === 'day')
            .map((part) => part.value)
            .join('-'),
        },
      ],
      rowCount: 1,
    }));
    const database = { pool: { query } } as unknown as DatabaseService;
    const redis = { client: {} } as unknown as RedisService;
    const limiter = { consume: vi.fn() } as unknown as RedisRateLimiter;
    const ranks = { load: vi.fn(async () => new Map([['user-1', 'protocol']])) };
    const controller = new IdentityController(
      database,
      redis,
      limiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      }),
      ranks as never
    );

    const profile = await controller.publicProfile('#ranked-user', { user: { id: 'viewer-1' } } as never);

    expect(profile).toMatchObject({
      username: 'ranked-user',
      rank: 'protocol',
      showBirthday: false,
      birthdayToday: false,
    });
    expect(profile).not.toHaveProperty('email');
    expect(Object.keys(profile)).not.toEqual(
      expect.arrayContaining([
        'xp',
        'xpTotal',
        'progress',
        'progressPercent',
        'thresholds',
        'history',
      ])
    );
    expect(ranks.load).toHaveBeenCalledWith(['user-1']);
  });
});

describe('IdentityController signup', () => {
  it('rejects expired or already-consumed Google signup tickets without creating accounts', async () => {
    const pepper = 'p'.repeat(32);
    const ticket = JSON.stringify({
      provider: 'google',
      sub: 'google-subject',
      email: 'member@example.edu',
      ipHash: createHmac('sha256', pepper).update('127.0.0.1').digest('hex'),
    });
    const transaction = vi.fn();
    const limiter = {
      consume: vi.fn(async () => ({ allowed: true, limit: 10, remaining: 9, retryAfterMs: 0 })),
    };
    const body = {
      signupTicket: 'signup-ticket',
      username: 'google-member',
      schoolId: 'fut-minna',
      educationStatus: 'student' as const,
      dateOfBirth: '2000-01-01',
    };
    const config = parseBackendConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      AUTH_CODE_PEPPER: pepper,
    });

    const expiredController = new IdentityController(
      { pool: { query: vi.fn() }, transaction } as unknown as DatabaseService,
      { client: { get: vi.fn(async () => null), getdel: vi.fn() } } as unknown as RedisService,
      limiter as unknown as RedisRateLimiter,
      config
    );
    await expect(
      expiredController.signup(body, { ip: '127.0.0.1' } as never, { header: vi.fn() } as never)
    ).rejects.toMatchObject({ status: 400, code: 'signup_ticket_invalid' });

    const mismatchedIpGetdel = vi.fn();
    const mismatchedIpController = new IdentityController(
      { pool: { query: vi.fn() }, transaction } as unknown as DatabaseService,
      {
        client: { get: vi.fn(async () => ticket), getdel: mismatchedIpGetdel },
      } as unknown as RedisService,
      limiter as unknown as RedisRateLimiter,
      config
    );
    await expect(
      mismatchedIpController.signup(body, { ip: '127.0.0.2' } as never, { header: vi.fn() } as never)
    ).rejects.toMatchObject({ status: 400, code: 'signup_ticket_invalid' });
    expect(mismatchedIpGetdel).not.toHaveBeenCalled();

    const getdel = vi.fn(async () => null);
    const reusedController = new IdentityController(
      {
        pool: { query: vi.fn(async () => ({ rows: [{ name: 'FUT Minna' }], rowCount: 1 })) },
        transaction,
      } as unknown as DatabaseService,
      { client: { get: vi.fn(async () => ticket), getdel } } as unknown as RedisService,
      limiter as unknown as RedisRateLimiter,
      config
    );
    await expect(
      reusedController.signup(body, { ip: '127.0.0.1' } as never, { header: vi.fn() } as never)
    ).rejects.toMatchObject({ status: 400, code: 'signup_ticket_invalid' });
    expect(getdel).toHaveBeenCalledOnce();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('does not consume a signup ticket when age or institution validation fails', async () => {
    const query = vi.fn(async (..._args: unknown[]) => ({
      rows: [] as Record<string, unknown>[],
      rowCount: 0,
    }));
    const transaction = vi.fn();
    const get = vi.fn(async (..._args: unknown[]) => 'signup@example.com');
    const getdel = vi.fn(async (..._args: unknown[]) => 'signup@example.com');
    const database = {
      pool: { query },
      transaction,
    } as unknown as DatabaseService;
    const redis = {
      client: {
        get,
        getdel,
      },
    } as unknown as RedisService;
    const controller = new IdentityController(
      database,
      redis,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );
    const request = { ip: '127.0.0.1' } as never;
    const reply = { header: vi.fn() } as never;
    const baseInput = {
      signupTicket: 'signup-ticket',
      username: 'valid-user',
      schoolId: 'unknown-school',
      educationStatus: 'student' as const,
      dateOfBirth: '2015-01-01',
    };

    await expect(controller.signup(baseInput, request, reply)).rejects.toMatchObject({
      status: 400,
      code: 'age_not_allowed',
    });
    await expect(
      controller.signup(
        {
          ...baseInput,
          dateOfBirth: '2000-01-01',
        },
        request,
        reply
      )
    ).rejects.toMatchObject({
      status: 400,
      code: 'validation_failed',
    });

    expect(getdel).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(2);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('persists alumni status without marking the profile as verified', async () => {
    const profileRow = {
      id: 'alumni-user',
      email: 'alumni@example.com',
      username: 'alumni-test',
      school_id: 'fut-minna',
      school_name: 'FUT Minna',
      education_status: 'alumni',
      verified_student: false,
      joined_at: new Date(),
    };
    const poolQuery = vi.fn(async (sql: string, ..._args: unknown[]) => ({
      rows: sql.includes('SELECT profile.id, profile.username')
        ? [profileRow]
        : sql.includes('SELECT name FROM users.schools')
          ? [{ name: 'FUT Minna' }]
          : [],
      rowCount: 1,
    }));
    const profileInsert = vi.fn();
    const transaction = async (work: (client: unknown) => Promise<unknown>) =>
      work({
        query: async (sql: string, values?: unknown[]) => {
          if (sql.includes('INSERT INTO users.profiles')) profileInsert(sql, values);
          return { rows: [], rowCount: 1 };
        },
      });
    const database = {
      pool: { query: poolQuery },
      transaction,
    } as unknown as DatabaseService;
    const getdel = vi.fn(async (..._args: unknown[]) => 'alumni@example.com');
    const redis = {
      client: {
        get: vi.fn(async (..._args: unknown[]) => 'alumni@example.com'),
        getdel,
        del: vi.fn(async () => 1),
      },
    } as unknown as RedisService;
    const controller = new IdentityController(
      database,
      redis,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        AUTH_CODE_PEPPER: 'p'.repeat(32),
        AUTH_DEV_BYPASS: 'true',
      })
    );

    await expect(
      controller.signup(
        {
          signupTicket: 'signup-ticket',
          username: 'alumni-test',
          schoolId: 'fut-minna',
          educationStatus: 'alumni',
          dateOfBirth: '1990-01-02',
        },
        { ip: '127.0.0.1' } as never,
        { header: vi.fn() } as never
      )
    ).resolves.toMatchObject({
      user: {
        educationStatus: 'alumni',
        verifiedStudent: false,
      },
    });

    expect(profileInsert.mock.calls[0]?.[0]).toContain('education_status, verified_student');
    expect(getdel).toHaveBeenCalledTimes(1);
    const values = profileInsert.mock.calls[0]?.[1] as unknown[];
    expect(values[0]).toMatch(/^[a-f0-9]{32}$/);
    expect(values.slice(1)).toEqual([
      'alumni-test',
      'fut-minna',
      'FUT Minna',
      'alumni',
      '01-02',
      '1990-01-02',
      null,
      null,
    ]);
  });
});

describe('IdentityController sessions', () => {
  it('lists only active sessions for the authenticated account and marks the current session', async () => {
    const sessions = [
      {
        id: 'session-1',
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        last_used_at: new Date('2026-01-02T00:00:00.000Z'),
        expires_at: new Date('2026-02-01T00:00:00.000Z'),
        user_agent_hash: 'agent-hash',
        ip_hash: 'ip-hash',
      },
    ];
    const query = vi.fn(async (..._args: unknown[]) => ({ rows: sessions, rowCount: 1 }));
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {} as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.sessions({
        user: { id: 'user-1', sessionId: 'session-1', trustLevel: 1, sessionVersion: 1 },
      } as never)
    ).resolves.toEqual([
      {
        id: 'session-1',
        createdAt: sessions[0].created_at.toISOString(),
        lastUsedAt: sessions[0].last_used_at.toISOString(),
        expiresAt: sessions[0].expires_at.toISOString(),
        current: true,
      },
    ]);
    expect(query.mock.calls[0]?.[0]).toContain('account_id = $1');
    expect(query.mock.calls[0]?.[0]).toContain('revoked_at IS NULL');
    expect(query.mock.calls[0]?.[1]).toEqual(['user-1']);
  });

  it('returns active session devices with schema-safe timestamps and labels', async () => {
    const sessions = [
      {
        id: 'session-1',
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        last_used_at: null,
        expires_at: new Date('2026-02-01T00:00:00.000Z'),
        device_label: 'Mac',
        browser_label: 'Chrome',
      },
    ];
    const query = vi.fn(async (..._args: unknown[]) => ({ rows: sessions, rowCount: 1 }));
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {} as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.sessionDevices({
        user: { id: 'user-1', sessionId: 'session-1', trustLevel: 1, sessionVersion: 1 },
      } as never)
    ).resolves.toEqual([
      {
        id: 'session-1',
        createdAt: '2026-01-01T00:00:00.000Z',
        lastUsedAt: null,
        expiresAt: '2026-02-01T00:00:00.000Z',
        current: true,
        device: 'Mac',
        browser: 'Chrome',
      },
    ]);
    expect(query.mock.calls[0]?.[0]).toContain('account_id = $1');
    expect(query.mock.calls[0]?.[1]).toEqual(['user-1']);
  });

  it('does not revoke a session that is not owned by the authenticated account', async () => {
    const query = vi.fn(async (..._args: unknown[]) => ({ rows: [], rowCount: 0 }));
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      { client: {} } as unknown as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.revokeSession('other-user-session', {
        user: { id: 'user-1', sessionId: 'session-1', trustLevel: 1, sessionVersion: 1 },
      } as never)
    ).rejects.toMatchObject({ status: 404, code: 'not_found' });
    expect(query.mock.calls[0]?.[0]).toContain('account_id = $2');
    expect(query.mock.calls[0]?.[1]).toEqual(['other-user-session', 'user-1']);
  });
});

describe('IdentityController email change', () => {
  const pepper = 'p'.repeat(32);
  const codeHash = (userId: string, email: string, code: string) =>
    createHmac('sha256', pepper).update(`${userId}:${email}:${code}`).digest('hex');

  it('sends a one-time email-change code to the normalized, unclaimed address', async () => {
    const recentAuth = { rows: [{ last_reauthenticated_at: new Date() }], rowCount: 1 };
    const query = vi
      .fn()
      .mockResolvedValueOnce(recentAuth)
      .mockResolvedValueOnce({ rows: [{ email: 'old@example.com' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const set = vi.fn(async (..._args: unknown[]) => 'OK');
    const limiter = {
      consume: vi.fn(async () => ({ allowed: true, limit: 3, remaining: 2, retryAfterMs: 0 })),
    };
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      { client: { set, del: vi.fn(async () => 1) } } as unknown as RedisService,
      limiter as unknown as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        AUTH_TEST_MODE: 'true',
        AUTH_CODE_PEPPER: pepper,
      })
    );

    await expect(
      controller.startEmailChange({ email: 'NEW@example.com' }, {
        ip: '127.0.0.1',
        user: { id: 'user-1', sessionId: 'session-1' },
      } as never)
    ).resolves.toEqual({ ok: true });

    const storedState = JSON.parse(String(set.mock.calls[0]?.[1])) as {
      email: string;
      hash: string;
    };
    expect(storedState.email).toBe('new@example.com');
    expect(storedState.hash).toBe(codeHash('user-1', 'new@example.com', '123456'));
    expect(JSON.stringify(storedState)).not.toContain('123456');
    expect(limiter.consume).toHaveBeenCalledTimes(2);
  });

  it('updates the account email only after consuming a valid one-time code', async () => {
    const state = {
      email: 'new@example.com',
      createdAt: Date.now(),
      hash: codeHash('user-1', 'new@example.com', '123456'),
    };
    const serialized = JSON.stringify(state);
    const getdel = vi.fn(async () => serialized);
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ last_reauthenticated_at: new Date() }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {
        client: { get: vi.fn(async () => serialized), getdel, del: vi.fn(async () => 1) },
      } as unknown as RedisService,
      {
        consume: vi.fn(async () => ({ allowed: true, limit: 10, remaining: 9, retryAfterMs: 0 })),
      } as unknown as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        AUTH_CODE_PEPPER: pepper,
      })
    );

    await expect(
      controller.verifyEmailChange({ code: '123456' }, {
        user: { id: 'user-1', sessionId: 'session-1' },
      } as never)
    ).resolves.toEqual({ ok: true });

    expect(getdel).toHaveBeenCalledWith('auth:email-change:user-1');
    expect(query).toHaveBeenCalledWith('UPDATE identity.accounts SET email=$1 WHERE id=$2', [
      'new@example.com',
      'user-1',
    ]);
  });

  it('does not update an account when the email-change code is wrong', async () => {
    const state = {
      email: 'new@example.com',
      createdAt: Date.now(),
      hash: codeHash('user-1', 'new@example.com', '123456'),
    };
    const query = vi.fn(async () => ({
      rows: [{ last_reauthenticated_at: new Date() }],
      rowCount: 1,
    }));
    const redis = {
      client: {
        get: vi.fn(async () => JSON.stringify(state)),
        incr: vi.fn(async () => 1),
        expire: vi.fn(async () => 1),
        del: vi.fn(async () => 1),
      },
    } as unknown as RedisService;
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      redis,
      {
        consume: vi.fn(async () => ({ allowed: true, limit: 10, remaining: 9, retryAfterMs: 0 })),
      } as unknown as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        AUTH_CODE_PEPPER: pepper,
      })
    );

    await expect(
      controller.verifyEmailChange({ code: '654321' }, {
        user: { id: 'user-1', sessionId: 'session-1' },
      } as never)
    ).rejects.toMatchObject({ status: 400, code: 'code_invalid' });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('SELECT last_reauthenticated_at'),
      ['session-1', 'user-1'],
    );
  });
});

describe('IdentityController institution search', () => {
  it('returns database-backed institution suggestions for a search term', async () => {
    const query = vi.fn(async () => ({
      rows: [
        {
          id: 'fut-minna',
          name: 'FUT Minna',
          institutionType: 'university',
          ownership: 'federal',
        },
      ],
      rowCount: 1,
    }));
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {} as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(controller.schools('  FUT ')).resolves.toEqual([
      {
        id: 'fut-minna',
        name: 'FUT Minna',
        institutionType: 'university',
        ownership: 'federal',
      },
    ]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('users.school_aliases'), [
      '%fut%',
      'fut',
      'fut%',
    ]);
    await expect(controller.schools('')).resolves.toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('IdentityController settings', () => {
  const notifications = {
    directMessages: true,
    mentions: true,
    replies: true,
    eventReminders: true,
    communityAnnouncements: true,
    birthdays: false,
    reactions: false,
    inApp: true,
    email: true,
  };

  it('maps persisted preferences to the public settings contract', async () => {
    const query = vi.fn(async () => ({
      rows: [
        {
          birthday_opt_in: true,
          appear_offline: true,
          show_communities: true,
          discoverable: false,
          dm_privacy: 'shared',
          notification_settings: notifications,
        },
      ],
      rowCount: 1,
    }));
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {} as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(controller.settings({ user: { id: 'user-1' } } as never)).resolves.toEqual({
      dmPolicy: 'communities',
      showOnline: false,
      showBirthday: true,
      showCommunities: true,
      discoverable: false,
      notifications,
    });
  });

  describe('IdentityController persistent sessions', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([7, 30, 200])('slides the persistent session after %i days away', async (daysAway) => {
      vi.useFakeTimers();
      const now = new Date('2026-01-01T00:00:00.000Z');
      const dayMs = 24 * 60 * 60 * 1000;
      vi.setSystemTime(new Date(now.getTime() + daysAway * dayMs));
      const sessionExpiry = new Date(now.getTime() + 400 * dayMs);
      const harness = makeRefreshHarness({
        session_id: 'session-1',
        family_id: 'family-1',
        used_at: null,
        rotated_at: null,
        replacement_token_ciphertext: null,
        expires_at: sessionExpiry,
        account_id: 'account-1',
        revoked_at: null,
        session_expires_at: sessionExpiry,
      });

      await expect(
        harness.controller.refresh(harness.request as never, harness.reply as never)
      ).resolves.toEqual({ ok: true });

      const sessionExtension = harness.transactionQuery.mock.calls.find(([sql]) =>
        sql.includes('SET refresh_hash = $1')
      );
      expect(sessionExtension?.[1]).toEqual([
        expect.any(String),
        400,
        'session-1',
      ]);
      const cookieHeader = harness.headers['Set-Cookie'];
      const cookies = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader];
      expect(cookies).toContainEqual(expect.stringContaining('Max-Age=34560000'));
      expect(cookies.every((cookie) =>
        cookie.includes('Path=/') &&
        cookie.includes('Secure') &&
        cookie.includes('SameSite=Lax')
      )).toBe(true);
      expect(cookies.find((cookie) => cookie.startsWith('__Host-sq_refresh='))).toContain('HttpOnly');
      expect(cookies.find((cookie) => cookie.startsWith('__Host-sq_access='))).toContain('Max-Age=900');
    });

    it('revokes the refresh-token family when a rotated token is replayed outside grace', async () => {
      const now = Date.now();
      const harness = makeRefreshHarness({
        session_id: 'session-1',
        family_id: 'family-1',
        used_at: new Date(now - 60_000),
        rotated_at: new Date(now - 60_000),
        replacement_token_ciphertext: 'not-used-outside-grace',
        expires_at: new Date(now + 100_000),
        account_id: 'account-1',
        revoked_at: null,
        session_expires_at: new Date(now + 100_000),
      });

      await expect(
        harness.controller.refresh(harness.request as never, harness.reply as never)
      ).rejects.toMatchObject({ status: 401, code: 'SESSION_REVOKED' });

      expect(harness.transactionQuery).toHaveBeenCalledWith(
        expect.stringContaining('WHERE family_id = $1'),
        ['family-1'],
      );
      const cookieHeader = harness.headers['Set-Cookie'];
      const cookies = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader];
      expect(cookies.find((cookie) => cookie.startsWith('__Host-sq_refresh='))).toContain('Max-Age=0');
    });

    it('logs out other sessions without revoking the current device', async () => {
      const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
      const controller = new IdentityController(
        { pool: { query } } as unknown as DatabaseService,
        {} as RedisService,
        {} as RedisRateLimiter,
        parseBackendConfig({
          NODE_ENV: 'test',
          DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        }),
      );

      await expect(
        controller.logoutOtherSessions({
          user: { id: 'account-1', sessionId: 'session-current' },
        } as never),
      ).resolves.toBeUndefined();
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('id <> $2'),
        ['account-1', 'session-current'],
      );
    });
  });

  describe('IdentityController profile updates', () => {
    it('persists profile arrays and privacy fields through the shared update schema', async () => {
      const skills = ['Frontend', 'Design'];
      const links = [{ label: 'GitHub', url: 'https://github.com/example' }];
      const profile = {
        id: 'user-1',
        username: 'example',
        display_name: 'Example',
        school_id: 'school-1',
        school_name: 'School',
        avatar_url: null,
        banner_url: null,
        education_status: 'student',
        verified_student: true,
        joined_at: new Date('2026-01-01T00:00:00.000Z'),
        bio: 'Updated bio',
        status: null,
        department: 'Design',
        level: '300',
        location: null,
        birthday_opt_in: true,
        date_of_birth: null,
        skills,
        links,
      };
      const query = vi.fn(async (sql: string) => ({
        rows: sql.startsWith('SELECT') ? [profile] : [],
        rowCount: 1,
      }));
      const controller = new IdentityController(
        { pool: { query } } as unknown as DatabaseService,
        {} as RedisService,
        {} as RedisRateLimiter,
        parseBackendConfig({
          NODE_ENV: 'test',
          DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
        })
      );

      await expect(
        controller.updateMe(
          {
            user: { id: 'user-1' },
          } as never,
          {
            bio: 'Updated bio',
            department: 'Design',
            level: '300',
            skills,
            links,
            showBirthday: true,
            appearOffline: true,
            showCommunities: false,
          }
        )
      ).resolves.toMatchObject({
        bio: 'Updated bio',
        skills,
        links,
        showBirthday: true,
      });

      expect(query).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('skills=$4::jsonb, links=$5::jsonb'),
        [
          'Updated bio',
          'Design',
          '300',
          JSON.stringify(skills),
          JSON.stringify(links),
          true,
          true,
          false,
          'user-1',
        ]
      );
    });
  });

  it('validates and persists public settings using the backend privacy fields', async () => {
    const profile: Record<string, unknown> = {
      birthday_opt_in: false,
      appear_offline: false,
      show_communities: false,
      discoverable: true,
      dm_privacy: 'shared',
      notification_settings: notifications,
    };
    const query = vi.fn(async (sql: string, values?: unknown[]) => {
      if (sql.startsWith('UPDATE')) {
        profile.birthday_opt_in = values?.[0];
        profile.appear_offline = values?.[1];
        profile.show_communities = values?.[2];
        profile.discoverable = values?.[3];
        profile.dm_privacy = values?.[4];
        profile.notification_settings = JSON.parse(String(values?.[5])) as typeof notifications;
      }
      return { rows: [profile], rowCount: 1 };
    });
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {} as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.updateSettings(
        {
          user: { id: 'user-1' },
        } as never,
        {
          dmPolicy: 'communities',
          showOnline: false,
          showBirthday: true,
          showCommunities: true,
          discoverable: false,
          notifications,
        }
      )
    ).resolves.toEqual({
      dmPolicy: 'communities',
      showOnline: false,
      showBirthday: true,
      showCommunities: true,
      discoverable: false,
      notifications,
    });
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('notification_settings=COALESCE($6::jsonb'),
      [true, true, true, false, 'shared', JSON.stringify(notifications), 'user-1']
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining(
        'SELECT birthday_opt_in, appear_offline, show_communities, discoverable, dm_privacy, notification_settings'
      ),
      ['user-1']
    );
  });

  it('rejects unknown settings fields', async () => {
    const query = vi.fn();
    const controller = new IdentityController(
      { pool: { query } } as unknown as DatabaseService,
      {} as RedisService,
      {} as RedisRateLimiter,
      parseBackendConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://square:square@127.0.0.1:5432/square',
      })
    );

    await expect(
      controller.updateSettings(
        {
          user: { id: 'user-1' },
        } as never,
        { xp: 1 }
      )
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
});
