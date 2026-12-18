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

/**
 * When a cancel started: when it was first seen (logged), else the website decision time.
 * Never the row's later updated_at, which moves when someone reassigns or edits the note.
 */
function cancelStart(i: ToBuyItem, row: LogRow | undefined): Date | null {
  const t = row?.first_seen ?? (i.fromSheet ? null : i.st?.updatedAt);
  return t ? new Date(t) : null;
}

/** Ids of the stages whose time has come and that were not sent yet. */
export function dueStages(stages: { id: string; at: number }[], sent: string[], now: Date): string[] {
  return stages.filter((s) => now.getTime() >= s.at && !sent.includes(s.id)).map((s) => s.id);
}

/** When each cancel started: the website decision time, or when the sheet note was first seen. */
export async function cancelSince(items: ToBuyItem[]): Promise<Map<string, Date>> {
  const cancels = items.filter((i) => i.decision === "cancel");
  const log = await logRows(cancels.map((i) => orderKey(i.o)));
  const out = new Map<string, Date>();
  for (const i of cancels) {
    const key = orderKey(i.o);
    const since = cancelStart(i, log.get(`${key}|cancel`));
    if (since) out.set(key, since);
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
export async function sendDiscord(
  lines: string[],
  channel = process.env.DISCORD_CHANNEL_ID,
  mentions: ("users" | "everyone")[] = ["users"],
): Promise<void> {
  const token = process.env.DISCORD_BOT_TOKEN;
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
      body: JSON.stringify({ content, allowed_mentions: { parse: mentions } }),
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
  // Plain text so the order number can be found with Discord's search bar.
  const order = `Order ${i.o.orderId}${i.o.orderUrl ? ` [↗](<${i.o.orderUrl}>)` : ""}`;
  return `${id ? `<@${id}> ` : ""}**${name}** · ${i.o.item} · ${order}`;
}

/** Checks open items and posts due cancel and bid alerts. Each alert is sent once. */
export async function checkAlerts(now: Date = new Date()): Promise<number> {
  const { orders, source } = await getOrders(true);
  if (source !== "sheet") return 0; // never alert on sample data
  const items = await toBuyItems(orders);
  const who = mentions();

  // skip: stages to mark as done without sending (a bid that ended long before we saw it).
  type Due = {
    key: string;
    orderId: string;
    kind: string;
    start: Date;
    ready: string[];
    line: string | null;
    skip?: boolean;
  };
  const due: Due[] = [];
  const watched = items.filter((i) => i.decision === "cancel" || bidEndOf(i, now));
  const log = await logRows(watched.map((i) => orderKey(i.o)));

  for (const i of watched) {
    const key = orderKey(i.o);
    if (i.decision === "cancel") {
      const row = log.get(`${key}|cancel`);
      const start = cancelStart(i, row) ?? now;
      const ready = dueStages(
        CANCEL_STAGES.map((s) => ({ id: s.id, at: start.getTime() + s.after })),
        row?.sent ?? [],
        now,
      );
      const latest = ready.at(-1);
      const deadline = when.format(new Date(start.getTime() + 24 * HOUR));
      const line = !latest
        ? null
        : latest === "new"
          ? `🛑 **Ask to cancel** – cancel by ${deadline} (24h rule) · ${describe(i, who)}`
          : latest === "18h"
            ? `⏰ **Cancel: 6h left** (by ${deadline}) · ${describe(i, who)}`
            : `🚨 **Cancel overdue – 24h passed** · ${describe(i, who)}`;
      due.push({ key, orderId: i.o.orderId, kind: "cancel", start, ready, line });
    }
    const end = bidEndOf(i, now);
    if (end) {
      const kind = `bid ${end.toISOString()}`; // a new end time starts fresh
      const row = log.get(`${key}|${kind}`);
      const ready = dueStages(
        [
          { id: "1h", at: end.getTime() - HOUR },
          { id: "end", at: end.getTime() },
        ],
        row?.sent ?? [],
        now,
      );
      const latest = ready.at(-1);
      // Ended more than 6h ago when first seen: nothing useful to say.
      const stale = !row && now.getTime() > end.getTime() + 6 * HOUR;
      const line =
        !latest || stale
          ? null
          : latest === "1h"
            ? `🔨 **Bid ends in 1h** (${when.format(end)}) · ${describe(i, who)}`
            : `🔔 **Bid ended** (${when.format(end)}) – check if we won · ${describe(i, who)}`;
      const start = row?.first_seen ? new Date(row.first_seen) : now;
      due.push({ key, orderId: i.o.orderId, kind, start, ready, line, skip: stale });
    }
  }

  const sql = await db();
  // 1) Remember when each item was first seen before sending, so a Discord failure never delays the 24h clock.
  for (const d of due) {
    await sql`
      INSERT INTO alert_log (item_key, kind, first_seen, sent)
      VALUES (${d.key}, ${d.kind}, ${d.start}, ${d.skip ? d.ready : []})
      ON CONFLICT (item_key, kind) DO NOTHING`;
  }
  // 2) Forget cancels that are no longer cancels, so a later cancel of the same item alerts again.
  const cancelKeys = due.filter((d) => d.kind === "cancel").map((d) => d.key);
  await sql`DELETE FROM alert_log WHERE kind = 'cancel' AND NOT (item_key = ANY(${cancelKeys}))`;

  // 3) Send each alert to its order's thread (else the alerts channel); mark as sent only once Discord accepted it.
  const toSend = due.filter((d) => d.line);
  if (!discordConfigured() || toSend.length === 0) return 0;
  const threads = await orderThreads().catch((e) => {
    console.error("[alerts] thread lookup:", e instanceof Error ? e.message : e);
    return [];
  });
  const byChannel = new Map<string | undefined, Due[]>();
  for (const d of toSend) {
    const id = findThread(threads, d.orderId);
    byChannel.set(id, [...(byChannel.get(id) ?? []), d]);
  }
  let sent = 0;
  let failure: unknown;
  for (const [channel, list] of byChannel) {
    try {
      await sendDiscord(list.map((d) => d.line!), channel);
    } catch (e) {
      failure = e;
      continue;
    }
    for (const d of list) {
      await sql`
        UPDATE alert_log SET sent = ARRAY(SELECT DISTINCT unnest(sent || ${d.ready}::text[]))
        WHERE item_key = ${d.key} AND kind = ${d.kind}`;
    }
    sent += list.length;
  }
  if (failure) throw failure;
  return sent;
}

type Thread = { id: string; name: string };

async function discordGet<T>(path: string): Promise<T> {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
  });
  if (!res.ok) throw new Error(`Discord said ${res.status} for ${path}`);
  return res.json() as Promise<T>;
}

/** Open threads in the alerts channel's server, plus archived ones in DISCORD_THREAD_CHANNEL_IDS. */
export async function orderThreads(): Promise<Thread[]> {
  const { guild_id } = await discordGet<{ guild_id: string }>(`/channels/${process.env.DISCORD_CHANNEL_ID}`);
  const { threads } = await discordGet<{ threads: Thread[] }>(`/guilds/${guild_id}/threads/active`);
  // shortcut: only the 100 most recently archived threads per channel, page further if old orders are missed.
  for (const id of (process.env.DISCORD_THREAD_CHANNEL_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const archived = await discordGet<{ threads: Thread[] }>(`/channels/${id}/threads/archived/public?limit=100`);
    threads.push(...archived.threads);
  }
  return threads;
}

/** The thread whose name holds the order number. */
export function findThread(threads: Thread[], orderId: string): string | undefined {
  return threads.find((t) => t.name.includes(orderId))?.id;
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

/** Tells #general (DISCORD_GENERAL_CHANNEL_ID) that someone marked themselves absent, pinging @here. */
export async function announceAbsence(name: string, kind: string, note: string | null): Promise<void> {
  const channel = process.env.DISCORD_GENERAL_CHANNEL_ID;
  if (!process.env.DISCORD_BOT_TOKEN || !channel) return;
  const line = `@here 🙋 **${name}** marked absent today: ${kind}${note ? ` (${note})` : ""}`;
  await sendDiscord([line], channel, ["everyone"]).catch((e) => console.error("[absence] Discord:", e));
}
