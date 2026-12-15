import { generateKeyPairSync } from "node:crypto";
import { spawnSync } from "node:child_process";
import { assertTestTarget } from "./test-env-guard.mjs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const composeArgs = [
  "compose",
  "--env-file", "/dev/null",
  "--project-name", "square-parity",
  "--file", "infra/docker/docker-compose.yml",
];
const seedSql = `
BEGIN;
INSERT INTO identity.accounts (id, email)
VALUES ('parity-login', 'amaka@example.com')
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
INSERT INTO users.profiles (
  id, username, display_name, school_id, school_name, education_status, verified_student, date_of_birth
)
VALUES ('parity-login', 'amaka-eze', 'Amaka Eze', 'fut-minna', 'FUT Minna', 'student', false, '2000-01-01')
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  display_name = EXCLUDED.display_name,
  school_id = EXCLUDED.school_id,
  school_name = EXCLUDED.school_name,
  education_status = EXCLUDED.education_status,
  verified_student = EXCLUDED.verified_student,
  date_of_birth = EXCLUDED.date_of_birth,
  deleted_at = NULL;
INSERT INTO identity.accounts (id, email)
VALUES ('parity-tunde', 'tunde@example.com')
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
INSERT INTO users.profiles (
  id, username, display_name, school_id, school_name, education_status, verified_student, date_of_birth
)
VALUES ('parity-tunde', 'tunde-ade', 'Tunde Ade', 'fut-minna', 'FUT Minna', 'student', false, '1999-03-15')
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  display_name = EXCLUDED.display_name,
  school_id = EXCLUDED.school_id,
  school_name = EXCLUDED.school_name,
  education_status = EXCLUDED.education_status,
  verified_student = EXCLUDED.verified_student,
  date_of_birth = EXCLUDED.date_of_birth,
  deleted_at = NULL;
INSERT INTO identity.accounts (id, email)
VALUES ('parity-kemi', 'kemi@example.com')
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
INSERT INTO users.profiles (
  id, username, display_name, school_id, school_name, education_status, verified_student, date_of_birth
)
VALUES ('parity-kemi', 'kemi-obi', 'Kemi Obi', 'unilag', 'University of Lagos', 'student', false, '2001-07-22')
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  display_name = EXCLUDED.display_name,
  school_id = EXCLUDED.school_id,
  school_name = EXCLUDED.school_name,
  education_status = EXCLUDED.education_status,
  verified_student = EXCLUDED.verified_student,
  date_of_birth = EXCLUDED.date_of_birth,
  deleted_at = NULL;
INSERT INTO identity.accounts (id, email)
VALUES ('parity-settings', 'settings@example.com')
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
INSERT INTO users.profiles (
  id, username, display_name, school_id, school_name, education_status, verified_student, date_of_birth
)
VALUES ('parity-settings', 'settings-member', 'Settings Member', 'fut-minna', 'FUT Minna', 'student', false, '2000-01-01')
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  display_name = EXCLUDED.display_name,
  school_id = EXCLUDED.school_id,
  school_name = EXCLUDED.school_name,
  education_status = EXCLUDED.education_status,
  verified_student = EXCLUDED.verified_student,
  date_of_birth = EXCLUDED.date_of_birth,
  deleted_at = NULL;
INSERT INTO identity.accounts (id, email)
VALUES ('parity-community-owner', 'community@example.com')
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
INSERT INTO users.profiles (
  id, username, display_name, school_id, school_name, education_status, verified_student, date_of_birth
)
VALUES ('parity-community-owner', 'community-owner', 'Community Owner', 'fut-minna', 'FUT Minna', 'student', false, '2000-01-01')
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  display_name = EXCLUDED.display_name,
  school_id = EXCLUDED.school_id,
  school_name = EXCLUDED.school_name,
  education_status = EXCLUDED.education_status,
  verified_student = EXCLUDED.verified_student,
  date_of_birth = EXCLUDED.date_of_birth,
  deleted_at = NULL;
INSERT INTO communities.communities (id, slug, name, blurb, category, school_name, avatar)
VALUES ('parity-community', 'parity-community', 'Parity Community', 'Parity fixture', 'Web2', 'FUT Minna', 'PC')
ON CONFLICT (id) DO UPDATE SET deleted_at = NULL;
INSERT INTO communities.memberships (community_id, user_id, role)
VALUES ('parity-community', 'parity-login', 'owner'), ('parity-community', 'parity-tunde', 'member')
ON CONFLICT (community_id, user_id) DO UPDATE SET role = EXCLUDED.role;
INSERT INTO assets.assets (id, community_id, catalog_key, name, slug, kind, category, is_default)
VALUES ('parity-asset', 'parity-community', 'general', 'General', 'general', 'chat', 'Community', true)
ON CONFLICT (id) DO UPDATE SET deleted_at = NULL;
INSERT INTO chat.messages (id, asset_id, author_id, body, content, seq)
SELECT 'parity-chat-' || sequence, 'parity-asset', 'parity-tunde', 'Unread parity message', 'Unread parity message', sequence
FROM generate_series(1, 18) AS sequence
ON CONFLICT (id) DO NOTHING;
INSERT INTO chat.read_cursors (asset_id, user_id, seq)
VALUES ('parity-asset', 'parity-login', 0)
ON CONFLICT (asset_id, user_id) DO UPDATE SET seq = 0;
INSERT INTO chat.mentions (id, message_id, user_id, asset_id)
SELECT 'parity-chat-mention-' || sequence, 'parity-chat-' || sequence, 'parity-login', 'parity-asset'
FROM generate_series(16, 18) AS sequence
ON CONFLICT (message_id, user_id) DO NOTHING;
INSERT INTO dm.conversations (id, pair_key)
VALUES ('parity-dm', 'parity-login:parity-tunde')
ON CONFLICT (id) DO NOTHING;
INSERT INTO dm.participants (conversation_id, user_id)
VALUES ('parity-dm', 'parity-login'), ('parity-dm', 'parity-tunde')
ON CONFLICT (conversation_id, user_id) DO NOTHING;
INSERT INTO dm.messages (id, conversation_id, sender_id, content, author_id, body, seq)
SELECT 'parity-dm-message-' || sequence, 'parity-dm', 'parity-tunde', 'Unread parity DM',
       'parity-tunde', 'Unread parity DM', sequence
FROM generate_series(1, 5) AS sequence
ON CONFLICT (id) DO NOTHING;
UPDATE dm.conversations
SET last_message_id = 'parity-dm-message-5'
WHERE id = 'parity-dm';
INSERT INTO dm.read_cursors (conversation_id, user_id, seq)
VALUES ('parity-dm', 'parity-login', 0)
ON CONFLICT (conversation_id, user_id) DO UPDATE SET seq = 0;
INSERT INTO dm.mentions (id, message_id, user_id, conversation_id)
SELECT 'parity-dm-mention-' || sequence, 'parity-dm-message-' || sequence, 'parity-login', 'parity-dm'
FROM generate_series(3, 5) AS sequence
ON CONFLICT (message_id, user_id) DO NOTHING;
INSERT INTO identity.accounts (id, email)
VALUES ('schema-smoke-user', 'schema-smoke@example.com')
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
INSERT INTO users.profiles (id, username)
VALUES ('schema-smoke-user', 'schema-smoke-empty')
ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, deleted_at = NULL;
INSERT INTO communities.communities (id, slug, name, blurb, category, is_public)
VALUES ('schema-smoke-community', 'schema-smoke-community', 'Schema Smoke', 'Schema smoke fixture', 'Web2', true)
ON CONFLICT (id) DO UPDATE SET deleted_at = NULL;
INSERT INTO communities.memberships (community_id, user_id, role)
VALUES ('schema-smoke-community', 'schema-smoke-user', 'owner')
ON CONFLICT (community_id, user_id) DO UPDATE SET role = EXCLUDED.role;
INSERT INTO assets.assets (id, community_id, catalog_key, name, slug, kind, category, is_default)
VALUES ('schema-smoke-asset', 'schema-smoke-community', 'general', 'General', 'general', 'chat', 'Community', true)
ON CONFLICT (id) DO UPDATE SET deleted_at = NULL;
COMMIT;`;

function compose(args, environment = process.env) {
  const result = spawnSync("docker", [...composeArgs, ...args], {
    cwd: root,
    env: environment,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function testEnvironment() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    ...process.env,
    NODE_ENV: "test",
    GATEWAY_HOST_PORT: "4400",
    POSTGRES_HOST_PORT: "55432",
    REDIS_HOST_PORT: "56379",
    AUTH_TEST_MODE: "true",
    AUTH_DEV_BYPASS: "true",
    AUTH_CODE_PEPPER: "parity-only-auth-code-pepper-32",
    JWT_PUBLIC_KEY: publicKey.export({ type: "spki", format: "pem" }).toString(),
    JWT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

async function waitForReadiness() {
  const deadline = Date.now() + 120_000;
  let lastResponse = "Gateway did not accept a connection";
  while (Date.now() < deadline) {
    try {
      const response = await fetch("http://127.0.0.1:4400/readyz");
      if (response.ok) return;
      lastResponse = `${response.status} ${response.statusText}: ${(await response.text()).slice(0, 1000)}`;
    } catch {
      lastResponse = "Gateway did not accept a connection";
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 1_000));
  }
  process.stderr.write(`Last readiness response: ${lastResponse}\nParity container logs:\n`);
  compose(["logs", "--no-color", "--tail=80", "gateway", "postgres", "redis"]);
  throw new Error("Gateway did not become ready at http://127.0.0.1:4400/readyz within 120 seconds");
}

async function smokeListEndpoints() {
  const paths = [
    "/v1/me",
    "/v1/me/settings",
    "/v1/me/blocks",
    "/v1/me/sessions",
    "/v1/me/unread",
    "/v1/dm/conversations",
    "/v1/me/communities",
    "/v1/explore/communities",
    "/v1/asset-catalog",
    "/v1/communities/schema-smoke-community",
    "/v1/communities/schema-smoke-community/members",
    "/v1/communities/schema-smoke-community/assets",
    "/v1/communities/schema-smoke-community/join-requests",
    "/v1/communities/schema-smoke-community/invites",
    "/v1/communities/schema-smoke-community/reports",
    "/v1/communities/schema-smoke-community/timeouts",
    "/v1/communities/schema-smoke-community/bans",
    "/v1/communities/schema-smoke-community/audit-log",
    "/v1/assets/schema-smoke-asset/messages",
    "/v1/assets/schema-smoke-asset/mentions",
    "/v1/assets/schema-smoke-asset/mentionable",
    "/v1/assets/schema-smoke-asset/posts",
    "/v1/assets/schema-smoke-asset/events",
    "/v1/assets/schema-smoke-asset/entries",
    "/v1/assets/schema-smoke-asset/items",
    "/v1/assets/schema-smoke-asset/projects",
    "/v1/assets/schema-smoke-asset/campaigns",
    "/v1/search?q=schema-smoke",
    "/v1/search/suggested",
    "/v1/discover",
    "/v1/schools?q=FUT",
    "/v1/presence?ids=schema-smoke-user",
  ];
  const cookie = "__Host-sq_access=dev_schema-smoke-user";
  const failures = [];
  for (const path of paths) {
    const response = await fetch(`http://127.0.0.1:4400${path}`, {
      headers: { Cookie: cookie },
    });
    if (!response.ok) {
      failures.push(`${response.status} ${path}: ${(await response.text()).slice(0, 300)}`);
    }
  }
  if (failures.length > 0) {
    throw new Error(`Fresh-user schema list smoke failed:\n${failures.join("\n")}`);
  }
  process.stdout.write(`Fresh-user schema list smoke passed (${paths.length} endpoints)\n`);
}

async function startBackend(reset) {
  // This script seeds a local docker database and calls a local gateway only.
  // Refuse to run if the surrounding environment points at production.
  assertTestTarget({
    databaseUrl: "postgres://square:square@127.0.0.1:55432/square",
    apiBaseUrl: "http://127.0.0.1:4400",
    env: process.env,
  });
  if (reset) compose(["down", "--volumes"]);
  compose(["up", "--detach", "--build"], testEnvironment());
  await waitForReadiness();
  compose([
    "exec", "--no-TTY", "postgres", "psql",
    "-v", "ON_ERROR_STOP=1",
    "-U", "square",
    "-d", "square",
    "-c", seedSql,
  ]);
  await smokeListEndpoints();
}

const operation = process.argv[2];
if (operation === "up") {
  await startBackend(false);
} else if (operation === "reset") {
  await startBackend(true);
} else if (operation === "down") {
  compose(["down"]);
} else {
  throw new Error("Usage: node scripts/parity-backend.mjs <up|reset|down>");
}
