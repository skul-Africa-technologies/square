#!/usr/bin/env node
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Client } = require("/home/code-flex/Desktop/square/backend/gateway/node_modules/pg");

const apply = process.argv.includes("--apply");
const rawUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
const url = rawUrl.replace(/[?&]sslmode=[^&]*/g, "");
if (!url) {
  console.error("Set DIRECT_URL or DATABASE_URL");
  process.exit(1);
}
const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

const { rows } = await client.query(`
  SELECT c.id, c.slug, c.member_count AS stored,
         (SELECT count(*)::int FROM communities.memberships m WHERE m.community_id = c.id) AS actual
  FROM communities.communities c
  WHERE c.deleted_at IS NULL
  ORDER BY c.id
`);

const bad = rows.filter((r) => r.stored !== r.actual);
console.log(`Clusters: ${rows.length}, inconsistent: ${bad.length}`);
for (const r of bad) {
  console.log(`${r.id} ${r.slug}: stored=${r.stored} actual=${r.actual}`);
}

if (!apply) {
  console.log("Dry run only. Re-run with --apply to update member_count.");
  await client.end();
  process.exit(0);
}

let updated = 0;
for (const r of bad) {
  await client.query(
    "UPDATE communities.communities SET member_count=$1 WHERE id=$2",
    [r.actual, r.id],
  );
  updated += 1;
}
console.log(`Updated ${updated} clusters.`);
await client.end();