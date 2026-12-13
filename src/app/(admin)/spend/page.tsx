import Link from "next/link";
import SheetNotice from "@/components/SheetNotice";
import { dateKey, formatMoney, formatTime } from "@/lib/config";
import { getOrders, isSpent, UNASSIGNED, type Order } from "@/lib/sheets";

type Search = { period?: string; owner?: string };

const PERIODS = [
  { key: "month", label: "This month" },
  { key: "last", label: "Last month" },
  { key: "3m", label: "Last 3 months" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
] as const;
type Period = (typeof PERIODS)[number]["key"];

function shiftMonth(month: string, by: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
}

/** First and last month (YYYY-MM) a period covers; null means no limit. */
function periodRange(period: Period, thisMonth: string): [string | null, string | null] {
  switch (period) {
    case "month":
      return [thisMonth, thisMonth];
    case "last":
      return [shiftMonth(thisMonth, -1), shiftMonth(thisMonth, -1)];
    case "3m":
      return [shiftMonth(thisMonth, -2), thisMonth];
    case "year":
      return [`${thisMonth.slice(0, 4)}-01`, thisMonth];
    default:
      return [null, null];
  }
}

type SiteRow = { site: string; items: number; spend: number };

function bySite(orders: Order[]): SiteRow[] {
  const map = new Map<string, SiteRow>();
  for (const o of orders) {
    const site = o.supplier === "—" ? "No EC site" : o.supplier;
    const row = map.get(site) ?? { site, items: 0, spend: 0 };
    row.items += 1;
    row.spend += o.total;
    map.set(site, row);
  }
  return [...map.values()].sort((a, b) => b.spend - a.spend || b.items - a.items);
}

export default async function SpendPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const period: Period = PERIODS.some((p) => p.key === sp.period) ? (sp.period as Period) : "month";
  const owner = sp.owner ?? "";
  const thisMonth = dateKey().slice(0, 7);
  const [first, last] = periodRange(period, thisMonth);

  const { orders, source, error, fetchedAt } = await getOrders();
  const owners = [...new Set(orders.map((o) => o.owner).filter(Boolean))].sort();
  if (orders.some((o) => !o.owner)) owners.push(UNASSIGNED);

  const mine = orders.filter((o) => !owner || (owner === UNASSIGNED ? !o.owner : o.owner === owner));
  const bought = mine.filter((o) => isSpent(o) && o.date);
  const inPeriod = bought.filter((o) => {
    const m = o.date!.slice(0, 7);
    return (!first || m >= first) && (!last || m <= last);
  });

  const sites = bySite(inPeriod);
  const total = sites.reduce((s, r) => s + r.spend, 0);
  const items = sites.reduce((s, r) => s + r.items, 0);
  const top = sites[0]?.spend || 1;
  const toBuy = mine.filter((o) => o.status === "To buy").length;

  // Month-by-month spend per site for the last six months.
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(thisMonth, i - 5));
  const recent = bought.filter((o) => o.date!.slice(0, 7) >= months[0]);
  const monthSites = bySite(recent).map((r) => r.site);
  const cell = new Map<string, number>();
  for (const o of recent) {
    const k = `${o.supplier === "—" ? "No EC site" : o.supplier}|${o.date!.slice(0, 7)}`;
    cell.set(k, (cell.get(k) ?? 0) + o.total);
  }
  const monthTotal = (m: string) => recent.filter((o) => o.date!.slice(0, 7) === m).reduce((s, o) => s + o.total, 0);

  const href = (p: Partial<Search>) => {
    const params = new URLSearchParams();
    const next = { period, owner, ...p };
    if (next.period && next.period !== "month") params.set("period", next.period);
    if (next.owner) params.set("owner", next.owner);
    const s = params.toString();
    return `/spend${s ? `?${s}` : ""}`;
  };
  const listHref = (site: string) => {
    const params = new URLSearchParams();
    if (site !== "No EC site") params.set("supplier", site);
    if (owner) params.set("owner", owner);
    if (first) params.set("from", `${first}-01`);
    if (last) params.set("to", `${last}-31`);
    return `/purchases?${params}`;
  };
  const periodLabel = PERIODS.find((p) => p.key === period)!.label;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Spend by site</h1>
          <p className="subtitle">
            Product cost of items bought, by EC site and purchase date · {source === "sheet" ? "Sold Log" : "Sample data"} · updated{" "}
            {formatTime(fetchedAt)}
          </p>
        </div>
      </div>

      <SheetNotice source={source} error={error} />

      <nav className="who-tabs" aria-label="Person">
        <Link href={href({ owner: "" })} aria-current={!owner ? "page" : undefined}>
          Everyone
        </Link>
        {owners.map((o) => (
          <Link key={o} href={href({ owner: o })} aria-current={owner === o ? "page" : undefined}>
            {o}
          </Link>
        ))}
      </nav>

      <nav className="view-tabs" aria-label="Period" style={{ marginBottom: 20 }}>
        {PERIODS.map((p) => (
          <Link key={p.key} href={href({ period: p.key })} aria-current={period === p.key ? "page" : undefined}>
            {p.label}
          </Link>
        ))}
      </nav>

      <section className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card stat">
          <div className="stat-top">Spent · {periodLabel.toLowerCase()}</div>
          <div className="stat-value">{formatMoney(total)}</div>
        </div>
        <div className="card stat">
          <div className="stat-top">Items bought</div>
          <div className="stat-value">{items.toLocaleString("en-US")}</div>
        </div>
        <div className="card stat">
          <div className="stat-top">Average per item</div>
          <div className="stat-value">{formatMoney(items ? Math.round(total / items) : 0)}</div>
        </div>
        <div className="card stat">
          <div className="stat-top">Still to buy (now)</div>
          <div className="stat-value">{toBuy.toLocaleString("en-US")}</div>
        </div>
      </section>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <h2>Spend per EC site · {periodLabel}</h2>
          <span className="hint">Click a site to see its items</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>EC site</th>
                <th style={{ width: "34%" }}>
                  <span className="sr-only">Share bar</span>
                </th>
                <th className="num">Items</th>
                <th className="num">Spend</th>
                <th className="num">Share</th>
                <th className="num">Avg / item</th>
              </tr>
            </thead>
            <tbody>
              {sites.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    Nothing bought in this period.
                  </td>
                </tr>
              )}
              {sites.map((r) => (
                <tr key={r.site}>
                  <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                    <Link href={listHref(r.site)}>{r.site}</Link>
                  </td>
                  <td>
                    <div className="hbar-track">
                      <div className="hbar-fill" style={{ width: `${(r.spend / top) * 100}%` }} />
                    </div>
                  </td>
                  <td className="num">{r.items.toLocaleString("en-US")}</td>
                  <td className="num" style={{ fontWeight: 700 }}>
                    {formatMoney(r.spend)}
                  </td>
                  <td className="num muted">{total ? `${((r.spend / total) * 100).toFixed(1)}%` : "—"}</td>
                  <td className="num muted">{formatMoney(Math.round(r.spend / r.items))}</td>
                </tr>
              ))}
            </tbody>
            {sites.length > 0 && (
              <tfoot>
                <tr>
                  <td style={{ fontWeight: 800 }}>Total</td>
                  <td />
                  <td className="num" style={{ fontWeight: 800 }}>
                    {items.toLocaleString("en-US")}
                  </td>
                  <td className="num" style={{ fontWeight: 800 }}>
                    {formatMoney(total)}
                  </td>
                  <td className="num muted">100%</td>
                  <td className="num muted">{formatMoney(items ? Math.round(total / items) : 0)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Month by month</h2>
          <span className="hint">Spend per site, last 6 months</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>EC site</th>
                {months.map((m) => (
                  <th key={m} className="num">
                    {monthLabel(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthSites.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    Nothing bought in the last 6 months.
                  </td>
                </tr>
              )}
              {monthSites.map((site) => (
                <tr key={site}>
                  <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{site}</td>
                  {months.map((m) => {
                    const v = cell.get(`${site}|${m}`) ?? 0;
                    return (
                      <td key={m} className={`num ${v ? "" : "muted"}`}>
                        {v ? formatMoney(v) : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            {monthSites.length > 0 && (
              <tfoot>
                <tr>
                  <td style={{ fontWeight: 800 }}>Total</td>
                  {months.map((m) => (
                    <td key={m} className="num" style={{ fontWeight: 800 }}>
                      {formatMoney(monthTotal(m))}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </>
  );
}
