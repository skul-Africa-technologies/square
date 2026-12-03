import { describe, expect, it } from "vitest";
import { compareMigrations } from "../src/migration-status";

describe("database migration status", () => {
  it("reports all pending migrations when the deployed schema is behind", () => {
    expect(compareMigrations(["0001.sql", "0002.sql"], ["0001.sql"])).toEqual({
      pending: ["0002.sql"],
      unknown: [],
      current: false,
    });
  });

  it("accepts only a schema with exactly the expected migration set", () => {
    expect(compareMigrations(["0001.sql", "0002.sql"], ["0001.sql", "0002.sql"])).toEqual({
      pending: [],
      unknown: [],
      current: true,
    });
    expect(compareMigrations(["0001.sql"], ["0001.sql", "custom.sql"]).current).toBe(false);
  });
});
