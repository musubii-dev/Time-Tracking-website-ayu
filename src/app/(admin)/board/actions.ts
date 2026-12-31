"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { sendDiscord } from "@/lib/alerts";
import { redirect } from "next/navigation";
import { clearJpCache } from "@/lib/jpPicks";
import { reportToLedger } from "@/lib/ledger";
import { MAX_RUN, runJpChecks } from "@/lib/jpRun";
import { clearOrdersCache, getOrders, orderKey, writePurchase } from "@/lib/sheets";
import { ACTOR_COOKIE, DECISIONS, setAssignee, setDecision, type Decision } from "@/lib/sourcing";

/** Staff act as themselves; the shared admin login uses the name picked on the page. */
async function actor(): Promise<string> {
  const user = await requireUser();
  if (!user.admin) return user.name;
  const store = await cookies();
  return store.get(ACTOR_COOKIE)?.value || "Admin";
}

function validKey(key: string) {
  return key.length > 0 && key.length <= 200 && key.includes("|");
}

export async function decide(form: FormData) {
  await requireUser();
  const key = String(form.get("key") ?? "");
  const raw = String(form.get("decision") ?? "");
  const decision = (DECISIONS as string[]).includes(raw) ? (raw as Decision) : null;
  const note = String(form.get("note") ?? "").trim().slice(0, 500) || null;
  if (!validKey(key)) return;
  await setDecision(key, decision, note, await actor());
  revalidatePath("/board");
}

export async function assign(form: FormData) {
  await requireUser();
  const key = String(form.get("key") ?? "");
  const value = String(form.get("assignee") ?? "");
  if (!validKey(key)) return;
  // "__sheet" = follow the sheet's In Charge of; "" = General (nobody); otherwise a name.
  const assignee = value === "__sheet" ? null : value.slice(0, 80);
  await setAssignee(key, assignee, await actor());
  revalidatePath("/board");
}

export async function setActor(form: FormData) {
  await requireUser();
  const name = String(form.get("actor") ?? "").trim().slice(0, 80);
  const store = await cookies();
  if (name) {
    store.set(ACTOR_COOKIE, name, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  } else {
    store.delete(ACTOR_COOKIE);
  }
  revalidatePath("/board");
}

export async function testDiscord() {
  await requireAdmin();
  let ok = true;
  try {
    await sendDiscord(["✅ Test from the purchase dashboard – alerts will appear in this channel."]);
  } catch (e) {
    console.error("[discord test]", e instanceof Error ? e.message : e);
    ok = false;
  }
  redirect(`/board?sent=${ok ? 1 : 0}`);
}

/** Runs the JP sourcing check for the chosen Need to source items and writes the picks to the JP sheet. */
export async function runJp(_prev: string, form: FormData): Promise<string> {
  await requireUser();
  let keys: string[] = [];
  try {
    keys = (JSON.parse(String(form.get("keys") ?? "[]")) as unknown[]).filter((k): k is string => typeof k === "string" && validKey(k));
  } catch {
    return "Nothing to check.";
  }
  if (!keys.length) return "Nothing to check.";
  const { orders } = await getOrders();
  const want = new Set(keys.slice(0, MAX_RUN));
  const chosen = orders.filter((o) => want.has(orderKey(o)));
  try {
    const r = await runJpChecks(chosen);
    revalidatePath("/board");
    const count = (v: string) => r.results.filter((x) => x.verdict === v).length;
    return [
      `Checked ${r.results.length}: ${count("BUY")} buy, ${count("CHECK")} check, ${count("LOW PROFIT")} low profit, ${count("NO MATCH")} no match.`,
      r.skipped ? `${r.skipped} already running.` : "",
      r.failed.length ? `Failed: ${r.failed.join(", ")}.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  } catch (e) {
    console.error("[jp run]", e instanceof Error ? e.message : e);
    return "The check failed. Try again in a minute.";
  }
}

/** Re-reads the Sold Log and the JP sheet, for results someone else ran. */
export async function refreshJp(): Promise<string> {
  await requireUser();
  clearJpCache();
  clearOrdersCache();
  revalidatePath("/board");
  return `Refreshed ${new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" })} JST.`;
}

export type PurchaseResult = { ok: boolean; message: string } | null;

/** Saves the URL the item was bought from and its id into the Sold Log (Purchase URL and SKU). */
export async function savePurchase(_prev: PurchaseResult, form: FormData): Promise<PurchaseResult> {
  await requireUser();
  const key = String(form.get("key") ?? "");
  const url = String(form.get("url") ?? "").trim();
  const sku = String(form.get("sku") ?? "").trim();
  const costRaw = String(form.get("cost") ?? "").replace(/[¥,\s]/g, "");
  const cost = costRaw === "" ? null : Number(costRaw);
  if (cost !== null && (!Number.isFinite(cost) || cost < 0 || cost > 10_000_000)) return { ok: false, message: "Product Cost must be a number of yen." };
  if (!validKey(key)) return { ok: false, message: "Unknown order." };
  if (url && (!/^https?:\/\/\S+$/i.test(url) || url.length > 1000)) return { ok: false, message: "The URL must start with https://" };
  if (sku.length > 100 || /^[=+@-]/.test(sku)) return { ok: false, message: "That ID isn't valid." };
  const { orders } = await getOrders(true);
  const order = orders.find((o) => orderKey(o) === key);
  if (!order) return { ok: false, message: "Order not found in the Sold Log." };
  let soldLog: Awaited<ReturnType<typeof writePurchase>>;
  try {
    soldLog = await writePurchase(order, url, sku, cost === null ? null : Math.round(cost));
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status;
    return { ok: false, message: status === 403 ? "The site can't edit the Sold Log yet (share it with the site as Editor)." : e instanceof Error ? e.message : "Saving failed." };
  }
  clearOrdersCache();
  revalidatePath("/board");
  if (!url) return { ok: true, message: "Saved to the Sold Log." };
  try {
    const r = await reportToLedger(soldLog, await actor());
    return { ok: true, message: `Saved, Sourced ticked, ${r.added ? "added to" : "updated in"} the ledger (row ${r.row}).` };
  } catch (e) {
    return { ok: false, message: `Saved to the Sold Log, but the ledger failed: ${e instanceof Error ? e.message : "error"}` };
  }
}
