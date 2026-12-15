export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startMemoryLogger } = await import("./lib/server/memory-log");
  startMemoryLogger();
}
