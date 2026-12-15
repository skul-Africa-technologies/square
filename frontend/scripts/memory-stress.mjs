// Stress test for the same-origin API proxy on a small machine.
//
// Usage:
//   node scripts/memory-stress.mjs [baseUrl] [count]
//
// It does:
// - reads memoryUsage() from this process before and after,
// - opens `count` concurrent GET requests through /api (default 50),
// - opens one long-lived stream request and aborts it after 1 second,
// - prints the memory delta and whether the upstream closed.
//
// Memory here is the script process, which is a proxy client. For the server
// process numbers, read the `memory startup` / `memory interval` lines that
// instrumentation.ts prints to the server stdout every 60 seconds.
import { memoryUsage } from "node:process";

const baseUrl = (process.argv[2] || "http://127.0.0.1:3000").replace(/\/$/, "");
const count = Number(process.argv[3] || 50);
const MB = 1024 * 1024;

function fmt(mb) {
  return `${Math.round(mb * 10) / 10} MB`;
}

function snapshot(label) {
  const usage = memoryUsage();
  const line = `${label}: rss=${fmt(usage.rss / MB)} heapUsed=${fmt(usage.heapUsed / MB)}`;
  console.log(line);
  return usage;
}

async function main() {
  console.log(`target=${baseUrl} count=${count}`);
  const before = snapshot("before");

  // Long-lived stream that the client aborts.
  const streamController = new AbortController();
  let streamClosed = false;
  const streamPromise = (async () => {
    try {
      const response = await fetch(`${baseUrl}/api/me/stream`, {
        signal: streamController.signal,
      });
      console.log(`stream status=${response.status}`);
      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }
      }
      streamClosed = true;
    } catch {
      streamClosed = true;
    }
  })();

  const requests = Array.from({ length: count }, async (_, index) => {
    const path = index % 2 === 0 ? "/api/meta/client" : "/api/healthz";
    try {
      const response = await fetch(`${baseUrl}${path}`, { cache: "no-store" });
      // Drain the body so the connection is released.
      await response.arrayBuffer();
      return response.status;
    } catch (error) {
      return `error:${error instanceof Error ? error.message : "unknown"}`;
    }
  });

  const results = await Promise.all(requests);
  const ok = results.filter((status) => status === 200 || status === 401 || status === 502 || status === 503).length;
  console.log(`completed=${results.length} okOrHandled=${ok} failed=${results.length - ok}`);

  // Abort the long-lived stream and confirm it ends.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  streamController.abort();
  await Promise.race([
    streamPromise,
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  console.log(`streamClosed=${streamClosed}`);

  const after = snapshot("after");
  const rssDeltaMb = (after.rss - before.rss) / MB;
  const heapDeltaMb = (after.heapUsed - before.heapUsed) / MB;
  console.log(`delta rss=${fmt(rssDeltaMb)} heapUsed=${fmt(heapDeltaMb)}`);
  const flat = Math.abs(rssDeltaMb) < 50 && Math.abs(heapDeltaMb) < 50;
  console.log(`memoryFlat=${flat}`);
  if (!flat || !streamClosed || results.length - ok > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
