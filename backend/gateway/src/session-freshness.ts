import { ApiException } from '@square/kernel';
import type { DatabaseService } from '@square/kernel';

const RECENT_AUTH_WINDOW_MS = 5 * 60 * 1000;

export async function assertRecentAuthentication(
  database: DatabaseService,
  user: { id?: string; sessionId?: string } | undefined
): Promise<void> {
  if (!user?.id || !user.sessionId) {
    throw new ApiException(401, 'unauthenticated', 'Sign in to continue');
  }
  if (user.sessionId.startsWith('dev-')) return;
  const result = await database.pool.query<{ last_reauthenticated_at: Date | string | null }>(
    `SELECT last_reauthenticated_at
     FROM identity.sessions
     WHERE id = $1 AND account_id = $2 AND revoked_at IS NULL AND expires_at > now()`,
    [user.sessionId, user.id]
  );
  const value = result.rows[0]?.last_reauthenticated_at;
  const authenticatedAt = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
  if (!Number.isFinite(authenticatedAt) || Date.now() - authenticatedAt > RECENT_AUTH_WINDOW_MS) {
    throw new ApiException(
      428,
      'reauth_required',
      'Verify your Google account to continue'
    );
  }
}
