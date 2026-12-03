import { config as loadDotEnv } from "dotenv";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import { parseBackendConfig } from "@square/kernel";
import { compareMigrations } from "./migration-status";

const DEFAULT_TIMEOUT_MS = 5_000;

export function parseTimeoutArgs(args: readonly string[]): number {
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    let value: string | undefined;
    if (arg === "--") {
      continue;
    } else if (arg === "--timeout") {
      value = args[index + 1];
      index += 1;
    } else if (arg.startsWith("--timeout=")) {
      value = arg.slice("--timeout=".length);
    } else if (arg === "--help" || arg === "-h") {
      process.stdout.write("Usage: pnpm db:status [--timeout <milliseconds>]\n");
      process.exit(0);
    } else {
      throw new Error(`Unknown option "${arg}". Use --timeout <milliseconds>.`);
    }

    const parsed = Number(value);
    if (!value || !Number.isSafeInteger(parsed) || parsed < 1 || parsed > 120_000) {
      throw new Error("--timeout must be an integer between 1 and 120000 milliseconds.");
    }
    timeoutMs = parsed;
  }
  return timeoutMs;
}

export function explainConnectionError(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error
    ? String(error.code)
    : "unknown";
  const message = error instanceof Error ? error.message : "";
  const lowerMessage = message.toLowerCase();
  if (/ssl|certificate|tls/.test(lowerMessage) || code.startsWith("CERT_") || code.startsWith("ERR_TLS")) {
    return `SSL/TLS connection failed (${code}); verify the provider's SSL settings and use sslmode=require.`;
  }
  if (code === "28P01" || code === "28000") {
    return `database authentication failed (${code}); verify the database username and password.`;
  }
  if (code === "3D000") {
    return `database does not exist (${code}); verify the database name in the connection URL.`;
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return `database hostname could not be resolved (${code}); verify the host and DNS/network access.`;
  }
  if (code === "ECONNREFUSED") {
    return `database connection was refused (${code}); verify the host, port, and provider availability.`;
  }
  if (code === "ETIMEDOUT" || code === "57014" || lowerMessage.includes("timeout") || lowerMessage.includes("timed out")) {
    return `database connection/query timed out (${code}); increase --timeout or check network/provider availability.`;
  }
  return `database connection failed (${code}); verify DATABASE_URL, credentials, SSL settings, and network access.`;
}

async function inspectDatabase(
  label: string,
  connectionString: string,
  expectedMigrations: string[],
  timeoutMs: number,
): Promise<boolean> {
  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: timeoutMs,
    query_timeout: timeoutMs,
    application_name: "square-database-status",
  });

  try {
    const schemaResult = await pool.query<{ current_schema: string | null }>(
      "SELECT current_schema() AS current_schema",
    );
    const tableResult = await pool.query<{ schema_name: string; table_name: string }>(
      `SELECT table_schema AS schema_name, table_name
       FROM information_schema.tables
       WHERE table_type = 'BASE TABLE'
         AND table_schema NOT IN ('pg_catalog', 'information_schema', 'auth', 'storage', 'vault')
       ORDER BY table_schema, table_name`,
    );
    const migrationResult = await pool.query<{ name: string }>(
      "SELECT name FROM kernel.schema_migrations ORDER BY name",
    );
    const appliedMigrations = migrationResult.rows.map((row) => row.name);
    const migrationStatus = compareMigrations(expectedMigrations, appliedMigrations);
    const tablesBySchema = new Map<string, string[]>();
    for (const row of tableResult.rows) {
      const tables = tablesBySchema.get(row.schema_name) ?? [];
      tables.push(row.table_name);
      tablesBySchema.set(row.schema_name, tables);
    }

    const currentSchema = schemaResult.rows[0]?.current_schema ?? "none";
    process.stdout.write(`${label}: connected; current schema: ${currentSchema}\n`);
    process.stdout.write(
      `  migrations applied: ${appliedMigrations.length}/${expectedMigrations.length}\n`,
    );
    if (migrationStatus.pending.length > 0) {
      process.stderr.write(`  schema is behind; pending: ${migrationStatus.pending.join(", ")}\n`);
    }
    if (migrationStatus.unknown.length > 0) {
      process.stderr.write(`  unknown applied migrations: ${migrationStatus.unknown.join(", ")}\n`);
    }
    if (!tablesBySchema.has(currentSchema)) {
      process.stdout.write(`  ${currentSchema}: 0 application tables; application tables are in the schemas below\n`);
    }
    if (tablesBySchema.size === 0) {
      process.stdout.write("  no application tables are visible to this database role\n");
      return false;
    }
    for (const [schema, tables] of tablesBySchema) {
      process.stdout.write(`  ${schema} (${tables.length}): ${tables.join(", ")}\n`);
    }
    if (!migrationStatus.current) return false;

    const institutionDirectoryResult = await pool.query<{ institutions: number; searchable: number }>(
      `SELECT count(*)::int AS institutions,
              count(*) FILTER (
                WHERE EXISTS (
                  SELECT 1 FROM users.school_aliases alias
                  WHERE alias.school_id = school.id
                )
              )::int AS searchable
       FROM users.schools school`,
    );
    process.stdout.write(
      `  institution directory: ${institutionDirectoryResult.rows[0]?.institutions ?? 0} institutions; ${institutionDirectoryResult.rows[0]?.searchable ?? 0} with search aliases\n`,
    );
    return true;
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  loadDotEnv({ path: resolve(__dirname, "../../.env"), quiet: true });
  const timeoutMs = parseTimeoutArgs(process.argv.slice(2));
  const config = parseBackendConfig(process.env);
  const migrationDirectory = resolve(__dirname, "../../db/migrations");
  const expectedMigrations = (await readdir(migrationDirectory))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const targets: Array<[string, string]> = [["DATABASE_URL", config.DATABASE_URL]];
  if (config.DIRECT_URL) targets.push(["DIRECT_URL", config.DIRECT_URL]);

  let failed = false;
  for (const [label, url] of targets) {
    try {
      if (!(await inspectDatabase(label, url, expectedMigrations, timeoutMs))) failed = true;
    } catch (error) {
      failed = true;
      process.stderr.write(`${label}: ${explainConnectionError(error)}\n`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `database status failed: ${error instanceof Error ? error.message : "unknown error"}\n`,
    );
    process.exitCode = 1;
  });
}
