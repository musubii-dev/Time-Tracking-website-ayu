import Link from "next/link";
import SheetNotice from "@/components/SheetNotice";
import { dateKey, formatDate, formatMoney } from "@/lib/config";
import { getOrders, isSpent, UNASSIGNED, type Order } from "@/lib/sheets";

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

function daysSince(key: string | null, today: string) {
  if (!key) return null;
  return Math.round((Date.parse(today) - Date.parse(key)) / 86400000);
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

  const byOwner = new Map<string, Order[]>();
  for (const o of orders) {
    const key = o.owner || UNASSIGNED;
    if (!byOwner.has(key)) byOwner.set(key, []);
    byOwner.get(key)!.push(o);
  }

  const people = [...byOwner.entries()].map(([name, list]) => {
    const toBuy = list.filter((o) => o.status === "To buy");
    const inMonth = (o: Order) => (o.date ?? "").startsWith(month);
    return {
      name,
      toBuy: toBuy.length,
      inProgress: list.filter((o) => IN_PROGRESS.has(o.status)).length,
      shippedMonth: list.filter((o) => o.status === "Shipped" && inMonth(o)).length,
      issuesMonth: list.filter((o) => ISSUES.has(o.status) && inMonth(o)).length,
      boughtMonth: list.filter((o) => isSpent(o) && inMonth(o)).length,
      spendMonth: list.filter((o) => isSpent(o) && inMonth(o)).reduce((s, o) => s + o.total, 0),
      // Oldest first: sold longest ago and still not bought.
      waiting: toBuy
        .slice()
        .sort((a, b) => (a.soldDate ?? a.date ?? "").localeCompare(b.soldDate ?? b.date ?? ""))
        .slice(0, 3),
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

              <div className="owner-waiting">
                <div className="nav-label" style={{ padding: "0 0 6px" }}>
                  Waiting longest to be bought
                </div>
                {p.waiting.length === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    Nothing to buy. 🎉
                  </p>
                ) : (
                  <ul>
                    {p.waiting.map((o, i) => {
                      const days = daysSince(o.soldDate ?? o.date, today);
                      return (
                        <li key={`${o.orderId}-${i}`}>
                          <span className="owner-item">
                            {o.url ? (
                              <a href={o.url} target="_blank" rel="noreferrer">
                                {o.item}
                              </a>
                            ) : (
                              o.item
                            )}
                          </span>
                          <span className={`badge ${days !== null && days >= 3 ? "bad" : "warn"}`}>
                            {days === null ? "—" : days === 0 ? "sold today" : `${days}d`}
                          </span>
                          <span className="muted owner-sold">
                            {o.soldDate ? `sold ${formatDate(o.soldDate)}` : ""}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
