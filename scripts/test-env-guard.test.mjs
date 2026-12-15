import assert from "node:assert/strict";
import { test } from "node:test";
import { assertTestTarget } from "./test-env-guard.mjs";

test("guard refuses a production database URL", () => {
  assert.throws(
    () =>
      assertTestTarget({
        databaseUrl: "postgres://user:pass@aws-1-eu-west-1.pooler.supabase.com:5432/postgres",
        env: { SQUARE_TEST_ENV: "1", NODE_ENV: "test" },
      }),
    /Refusing to run/
  );
});

test("guard refuses when the test flag is missing", () => {
  assert.throws(
    () =>
      assertTestTarget({
        databaseUrl: "postgres://user:pass@127.0.0.1:55432/square",
        env: { NODE_ENV: "test" },
      }),
    /Refusing to run/
  );
});

test("guard refuses a production API URL", () => {
  assert.throws(
    () =>
      assertTestTarget({
        apiBaseUrl: "https://square-gateway.onrender.com",
        env: { SQUARE_TEST_ENV: "1", NODE_ENV: "test" },
      }),
    /Refusing to run/
  );
});

test("guard refuses a database name that looks like production", () => {
  assert.throws(
    () =>
      assertTestTarget({
        databaseUrl: "postgres://user:pass@127.0.0.1:5432/square_prod",
        env: { SQUARE_TEST_ENV: "1", NODE_ENV: "test" },
      }),
    /Refusing to run/
  );
});

test("guard allows a local test target", () => {
  assert.equal(
    assertTestTarget({
      databaseUrl: "postgres://user:pass@127.0.0.1:55432/square",
      apiBaseUrl: "http://127.0.0.1:4400",
      env: { SQUARE_TEST_ENV: "1", NODE_ENV: "test" },
    }),
    true
  );
});
