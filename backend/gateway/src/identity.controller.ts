import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Logger,
  Optional,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { importPKCS8, SignJWT } from 'jose';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { verificationEmailHtml, verificationEmailText } from './emails/verification-code';
import type { AuthenticatedUser, BackendConfig } from '@square/kernel';
import {
  ApiException,
  authCookieNames,
  cookieValue,
  DatabaseService,
  Public,
  RedisRateLimiter,
  RedisService,
} from '@square/kernel';
import {
  apiOkResponseSchema,
  authRequestCodeResponseSchema,
  authSessionSchema,
  authRequestCodeRequestSchema,
  authSignupRequestSchema,
  authSignupResponseSchema,
  authGoogleCallbackQuerySchema,
  authGoogleStartQuerySchema,
  authVerifyCodeRequestSchema,
  authVerifyCodeResponseSchema,
  emailChangeStartSchema,
  emailChangeVerifySchema,
  schoolSchema,
  schoolSearchQuerySchema,
  sessionDeviceSchema,
  usernameAvailableQuerySchema,
  usernameAvailableResponseSchema,
  userSchema,
  userSettingsSchema,
  userSettingsUpdateSchema,
  userUpdateSchema,
  setAvatarRequestSchema,
  setAvatarResponseSchema,
} from '@square/shared';
import { AVATARS, GENERATED_AVATAR_ENTRIES, getAvatar, getRank, isAvatarUnlocked } from '@square/shared';
import { avatarReferenceForId } from './avatar-media';
import { BACKEND_CONFIG } from './tokens';
import { PublicRankCacheService } from './public-rank-cache.service';
import { PresenceService } from './presence.service';
import { assertRecentAuthentication } from './session-freshness';
import {
  exchangeGoogleCode,
  googleAuthorizationUrl,
  googlePkceChallenge,
  signGoogleStateCookie,
  verifyGoogleIdToken,
  verifyGoogleStateCookie,
  GOOGLE_OAUTH,
  type GoogleIdentity,
  type GoogleOAuthOperations,
} from './google-oauth';

type IdentityRequest = FastifyRequest & { user?: AuthenticatedUser };

interface CodeState {
  hash: string;
  createdAt: number;
}

interface EmailChangeState extends CodeState {
  email: string;
}

const REFRESH_REUSE_GRACE_MS = 30_000;
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

interface GoogleSignupTicket {
  provider: 'google';
  sub: string;
  email: string;
  ipHash: string;
  picture?: string;
  name?: string;
}

function parseGoogleSignupTicket(value: string): GoogleSignupTicket | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object') return undefined;
    const ticket = parsed as Record<string, unknown>;
    if (
      ticket.provider !== 'google' ||
      typeof ticket.sub !== 'string' ||
      typeof ticket.email !== 'string' ||
      typeof ticket.ipHash !== 'string' ||
      (ticket.picture !== undefined && typeof ticket.picture !== 'string') ||
      (ticket.name !== undefined && typeof ticket.name !== 'string')
    )
      return undefined;
    return {
      provider: 'google',
      sub: ticket.sub,
      email: ticket.email,
      ipHash: ticket.ipHash,
      ...(typeof ticket.picture === 'string' ? { picture: ticket.picture } : {}),
      ...(typeof ticket.name === 'string' ? { name: ticket.name } : {}),
    };
  } catch {
    return undefined;
  }
}

function parseEmailChangeState(value: string | null): EmailChangeState | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'hash' in parsed &&
      typeof parsed.hash === 'string' &&
      'createdAt' in parsed &&
      typeof parsed.createdAt === 'number' &&
      'email' in parsed &&
      typeof parsed.email === 'string'
    )
      return { hash: parsed.hash, createdAt: parsed.createdAt, email: parsed.email };
  } catch {
    return undefined;
  }
  return undefined;
}

function sessionDeviceLabels(userAgent: string) {
  const device = /iPad/.test(userAgent)
    ? 'iPad'
    : /iPhone|iPod/.test(userAgent)
      ? 'iPhone'
      : /Android/.test(userAgent)
        ? 'Android device'
        : /Windows NT/.test(userAgent)
          ? 'Windows PC'
          : /Macintosh|Mac OS X/.test(userAgent)
            ? 'Mac'
            : /Linux/.test(userAgent)
              ? 'Linux PC'
              : 'Unknown device';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : 'Unknown browser';
  return { device, browser };
}

function isoDate(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function safeInternalPath(value: string | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/home';
  }
  const origin = 'https://square.internal';
  const target = new URL(value, origin);
  return target.origin === origin
    ? `${target.pathname}${target.search}${target.hash}`
    : '/home';
}

function reauthResultPath(path: string, outcome: 'complete' | 'failed'): string {
  const url = new URL(path, 'https://square.internal');
  url.searchParams.set('reauth', outcome);
  return `${url.pathname}${url.search}${url.hash}`;
}

function hmac(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function refreshTokenEncryptionKey(secret: string): Buffer {
  return createHash('sha256').update('square-refresh-grace-v1\0').update(secret).digest();
}

function encryptRefreshToken(token: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', refreshTokenEncryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

function decryptRefreshToken(value: string, secret: string): string {
  const [version, ivValue, tagValue, ciphertextValue] = value.split('.');
  if (version !== 'v1' || !ivValue || !tagValue || !ciphertextValue) {
    throw new Error('Stored refresh-token grace value is invalid');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    refreshTokenEncryptionKey(secret),
    Buffer.from(ivValue, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

function constantTimeHexEqual(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

function parseCodeState(value: string | null): CodeState | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'hash' in parsed &&
      typeof parsed.hash === 'string' &&
      'createdAt' in parsed &&
      typeof parsed.createdAt === 'number'
    ) {
      return { hash: parsed.hash, createdAt: parsed.createdAt };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function userFromRow(row: Record<string, unknown>) {
  const birthdayMd = typeof row.birthday_md === 'string' ? row.birthday_md : '';
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Lagos',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const today = `${dateParts.find((part) => part.type === 'month')?.value}-${dateParts.find((part) => part.type === 'day')?.value}`;
  return userSchema.parse({
    id: row.id,
    ...(typeof row.email === 'string' ? { email: row.email } : {}),
    username: row.username,
    rank: typeof row.rank === 'string' ? row.rank : 'nobis',
    displayName: row.display_name || undefined,
    schoolId: row.school_id || undefined,
    schoolName: row.school_name || undefined,
    educationStatus: row.education_status === 'alumni' ? 'alumni' : 'student',
      avatar: avatarReferenceForId(row.avatar_id),
    bannerUrl: row.banner_url || undefined,
    verifiedStudent: row.verified_student === true,
    joinedAt: row.joined_at instanceof Date ? row.joined_at.toISOString() : String(row.joined_at),
    bio: row.bio || undefined,
    skills: Array.isArray(row.skills) ? row.skills : [],
    links: Array.isArray(row.links) ? row.links : [],
    badgeIds: [],
    birthdayToday: row.birthday_opt_in === true && birthdayMd === today,
    showBirthday: row.birthday_opt_in === true,
    status: row.status || undefined,
    department: row.department || undefined,
    level: row.level || undefined,
    location: row.location || undefined,
    languages: [],
  });
}

function cookieOptions(
  config: BackendConfig,
  path: string,
  httpOnly: boolean,
  maxAge: number
): string[] {
  const attributes = [
    `Path=${path}`,
    'Secure',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
    ...(httpOnly ? ['HttpOnly'] : []),
  ];
  if (config.COOKIE_DOMAIN) attributes.push(`Domain=${config.COOKIE_DOMAIN}`);
  return attributes;
}

function setSessionCookies(
  reply: FastifyReply,
  config: BackendConfig,
  values: { access: string; refresh?: string },
  refreshLifetimeDays = config.SESSION_REFRESH_TTL_DAYS,
): void {
  const names = authCookieNames(config);
  const csrf = randomBytes(32).toString('base64url');
  const cookies = [
    `${names.access}=${encodeURIComponent(values.access)}; ${cookieOptions(config, '/', true, 900).join('; ')}`,
    `${names.csrf}=${csrf}; ${cookieOptions(config, '/', false, refreshLifetimeDays * 24 * 60 * 60).join('; ')}`,
  ];
  if (values.refresh) {
    cookies.push(
      `${names.refresh}=${encodeURIComponent(values.refresh)}; ${cookieOptions(config, '/', true, refreshLifetimeDays * 24 * 60 * 60).join('; ')}`
    );
  }
  addSetCookie(reply, cookies);
}

function addSetCookie(reply: FastifyReply, value: string | string[]): void {
  const existing =
    typeof reply.getHeader === 'function' ? reply.getHeader('Set-Cookie') : undefined;
  const cookies =
    existing === undefined
      ? []
      : Array.isArray(existing)
        ? existing.map(String)
        : [String(existing)];
  reply.header('Set-Cookie', [...cookies, ...(Array.isArray(value) ? value : [value])]);
}

function clearSessionCookies(reply: FastifyReply, config: BackendConfig): void {
  const names = authCookieNames(config);
  const cookies = [
    `${names.access}=; ${cookieOptions(config, '/', true, 0).join('; ')}`,
    `${names.csrf}=; ${cookieOptions(config, '/', false, 0).join('; ')}`,
    `${names.refresh}=; ${cookieOptions(config, '/', true, 0).join('; ')}`,
  ];
  addSetCookie(reply, cookies);
}

@Controller()
export class IdentityController {
  private readonly logger = new Logger(IdentityController.name);
  private readonly codePepper: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly rateLimiter: RedisRateLimiter,
    @Inject(BACKEND_CONFIG) private readonly config: BackendConfig,
    @Optional() private readonly publicRanks?: PublicRankCacheService,
    @Optional() @Inject(GOOGLE_OAUTH) private readonly googleOAuth?: GoogleOAuthOperations,
    @Optional() private readonly presence?: PresenceService
  ) {
    this.codePepper =
      config.AUTH_CODE_PEPPER ?? (config.NODE_ENV === 'test' ? 'test-only-auth-code-pepper' : '');
    this.refreshSecret =
      config.REFRESH_TOKEN_SECRET ??
      (config.NODE_ENV === 'test' ? 'test-only-refresh-token-secret-32-bytes' : this.codePepper);
  }

  private googleLog(level: 'debug' | 'warn', reason: string, requestId: string, detail?: string): void {
    const message = `google.auth reason=${reason} requestId=${requestId}${detail ? ` ${detail}` : ''}`;
    if (level === 'warn') this.logger.warn(message);
    else this.logger.debug(message);
  }

  @Get('auth/google/start')
  @Public()
  async startGoogle(
    @Query('mode') modeValue: string | undefined,
    @Req() request: IdentityRequest,
    @Res() reply: FastifyReply
  ) {
    const requestId = request.id;
    const parsedMode = authGoogleStartQuerySchema.safeParse({ mode: modeValue });
    if (!parsedMode.success) {
      this.googleLog('warn', 'google.start.invalid_mode', requestId);
      return reply.redirect(this.googleReturnUrl('/login?error=invalid_mode'), 302);
    }
    return this.beginGoogleOAuth(parsedMode.data.mode, request, reply);
  }

  @Get('auth/google/reauth')
  async startGoogleReauthentication(
    @Query('returnTo') returnTo: string | undefined,
    @Req() request: IdentityRequest,
    @Res() reply: FastifyReply
  ) {
    const user = request.user;
    if (!user?.id || !user.sessionId || user.sessionId.startsWith('dev-')) {
      throw new ApiException(401, 'unauthenticated', 'Sign in to continue');
    }
    return this.beginGoogleOAuth('reauth', request, reply, {
      accountId: user.id,
      sessionId: user.sessionId,
      returnTo: safeInternalPath(returnTo),
    });
  }

  private async beginGoogleOAuth(
    mode: 'login' | 'signup' | 'reauth',
    request: IdentityRequest,
    reply: FastifyReply,
    reauth?: { accountId: string; sessionId: string; returnTo: string }
  ) {
    const requestId = request.id;
    const failurePath = (reason: string) =>
      mode === 'reauth'
        ? reauthResultPath(reauth?.returnTo ?? '/home', 'failed')
        : mode === 'signup'
          ? `/signup?error=${reason}`
          : `/login?error=${reason}`;
    if (
      !this.config.AUTH_GOOGLE_ENABLED ||
      !this.config.GOOGLE_CLIENT_ID ||
      !this.config.AUTH_REDIRECT_BASE
    ) {
      this.googleLog('warn', 'google.start.not_configured', requestId);
      return reply.code(404).send();
    }
    try {
      await this.consumeLimit(
        'google_start_ip',
        hmac(this.codePepper, request.ip || 'unknown'),
        15,
        60_000
      );
    } catch (error) {
      const rateLimited = error instanceof ApiException && error.status === 429;
      const reason = rateLimited ? 'rate_limited' : 'rate_limit_unavailable';
      this.googleLog('warn', `google.start.${reason}`, requestId);
      return reply.redirect(this.googleReturnUrl(failurePath(reason)), 302);
    }
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const googleState = {
      state,
      nonce,
      codeVerifier,
      mode,
      isPwa: request.headers?.['x-square-installed'] === '1',
      ...(reauth
        ? {
            accountId: reauth.accountId,
            sessionId: reauth.sessionId,
            returnTo: reauth.returnTo,
          }
        : {}),
      ipHash: hmac(this.codePepper, request.ip || 'unknown'),
      issuedAt: Date.now(),
    } as const;
    let storedState: string | null;
    try {
      storedState = await this.redis.client.set(
        `auth:google:state:${hash(state)}`,
        '1',
        'EX',
        300,
        'NX'
      );
    } catch {
      this.googleLog('warn', 'google.start.state_storage_failed', requestId);
      return reply.redirect(this.googleReturnUrl(failurePath('state_store')), 302);
    }
    if (storedState !== 'OK') {
      this.googleLog('warn', 'google.start.state_storage_failed', requestId);
      return reply.redirect(this.googleReturnUrl(failurePath('state_store')), 302);
    }
    addSetCookie(
      reply,
      `__Host-sq_google_state=${encodeURIComponent(signGoogleStateCookie(googleState, this.codePepper))}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=300`
    );
    this.googleLog('debug', 'google.start.ok', requestId, `mode=${mode}`);
    const redirectUri = `${this.config.AUTH_REDIRECT_BASE}/api/auth/google/callback`;
    return reply.redirect(
      googleAuthorizationUrl({
        clientId: this.config.GOOGLE_CLIENT_ID,
        redirectUri,
        state,
        nonce,
        codeChallenge: googlePkceChallenge(codeVerifier),
        reauthenticate: mode === 'reauth',
      }),
      302
    );
  }

  @Get('auth/google/callback')
  @Public()
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() request: IdentityRequest,
    @Res() reply: FastifyReply
  ) {
    let mode: 'login' | 'signup' | 'reauth' = 'login';
    let ticketHash: string | undefined;
    let reauthReturnTo = '/home';
    const requestId = request.id;
    const callbackFailurePath = (reason: string) =>
      mode === 'reauth'
        ? reauthResultPath(reauthReturnTo, 'failed')
        : mode === 'signup'
          ? `/signup?error=${reason}`
          : `/login?error=${reason}`;
    const rejectWith = (reason: string, path: string) => {
      this.googleLog('warn', `google.callback.${reason}`, requestId);
      addSetCookie(
        reply,
        '__Host-sq_google_state=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'
      );
      return reply.redirect(this.googleReturnUrl(path), 302);
    };
    try {
      if (
        !this.config.AUTH_GOOGLE_ENABLED ||
        !this.config.GOOGLE_CLIENT_ID ||
        !this.config.GOOGLE_CLIENT_SECRET ||
        !this.config.AUTH_REDIRECT_BASE
      ) {
        return rejectWith('not_configured', '/login?error=unavailable');
      }
      const parsedQuery = authGoogleCallbackQuerySchema.safeParse({ code, state, error });
      if (!parsedQuery.success) {
        return rejectWith('invalid_request', '/login?error=invalid_request');
      }
      const callbackQuery = parsedQuery.data;
      try {
        await this.consumeLimit(
          'google_callback_ip',
          hmac(this.codePepper, request.ip || 'unknown'),
          20,
          60_000
        );
      } catch (limitError) {
        const rateLimited = limitError instanceof ApiException && limitError.status === 429;
        const reason = rateLimited ? 'rate_limited' : 'rate_limit_unavailable';
        return rejectWith(
          reason,
          `/login?error=${reason}`
        );
      }
      const cookieValueRaw = cookieValue(request.headers.cookie, '__Host-sq_google_state');
      const cookieValueDecoded = cookieValueRaw ? decodeURIComponent(cookieValueRaw) : '';
      const stateData = verifyGoogleStateCookie(cookieValueDecoded, this.codePepper);
      if (!stateData) {
        return rejectWith('state_missing', '/login?error=state_missing');
      }
      if (!callbackQuery.state || callbackQuery.state !== stateData.state) {
        return rejectWith('state_mismatch', '/login?error=state_mismatch');
      }
      mode = stateData.mode;
      if (mode === 'reauth') {
        reauthReturnTo = safeInternalPath(stateData.returnTo);
      }
      const consumed = await this.redis.client.getdel(`auth:google:state:${hash(stateData.state)}`);
      if (
        consumed !== '1' ||
        Date.now() - stateData.issuedAt > 300_000 ||
        stateData.ipHash !== hmac(this.codePepper, request.ip || 'unknown')
      ) {
        return rejectWith(
          'state_expired',
          callbackFailurePath('state_expired')
        );
      }
      if (callbackQuery.error || !callbackQuery.code) {
        const reason = callbackQuery.error ? 'google_denied' : 'code_missing';
        return rejectWith(
          reason,
          callbackFailurePath(reason)
        );
      }
      const redirectUri = `${this.config.AUTH_REDIRECT_BASE}/api/auth/google/callback`;
      let idToken: string;
      try {
        idToken = await (this.googleOAuth?.exchangeCode ?? exchangeGoogleCode)({
          code: callbackQuery.code,
          clientId: this.config.GOOGLE_CLIENT_ID,
          clientSecret: this.config.GOOGLE_CLIENT_SECRET,
          redirectUri,
          codeVerifier: stateData.codeVerifier,
        });
      } catch {
        return rejectWith(
          'exchange_failed',
          callbackFailurePath('exchange_failed')
        );
      }
      let identity: GoogleIdentity;
      try {
        identity = await (this.googleOAuth?.verifyIdToken ?? verifyGoogleIdToken)(idToken, {
          clientId: this.config.GOOGLE_CLIENT_ID,
          nonce: stateData.nonce,
        });
      } catch {
        return rejectWith(
          'idtoken_invalid',
          callbackFailurePath('identity_invalid')
        );
      }
      if (
        mode === 'reauth' &&
        (typeof identity.authTime !== 'number' ||
          Math.abs(Date.now() / 1000 - identity.authTime) > 300)
      ) {
        return rejectWith('reauth_not_fresh', callbackFailurePath('reauth_not_fresh'));
      }

      const linked = await this.database.pool.query<{
        id: string;
        status: string;
        deleted_at: Date | null;
      }>(
        `SELECT account.id,account.status,profile.deleted_at
         FROM identity.google_identities google
         JOIN identity.accounts account ON account.id=google.account_id
         JOIN users.profiles profile ON profile.id=account.id
         WHERE google.google_sub=$1`,
        [identity.sub]
      );
      if (mode === 'reauth') {
        const account = linked.rows[0];
        if (
          !stateData.accountId ||
          !stateData.sessionId ||
          !account ||
          account.id !== stateData.accountId ||
          account.status === 'banned' ||
          account.deleted_at
        ) {
          return rejectWith('reauth_identity_mismatch', callbackFailurePath('reauth_identity_mismatch'));
        }
        const updated = await this.database.pool.query(
          `UPDATE identity.sessions
           SET last_reauthenticated_at = now()
           WHERE id = $1 AND account_id = $2 AND revoked_at IS NULL AND expires_at > now()`,
          [stateData.sessionId, stateData.accountId]
        );
        if (!updated.rowCount) {
          return rejectWith('reauth_session_expired', callbackFailurePath('reauth_session_expired'));
        }
        addSetCookie(
          reply,
          '__Host-sq_google_state=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'
        );
        this.googleLog('debug', 'google.callback.ok', requestId, 'action=reauth');
        return reply.redirect(this.googleReturnUrl(reauthResultPath(reauthReturnTo, 'complete')), 302);
      }
      let account = linked.rows[0];
      if (!account) {
        const byEmail = await this.database.pool.query<{
          id: string;
          status: string;
          deleted_at: Date | null;
        }>(
          `SELECT account.id,account.status,profile.deleted_at
           FROM identity.accounts account
           LEFT JOIN users.profiles profile ON profile.id=account.id
           WHERE lower(account.email)=lower($1)`,
          [identity.email]
        );
        account = byEmail.rows[0];
        if (account) {
          if (account.status === 'banned') throw new Error('Google account unavailable');
          if (account.deleted_at) throw new Error('Google account unavailable');
          await this.database.transaction(async (client) => {
            await client.query(
              'INSERT INTO identity.google_identities (google_sub,account_id,email) VALUES ($1,$2,$3)',
              [identity.sub, account!.id, identity.email]
            );
          });
        }
      }
      if (account) {
        if (account.status === 'banned' || account.deleted_at)
          throw new Error('Google account unavailable');
        const profile = await this.getProfileRow(account.id);
        if (!profile) throw new Error('Google account unavailable');
        const user = await this.userFromProfileRow(profile);
        await this.createSession(request, reply, user.id, user.verifiedStudent ? 1 : 0, stateData.isPwa);
        addSetCookie(
          reply,
          '__Host-sq_google_state=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'
        );
        this.googleLog('debug', 'google.callback.ok', requestId, 'action=login');
        return reply.redirect(this.googleReturnUrl('/home'), 302);
      }

      const domain = identity.email.split('@')[1]?.toLowerCase();
      const school = domain
        ? await this.database.pool.query<{ id: string; name: string }>(
            `SELECT school.id,school.name FROM users.schools school
           WHERE EXISTS (SELECT 1 FROM unnest(school.email_domains) AS domains(value) WHERE lower(domains.value)=lower($1))
              OR EXISTS (SELECT 1 FROM unnest(school.email_domains) AS domains(value) WHERE lower(domains.value)=lower($2))
           ORDER BY school.id LIMIT 1`,
            [domain, identity.hostedDomain ?? '']
          )
        : { rows: [] as { id: string; name: string }[] };
      const signupTicket = randomBytes(32).toString('base64url');
      const ticket = {
        provider: 'google',
        sub: identity.sub,
        email: identity.email,
        name: identity.name,
        picture: identity.picture,
        ipHash: stateData.ipHash,
      };
      ticketHash = hash(signupTicket);
      await this.redis.client.set(
        `auth:ticket:${ticketHash}`,
        JSON.stringify(ticket),
        'EX',
        900,
        'NX'
      );
      const redirectPath = `/signup/setup#${new URLSearchParams({
        signupTicket,
        ...(school.rows[0]?.id
          ? { schoolId: school.rows[0].id, schoolName: school.rows[0].name }
          : {}),
      }).toString()}`;
      addSetCookie(
        reply,
        '__Host-sq_google_state=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'
      );
      this.googleLog('debug', 'google.callback.ok', requestId, `action=${mode === 'login' ? 'no_account' : 'signup_ticket'}`);
      return reply.redirect(this.googleReturnUrl(redirectPath), 302);
    } catch {
      if (ticketHash) {
        try {
          await this.redis.client.del(`auth:ticket:${ticketHash}`);
        } catch {
          this.googleLog('warn', 'google.callback.ticket_cleanup_failed', requestId);
        }
      }
      addSetCookie(
        reply,
        '__Host-sq_google_state=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'
      );
      this.googleLog('warn', 'google.callback.server_error', requestId);
      return reply.redirect(
        this.googleReturnUrl(
          mode === 'reauth'
            ? reauthResultPath(reauthReturnTo, 'failed')
            : mode === 'signup'
              ? '/signup?error=callback_failed'
              : '/login?error=callback_failed'
        ),
        302
      );
    }
  }

  private googleReturnUrl(path: string): string {
    const base = this.config.AUTH_REDIRECT_BASE;
    if (!base) return '/login?error=unavailable';
    return new URL(path, `${base}/`).href;
  }

  @Post('auth/request-code')
  @Public()
  @HttpCode(202)
  async requestCode(@Body() body: unknown, @Req() request: IdentityRequest) {
    if (!this.config.AUTH_EMAIL_CODE_ENABLED) {
      throw new ApiException(410, 'auth_method_disabled', 'Email sign-in is unavailable');
    }
    const { email } = authRequestCodeRequestSchema.parse(body);
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = hmac(this.codePepper, normalizedEmail);
    const ipHash = hmac(this.codePepper, request.ip || 'unknown');

    const cooldownKey = `auth:cooldown:${emailHash}`;
    const cooldown = await this.redis.client.set(cooldownKey, '1', 'EX', 60, 'NX');
    if (!cooldown) return authRequestCodeResponseSchema.parse({ ok: true });

    await this.consumeLimit('auth_code_email', emailHash, 5, 60 * 60 * 1000);
    await this.consumeLimit('auth_code_ip', ipHash, 10, 60 * 60 * 1000);

    const code = this.config.AUTH_TEST_MODE
      ? '123456'
      : String(randomInt(0, 1_000_000)).padStart(6, '0');
    const state: CodeState = {
      hash: hmac(this.codePepper, `${normalizedEmail}:${code}`),
      createdAt: Date.now(),
    };
    const codeKey = `auth:code:${emailHash}`;
    await this.redis.client.set(codeKey, JSON.stringify(state), 'EX', 600);
    await this.redis.client.del(`auth:attempts:${emailHash}`);

    try {
      await this.sendVerificationCode(normalizedEmail, code);
      await this.writeLoginEvent(emailHash, ipHash, 'code_requested', true);
    } catch (error) {
      await Promise.all([this.redis.client.del(codeKey), this.redis.client.del(cooldownKey)]);
      await this.writeLoginEvent(emailHash, ipHash, 'code_delivery_failed', false);
      throw error;
    }

    return authRequestCodeResponseSchema.parse({ ok: true });
  }

  @Post('auth/verify-code')
  @Public()
  async verifyCode(
    @Body() body: unknown,
    @Req() request: IdentityRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    if (!this.config.AUTH_EMAIL_CODE_ENABLED) {
      throw new ApiException(410, 'auth_method_disabled', 'Email sign-in is unavailable');
    }
    const { email, code } = authVerifyCodeRequestSchema.parse(body);
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = hmac(this.codePepper, normalizedEmail);
    const ipHash = hmac(this.codePepper, request.ip || 'unknown');
    await this.consumeLimit('auth_verify_email', emailHash, 10, 10 * 60 * 1000);
    await this.consumeLimit('auth_verify_ip', ipHash, 20, 10 * 60 * 1000);
    const codeKey = `auth:code:${emailHash}`;
    const state = parseCodeState(await this.redis.client.get(codeKey));
    const suppliedHash = hmac(this.codePepper, `${normalizedEmail}:${code}`);

    const storedHash = state?.hash ?? hmac(this.codePepper, 'missing-verification-code');
    const codeMatches = constantTimeHexEqual(storedHash, suppliedHash);
    if (!state || !codeMatches) {
      const attempts = await this.redis.client.incr(`auth:attempts:${emailHash}`);
      if (attempts === 1) await this.redis.client.expire(`auth:attempts:${emailHash}`, 600);
      if (attempts >= 5) {
        await this.redis.client.del(codeKey);
        await this.writeLoginEvent(emailHash, ipHash, 'code_verification', false);
        throw new ApiException(
          429,
          'too_many_attempts',
          'Too many attempts. Request a new code.',
          'code',
          600
        );
      }
      await this.writeLoginEvent(emailHash, ipHash, 'code_verification', false);
      throw new ApiException(400, 'code_invalid', 'That code is invalid', 'code');
    }

    const consumed = parseCodeState(await this.redis.client.getdel(codeKey));
    if (!consumed || !constantTimeHexEqual(consumed.hash, suppliedHash)) {
      await this.writeLoginEvent(emailHash, ipHash, 'code_verification', false);
      throw new ApiException(400, 'code_invalid', 'That code is invalid', 'code');
    }
    await this.redis.client.del(`auth:attempts:${emailHash}`);

    const account = await this.database.pool.query<{ id: string }>(
      `SELECT account.id
       FROM identity.accounts account
       JOIN users.profiles profile ON profile.id = account.id
       WHERE account.email = $1 AND profile.deleted_at IS NULL`,
      [normalizedEmail]
    );
    if (!account.rows[0]) {
      const signupTicket = randomBytes(32).toString('base64url');
      await this.redis.client.set(
        `auth:ticket:${hash(signupTicket)}`,
        normalizedEmail,
        'EX',
        900,
        'NX'
      );
      await this.writeLoginEvent(emailHash, ipHash, 'new_account_code_verified', true);
      return authVerifyCodeResponseSchema.parse({ isNewUser: true, signupTicket });
    }

    const profile = await this.getProfileRow(account.rows[0].id);
    if (!profile) throw new ApiException(404, 'not_found', 'User profile not found');
    const user = await this.userFromProfileRow(profile);
    const profileComplete = Boolean(profile.school_id && profile.date_of_birth);
    await this.createSession(request, reply, user.id, user.verifiedStudent ? 1 : 0);
    await this.writeLoginEvent(emailHash, ipHash, 'login', true);
    return authVerifyCodeResponseSchema.parse({
      isNewUser: false,
      user: { ...user, profileComplete },
    });
  }

  @Post('auth/signup')
  @Public()
  async signup(
    @Body() body: unknown,
    @Req() request: IdentityRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    if (!this.config.SIGNUP_ENABLED) {
      throw new ApiException(403, 'signup_disabled', 'Signups are temporarily unavailable');
    }
    await this.consumeLimit(
      'auth_signup_ip',
      hmac(this.codePepper, request.ip || 'unknown'),
      10,
      60 * 60 * 1000
    );
    const input = authSignupRequestSchema.parse(body);
    const normalizedUsername = input.username.replace(/^#/, '').normalize('NFC').toLowerCase();
    const ticketKey = `auth:ticket:${hash(input.signupTicket)}`;
    const ticketValue = await this.redis.client.get(ticketKey);
    if (!ticketValue)
      throw new ApiException(400, 'signup_ticket_invalid', 'Signup ticket is invalid');
    const googleTicket = parseGoogleSignupTicket(ticketValue);
    if (ticketValue.startsWith('{') && !googleTicket) {
      throw new ApiException(400, 'signup_ticket_invalid', 'Signup ticket is invalid');
    }
    if (googleTicket && googleTicket.ipHash !== hmac(this.codePepper, request.ip || 'unknown')) {
      throw new ApiException(400, 'signup_ticket_invalid', 'Signup ticket is invalid');
    }
    const ticketEmail = googleTicket?.email ?? ticketValue;

    const birth = new Date(`${input.dateOfBirth}T00:00:00Z`);
    if (Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== input.dateOfBirth) {
      throw new ApiException(400, 'validation_failed', 'Invalid date of birth', 'dateOfBirth');
    }
    const age = new Date();
    age.setUTCFullYear(age.getUTCFullYear() - 16);
    if (birth > age) throw new ApiException(400, 'age_not_allowed', 'Age requirement not met');

    const school = await this.database.pool.query<{ name: string }>(
      'SELECT name FROM users.schools WHERE id = $1',
      [input.schoolId]
    );
    const schoolName = school.rows[0]?.name;
    if (!schoolName)
      throw new ApiException(400, 'validation_failed', 'Choose a valid school', 'schoolId');

    const consumedTicket = await this.redis.client.getdel(ticketKey);
    if (consumedTicket !== ticketValue) {
      throw new ApiException(400, 'signup_ticket_invalid', 'Signup ticket is invalid');
    }

    const id = randomBytes(16).toString('hex');
    const email = ticketEmail;
    const dateOfBirth = input.dateOfBirth;
    const birthdayMd = `${String(birth.getUTCMonth() + 1).padStart(2, '0')}-${String(birth.getUTCDate()).padStart(2, '0')}`;
    try {
      await this.database.transaction(async (client) => {
        await client.query('INSERT INTO identity.accounts (id, email) VALUES ($1, $2)', [
          id,
          email,
        ]);
        await client.query(
          `INSERT INTO users.profiles (
            id, username, school_id, school_name, education_status, verified_student, joined_at,
            birthday_md, date_of_birth, avatar_id, display_name
          ) VALUES ($1, $2, $3, $4, $5, false, now(), $6, $7, $8, $9)`,
          [
            id,
            normalizedUsername,
            input.schoolId,
            schoolName,
            input.educationStatus,
            birthdayMd,
            dateOfBirth,
            input.avatarId ?? null,
            googleTicket?.name ?? null,
          ]
        );
        if (googleTicket) {
          await client.query(
            'INSERT INTO identity.google_identities (google_sub,account_id,email) VALUES ($1,$2,$3)',
            [googleTicket.sub, id, email]
          );
        }
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
        throw new ApiException(409, 'username_taken', 'That username or email is already in use');
      }
      throw error;
    }

    const profile = await this.getProfileRow(id);
    if (!profile)
      throw new ApiException(500, 'internal_error', 'Could not load the created profile');
    const user = await this.userFromProfileRow(profile);
    await this.createSession(request, reply, user.id, 0);
    await this.writeLoginEvent(
      hmac(this.codePepper, email),
      hmac(this.codePepper, request.ip || 'unknown'),
      'signup',
      true
    );
    return authSignupResponseSchema.parse({ user: { ...user, profileComplete: true } });
  }

  @Post('auth/refresh')
  @Public()
  async refresh(@Req() request: IdentityRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const names = authCookieNames(this.config);
    const token = cookieValue(request.headers.cookie, names.refresh);
    if (!token) {
      clearSessionCookies(reply, this.config);
      throw new ApiException(401, 'SESSION_EXPIRED', 'Sign in to continue');
    }
    const tokenHash = hash(token);
    await this.consumeLimit('auth_refresh_token', tokenHash, 30, 10 * 60 * 1000);
    await this.consumeLimit(
      'auth_refresh_ip',
      hmac(this.codePepper, request.ip || 'unknown'),
      60,
      10 * 60 * 1000
    );

    const result = await this.database.transaction(async (client) => {
      const history = await client.query<{
        session_id: string;
        family_id: string;
        used_at: Date | null;
        rotated_at: Date | null;
        replacement_token_ciphertext: string | null;
        expires_at: Date;
        account_id: string;
        revoked_at: Date | null;
        session_expires_at: Date;
      }>(
        `SELECT history.session_id, history.family_id, history.used_at, history.rotated_at,
                history.replacement_token_ciphertext, history.expires_at,
                session.account_id, session.revoked_at, session.expires_at AS session_expires_at
         FROM identity.refresh_token_history history
         JOIN identity.sessions session ON session.id = history.session_id
         WHERE history.token_hash = $1
         FOR UPDATE OF history, session`,
        [tokenHash]
      );
      const previous = history.rows[0];
      if (!previous) return { kind: 'invalid' as const };
      if (previous.revoked_at) return { kind: 'revoked' as const };
      if (previous.used_at) {
        const rotatedAt = previous.rotated_at ?? previous.used_at;
        const withinGrace =
          Date.now() - rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS;
        if (
          withinGrace &&
          previous.replacement_token_ciphertext &&
          previous.session_expires_at.getTime() > Date.now()
        ) {
          return {
            kind: 'grace' as const,
            sessionId: previous.session_id,
            accountId: previous.account_id,
            refreshLifetimeDays: this.config.SESSION_REFRESH_TTL_DAYS,
            refreshToken: decryptRefreshToken(
              previous.replacement_token_ciphertext,
              this.refreshSecret
            ),
          };
        }
        await client.query(
          `UPDATE identity.sessions SET revoked_at = COALESCE(revoked_at, now())
           WHERE family_id = $1`,
          [previous.family_id]
        );
        return { kind: 'reused' as const };
      }
      if (
        previous.expires_at.getTime() <= Date.now() ||
        previous.session_expires_at.getTime() <= Date.now()
      ) {
        return { kind: 'invalid' as const };
      }

      const nextToken = randomBytes(32).toString('base64url');
      const nextTokenHash = hash(nextToken);
      const nextTokenCiphertext = encryptRefreshToken(nextToken, this.refreshSecret);
      const refreshLifetimeDays = this.config.SESSION_REFRESH_TTL_DAYS;
      await client.query(
        `UPDATE identity.refresh_token_history
         SET used_at = now(), rotated_at = now(), replacement_token_ciphertext = $2
         WHERE token_hash = $1`,
        [tokenHash, nextTokenCiphertext]
      );
      await client.query(
        `UPDATE identity.sessions
         SET refresh_hash = $1, last_used_at = now(),
             expires_at = now() + make_interval(days => $2)
         WHERE id = $3`,
        [nextTokenHash, refreshLifetimeDays, previous.session_id]
      );
      await client.query(
        `INSERT INTO identity.refresh_token_history (token_hash, session_id, family_id, expires_at)
         VALUES ($1, $2, $3, now() + make_interval(days => $4))`,
        [nextTokenHash, previous.session_id, previous.family_id, refreshLifetimeDays]
      );
      return {
        kind: 'rotated' as const,
        sessionId: previous.session_id,
        accountId: previous.account_id,
        refreshLifetimeDays,
        familyId: previous.family_id,
        refreshToken: nextToken,
      };
    });

    if (result.kind === 'reused') {
      clearSessionCookies(reply, this.config);
      throw new ApiException(401, 'SESSION_REVOKED', 'Sign in to continue');
    }
    if (result.kind === 'revoked') {
      clearSessionCookies(reply, this.config);
      throw new ApiException(401, 'SESSION_REVOKED', 'Sign in to continue');
    }
    if (result.kind === 'invalid') {
      clearSessionCookies(reply, this.config);
      throw new ApiException(401, 'SESSION_EXPIRED', 'Sign in to continue');
    }
    const profile = await this.getProfileRow(result.accountId);
    if (!profile) throw new ApiException(401, 'SESSION_EXPIRED', 'Sign in to continue');
    const user = await this.userFromProfileRow(profile);
    const access = await this.createAccessToken(
      result.accountId,
      result.sessionId,
      user.verifiedStudent ? 1 : 0,
      reply
    );
    setSessionCookies(
      reply,
      this.config,
      { access, refresh: result.refreshToken },
      result.refreshLifetimeDays
    );
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Get('auth/sessions')
  async sessions(@Req() request: IdentityRequest) {
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT id, created_at, last_used_at, expires_at, user_agent_hash, ip_hash
       FROM identity.sessions
       WHERE account_id = $1 AND revoked_at IS NULL AND expires_at > now()
       ORDER BY last_used_at DESC NULLS LAST`,
      [request.user?.id]
    );
    return result.rows.map((row) =>
      authSessionSchema.parse({
        id: row.id,
        createdAt: isoDate(row.created_at),
        lastUsedAt: row.last_used_at === null ? null : isoDate(row.last_used_at),
        expiresAt: isoDate(row.expires_at),
        current: row.id === request.user?.sessionId,
      })
    );
  }

  @Get('me/sessions')
  async sessionDevices(@Req() request: IdentityRequest) {
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT id, created_at, last_used_at, expires_at, device_label, browser_label
       FROM identity.sessions
       WHERE account_id = $1 AND revoked_at IS NULL AND expires_at > now()
       ORDER BY last_used_at DESC NULLS LAST`,
      [request.user?.id]
    );
    return sessionDeviceSchema.array().parse(
      result.rows.map((row) => ({
        id: row.id,
        createdAt: isoDate(row.created_at),
        lastUsedAt: row.last_used_at === null ? null : isoDate(row.last_used_at),
        expiresAt: isoDate(row.expires_at),
        current: row.id === request.user?.sessionId,
        device: row.device_label,
        browser: row.browser_label,
      }))
    );
  }

  @Post('me/email-change/start')
  async startEmailChange(@Body() body: unknown, @Req() request: IdentityRequest) {
    if (!this.config.AUTH_EMAIL_CODE_ENABLED) {
      throw new ApiException(410, 'auth_method_disabled', 'Email changes are unavailable');
    }
    const userId = request.user?.id;
    if (!userId) throw new ApiException(401, 'unauthenticated', 'Sign in to continue');
    await assertRecentAuthentication(this.database, request.user);
    const { email } = emailChangeStartSchema.parse(body);
    const normalizedEmail = email.trim().toLowerCase();
    const account = await this.database.pool.query<{ email: string }>(
      'SELECT email FROM identity.accounts WHERE id=$1',
      [userId]
    );
    if (!account.rows[0]) throw new ApiException(404, 'not_found', 'Account not found');
    if (normalizedEmail === account.rows[0].email.toLowerCase()) {
      throw new ApiException(400, 'validation_failed', 'Enter a different email address', 'email');
    }
    const existing = await this.database.pool.query(
      'SELECT 1 FROM identity.accounts WHERE lower(email)=$1 AND id<>$2 LIMIT 1',
      [normalizedEmail, userId]
    );
    if (existing.rowCount)
      throw new ApiException(409, 'email_taken', 'That email address is already in use', 'email');

    await this.consumeLimit('email_change_user', userId, 3, 60 * 60 * 1000);
    await this.consumeLimit(
      'email_change_ip',
      hmac(this.codePepper, request.ip || 'unknown'),
      10,
      60 * 60 * 1000
    );
    const code = this.config.AUTH_TEST_MODE
      ? '123456'
      : String(randomInt(0, 1_000_000)).padStart(6, '0');
    const state: EmailChangeState = {
      email: normalizedEmail,
      hash: hmac(this.codePepper, `${userId}:${normalizedEmail}:${code}`),
      createdAt: Date.now(),
    };
    const key = `auth:email-change:${userId}`;
    await this.redis.client.set(key, JSON.stringify(state), 'EX', 600);
    await this.redis.client.del(`auth:email-change-attempts:${userId}`);
    try {
      await this.sendVerificationCode(normalizedEmail, code, 'email-change');
    } catch (error) {
      await this.redis.client.del(key);
      throw error;
    }
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Post('me/email-change/verify')
  async verifyEmailChange(@Body() body: unknown, @Req() request: IdentityRequest) {
    if (!this.config.AUTH_EMAIL_CODE_ENABLED) {
      throw new ApiException(410, 'auth_method_disabled', 'Email changes are unavailable');
    }
    const userId = request.user?.id;
    if (!userId) throw new ApiException(401, 'unauthenticated', 'Sign in to continue');
    await assertRecentAuthentication(this.database, request.user);
    const { code } = emailChangeVerifySchema.parse(body);
    await this.consumeLimit('email_change_verify', userId, 10, 10 * 60 * 1000);
    const key = `auth:email-change:${userId}`;
    const state = parseEmailChangeState(await this.redis.client.get(key));
    const suppliedHash = state ? hmac(this.codePepper, `${userId}:${state.email}:${code}`) : '';
    if (!state || !constantTimeHexEqual(state.hash, suppliedHash)) {
      const attemptsKey = `auth:email-change-attempts:${userId}`;
      const attempts = await this.redis.client.incr(attemptsKey);
      if (attempts === 1) await this.redis.client.expire(attemptsKey, 600);
      if (attempts >= 5) await this.redis.client.del(key);
      throw new ApiException(
        attempts >= 5 ? 429 : 400,
        attempts >= 5 ? 'too_many_attempts' : 'code_invalid',
        attempts >= 5 ? 'Too many attempts. Request a new code.' : 'That code is invalid',
        'code'
      );
    }
    const consumed = parseEmailChangeState(await this.redis.client.getdel(key));
    if (
      !consumed ||
      !constantTimeHexEqual(
        consumed.hash,
        hmac(this.codePepper, `${userId}:${consumed.email}:${code}`)
      )
    ) {
      throw new ApiException(400, 'code_invalid', 'That code is invalid', 'code');
    }
    try {
      const updated = await this.database.pool.query(
        'UPDATE identity.accounts SET email=$1 WHERE id=$2',
        [consumed.email, userId]
      );
      if (!updated.rowCount) throw new ApiException(404, 'not_found', 'Account not found');
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
        throw new ApiException(409, 'email_taken', 'That email address is already in use', 'email');
      }
      throw error;
    }
    await this.redis.client.del(`auth:email-change-attempts:${userId}`);
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Delete('auth/sessions/:id')
  @HttpCode(204)
  async revokeSession(@Param('id') id: string, @Req() request: IdentityRequest) {
    const result = await this.database.pool.query<{ id: string }>(
      `UPDATE identity.sessions SET revoked_at = now()
       WHERE id = $1 AND account_id = $2 AND revoked_at IS NULL
       RETURNING id`,
      [id, request.user?.id]
    );
    if (!result.rowCount) throw new ApiException(404, 'not_found', 'Session not found');
  }

  @Post('auth/logout-all')
  @HttpCode(204)
  async logoutAll(
    @Req() request: IdentityRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    await this.database.pool.query<{ id: string }>(
      `UPDATE identity.sessions SET revoked_at = now()
       WHERE account_id = $1 AND revoked_at IS NULL
       RETURNING id`,
      [request.user?.id]
    );
    clearSessionCookies(reply, this.config);
  }

  @Post('auth/logout-others')
  @HttpCode(204)
  async logoutOtherSessions(@Req() request: IdentityRequest): Promise<void> {
    const currentSessionId = request.user?.sessionId;
    if (!currentSessionId) {
      throw new ApiException(401, 'unauthenticated', 'Sign in to continue');
    }
    await this.database.pool.query<{ id: string }>(
      `UPDATE identity.sessions SET revoked_at = now()
       WHERE account_id = $1 AND id <> $2 AND revoked_at IS NULL
       RETURNING id`,
      [request.user?.id, currentSessionId]
    );
  }

  @Get('users/username-available')
  @Public()
  async usernameAvailable(@Query('u') username: string, @Req() request: IdentityRequest) {
    const query = usernameAvailableQuerySchema.parse({ u: username });
    const ipHash = hmac(this.codePepper, request.ip || 'unknown');
    await this.consumeLimit('username_available_ip', ipHash, 30, 60 * 60 * 1000);
    const normalized = query.u.replace(/^#/, '').normalize('NFC').toLowerCase();
    const result = await this.database.pool.query(
      'SELECT 1 FROM users.profiles WHERE lower(username)=lower($1) AND deleted_at IS NULL',
      [normalized]
    );
    return usernameAvailableResponseSchema.parse({ available: result.rowCount === 0 });
  }

  @Get('schools')
  @Public()
  async schools(@Query('q') query?: string) {
    if (!query?.trim()) return [];
    const { q } = schoolSearchQuerySchema.parse({ q: query });
    const search = q.toLowerCase();
    const result = await this.database.pool.query<{
      id: string;
      name: string;
      institutionType: string;
      ownership: string;
    }>(
      `SELECT school.id, school.name,
              school.institution_type AS "institutionType", school.ownership
       FROM users.schools school
       WHERE lower(school.name) LIKE $1
          OR EXISTS (
            SELECT 1
            FROM users.school_aliases alias
            WHERE alias.school_id = school.id AND alias.normalized_alias LIKE $1
          )
       ORDER BY CASE
         WHEN lower(school.name) = $2 THEN 0
         WHEN lower(school.name) LIKE $3 THEN 1
         ELSE 2
       END, school.name
       LIMIT 20`,
      [`%${search}%`, search, `${search}%`]
    );
    return result.rows.map((row) => schoolSchema.parse(row));
  }

  @Get('me')
  async me(@Req() request: IdentityRequest) {
    const row = await this.getProfileRow(request.user?.id ?? '');
    if (!row) throw new ApiException(404, 'not_found', 'User profile not found');
    return userSchema.parse(await this.userFromProfileRow(row));
  }

  @Put('me/avatar')
  async setAvatar(@Req() request: IdentityRequest, @Body() body: unknown) {
    const { avatarId } = setAvatarRequestSchema.parse(body);
    await this.consumeLimit('avatar-change', request.user?.id ?? 'unknown', 20, 60_000);
    if (typeof avatarId !== 'string' || !getAvatar(avatarId)) {
      throw new ApiException(400, 'avatar_unknown', 'Choose a valid Square avatar', 'avatarId');
    }
    const ranks = this.publicRanks
      ? await this.publicRanks.load([request.user?.id ?? ''])
      : new Map<string, string>();
    const rank = ranks.get(request.user?.id ?? '') ?? 'nobis';
    const avatar = getAvatar(avatarId);
    if (avatar?.tier === 'exclusive' && !isAvatarUnlocked(avatarId, rank)) {
      throw new ApiException(
        403,
        'AVATAR_LOCKED',
        `Reach ${getRank(avatar.rankRequired ?? '')?.name ?? 'a higher rank'} to unlock this avatar`,
        'avatarId',
        undefined,
        { rankRequired: avatar.rankRequired }
      );
    }
    await this.database.pool.query(
      'UPDATE users.profiles SET avatar_id=$1 WHERE id=$2 AND deleted_at IS NULL',
      [avatarId, request.user?.id]
    );
    const avatarReference = avatarReferenceForId(avatarId);
    return setAvatarResponseSchema.parse({ avatar: avatarReference });
  }

  @Get('me/avatars')
  async avatarCatalog(@Req() request: IdentityRequest) {
    const userId = request.user?.id ?? '';
    const ranks = this.publicRanks
      ? await this.publicRanks.load([userId])
      : new Map<string, string>();
    const currentRank = ranks.get(userId) ?? 'nobis';
    const metadataByKey = new Map(
      GENERATED_AVATAR_ENTRIES.map((entry) => [`${entry.folder}/${entry.file.replace(/\.[^.]+$/, '')}`, entry])
    );
    return AVATARS.map((avatar) => {
      const meta = metadataByKey.get(avatar.id);
      const available = isAvatarUnlocked(avatar.id, currentRank);
      return {
        id: avatar.id,
        key: avatar.id,
        name: avatar.name,
        category: avatar.category,
        tier: avatar.tier,
        unlockRank: avatar.rankRequired ?? null,
        requiredRank: avatar.rankRequired ?? null,
        requiredRankName: avatar.rankRequired ? getRank(avatar.rankRequired)?.name ?? avatar.rankRequired : null,
        currentRank,
        available,
        locked: !available,
        imagePath: avatar.imagePath ?? null,
        spec: meta?.spec ?? null,
        dominantColors: meta?.dominantColors ?? [],
        folder: meta?.folder ?? null,
        file: meta?.file ?? null,
      };
    });
  }

  @Get('u/:username')
  @Public()
  async publicProfile(@Param('username') username: string, @Req() request: IdentityRequest) {
    const clean = username.replace(/^#/, '').normalize('NFC').toLowerCase();
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT id,username,display_name,school_id,school_name,avatar_id,banner_url,
              education_status,verified_student,joined_at,bio,status,department,level,location,
              birthday_opt_in,birthday_md,skills,links
       FROM users.profiles WHERE lower(username)=lower($1) AND deleted_at IS NULL`,
      [clean]
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, 'not_found', 'User not found');
    const user = await this.userFromProfileRow(row);
    const effectivePresence = await this.presence?.effectiveFor(request.user?.id, [String(row.id)]);
    return {
      ...user,
      ...(effectivePresence?.[String(row.id)] ? { presence: effectivePresence[String(row.id)] } : {}),
      projects: [],
      campaigns: [],
      badges: [],
      communitiesJoined: 0,
      joinedCommunities: [],
    };
  }

  @Patch('me')
  async updateMe(@Req() request: IdentityRequest, @Body() body: unknown) {
    const allowed = userUpdateSchema.parse(body);
    const fields: string[] = [];
    const values: unknown[] = [];
    const mappings: Record<string, string> = {
      displayName: 'display_name',
      bannerUrl: 'banner_url',
      bio: 'bio',
      status: 'status',
      department: 'department',
      level: 'level',
      location: 'location',
      educationStatus: 'education_status',
      skills: 'skills',
      links: 'links',
      showBirthday: 'birthday_opt_in',
      appearOffline: 'appear_offline',
      showCommunities: 'show_communities',
    };
    for (const [key, column] of Object.entries(mappings)) {
      if (key in allowed) {
        const value = allowed[key as keyof typeof allowed];
        const isJson = key === 'skills' || key === 'links';
        values.push(isJson ? JSON.stringify(value) : value);
        fields.push(`${column}=$${values.length}${isJson ? '::jsonb' : ''}`);
      }
    }
    if (fields.length) {
      values.push(request.user?.id);
      await this.database.pool.query(
        `UPDATE users.profiles SET ${fields.join(', ')} WHERE id=$${values.length} AND deleted_at IS NULL`,
        values
      );
    }
    return userSchema.parse(await this.me(request));
  }

  @Get('me/settings')
  async settings(@Req() request: IdentityRequest) {
    const result = await this.database.pool.query<Record<string, unknown>>(
      'SELECT birthday_opt_in, appear_offline, show_communities, discoverable, dm_privacy, notification_settings FROM users.profiles WHERE id=$1 AND deleted_at IS NULL',
      [request.user?.id]
    );
    if (!result.rows[0]) throw new ApiException(404, 'not_found', 'User settings not found');
    const row = result.rows[0];
    return userSettingsSchema.parse({
      dmPolicy:
        row.dm_privacy === 'everyone' || row.dm_privacy === 'none' ? row.dm_privacy : 'communities',
      showOnline: row.appear_offline !== true,
      showBirthday: row.birthday_opt_in === true,
      showCommunities: row.show_communities === true,
      discoverable: row.discoverable !== false,
      notifications: row.notification_settings,
    });
  }

  @Patch('me/settings')
  async updateSettings(@Req() request: IdentityRequest, @Body() body: unknown) {
    const input = userSettingsUpdateSchema.parse(body);
    await this.consumeLimit('settings-update', request.user?.id ?? '', 30, 60_000);
    const dmPrivacy =
      input.dmPolicy === undefined
        ? undefined
        : input.dmPolicy === 'communities'
          ? 'shared'
          : input.dmPolicy;
    await this.database.pool.query(
      `UPDATE users.profiles SET
        birthday_opt_in=COALESCE($1,birthday_opt_in),
        appear_offline=COALESCE($2,appear_offline),
        show_communities=COALESCE($3,show_communities),
        discoverable=COALESCE($4,discoverable),
        dm_privacy=COALESCE($5,dm_privacy),
        notification_settings=COALESCE($6::jsonb,notification_settings)
       WHERE id=$7 AND deleted_at IS NULL`,
      [
        input.showBirthday,
        input.showOnline === undefined ? undefined : !input.showOnline,
        input.showCommunities,
        input.discoverable,
        dmPrivacy,
        input.notifications === undefined ? undefined : JSON.stringify(input.notifications),
        request.user?.id,
      ]
    );
    return userSettingsSchema.parse(await this.settings(request));
  }

  @Get('me/blocks')
  async listBlockedUsers(@Req() request: IdentityRequest) {
    const result = await this.database.pool.query<{ id: string; username: string }>(
      `SELECT profile.id,profile.username
       FROM users.blocks block
       JOIN users.profiles profile ON profile.id=block.blocked_id
       WHERE block.blocker_id=$1 AND profile.deleted_at IS NULL
       ORDER BY profile.username`,
      [request.user?.id]
    );
    const ranks = this.publicRanks
      ? await this.publicRanks.load(result.rows.map((row) => row.id))
      : new Map<string, string>();
    return result.rows.map((row) => ({ ...row, rank: ranks.get(row.id) ?? 'nobis' }));
  }

  @Post('me/blocks')
  async blockUser(@Body() body: unknown, @Req() request: IdentityRequest) {
    const input = z
      .object({ username: z.string().trim().min(1).max(64) })
      .strict()
      .safeParse(body);
    if (!input.success) {
      const issue = input.error.issues[0];
      throw new ApiException(
        400,
        'validation_failed',
        issue?.message ?? 'Invalid username',
        issue?.path.join('.') || null
      );
    }
    const target = await this.database.pool.query<{ id: string }>(
      'SELECT id FROM users.profiles WHERE lower(username)=lower($1) AND deleted_at IS NULL',
      [input.data.username.replace(/^#/, '')]
    );
    const targetId = target.rows[0]?.id;
    if (!targetId) throw new ApiException(404, 'not_found', 'User not found');
    if (targetId === request.user?.id)
      throw new ApiException(400, 'validation_failed', 'You cannot block yourself');
    await this.database.pool.query(
      'INSERT INTO users.blocks (blocker_id,blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [request.user?.id, targetId]
    );
    return { ok: true };
  }

  @Delete('me/blocks/:username')
  async unblockUser(@Param('username') username: string, @Req() request: IdentityRequest) {
    const result = await this.database.pool.query(
      `DELETE FROM users.blocks block
       USING users.profiles profile
       WHERE block.blocker_id=$1 AND block.blocked_id=profile.id
         AND lower(profile.username)=lower($2)`,
      [request.user?.id, username.replace(/^#/, '')]
    );
    if (!result.rowCount) throw new ApiException(404, 'not_found', 'Blocked user not found');
    return { ok: true };
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(
    @Req() request: IdentityRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    const sessionId = request.user?.sessionId;
    if (sessionId && sessionId !== 'dev-session') {
      await this.database.pool.query(
        'UPDATE identity.sessions SET revoked_at = now() WHERE id = $1 AND account_id = $2 AND revoked_at IS NULL',
        [sessionId, request.user?.id]
      );
    }
    clearSessionCookies(reply, this.config);
  }

  @Delete('me')
  @HttpCode(202)
  async deleteMe(@Req() request: IdentityRequest) {
    await assertRecentAuthentication(this.database, request.user);
    const revoked = await this.database.transaction(async (client) => {
      await client.query(
        'UPDATE users.profiles SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL',
        [request.user?.id]
      );
      return client.query<{ id: string }>(
        `UPDATE identity.sessions SET revoked_at=now()
         WHERE account_id=$1 AND revoked_at IS NULL RETURNING id`,
        [request.user?.id]
      );
    });
    return { ok: true };
  }

  private async consumeLimit(
    family: string,
    key: string,
    limit: number,
    windowMs: number
  ): Promise<void> {
    if (
      !this.rateLimiter ||
      typeof (this.rateLimiter as unknown as { consume?: unknown }).consume !== 'function'
    )
      return;
    const result = await this.rateLimiter.consume(family, key, { limit, windowMs });
    if (!result.allowed) {
      throw new ApiException(
        429,
        'rate_limited',
        'Too many requests. Try again later.',
        null,
        Math.ceil(result.retryAfterMs / 1000)
      );
    }
  }

  private async sendVerificationCode(
    email: string,
    code: string,
    purpose: 'sign-in' | 'email-change' = 'sign-in'
  ): Promise<void> {
    const activity =
      purpose === 'email-change' ? 'email-change verification' : 'sign-in verification';
    const exposeCode = this.config.DEV_EXPOSE_AUTH_CODE;
    if (this.config.NODE_ENV === 'test') {
      if (exposeCode) this.logger.log(`Test ${activity} code: ${code}`);
      return;
    }
    if (this.config.NODE_ENV === 'development' && !this.config.RESEND_API_KEY) {
      if (exposeCode) this.logger.log(`Development ${activity} code: ${code}`);
      return;
    }
    if (!this.config.RESEND_API_KEY || !this.config.RESEND_SENDER_EMAIL) {
      throw new ApiException(503, 'service_unavailable', 'Email delivery is not configured');
    }
    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${this.config.RESEND_SENDER_NAME} <${this.config.RESEND_SENDER_EMAIL}>`,
          to: [email],
          subject:
            purpose === 'email-change'
              ? 'Verify your new Square email'
              : 'Your Square sign-in code',
          text: verificationEmailText({
            code,
            email,
            purpose,
            expiresInMinutes: 10,
            assetBaseUrl: this.config.ASSET_BASE_URL ?? 'http://localhost:3000',
          }),
          html: verificationEmailHtml({
            code,
            email,
            purpose,
            expiresInMinutes: 10,
            assetBaseUrl: this.config.ASSET_BASE_URL ?? 'http://localhost:3000',
          }),
        }),
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      throw new ApiException(
        503,
        'service_unavailable',
        'Email delivery is temporarily unavailable'
      );
    }
    if (!response.ok) {
      this.logger.error(`Resend rejected an auth email with status ${response.status}`);
      throw new ApiException(
        503,
        'service_unavailable',
        'Email delivery is temporarily unavailable'
      );
    }
  }

  private async writeLoginEvent(
    emailHash: string,
    ipHash: string,
    kind: string,
    succeeded: boolean
  ): Promise<void> {
    await this.database.pool.query(
      `INSERT INTO identity.login_events (id, email_hash, ip_hash, kind, succeeded)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomBytes(16).toString('hex'), emailHash, ipHash, kind, succeeded]
    );
  }

  private async getProfileRow(id: string): Promise<Record<string, unknown> | undefined> {
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT profile.id, profile.username, profile.display_name, profile.school_id, profile.school_name,
              profile.avatar_id, profile.banner_url, profile.education_status, profile.verified_student,
              profile.joined_at, profile.bio, profile.status, profile.department, profile.level,
              profile.location, profile.birthday_opt_in, profile.birthday_md, profile.date_of_birth,
              profile.skills, profile.links, account.email
       FROM users.profiles profile
       JOIN identity.accounts account ON account.id=profile.id
       WHERE profile.id = $1 AND profile.deleted_at IS NULL`,
      [id]
    );
    return result.rows[0];
  }

  private async userFromProfileRow(row: Record<string, unknown>) {
    const ranks = this.publicRanks
      ? await this.publicRanks.load([String(row.id)])
      : new Map<string, string>();
    return userFromRow({ ...row, rank: ranks.get(String(row.id)) ?? 'nobis' });
  }

  private async createSession(
    request: IdentityRequest,
    reply: FastifyReply,
    userId: string,
    trustLevel: number,
    isPwaHint?: boolean,
  ): Promise<void> {
    const installedHint = request.headers?.['x-square-installed'];
    const isPwa = isPwaHint ?? (
      installedHint === '1' || (Array.isArray(installedHint) && installedHint.includes('1'))
    );
    const refreshLifetimeDays = this.config.SESSION_REFRESH_TTL_DAYS;
    if (
      this.config.AUTH_DEV_BYPASS &&
      this.config.NODE_ENV !== 'production' &&
      !this.config.JWT_PRIVATE_KEY
    ) {
      setSessionCookies(reply, this.config, { access: `dev_${userId}` }, refreshLifetimeDays);
      return;
    }
    const sessionId = randomBytes(16).toString('hex');
    const familyId = randomBytes(16).toString('hex');
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshHash = hash(refreshToken);
    const emailHashResult = await this.database.pool.query<{ email: string }>(
      'SELECT email FROM identity.accounts WHERE id=$1',
      [userId]
    );
    const emailHash = hmac(this.codePepper, emailHashResult.rows[0]?.email ?? '');
    const ipHash = hmac(this.codePepper, request.ip || 'unknown');
    const userAgent = String(request.headers['user-agent'] ?? '');
    const userAgentHash = hmac(this.codePepper, userAgent);
    const { device, browser } = sessionDeviceLabels(userAgent);

    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO identity.sessions (
          id, account_id, refresh_hash, family_id, last_used_at, expires_at,
          user_agent_hash, ip_hash, device_label, browser_label, is_pwa, last_reauthenticated_at
        ) VALUES ($1,$2,$3,$4,now(),now()+make_interval(days => $5),$6,$7,$8,$9,$10,now())`,
        [sessionId, userId, refreshHash, familyId, refreshLifetimeDays, userAgentHash, ipHash, device, browser, isPwa]
      );
      await client.query(
        `INSERT INTO identity.refresh_token_history (token_hash, session_id, family_id, expires_at)
         VALUES ($1,$2,$3,now()+make_interval(days => $4))`,
        [refreshHash, sessionId, familyId, refreshLifetimeDays]
      );
    });
    const access = await this.createAccessToken(userId, sessionId, trustLevel, reply);
    setSessionCookies(reply, this.config, { access, refresh: refreshToken }, refreshLifetimeDays);
  }

  private async createAccessToken(
    userId: string,
    sessionId: string,
    trustLevel: number,
    reply: FastifyReply
  ): Promise<string> {
    if (!this.config.JWT_PRIVATE_KEY) {
      throw new ApiException(503, 'service_unavailable', 'Authentication is not configured');
    }
    const key = await importPKCS8(this.config.JWT_PRIVATE_KEY, 'EdDSA');
    const expiresAt = Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS;
    reply.header('X-Square-Access-Expires-At', String(expiresAt * 1000));
    return new SignJWT({ sid: sessionId, tl: trustLevel, v: 1 })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', kid: this.config.JWT_KEY_ID })
      .setSubject(userId)
      .setIssuer(this.config.JWT_ISSUER)
      .setAudience(this.config.JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(expiresAt)
      .sign(key);
  }

}
