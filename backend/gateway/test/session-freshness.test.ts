import { describe, expect, it, vi } from 'vitest';
import type { DatabaseService } from '@square/kernel';
import { assertRecentAuthentication } from '../src/session-freshness';

describe('sensitive-action reauthentication', () => {
  it('rejects sessions whose Google authentication is older than five minutes', async () => {
    const query = vi.fn(async () => ({
      rows: [{ last_reauthenticated_at: new Date(Date.now() - 6 * 60 * 1000) }],
      rowCount: 1,
    }));

    await expect(
      assertRecentAuthentication(
        { pool: { query } } as unknown as DatabaseService,
        { id: 'account-1', sessionId: 'session-1' },
      ),
    ).rejects.toMatchObject({ status: 428, code: 'reauth_required' });
  });

  it('does not require Google reauthentication for development-bypass sessions', async () => {
    const query = vi.fn();

    await expect(
      assertRecentAuthentication(
        { pool: { query } } as unknown as DatabaseService,
        { id: 'account-1', sessionId: 'dev-session-1' },
      ),
    ).resolves.toBeUndefined();
    expect(query).not.toHaveBeenCalled();
  });
});
