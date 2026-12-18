import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { connection } from "next/server";

const background = new AsyncLocalStorage<boolean>();

/** Runs a job outside any request (timers), where next/server's connection() can't be called. */
export function runInBackground<T>(fn: () => Promise<T>): Promise<T> {
  return background.run(true, fn);
}

/** Inside a request: mark it dynamic so data is read per request, never at build time. */
export async function requestScope() {
  if (!background.getStore()) await connection();
}
