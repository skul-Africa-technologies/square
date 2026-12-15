// Lightweight runtime memory log for the frontend server.
// Writes one line to stdout on startup and then every 60 seconds.
// Disable it with SQUARE_MEMORY_LOG=0. Contains no secrets or user data.
// Uses the global `process` so webpack does not need a node: plugin.

const KEY = "__squareMemoryLoggerStarted";
const GLOBAL_REF = globalThis as typeof globalThis & Record<string, unknown>;

function formatLine(label: string): string {
  const usage = process.memoryUsage();
  const rssMb = Math.round((usage.rss / 1024 / 1024) * 10) / 10;
  const heapMb = Math.round((usage.heapUsed / 1024 / 1024) * 10) / 10;
  return `memory ${label} rssMb=${rssMb} heapUsedMb=${heapMb}`;
}

export function startMemoryLogger(): void {
  if (process.env.SQUARE_MEMORY_LOG === "0") return;
  if (GLOBAL_REF[KEY]) return;
  GLOBAL_REF[KEY] = true;

  process.stdout.write(`${formatLine("startup")}\n`);
  const timer = setInterval(() => {
    try {
      process.stdout.write(`${formatLine("interval")}\n`);
    } catch {
      // A logging error must never stop the server.
    }
  }, 60_000);
  // Do not keep the process alive only for this timer.
  timer.unref?.();
}
