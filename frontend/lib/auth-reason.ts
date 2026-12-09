export const AUTH_REASON_KEY = 'square.auth.reason.v1';

export type AuthReasonCode =
  | 'no_refresh_cookie'
  | 'refresh_rejected'
  | 'refresh_revoked'
  | 'manual_logout';

export type AuthReason = { code: AuthReasonCode; at: string };

function readStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function recordAuthReason(code: AuthReasonCode): void {
  const storage = readStorage();
  const entry: AuthReason = { code, at: new Date().toISOString() };
  try {
    storage?.setItem(AUTH_REASON_KEY, JSON.stringify(entry));
  } catch {
    // Diagnostics only: the session flow must not fail when storage is blocked.
  }
  try {
    console.info(`[auth] session ended: ${code}`);
  } catch {
    // Console output is optional.
  }
}

export function readAuthReason(): AuthReason | null {
  const storage = readStorage();
  try {
    const raw = storage?.getItem(AUTH_REASON_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthReason>;
    if (typeof parsed?.code !== 'string') return null;
    return { code: parsed.code as AuthReasonCode, at: typeof parsed.at === 'string' ? parsed.at : '' };
  } catch {
    return null;
  }
}

export function clearAuthReason(): void {
  const storage = readStorage();
  try {
    storage?.removeItem(AUTH_REASON_KEY);
  } catch {
    // Diagnostics only.
  }
}
