// Guard for scripts and tests that write data.
// They must never write to production. They must run only when
// SQUARE_TEST_ENV=1 is set, and the target must not be production.
//
// Production signs we refuse:
// - a database host that is not localhost and not a test host
// - a database name that contains "prod"
// - an API base URL that is not localhost
// - NODE_ENV=production

const TEST_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "postgres",
  "gateway",
  "redis",
]);

export function assertTestTarget({ databaseUrl, apiBaseUrl, env = process.env } = {}) {
  const problems = [];

  if (env.SQUARE_TEST_ENV !== "1") {
    problems.push("SQUARE_TEST_ENV is not set to 1. Test and seed code will not run.");
  }
  if (env.NODE_ENV === "production") {
    problems.push("NODE_ENV is production.");
  }

  if (databaseUrl) {
    let parsed;
    try {
      parsed = new URL(databaseUrl);
    } catch {
      problems.push("The database URL cannot be read.");
      parsed = null;
    }
    if (parsed) {
      const host = parsed.hostname || "";
      const name = decodeURIComponent(parsed.pathname || "").replace(/^\//, "");
      if (!TEST_HOSTS.has(host) && !host.endsWith(".localhost")) {
        problems.push(`The database host "${host}" is not a local test host.`);
      }
      if (/prod/i.test(name)) {
        problems.push(`The database name "${name}" looks like production.`);
      }
    }
  }

  if (apiBaseUrl) {
    let parsed;
    try {
      parsed = new URL(apiBaseUrl);
    } catch {
      problems.push("The API base URL cannot be read.");
      parsed = null;
    }
    if (parsed) {
      const host = parsed.hostname || "";
      if (!TEST_HOSTS.has(host) && !host.endsWith(".localhost")) {
        problems.push(`The API host "${host}" is not a local test host.`);
      }
    }
  }

  if (problems.length > 0) {
    const text = [
      "Refusing to run. This code writes test data, and test data must never go to production.",
      ...problems.map((p) => `- ${p}`),
      "Set SQUARE_TEST_ENV=1 and use a local test database and a local API address.",
    ].join("\n");
    throw new Error(text);
  }
  return true;
}

export function testDatabaseUrl(env = process.env) {
  return env.DATABASE_URL || env.DIRECT_URL || "";
}

export function testApiBaseUrl(env = process.env) {
  return env.API_BASE_URL || env.PLAYWRIGHT_BASE_URL || env.PW_BASE || "";
}
