import Link from "next/link";
import { cookies } from "next/headers";
import MenuFilter from "@/components/MenuFilter";
import NotificationsMenu from "@/components/NotificationsMenu";
import PersonFilter from "@/components/PersonFilter";
import SheetNotice from "@/components/SheetNotice";
import { bidEndOf, cancelSince, discordConfigured } from "@/lib/alerts";
import { isAdmin, requireUser } from "@/lib/auth";
import { dateKey, formatDate, formatMoney, TIMEZONE } from "@/lib/config";
import { daysLeft, toBuyItems, type ToBuyItem } from "@/lib/needToSource";
import { jpPicks } from "@/lib/jpPicks";
import { itemPhotos } from "@/lib/photos";
import { myPeopleFilter } from "@/lib/prefs";
import { getOrders, orderKey, UNASSIGNED } from "@/lib/sheets";
import { ACTOR_COOKIE, DECISION_LABEL } from "@/lib/sourcing";
import { listEmployees } from "@/lib/time";
import { testDiscord } from "./actions";
import JpRunControls from "./JpRunControls";
import AutoRefresh from "./AutoRefresh";
import ActorPicker from "./ActorPicker";
import SourceCard, { type CardData } from "./SourceCard";

const VIEWS = [
  { value: "all", label: "All" },
  { value: "new", label: "To decide" },
  { value: "buy", label: "Buy" },
  { value: "bid", label: "Bidding" },
] as const;
type View = (typeof VIEWS)[number]["value"];
const KINDS = [
  { value: "all", label: "All" },
  { value: "cancel", label: "Cancel" },
  { value: "waiting", label: "Waiting for buyer" },
  { value: "bid", label: "Bid ending" },
  { value: "overdue", label: "Overdue" },
] as const;
type Kind = Exclude<(typeof KINDS)[number]["value"], "all">;

const when = new Intl.DateTimeFormat("en-US", {
  timeZone: TIMEZONE,
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function dueBadge(left: number | null, by: string | null): { label: string; tone: string } | undefined {
  if (left === null || !by) return undefined;
  if (left < 0) return { label: `Overdue ${-left}d`, tone: "bad" };
  if (left === 0) return { label: "Buy today", tone: "bad" };
  if (left <= 2) return { label: `${left}d left`, tone: "warn" };
  return { label: `By ${formatDate(by)}`, tone: "lav" };
}

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ view?: string; notif?: string; sent?: string }> }) {
  const sp = await searchParams;
  const view: View = VIEWS.some((v) => v.value === sp.view) ? (sp.view as View) : "all";
  const notif = KINDS.some((k) => k.value === sp.notif) ? (sp.notif as Kind | "all") : "all";
  const today = dateKey();
  const now = new Date();
  const user = await requireUser();
  const actor = (await cookies()).get(ACTOR_COOKIE)?.value ?? "";
  const [{ orders, source, error }, employees] = await Promise.all([getOrders(), listEmployees()]);
  const items = await toBuyItems(orders);
  const since = await cancelSince(items);

  const people = [...new Set([...orders.map((o) => o.owner), ...employees.map((e) => e.name), ...items.map((i) => i.assignee)])]
    .filter((n) => n && n !== UNASSIGNED)
    .sort((a, b) => a.localeCompare(b));
  const whoOf = (i: ToBuyItem) => i.assignee || UNASSIGNED;
  const chosen = new Set((await myPeopleFilter()).filter((p) => p === UNASSIGNED || people.includes(p)));
  const mine = chosen.size ? items.filter((i) => chosen.has(whoOf(i))) : items;

  const photos = await itemPhotos(
    mine.map((i) => ({
      key: orderKey(i.o),
      ebayItemId: i.o.ebayItemId,
      text: [i.o.url, i.o.sheetNote, i.st?.note].filter(Boolean).join(" "),
    })),
  );
  const picks = await jpPicks(mine.map((i) => ({ ebayItemId: i.o.ebayItemId, profitTax: i.o.profitTax })));
  // No photo of the sold item? Show the best JP pick's listing photo instead.
  const pickPhotos = await itemPhotos(
    mine.flatMap((i) => {
      const url = picks.get(i.o.ebayItemId)?.best?.url;
      return url && !photos.has(orderKey(i.o)) ? [{ key: `pick:${url}`, ebayItemId: "", text: url }] : [];
    }),
  );
  const photoOf = (i: ToBuyItem) => {
    const url = picks.get(i.o.ebayItemId)?.best?.url;
    return photos.get(orderKey(i.o)) ?? (url ? pickPhotos.get(`pick:${url}`) : undefined) ?? null;
  };
  const card = (i: ToBuyItem, badge?: CardData["badge"], extra?: string): CardData => ({
    photo: photoOf(i),
    picks: picks.get(i.o.ebayItemId) ?? null,
    key: orderKey(i.o),
    orderId: i.o.orderId,
    item: i.o.item,
    jpKeyword: i.o.jpKeyword,
    url: i.o.url,
    sku: i.o.sku,
    money: { revenue: i.o.revenue, cost: i.o.total, estProfit: i.o.estProfit, wTax: i.o.profitTax, tpca: i.o.tpca },
    orderUrl: i.o.orderUrl,
    costLabel: i.o.total ? formatMoney(i.o.total) : "",
    badge,
    sheetNote: i.o.sheetNote,
    sheetOwner: i.o.owner,
    assigneeValue: i.st && i.st.assignee !== null ? i.st.assignee : "__sheet",
    decision: i.decision,
    fromSheet: i.fromSheet,
    note: i.st?.note ?? "",
    updatedLabel: [
      extra,
      i.st && !i.fromSheet
        ? `${i.decision ? DECISION_LABEL[i.decision] : "Updated"} by ${i.st.updatedBy ?? "—"} · ${when.format(i.st.updatedAt)}`
        : "",
    ]
      .filter(Boolean)
      .join(" · "),
  });

  // Left: everything still to buy, except items waiting for the buyer or being cancelled (those are notifications).
  const open = mine.filter((i) => i.decision !== "cancel" && i.decision !== "waiting");
  const inView = (i: ToBuyItem, v: View) => (v === "all" ? true : v === "new" ? i.decision === null : i.decision === v);
  const toSource = open
    .filter((i) => inView(i, view))
    .sort((a, b) => (a.o.sourceBy ?? "9999").localeCompare(b.o.sourceBy ?? "9999"))
    .map((i) => {
      const end = i.decision === "bid" ? bidEndOf(i, now) : null;
      const badge =
        i.decision === "bid"
          ? { label: end ? `Bid ends ${when.format(end)}` : "Bidding", tone: "info" }
          : (dueBadge(daysLeft(i, today), i.o.sourceBy) ?? { label: i.decision === "buy" ? "Buy" : "To decide", tone: "lav" });
      return card(i, badge);
    });

  // Right: one alert per item, the most urgent kind, newest first.
  const feed: { at: number; kind: Kind; card: CardData }[] = [];
  for (const i of mine) {
    const left = daysLeft(i, today);
    const end = i.decision === "bid" ? bidEndOf(i, now) : null;
    if (i.decision === "cancel") {
      const start = since.get(orderKey(i.o)) ?? i.st?.updatedAt ?? now;
      const hoursLeft = 24 - (now.getTime() - start.getTime()) / 3_600_000;
      const badge =
        hoursLeft <= 0
          ? { label: "Cancel – over 24h!", tone: "bad" }
          : { label: `Cancel – ${Math.ceil(hoursLeft)}h left`, tone: hoursLeft <= 6 ? "bad" : "warn" };
      feed.push({ at: start.getTime(), kind: "cancel", card: card(i, badge, `Since ${when.format(start)}`) });
    } else if (i.decision === "waiting") {
      const at = i.st?.updatedAt ?? (i.o.soldDate ? new Date(i.o.soldDate) : now);
      feed.push({ at: at.getTime(), kind: "waiting", card: card(i, { label: "Waiting for buyer", tone: "warn" }, `Since ${when.format(at)}`) });
    } else if (end && end.getTime() - now.getTime() < 24 * 3_600_000) {
      const ended = end <= now;
      feed.push({
        at: end.getTime(),
        kind: "bid",
        card: card(i, { label: ended ? "Bid ended" : `Bid ends ${when.format(end)}`, tone: ended ? "bad" : "info" }),
      });
    } else if (left !== null && left <= 0 && i.o.sourceBy) {
      feed.push({ at: Date.parse(i.o.sourceBy), kind: "overdue", card: card(i, dueBadge(left, i.o.sourceBy)) });
    }
  }
  feed.sort((a, b) => b.at - a.at);

  const shownFeed = notif === "all" ? feed : feed.filter((f) => f.kind === notif);
  const href = (p: { view?: View; notif?: Kind | "all" }) => {
    const q = new URLSearchParams();
    const v = p.view ?? view;
    const n = p.notif ?? notif;
    if (v !== "all") q.set("view", v);
    if (n !== "all") q.set("notif", n);
    return q.size ? `/board?${q}` : "/board";
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Overview</h1>
          <p className="subtitle">What to buy now, and what needs attention</p>
        </div>
        {user.admin && <ActorPicker actor={actor} people={people} />}
      </div>

      <AutoRefresh />
      <SheetNotice source={source} error={error} />

      <PersonFilter
        options={[UNASSIGNED, ...people].map((p) => ({
          value: p,
          label: p === UNASSIGNED ? "General (no one)" : undefined,
          count: items.filter((i) => whoOf(i) === p).length,
        }))}
        selected={[...chosen]}
      />
      <NotificationsMenu
        count={feed.length}
        urgent={feed.filter((f) => f.kind === "cancel" || f.kind === "overdue").length}
        startOpen={notif !== "all"}
      >
        <div className="board-head">
          <h2>
            Notifications <span className="tab-count">{feed.length}</span>
          </h2>
          <span className="hint">Newest first</span>
        </div>
        <MenuFilter
          name="Type"
          options={KINDS.map((k) => ({
            label: k.label,
            href: href({ notif: k.value }),
            count: k.value === "all" ? feed.length : feed.filter((f) => f.kind === k.value).length,
            current: notif === k.value,
          }))}
        />
        {shownFeed.length === 0 ? (
          <p className="empty">All clear. 🎉</p>
        ) : (
          <ul className="board-list">
            {shownFeed.map((f) => (
              <SourceCard key={f.card.key} card={f.card} people={people} />
            ))}
          </ul>
        )}
      </NotificationsMenu>

      <section className="board board-1">
        <div className="card board-col board-lav">
          <div className="board-head">
            <h2>
              Need to source <span className="tab-count">{open.length}</span>
            </h2>
            <nav className="view-tabs" aria-label="Decision">
              {VIEWS.map((v) => (
                <Link key={v.value} href={href({ view: v.value })} aria-current={view === v.value ? "page" : undefined}>
                  {v.label} <span className="tab-count">{open.filter((i) => inView(i, v.value)).length}</span>
                </Link>
              ))}
            </nav>
            <JpRunControls
              keys={toSource.filter((c) => !c.picks).map((c) => c.key)}
              allKeys={toSource.map((c) => c.key)}
            />
          </div>
          {toSource.length === 0 ? (
            <p className="empty">Nothing here. 🎉</p>
          ) : (
            <ul className="board-list board-rows">
              <li className="board-rows-head" aria-hidden="true">
                <span>Order</span>
                <span>Best JP pick</span>
                <span>Bought</span>
              </li>
              {toSource.map((c) => (
                <SourceCard key={c.key} card={c} people={people} />
              ))}
            </ul>
          )}
        </div>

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
        {discordConfigured() && (await isAdmin()) && (
          <form action={testDiscord}>
            <button className="btn ghost sm">Send test message</button>
          </form>
        )}
      </div>
    </>
  );
}
