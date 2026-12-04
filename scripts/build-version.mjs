import { execFileSync } from "node:child_process";

export function resolveBuildCommit(cwd) {
  const configuredCommit = process.env.GIT_COMMIT?.slice(0, 7);
  if (configuredCommit) return configuredCommit;

  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {
      cwd,
      encoding: "utf8",
    }).trim();
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      (error.code === "ENOENT" || error.status === 128)
    ) {
      return "unknown";
    }
    throw error;
  }
}
