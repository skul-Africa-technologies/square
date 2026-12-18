// Dry-run by default. Run with --apply to delete candidate duplicate "@all" rows.
// Usage: npx tsx scripts/cleanup-duplicate-all-messages.ts [--apply]
import { Pool } from "pg";

const apply = process.argv.includes("--apply");

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const candidates = await pool.query<{ id: string; asset_id: string; created_at: string }>(
    `SELECT m.id, m.asset_id, m.created_at
     FROM chat.messages m
     WHERE m.kind='message' AND trim(m.body)='@all' AND m.deleted_at IS NULL
       AND EXISTS (
         SELECT 1 FROM chat.messages c
         WHERE c.asset_id=m.asset_id AND c.kind='card' AND c.mentions_all=true
           AND c.created_at BETWEEN m.created_at - interval '5 seconds' AND m.created_at + interval '5 seconds'
       )`,
  );
  console.log(`Found ${candidates.rows.length} candidate duplicate @all rows.`);
  for (const row of candidates.rows) console.log(row.id, row.asset_id, row.created_at);
  if (apply) {
    const ids = candidates.rows.map((r) => r.id);
    if (ids.length) {
      await pool.query(`UPDATE chat.messages SET deleted_at=now() WHERE id=ANY($1::text[])`, [ids]);
      console.log(`Deleted ${ids.length} rows.`);
    }
  } else {
    console.log("Dry run only. Re-run with --apply to delete.");
  }
  await pool.end();
}

main().catch((err) => { console.error(err); process.exit(1); });