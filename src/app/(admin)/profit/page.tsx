import Link from "next/link";
import SheetNotice from "@/components/SheetNotice";
import SpendChart from "@/components/SpendChart";
import { CURRENCY, dateKey, formatMoney, formatTime } from "@/lib/config";
import { monthLabel, type Period, PERIODS, periodRange, shiftMonth } from "@/lib/periods";
import { getOrders, hasRealProfit, UNASSIGNED, type Order } from "@/lib/sheets";

type Search = { period?: string };
type Row = { key: string; items: number; revenue: number; profit: number; profitTax: number };

function sum(key: string, orders: Order[]): Row {
  const row: Row = { key, items: 0, revenue: 0, profit: 0, profitTax: 0 };
  for (const o of orders) {
    row.items += 1;
    row.revenue += o.revenue;
    row.profit += o.profit;
    row.profitTax += o.profitTax;
  }
  return row;
}

const margin = (r: Row) => (r.revenue ? `${((r.profit / r.revenue) * 100).toFixed(1)}%` : "—");
const tone = (v: number) => (v < 0 ? { color: "var(--bad)" } : undefined);

function Table({ title, hint, first, rows, total }: { title: string; hint: string; first: string; rows: Row[]; total: Row }) {
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-head">
        <h2>{title}</h2>
        <span className="hint">{hint}</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{first}</th>
              <th className="num">Items</th>
              <th className="num">Revenue</th>
              <th className="num">Profit</th>
              <th className="num">Profit w/Tax</th>
              <th className="num">Margin</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="empty">
                  No sold and bought items in this period.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.key}>
                <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{r.key}</td>
                <td className="num">{r.items.toLocaleString("en-US")}</td>
                <td className="num muted">{formatMoney(r.revenue)}</td>
                <td className="num" style={{ fontWeight: 700, ...tone(r.profit) }}>
                  {formatMoney(r.profit)}
                </td>
                <td className="num" style={tone(r.profitTax)}>
                  {formatMoney(r.profitTax)}
                </td>
                <td className="num muted">{margin(r)}</td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && (
            <tfoot>
              <tr>
                <td style={{ fontWeight: 800 }}>Total</td>
                <td className="num" style={{ fontWeight: 800 }}>
                  {total.items.toLocaleString("en-US")}
                </td>
                <td className="num" style={{ fontWeight: 800 }}>
                  {formatMoney(total.revenue)}
                </td>
                <td className="num" style={{ fontWeight: 800 }}>
                  {formatMoney(total.profit)}
                </td>
                <td className="num" style={{ fontWeight: 800 }}>
                  {formatMoney(total.profitTax)}
                </td>
                <td className="num muted">{margin(total)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

export default async function ProfitPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const period: Period = PERIODS.some((p) => p.key === sp.period) ? (sp.period as Period) : "month";
  const thisMonth = dateKey().slice(0, 7);
  const [first, last] = periodRange(period, thisMonth);
  const periodLabel = PERIODS.find((p) => p.key === period)!.label;

  const { orders, source, error, fetchedAt } = await getOrders();
  // Profit belongs to the month the item sold; only bought items have a real profit.
  const real = orders.filter(hasRealProfit);
  const inPeriod = real.filter((o) => {
    const m = o.soldDate!.slice(0, 7);
    return (!first || m >= first) && (!last || m <= last);
  });
  const total = sum("Total", inPeriod);

  const owners = [...new Set(inPeriod.map((o) => o.owner || UNASSIGNED))];
  const people = owners
    .map((name) => sum(name, inPeriod.filter((o) => (o.owner || UNASSIGNED) === name)))
    .sort((a, b) => b.profit - a.profit);

  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(thisMonth, i - 11));
  const monthly = months.map((m) => sum(monthLabel(m), real.filter((o) => o.soldDate!.startsWith(m))));
  const chart = monthly.map((r) => ({ label: r.key, value: Math.max(r.profit, 0), display: formatMoney(r.profit) }));

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Profit</h1>
          <p className="subtitle">
            By sold date · bought items only (with a product cost, not refunded) ·{" "}
            {source === "sheet" ? "Sold Log" : "Sample data"} · updated {formatTime(fetchedAt)}
          </p>
        </div>
      </div>

      <SheetNotice source={source} error={error} />

      <nav className="view-tabs" aria-label="Period" style={{ marginBottom: 20 }}>
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={p.key === "month" ? "/profit" : `/profit?period=${p.key}`}
            aria-current={period === p.key ? "page" : undefined}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      <section className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card stat">
          <div className="stat-top">Profit · {periodLabel.toLowerCase()}</div>
          <div className="stat-value" style={tone(total.profit)}>
            {formatMoney(total.profit)}
          </div>
          <div className="stat-foot">{margin(total)} margin</div>
        </div>
        <div className="card stat">
          <div className="stat-top">Profit w/Tax</div>
          <div className="stat-value" style={tone(total.profitTax)}>
            {formatMoney(total.profitTax)}
          </div>
          <div className="stat-foot">with the tax refund</div>
        </div>
        <div className="card stat">
          <div className="stat-top">Revenue</div>
          <div className="stat-value">{formatMoney(total.revenue)}</div>
        </div>
        <div className="card stat">
          <div className="stat-top">Items sold</div>
          <div className="stat-value">{total.items.toLocaleString("en-US")}</div>
          <div className="stat-foot">{total.items ? formatMoney(Math.round(total.profit / total.items)) : "—"} per item</div>
        </div>
      </section>

      <Table title={`By person · ${periodLabel}`} hint="In Charge of" first="Person" rows={people} total={total} />

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <h2>Profit by month</h2>
          <span className="hint">Last 12 months</span>
        </div>
        <SpendChart data={chart} currency={CURRENCY} label="Profit by month" />
      </div>

      <Table
        title="Month by month"
        hint="Last 12 months"
        first="Month"
        rows={[...monthly].reverse()}
        total={sum("Total", real.filter((o) => o.soldDate! >= `${months[0]}-01`))}
      />
    </>
  );
}
