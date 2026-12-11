import { config as loadDotEnv } from "dotenv";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import { parseBackendConfig } from "@square/kernel";

async function migrate(): Promise<void> {
  loadDotEnv({ path: resolve(__dirname, "../../.env"), quiet: true });
  const config = parseBackendConfig(process.env);
  // Remote poolers (for example Supabase) can take longer than 5 seconds to accept a connection.
  const connectionTimeoutMs = Number(process.env.DB_CONNECT_TIMEOUT_MS ?? 30_000);
  if (!Number.isSafeInteger(connectionTimeoutMs) || connectionTimeoutMs < 1 || connectionTimeoutMs > 120_000) {
    throw new Error("DB_CONNECT_TIMEOUT_MS must be an integer between 1 and 120000 milliseconds");
  }
  const pool = new Pool({
    connectionString: config.DIRECT_URL ?? config.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: connectionTimeoutMs,
    application_name: "square-migrations",
  });
  const migrationsPath = resolve(__dirname, "../../db/migrations");

  try {
    const client = await pool.connect();
    let pending: string[] = [];
    let lockAcquired = false;
    try {
      await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
      lockAcquired = true;
      await client.query("CREATE SCHEMA IF NOT EXISTS kernel");
      await client.query(`
        CREATE TABLE IF NOT EXISTS kernel.schema_migrations (
          name text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      const migrations = (await readdir(migrationsPath)).filter((name) => name.endsWith(".sql")).sort();
      const appliedRows = await client.query<{ name: string }>("SELECT name FROM kernel.schema_migrations");
      const applied = new Set(appliedRows.rows.map((row) => row.name));
      pending = migrations.filter((name) => !applied.has(name));

      for (const name of pending) {
        const sql = await readFile(resolve(migrationsPath, name), "utf8");
        await client.query("BEGIN");
        try {
          await client.query(sql);
          await client.query("INSERT INTO kernel.schema_migrations (name) VALUES ($1)", [name]);
          await client.query("COMMIT");
          process.stdout.write(`applied ${name}\n`);
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    } finally {
      try {
        if (lockAcquired) await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]);
      } finally {
        client.release();
      }
    }

    if (pending.length === 0) {
      process.stdout.write("database migrations already up to date\n");
    } else {
      process.stdout.write(`database migrations complete (${pending.length} applied)\n`);
    }
  } finally {
    await pool.end();
  }
}

const MIGRATION_LOCK_KEY = 4242001;

migrate().catch((error: unknown) => {
  process.stderr.write(`database migration failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});
