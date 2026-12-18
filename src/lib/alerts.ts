import "server-only";
import { runInBackground } from "./background";
import { parseLocal, TIMEZONE } from "./config";
import { db } from "./db";
import { toBuyItems, type ToBuyItem } from "./needToSource";
import { getOrders, orderKey } from "./sheets";

const HOUR = 3_600_000;
const CANCEL_STAGES = [
  { id: "new", after: 0 },
  { id: "18h", after: 18 * HOUR },
  { id: "24h", after: 24 * HOUR },
];

/** "bid end 12/20 21:00" (app time zone) → the moment the auction ends. */
export function parseBidEnd(text: string, now: Date = new Date()): Date | null {
  const m = text.match(/\bbid\w*\b[^0-9]*(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/i);
  if (!m || +m[1] > 12 || +m[2] > 31 || +m[3] > 23 || +m[4] > 59) return null;
  const pad = (s: string) => s.padStart(2, "0");
  const at = (y: number) => parseLocal(`${y}-${pad(m[1])}-${pad(m[2])}T${pad(m[3])}:${m[4]}`);
  const year = Number(new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, year: "numeric" }).format(now));
  const end = at(year);
  // "1/2" written in late December means next year.
  return end && end.getTime() < now.getTime() - 180 * 24 * HOUR ? at(year + 1) : end;
}

export function bidEndOf(item: ToBuyItem, now: Date = new Date()): Date | null {
  return parseBidEnd(`${item.o.sheetNote} ${item.st?.note ?? ""}`, now);
}

type LogRow = { item_key: string; kind: string; first_seen: Date; sent: string[] };

async function logRows(keys: string[]): Promise<Map<string, LogRow>> {
  if (keys.length === 0) return new Map();
  const sql = await db();
  const rows = await sql<LogRow>`SELECT item_key, kind, first_seen, sent FROM alert_log WHERE item_key = ANY(${keys})`;
  return new Map(rows.map((r) => [`${r.item_key}|${r.kind}`, r]));
}

/** When each cancel started: the website decision time, or when the sheet note was first seen. */
export async function cancelSince(items: ToBuyItem[]): Promise<Map<string, Date>> {
  const cancels = items.filter((i) => i.decision === "cancel");
  const log = await logRows(cancels.map((i) => orderKey(i.o)));
  const out = new Map<string, Date>();
  for (const i of cancels) {
    const key = orderKey(i.o);
    const since = i.fromSheet ? log.get(`${key}|cancel`)?.first_seen : i.st?.updatedAt;
    if (since) out.set(key, new Date(since));
  }
  return out;
}

function mentions(): Map<string, string> {
  // DISCORD_MENTIONS="Ayu=123456789,Mima=987654321" (name in the sheet = Discord user id)
  const map = new Map<string, string>();
  for (const pair of (process.env.DISCORD_MENTIONS ?? "").split(",")) {
    const [name, id] = pair.split("=").map((s) => s.trim());
    if (name && /^\d+$/.test(id ?? "")) map.set(name.toLowerCase(), id);
  }
  return map;
}

export function discordConfigured(): boolean {
  return Boolean(process.env.DISCORD_BOT_TOKEN && process.env.DISCORD_CHANNEL_ID);
}

/** Posts lines to the Discord channel, split into messages under Discord's 2000-character limit. */
export async function sendDiscord(lines: string[]): Promise<void> {
  const token = process.env.DISCORD_BOT_TOKEN;
  const channel = process.env.DISCORD_CHANNEL_ID;
  if (!token || !channel) throw new Error("Discord is not set up (DISCORD_BOT_TOKEN, DISCORD_CHANNEL_ID).");
  const chunks: string[] = [];
  for (const line of lines) {
    const last = chunks.length - 1;
    if (last >= 0 && chunks[last].length + line.length + 1 <= 1900) chunks[last] += `\n${line}`;
    else chunks.push(line.slice(0, 1900));
  }
  for (const content of chunks) {
    const res = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(channel)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: ["users"] } }),
    });
    if (!res.ok) throw new Error(`Discord said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

const when = new Intl.DateTimeFormat("en-US", {
  timeZone: TIMEZONE,
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function describe(i: ToBuyItem, who: Map<string, string>): string {
  const name = i.assignee || "General";
  const id = who.get(name.toLowerCase());
  const order = i.o.orderUrl ? `[order ${i.o.orderId}](<${i.o.orderUrl}>)` : `order ${i.o.orderId}`;
  return `${id ? `<@${id}> ` : ""}**${name}** · ${i.o.item} · ${order}`;
}

/** Checks open items and posts due cancel and bid alerts. Each alert is sent once. */
export async function checkAlerts(now: Date = new Date()): Promise<number> {
  const { orders, source } = await getOrders(true);
  if (source !== "sheet") return 0; // never alert on sample data
  const items = await toBuyItems(orders);
  const who = mentions();
  const canSend = discordConfigured();

  type Due = { key: string; kind: string; firstSeen: Date; sent: string[]; line: string | null };
  const due: Due[] = [];
  const watched = items.filter((i) => i.decision === "cancel" || bidEndOf(i, now));
  const log = await logRows(watched.map((i) => orderKey(i.o)));

  for (const i of watched) {
    const key = orderKey(i.o);
    if (i.decision === "cancel") {
      const row = log.get(`${key}|cancel`);
      const since = i.fromSheet ? (row?.first_seen ?? now) : (i.st?.updatedAt ?? now);
      const sent = row?.sent ?? [];
      const ready = CANCEL_STAGES.filter((s) => now.getTime() - new Date(since).getTime() >= s.after && !sent.includes(s.id));
      const latest = ready.at(-1);
      const deadline = when.format(new Date(new Date(since).getTime() + 24 * HOUR));
      const text = !latest
        ? null
        : latest.id === "new"
          ? `🛑 **Ask to cancel** – cancel by ${deadline} (24h rule) · ${describe(i, who)}`
          : latest.id === "18h"
            ? `⏰ **Cancel: 6h left** (by ${deadline}) · ${describe(i, who)}`
            : `🚨 **Cancel overdue – 24h passed** · ${describe(i, who)}`;
      due.push({ key, kind: "cancel", firstSeen: new Date(since), sent: [...sent, ...ready.map((s) => s.id)], line: text });
    }
    const end = bidEndOf(i, now);
    if (end) {
      const kind = `bid ${end.toISOString()}`; // a new end time starts fresh
      const row = log.get(`${key}|${kind}`);
      const sent = row?.sent ?? [];
      const ready = [
        { id: "1h", at: end.getTime() - HOUR },
        { id: "end", at: end.getTime() },
      ].filter((s) => now.getTime() >= s.at && !sent.includes(s.id));
      const latest = ready.at(-1);
      // Ended more than 6h ago when first seen: nothing useful to say.
      const stale = !row && now.getTime() > end.getTime() + 6 * HOUR;
      const text =
        !latest || stale
          ? null
          : latest.id === "1h"
            ? `🔨 **Bid ends in 1h** (${when.format(end)}) · ${describe(i, who)}`
            : `🔔 **Bid ended** (${when.format(end)}) – check if we won · ${describe(i, who)}`;
      due.push({ key, kind, firstSeen: row?.first_seen ?? now, sent: [...sent, ...ready.map((s) => s.id)], line: text });
    }
  }

  const lines = due.map((d) => d.line).filter((l): l is string => Boolean(l));
  if (lines.length && canSend) await sendDiscord(lines);

  const sql = await db();
  for (const d of due) {
    // Without Discord, only remember when each item was first seen, so alerts still go out once it is set up.
    const sent = canSend ? d.sent : (log.get(`${d.key}|${d.kind}`)?.sent ?? []);
    await sql`
      INSERT INTO alert_log (item_key, kind, first_seen, sent)
      VALUES (${d.key}, ${d.kind}, ${d.firstSeen}, ${sent})
      ON CONFLICT (item_key, kind) DO UPDATE SET sent = EXCLUDED.sent`;
  }
  return canSend ? lines.length : 0;
}

declare global {
  var __alertTimer: ReturnType<typeof setInterval> | undefined;
}

/** Checks every 10 minutes while the server runs. */
export function startAlertTimer() {
  if (globalThis.__alertTimer) return;
  const run = () =>
    runInBackground(() => checkAlerts()).catch((e) => console.error("[alerts]", e instanceof Error ? e.message : e));
  setTimeout(run, 30_000);
  globalThis.__alertTimer = setInterval(run, 10 * 60_000);
}
