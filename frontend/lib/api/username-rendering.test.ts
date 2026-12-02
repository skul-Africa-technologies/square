import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Username } from "../../components/ui/Username";
import { describe, expect, it } from "vitest";

async function tsxFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return tsxFiles(path);
    return entry.isFile() && path.endsWith(".tsx") ? [path] : [];
  }));
  return nested.flat();
}

describe("rank username rendering", () => {
  it("uses a single hash and the Nobis fallback for unknown ranks", () => {
    for (const username of ["victory-gray", "amaka-eze", "sam-okoro", "user_42"]) {
      const markup = renderToStaticMarkup(createElement(Username, { username: `##${username}`, rank: "unknown" }));
      expect(markup).toContain(`#${username}</span>`);
      expect(markup).toContain('data-rank="nobis"');
      expect(markup).toContain("font-rank");
      expect(markup).not.toContain("##");
    }
  });

  it("adds the Infinity gradient and only glows at 20px or larger", () => {
    const small = renderToStaticMarkup(createElement(Username, { username: "sam-okoro", rank: "infinity", size: 14 }));
    const large = renderToStaticMarkup(createElement(Username, { username: "sam-okoro", rank: "infinity", size: 24 }));
    expect(small).toContain("linear-gradient");
    expect(small).not.toContain("rank-glow");
    expect(large).toContain("rank-glow");
  });

  it("does not print raw member usernames directly in JSX", async () => {
    const frontend = process.cwd();
    const files = (await Promise.all([
      tsxFiles(join(frontend, "components")),
      tsxFiles(join(frontend, "features")),
    ])).flat();
    const rawUsernameText = />([^<]{0,80})\{\s*(?:[A-Za-z_$][\w$]*\??\.)+username\s*\}([^<]{0,80})</g;
    const violations: string[] = [];

    for (const file of files) {
      if (file.endsWith("/SettingsScreens.tsx")) continue;
      const source = await readFile(file, "utf8");
      for (const match of source.matchAll(rawUsernameText)) {
        violations.push(`${file}:${source.slice(0, match.index).split("\n").length}`);
      }
    }

    expect(violations).toEqual([]);
  });
});
