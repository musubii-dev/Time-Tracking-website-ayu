import Link from "next/link";
import SheetNotice from "@/components/SheetNotice";
import { dateKey, formatDate, formatMoney } from "@/lib/config";
import { daysLeft, toBuyItems, urgency, type ToBuyItem } from "@/lib/needToSource";
import { getOrders, isSpent, UNASSIGNED, type Order } from "@/lib/sheets";
import { DECISION_LABEL } from "@/lib/sourcing";

const IN_PROGRESS = new Set(["Purchased", "Stocked", "Labeled"]);
const ISSUES = new Set(["Returned", "Refunded", "Out of stock"]);

function initials(name: string) {
  return name
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";
}

function shiftMonth(month: string, by: number) {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

const FLAG_TONE = { cancel: "bad", waiting: "warn", bid: "info", buy: "good" } as const;

function itemBadge(item: ToBuyItem, today: string): { label: string; tone: string } {
  if (item.decision && item.decision !== "buy") return { label: DECISION_LABEL[item.decision], tone: FLAG_TONE[item.decision] };
  const left = daysLeft(item, today);
  if (left !== null && left < 0) return { label: `Overdue ${-left}d`, tone: "bad" };
  if (left === 0) return { label: "Buy today", tone: "bad" };
  if (item.decision === "buy") return { label: "Buy", tone: "good" };
  if (left !== null && left <= 2) return { label: `${left}d left`, tone: "warn" };
  return { label: left === null ? "To decide" : `${left}d left`, tone: "lav" };
}

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const today = dateKey();
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7);
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const { orders, source, error } = await getOrders();
  const items = await toBuyItems(orders);

  const byOwner = new Map<string, Order[]>();
  for (const o of orders) {
    const key = o.owner || UNASSIGNED;
    if (!byOwner.has(key)) byOwner.set(key, []);
    byOwner.get(key)!.push(o);
  }
  // To-buy items follow the website's assignment, which can differ from the sheet.
  const toBuyBy = new Map<string, ToBuyItem[]>();
  for (const i of items) {
    const key = i.assignee || UNASSIGNED;
    if (!toBuyBy.has(key)) toBuyBy.set(key, []);
    toBuyBy.get(key)!.push(i);
    if (!byOwner.has(key)) byOwner.set(key, []);
  }

  const people = [...byOwner.entries()].map(([name, list]) => {
    const toBuy = toBuyBy.get(name) ?? [];
    const inMonth = (o: Order) => (o.date ?? "").startsWith(month);
    const count = (f: (i: ToBuyItem) => boolean) => toBuy.filter(f).length;
    return {
      name,
      toBuy: toBuy.length,
      flags: {
        cancel: count((i) => i.decision === "cancel"),
        waiting: count((i) => i.decision === "waiting"),
        bid: count((i) => i.decision === "bid"),
        new: count((i) => i.decision === null),
        buy: count((i) => i.decision === "buy"),
        overdue: count((i) => (daysLeft(i, today) ?? 1) < 0),
      },
      inProgress: list.filter((o) => IN_PROGRESS.has(o.status)).length,
      shippedMonth: list.filter((o) => o.status === "Shipped" && inMonth(o)).length,
      issuesMonth: list.filter((o) => ISSUES.has(o.status) && inMonth(o)).length,
      boughtMonth: list.filter((o) => isSpent(o) && inMonth(o)).length,
      spendMonth: list.filter((o) => isSpent(o) && inMonth(o)).reduce((s, o) => s + o.total, 0),
      // Needs attention first: cancel, waiting for buyer, bidding, overdue, then by buy-by date.
      critical: toBuy
        .slice()
        .sort(
          (a, b) =>
            urgency(a, today) - urgency(b, today) ||
            (a.o.sourceBy ?? "9999").localeCompare(b.o.sourceBy ?? "9999") ||
            (a.o.soldDate ?? "").localeCompare(b.o.soldDate ?? ""),
        )
        .slice(0, 5),
    };
  });
  people.sort(
    (a, b) =>
      Number(a.name === UNASSIGNED) - Number(b.name === UNASSIGNED) ||
      b.toBuy + b.inProgress - (a.toBuy + a.inProgress) ||
      a.name.localeCompare(b.name),
  );

  const href = (owner: string, status?: string) => {
    const p = new URLSearchParams({ owner });
    if (status) p.set("status", status);
    return `/purchases?${p}`;
  };

  const sourceHref = (name: string, view?: string) => {
    const p = new URLSearchParams({ who: name === UNASSIGNED ? "general" : name });
    if (view && view !== "new") p.set("view", view);
    return `/to-source?${p}`;
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>By person in charge</h1>
          <p className="subtitle">
            Open work right now, and what each person bought and shipped in {monthLabel}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Link className="btn ghost" href={`/people?month=${shiftMonth(month, -1)}`} aria-label="Previous month">
            ←
          </Link>
          <span style={{ fontWeight: 700, minWidth: 130, textAlign: "center" }}>{monthLabel}</span>
          <Link className="btn ghost" href={`/people?month=${shiftMonth(month, 1)}`} aria-label="Next month">
            →
          </Link>
        </div>
      </div>

      <SheetNotice source={source} error={error} />

      {people.length === 0 ? (
        <div className="card empty">No orders in the sheet yet.</div>
      ) : (
        <section className="people-grid">
          {people.map((p) => (
            <article className="card owner-card" key={p.name}>
              <header className="owner-head">
                <span className="avatar">{p.name === UNASSIGNED ? "–" : initials(p.name)}</span>
                <div style={{ minWidth: 0 }}>
                  <h2 className="owner-name">{p.name}</h2>
                  <div className="person-sub">
                    {formatMoney(p.spendMonth)} bought in {monthLabel.split(" ")[0]} · {p.boughtMonth} item
                    {p.boughtMonth === 1 ? "" : "s"}
                  </div>
                </div>
                <Link className="btn ghost sm" href={href(p.name)} style={{ marginLeft: "auto" }}>
                  All items
                </Link>
              </header>

              <div className="owner-stats">
                <Link href={href(p.name, "To buy")} className="owner-stat">
                  <span className="badge warn">To buy</span>
                  <strong>{p.toBuy}</strong>
                  <span>now</span>
                </Link>
                <div className="owner-stat">
                  <span className="badge info">In progress</span>
                  <strong>{p.inProgress}</strong>
                  <span>now</span>
                </div>
                <Link href={href(p.name, "Shipped")} className="owner-stat">
                  <span className="badge good">Shipped</span>
                  <strong>{p.shippedMonth}</strong>
                  <span>this month</span>
                </Link>
                <div className="owner-stat">
                  <span className="badge bad">Issues</span>
                  <strong>{p.issuesMonth}</strong>
                  <span>this month</span>
                </div>
              </div>

              <div className="owner-waiting owner-source">
                <div className="owner-source-head">
                  <span className="nav-label" style={{ padding: 0 }}>
                    Need to source · {p.toBuy}
                  </span>
                  {p.toBuy > 0 && (
                    <Link className="hint" href={sourceHref(p.name)}>
                      Open →
                    </Link>
                  )}
                </div>
                {p.toBuy === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    Nothing to buy. 🎉
                  </p>
                ) : (
                  <>
                    <div className="owner-flags">
                      {(
                        [
                          ["cancel", "Cancel", "bad", p.flags.cancel],
                          ["waiting", "Waiting buyer", "warn", p.flags.waiting],
                          ["bid", "Bidding", "info", p.flags.bid],
                          ["new", "To decide", "lav", p.flags.new],
                          ["buy", "Buy", "good", p.flags.buy],
                        ] as const
                      ).map(([view, label, tone, n]) => (
                        <Link key={view} href={sourceHref(p.name, view)} className={`${tone} ${n ? "" : "zero"}`}>
                          {label} {n}
                        </Link>
                      ))}
                      {p.flags.overdue > 0 && (
                        <Link href={sourceHref(p.name, "all")} className="bad">
                          Overdue {p.flags.overdue}
                        </Link>
                      )}
                    </div>
                    <ul className="owner-crit">
                      {p.critical.map((i, n) => {
                        const b = itemBadge(i, today);
                        const note = [i.o.sheetNote, i.st?.note].filter(Boolean).join(" · ");
                        return (
                          <li key={`${i.o.orderId}-${n}`}>
                            <span className="owner-item">
                              {i.o.url ? (
                                <a href={i.o.url} target="_blank" rel="noreferrer">
                                  {i.o.item}
                                </a>
                              ) : (
                                i.o.item
                              )}
                            </span>
                            <span className={`badge ${b.tone}`}>{b.label}</span>
                            <span className="owner-crit-links">
                              {i.o.jpKeyword && <span className="jp-kw">{i.o.jpKeyword}</span>}
                              {i.o.orderUrl && (
                                <a href={i.o.orderUrl} target="_blank" rel="noreferrer">
                                  Order
                                </a>
                              )}
                              {i.o.jpKeyword && (
                                <>
                                  <a
                                    href={`https://jp.mercari.com/search?keyword=${encodeURIComponent(i.o.jpKeyword)}&status=on_sale`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Mercari
                                  </a>
                                  <a
                                    href={`https://auctions.yahoo.co.jp/search/search?p=${encodeURIComponent(i.o.jpKeyword)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Yahoo
                                  </a>
                                </>
                              )}
                            </span>
                            <span className="owner-crit-note">
                              {i.o.sourceBy ? `Buy by ${formatDate(i.o.sourceBy)}` : i.o.soldDate ? `Sold ${formatDate(i.o.soldDate)}` : ""}
                              {note ? ` · ${note}` : ""}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
