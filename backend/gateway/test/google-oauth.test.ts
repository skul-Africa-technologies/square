import { describe, expect, it } from 'vitest';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import {
  exchangeGoogleCode,
  googleAuthorizationUrl,
  googleIdentityFromPayload,
  googlePkceChallenge,
  signGoogleStateCookie,
  verifyGoogleIdToken,
  verifyGoogleStateCookie,
} from '../src/google-oauth';

async function signedToken(
  overrides: Record<string, unknown> = {},
  issuer = 'https://accounts.google.com'
) {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  jwk.kid = 'test-key';
  jwk.alg = 'RS256';
  const jwks = createLocalJWKSet({ keys: [jwk] });
  const token = await new SignJWT({
    email: 'member@example.edu',
    email_verified: true,
    nonce: 'nonce-1',
    ...overrides,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(issuer)
    .setAudience('google-client')
    .setSubject('google-sub-1')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);
  return { token, jwks };
}

describe('Google OpenID Connect helpers', () => {
  it('uses OpenID Connect scopes and PKCE S256', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(googlePkceChallenge(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    const url = new URL(
      googleAuthorizationUrl({
        clientId: 'google-client',
        redirectUri: 'https://square.example/api/auth/google/callback',
        state: 'random-state',
        nonce: 'random-nonce',
        codeChallenge: googlePkceChallenge(verifier),
      })
    );
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe(googlePkceChallenge(verifier));
  });

  it('verifies signature, issuer, audience, expiration, nonce and verified email', async () => {
    const valid = await signedToken({
      name: 'Member',
      picture: 'https://example.edu/avatar.png',
      hd: 'example.edu',
    });
    await expect(
      verifyGoogleIdToken(valid.token, { clientId: 'google-client', nonce: 'nonce-1' }, valid.jwks)
    ).resolves.toMatchObject({
      sub: 'google-sub-1',
      email: 'member@example.edu',
      hostedDomain: 'example.edu',
    });
    await expect(
      verifyGoogleIdToken(valid.token, { clientId: 'wrong-client', nonce: 'nonce-1' }, valid.jwks)
    ).rejects.toThrow();
    await expect(
      verifyGoogleIdToken(
        valid.token,
        { clientId: 'google-client', nonce: 'wrong-nonce' },
        valid.jwks
      )
    ).rejects.toThrow();

    const wrongIssuer = await signedToken({}, 'https://attacker.example');
    await expect(
      verifyGoogleIdToken(
        wrongIssuer.token,
        { clientId: 'google-client', nonce: 'nonce-1' },
        wrongIssuer.jwks
      )
    ).rejects.toThrow();
    const wrongSignature = await signedToken();
    await expect(
      verifyGoogleIdToken(
        wrongSignature.token,
        { clientId: 'google-client', nonce: 'nonce-1' },
        valid.jwks
      )
    ).rejects.toThrow();

    const unverified = await signedToken({ email_verified: false });
    await expect(
      verifyGoogleIdToken(
        unverified.token,
        { clientId: 'google-client', nonce: 'nonce-1' },
        unverified.jwks
      )
    ).rejects.toThrow();

    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    jwk.kid = 'expired-key';
    jwk.alg = 'RS256';
    const expiredJwks = createLocalJWKSet({ keys: [jwk] });
    const expired = await new SignJWT({
      email: 'member@example.edu',
      email_verified: true,
      nonce: 'nonce-1',
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'expired-key' })
      .setIssuer('https://accounts.google.com')
      .setAudience('google-client')
      .setSubject('google-sub-1')
      .setIssuedAt()
      .setExpirationTime('0s')
      .sign(privateKey);
    await expect(
      verifyGoogleIdToken(expired, { clientId: 'google-client', nonce: 'nonce-1' }, expiredJwks)
    ).rejects.toThrow();
  });

  it('rejects malformed or unverified claims even after JWT signature verification', () => {
    expect(() =>
      googleIdentityFromPayload(
        {
          sub: 'subject',
          email: 'member@example.edu',
          email_verified: false,
          nonce: 'nonce',
          exp: Math.floor(Date.now() / 1000) + 60,
        },
        'nonce'
      )
    ).toThrow();
    expect(() =>
      googleIdentityFromPayload(
        {
          sub: 'subject',
          email: 'member@example.edu',
          email_verified: true,
          nonce: 'different',
          exp: Math.floor(Date.now() / 1000) + 60,
        },
        'nonce'
      )
    ).toThrow();
  });

  it('signs state-cookie contents and detects tampering', () => {
    const state = {
      state: 'state-1',
      nonce: 'nonce-1',
      codeVerifier: 'verifier-1',
      mode: 'signup' as const,
      isPwa: true,
      ipHash: 'ip-hash',
      issuedAt: Date.now(),
    };
    const cookie = signGoogleStateCookie(state, 'test-secret');
    expect(verifyGoogleStateCookie(cookie, 'test-secret')).toEqual(state);
    expect(verifyGoogleStateCookie(`${cookie}x`, 'test-secret')).toBeUndefined();
    expect(verifyGoogleStateCookie(cookie, 'other-secret')).toBeUndefined();
  });

  it('exchanges authorization codes with the original PKCE verifier', async () => {
    let form: URLSearchParams | undefined;
    const idToken = await exchangeGoogleCode({
      code: 'authorization-code',
      clientId: 'google-client',
      clientSecret: 'client-secret',
      redirectUri: 'https://square.example/api/auth/google/callback',
      codeVerifier: 'pkce-verifier',
      fetcher: async (_url, init) => {
        form = new URLSearchParams(String(init?.body));
        return Response.json({ id_token: 'signed-id-token' });
      },
    });
    expect(idToken).toBe('signed-id-token');
    expect(form?.get('code_verifier')).toBe('pkce-verifier');
    expect(form?.get('redirect_uri')).toBe('https://square.example/api/auth/google/callback');
    await expect(
      exchangeGoogleCode({
        code: 'bad',
        clientId: 'google-client',
        clientSecret: 'client-secret',
        redirectUri: 'https://square.example/api/auth/google/callback',
        codeVerifier: 'pkce-verifier',
        fetcher: async () => new Response('denied', { status: 400 }),
      })
    ).rejects.toThrow();
  });
});
