import { config as loadDotEnv } from "dotenv";
import { resolve } from "node:path";
import { Pool } from "pg";
import { parseBackendConfig } from "@square/kernel";

async function cleanupEmptyConversations(): Promise<void> {
  loadDotEnv({ path: resolve(__dirname, "../../.env"), quiet: true });
  const config = parseBackendConfig(process.env);
  const pool = new Pool({
    connectionString: config.DIRECT_URL ?? config.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 5_000,
    application_name: "square-empty-dm-cleanup",
  });

  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const candidates = await client.query<{ id: string }>(
        `SELECT conversation.id
         FROM dm.conversations conversation
         WHERE conversation.created_at < now() - interval '24 hours'
           AND NOT EXISTS (
             SELECT 1 FROM dm.messages message
             WHERE message.conversation_id=conversation.id
           )
         ORDER BY conversation.created_at
         FOR UPDATE OF conversation SKIP LOCKED`,
      );
      const removed = await client.query<{ id: string }>(
        `DELETE FROM dm.conversations conversation
         WHERE conversation.id=ANY($1::text[])
           AND conversation.created_at < now() - interval '24 hours'
           AND NOT EXISTS (
             SELECT 1 FROM dm.messages message
             WHERE message.conversation_id=conversation.id
           )
         RETURNING conversation.id`,
        [candidates.rows.map((row) => row.id)],
      );
      await client.query("COMMIT");
      process.stdout.write(`removed ${removed.rowCount ?? 0} empty DM conversations\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

cleanupEmptyConversations().catch((error: unknown) => {
  process.stderr.write(`empty DM cleanup failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});
