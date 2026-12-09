import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from 'jose';

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export interface GoogleState {
  state: string;
  nonce: string;
  codeVerifier: string;
  mode: 'login' | 'signup' | 'reauth';
  isPwa?: boolean;
  accountId?: string;
  sessionId?: string;
  returnTo?: string;
  ipHash: string;
  issuedAt: number;
}

export interface GoogleIdentity {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  hostedDomain?: string;
  authTime?: number;
}

export interface GoogleOAuthOperations {
  exchangeCode: typeof exchangeGoogleCode;
  verifyIdToken: typeof verifyGoogleIdToken;
}

export const GOOGLE_OAUTH = Symbol('GOOGLE_OAUTH');

export function googlePkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function googleAuthorizationUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  reauthenticate?: boolean;
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state: input.state,
    nonce: input.nonce,
    code_challenge: input.codeChallenge,
    code_challenge_method: 'S256',
  }).toString();
  url.searchParams.set('prompt', input.reauthenticate ? 'login' : 'select_account');
  if (input.reauthenticate) url.searchParams.set('max_age', '0');
  return url.href;
}

export function signGoogleStateCookie(payload: GoogleState, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyGoogleStateCookie(value: string, secret: string): GoogleState | undefined {
  const [encoded, suppliedSignature, extra] = value.split('.');
  if (!encoded || !suppliedSignature || extra !== undefined) return undefined;
  const expected = createHmac('sha256', secret).update(encoded).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(suppliedSignature, 'base64url');
  } catch {
    return undefined;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return undefined;
    const state = parsed as Record<string, unknown>;
    if (
      typeof state.state !== 'string' ||
      typeof state.nonce !== 'string' ||
      typeof state.codeVerifier !== 'string' ||
      (state.mode !== 'login' && state.mode !== 'signup' && state.mode !== 'reauth') ||
      (state.isPwa !== undefined && typeof state.isPwa !== 'boolean') ||
      (state.accountId !== undefined && typeof state.accountId !== 'string') ||
      (state.sessionId !== undefined && typeof state.sessionId !== 'string') ||
      (state.returnTo !== undefined && typeof state.returnTo !== 'string') ||
      typeof state.ipHash !== 'string' ||
      typeof state.issuedAt !== 'number'
    )
      return undefined;
    return {
      state: state.state,
      nonce: state.nonce,
      codeVerifier: state.codeVerifier,
      mode: state.mode,
      ...(typeof state.isPwa === 'boolean' ? { isPwa: state.isPwa } : {}),
      ...(typeof state.accountId === 'string' ? { accountId: state.accountId } : {}),
      ...(typeof state.sessionId === 'string' ? { sessionId: state.sessionId } : {}),
      ...(typeof state.returnTo === 'string' ? { returnTo: state.returnTo } : {}),
      ipHash: state.ipHash,
      issuedAt: state.issuedAt,
    };
  } catch {
    return undefined;
  }
}

export async function verifyGoogleIdToken(
  token: string,
  expected: { clientId: string; nonce: string },
  jwks: JWTVerifyGetKey = GOOGLE_JWKS
): Promise<GoogleIdentity> {
  const { payload } = await jwtVerify(token, jwks, {
    algorithms: ['RS256'],
    audience: expected.clientId,
    issuer: GOOGLE_ISSUERS,
  });
  return googleIdentityFromPayload(payload, expected.nonce);
}

export function googleIdentityFromPayload(payload: JWTPayload, nonce: string): GoogleIdentity {
  if (
    typeof payload.sub !== 'string' ||
    typeof payload.email !== 'string' ||
    typeof payload.exp !== 'number' ||
    payload.exp <= Math.floor(Date.now() / 1000) ||
    payload.email_verified !== true ||
    payload.nonce !== nonce
  )
    throw new Error('Invalid Google identity');
  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
    ...(typeof payload.picture === 'string' ? { picture: payload.picture } : {}),
    ...(typeof payload.hd === 'string' ? { hostedDomain: payload.hd.toLowerCase() } : {}),
    ...(typeof payload.auth_time === 'number' ? { authTime: payload.auth_time } : {}),
  };
}

export async function exchangeGoogleCode(input: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  codeVerifier: string;
  fetcher?: typeof fetch;
}): Promise<string> {
  const response = await (input.fetcher ?? fetch)('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: input.codeVerifier,
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error('Google code exchange failed');
  const data: unknown = await response.json();
  if (
    !data ||
    typeof data !== 'object' ||
    !('id_token' in data) ||
    typeof data.id_token !== 'string'
  ) {
    throw new Error('Google token response was invalid');
  }
  return data.id_token;
}
