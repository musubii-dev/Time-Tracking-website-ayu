export async function register() {
  // Background alert checks run only in the Node server, never during `next build`.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.DATABASE_URL) return;
  const { startAlertTimer } = await import("./lib/alerts");
  startAlertTimer();
}
