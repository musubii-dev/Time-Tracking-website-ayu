import Link from "next/link";
import SheetNotice from "@/components/SheetNotice";
import { bidEndOf, cancelSince, discordConfigured } from "@/lib/alerts";
import { dateKey, formatDate, formatMoney, TIMEZONE } from "@/lib/config";
import { daysLeft, toBuyItems } from "@/lib/needToSource";
import { getOrders, orderKey, UNASSIGNED, type Order } from "@/lib/sheets";
import { testDiscord } from "./actions";

const SHIP_STATUSES: Record<string, string> = { "Label only": "Make label", Purchased: "On the way", Stocked: "In stock", Labeled: "Labeled" };
const LIMIT = 40;

type Card = {
  key: string;
  o: Order;
  who: string;
  badge?: { label: string; tone: string };
  note?: string;
};

const when = new Intl.DateTimeFormat("en-US", {
  timeZone: TIMEZONE,
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function daysUntil(key: string | null, today: string): number | null {
  return key ? Math.round((Date.parse(key) - Date.parse(today)) / 86400000) : null;
}

function dueBadge(left: number | null, by: string | null, verb: string): { label: string; tone: string } | undefined {
  if (left === null || !by) return undefined;
  if (left < 0) return { label: `Overdue ${-left}d`, tone: "bad" };
  if (left === 0) return { label: `${verb} today`, tone: "bad" };
  if (left <= 2) return { label: `${left}d left`, tone: "warn" };
  return { label: `By ${formatDate(by)}`, tone: "lav" };
}

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ who?: string; sent?: string }> }) {
  const sp = await searchParams;
  const today = dateKey();
  const now = new Date();
  const { orders, source, error } = await getOrders();
  const items = await toBuyItems(orders);
  const since = await cancelSince(items);

  const toSource: Card[] = [];
  const waiting: Card[] = [];
  const cancel: Card[] = [];
  for (const i of items) {
    const key = orderKey(i.o);
    const who = i.assignee || UNASSIGNED;
    const note = [i.o.sheetNote, i.st?.note].filter(Boolean).join(" · ");
    if (i.decision === "cancel") {
      const start = since.get(key);
      const hoursLeft = start ? 24 - (now.getTime() - start.getTime()) / 3_600_000 : null;
      cancel.push({
        key,
        o: i.o,
        who,
        note,
        badge:
          hoursLeft === null
            ? { label: "Cancel within 24h", tone: "bad" }
            : hoursLeft <= 0
              ? { label: "Over 24h!", tone: "bad" }
              : { label: `${Math.ceil(hoursLeft)}h left`, tone: hoursLeft <= 6 ? "bad" : "warn" },
      });
    } else if (i.decision === "waiting") {
      waiting.push({ key, o: i.o, who, note, badge: dueBadge(daysLeft(i, today), i.o.sourceBy, "Buy") });
    } else {
      const end = bidEndOf(i, now);
      const badge =
        i.decision === "bid"
          ? { label: end ? `Bid ends ${when.format(end)}` : "Bidding", tone: "info" }
          : (dueBadge(daysLeft(i, today), i.o.sourceBy, "Buy") ?? { label: "To decide", tone: "lav" });
      toSource.push({ key, o: i.o, who, note, badge });
    }
  }
  const toShip: Card[] = orders
    .filter((o) => o.status in SHIP_STATUSES)
    .map((o) => ({
      key: orderKey(o),
      o,
      who: o.owner || UNASSIGNED,
      badge: dueBadge(daysUntil(o.shipBy, today), o.shipBy, "Ship") ?? { label: SHIP_STATUSES[o.status], tone: "info" },
      note: SHIP_STATUSES[o.status],
    }));

  const all = [...toSource, ...waiting, ...cancel, ...toShip];
  const people = [...new Set(all.map((c) => c.who))].sort(
    (a, b) => Number(a === UNASSIGNED) - Number(b === UNASSIGNED) || a.localeCompare(b),
  );
  const who = sp.who && people.includes(sp.who) ? sp.who : "";
  const mine = (list: Card[]) => (who ? list.filter((c) => c.who === who) : list);
  const byDate = (pick: (c: Card) => string | null) => (a: Card, b: Card) =>
    (pick(a) ?? "9999").localeCompare(pick(b) ?? "9999");

  const columns = [
    {
      id: "cancel",
      title: "Cancel",
      hint: "Cancel on eBay within 24h",
      tone: "bad",
      cards: mine(cancel).sort(byDate((c) => c.o.soldDate)),
      more: `/to-source?view=cancel${who ? `&who=${encodeURIComponent(who)}` : ""}`,
    },
    {
      id: "waiting",
      title: "Waiting for buyer",
      hint: "Asked the buyer, no reply yet",
      tone: "warn",
      cards: mine(waiting).sort(byDate((c) => c.o.sourceBy)),
      more: `/to-source?view=waiting${who ? `&who=${encodeURIComponent(who)}` : ""}`,
    },
    {
      id: "source",
      title: "Need to source",
      hint: "Sold, not bought yet",
      tone: "lav",
      cards: mine(toSource).sort(byDate((c) => c.o.sourceBy)),
      more: `/to-source?view=all${who ? `&who=${encodeURIComponent(who)}` : ""}`,
    },
    {
      id: "ship",
      title: "Need to ship",
      hint: "Bought, not shipped yet",
      tone: "info",
      cards: mine(toShip).sort(byDate((c) => c.o.shipBy)),
      more: `/purchases?${new URLSearchParams(who ? { owner: who } : {})}`,
    },
  ];

  const href = (w: string) => (w ? `/board?who=${encodeURIComponent(w)}` : "/board");
  const count = (w: string) =>
    all.filter((c) => !w || c.who === w).length;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Overview</h1>
          <p className="subtitle">What needs doing now, and who is in charge</p>
        </div>
      </div>

      <SheetNotice source={source} error={error} />

      <nav className="who-tabs" aria-label="In charge of">
        {["", ...people].map((p) => (
          <Link key={p || "all"} href={href(p)} aria-current={who === p ? "page" : undefined}>
            {p || "Everyone"}
            <span className="tab-count">{count(p)}</span>
          </Link>
        ))}
      </nav>

      <section className="board">
        {columns.map((col) => (
          <div className={`card board-col board-${col.tone}`} key={col.id}>
            <div className="board-head">
              <h2>
                {col.title} <span className="tab-count">{col.cards.length}</span>
              </h2>
              <span className="hint">{col.hint}</span>
            </div>
            {col.cards.length === 0 ? (
              <p className="empty">Nothing here. 🎉</p>
            ) : (
              <ul className="board-list">
                {col.cards.slice(0, LIMIT).map((c) => (
                  <li key={`${col.id}-${c.key}`} className="board-card">
                    <div className="board-top">
                      {c.badge && <span className={`badge ${c.badge.tone}`}>{c.badge.label}</span>}
                      {col.id === "ship" && c.o.sourcingType && c.o.sourcingType !== "Dropship" && (
                        <span className="badge lav">{c.o.sourcingType}</span>
                      )}
                      <span className="board-who">{c.who}</span>
                    </div>
                    <div className="board-item">
                      {c.o.url ? (
                        <a href={c.o.url} target="_blank" rel="noreferrer">
                          {c.o.item}
                        </a>
                      ) : (
                        c.o.item
                      )}
                    </div>
                    {c.o.jpKeyword && c.o.jpKeyword !== c.o.item && <div className="jp-kw">{c.o.jpKeyword}</div>}
                    <div className="board-links">
                      {c.o.orderUrl ? (
                        <a href={c.o.orderUrl} target="_blank" rel="noreferrer">
                          eBay order {c.o.orderId} ↗
                        </a>
                      ) : (
                        <span className="muted">Order {c.o.orderId}</span>
                      )}
                      {c.o.total > 0 && <span className="muted">{formatMoney(c.o.total)}</span>}
                    </div>
                    {c.note && col.id !== "ship" && <div className="board-note">{c.note}</div>}
                  </li>
                ))}
              </ul>
            )}
            {col.cards.length > LIMIT && (
              <Link className="hint board-more" href={col.more}>
                +{col.cards.length - LIMIT} more →
              </Link>
            )}
          </div>
        ))}
      </section>

      <div className="card board-discord">
        <span>
          <strong>Discord alerts:</strong>{" "}
          {discordConfigured()
            ? "on – cancel (new, 6h left, 24h passed) and bid (1h before, ended) are posted to your channel."
            : "off – add DISCORD_BOT_TOKEN and DISCORD_CHANNEL_ID in Railway to turn them on."}
          {sp.sent === "1" && <span className="badge good" style={{ marginLeft: 8 }}>Test sent</span>}
          {sp.sent === "0" && <span className="badge bad" style={{ marginLeft: 8 }}>Test failed – check the bot token and channel id</span>}
        </span>
        {discordConfigured() && (
          <form action={testDiscord}>
            <button className="btn ghost sm">Send test message</button>
          </form>
        )}
      </div>
    </>
  );
}
