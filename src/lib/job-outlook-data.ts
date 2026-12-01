import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

// job_outlook.json is 45 MB of Job Bank outlook records. Importing it —
// statically or even with import() — puts it in the routes' compile graph,
// so the first request that touches it pays to transform 45 MB of JSON
// (dev's on-demand route compile is seconds slower, production builds
// carry the file in a chunk just to filter it down to a few Nova Scotia
// records). Reading it from disk on first use keeps it out of the graph
// entirely. This app runs from the repo root (scripts/dev.cjs,
// scripts/start.cjs), so src/data is always next to process.cwd(); if the
// app is ever built standalone/serverless, the file must instead be listed
// in next.config.ts's outputFileTracingIncludes.
let recordsPromise: Promise<unknown[]> | undefined;

export function loadJobOutlookRecords(): Promise<unknown[]> {
  recordsPromise ??= readFile(
    path.join(process.cwd(), "src", "data", "job_outlook.json"),
    "utf8",
  ).then((raw) => JSON.parse(raw) as unknown[]);
  // A read failure is retried on the next request.
  recordsPromise.catch(() => {
    recordsPromise = undefined;
  });
  return recordsPromise;
}
