import Link from "next/link";
import SpendChart from "@/components/SpendChart";
import StatusBadge, { statusTone } from "@/components/StatusBadge";
import SheetNotice from "@/components/SheetNotice";
import { CURRENCY, dateKey, formatDate, formatMoney, formatTime } from "@/lib/config";
import { getOrders, isSpent } from "@/lib/sheets";
import { employeeStatuses } from "@/lib/time";

function monthKey(date: string) {
  return date.slice(0, 7);
}

export default async function DashboardPage() {
  const today = dateKey();
  const [{ orders, source, error, fetchedAt }, staff] = await Promise.all([getOrders(), employeeStatuses(today)]);

  const thisMonth = monthKey(today);
  const lastMonthDate = new Date(`${thisMonth}-01T00:00:00Z`);
  lastMonthDate.setUTCMonth(lastMonthDate.getUTCMonth() - 1);
  const lastMonth = lastMonthDate.toISOString().slice(0, 7);

  const active = orders.filter(isSpent);
  const spendIn = (m: string) => active.filter((o) => o.date && monthKey(o.date) === m).reduce((s, o) => s + o.total, 0);
  const monthSpend = spendIn(thisMonth);
  const prevSpend = spendIn(lastMonth);
  const change = prevSpend > 0 ? ((monthSpend - prevSpend) / prevSpend) * 100 : null;
  const open = orders.filter((o) => ["warn", "info"].includes(statusTone(o.status)));
  const toBuy = orders.filter((o) => o.status === "To buy").length;
  const ordersThisMonth = active.filter((o) => o.date && monthKey(o.date) === thisMonth).length;
  const inNow = staff.filter((s) => s.openSince);

  // Last six months of spend.
  const months: { key: string; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(`${thisMonth}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - i);
    months.push({
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
    });
  }
  const chart = months.map((m) => {
    const v = spendIn(m.key);
    return { label: m.label, value: v, display: formatMoney(v) };
  });

  // Top suppliers by spend (all time in the sheet).
  const bySupplier = new Map<string, number>();
  for (const o of active) bySupplier.set(o.supplier, (bySupplier.get(o.supplier) ?? 0) + o.total);
  const suppliers = [...bySupplier.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topValue = suppliers[0]?.[1] ?? 1;

  const recent = orders.slice(0, 6);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Dashboard</h1>
          <p className="subtitle">{formatDate(today)} · Orders updated {formatTime(fetchedAt)}</p>
        </div>
        <Link href="/purchases" className="btn">
          View all purchases
        </Link>
      </div>

      <SheetNotice source={source} error={error} />

      <section className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card stat">
          <div className="stat-top">
            <span className="stat-icon blue">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
            </span>
            Purchases this month
          </div>
          <div className="stat-value">{formatMoney(monthSpend)}</div>
          <div className="stat-foot">
            {change === null ? "No spend last month" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(0)}% vs last month`}
          </div>
        </div>
        <div className="card stat">
          <div className="stat-top">
            <span className="stat-icon lav">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18" /></svg>
            </span>
            Items bought this month
          </div>
          <div className="stat-value">{ordersThisMonth}</div>
          <div className="stat-foot">{orders.length} orders in the sheet</div>
        </div>
        <div className="card stat">
          <div className="stat-top">
            <span className="stat-icon blue">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" /></svg>
            </span>
            In progress
          </div>
          <div className="stat-value">{open.length}</div>
          <div className="stat-foot">{toBuy} still to buy · not yet shipped to buyer</div>
        </div>
        <div className="card stat">
          <div className="stat-top">
            <span className="stat-icon lav">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2" /></svg>
            </span>
            Staff clocked in
          </div>
          <div className="stat-value">
            {inNow.length}
            <span className="muted" style={{ fontSize: 16, fontWeight: 600 }}> / {staff.length}</span>
          </div>
          <div className="stat-foot">{staff.filter((s) => s.absentToday).length} absent today</div>
        </div>
      </section>

      <section className="grid grid-main" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-head">
            <h2>Purchase spend by month</h2>
            <span className="hint">Product cost by purchase date, last 6 months</span>
          </div>
          <SpendChart data={chart} currency={CURRENCY} />
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Top sources</h2>
            <Link href="/spend?period=all" className="hint">
              All sites →
            </Link>
          </div>
          {suppliers.length === 0 ? (
            <p className="empty">No orders yet</p>
          ) : (
            <div className="hbars">
              {suppliers.map(([name, value]) => (
                <div key={name}>
                  <div className="hbar-top">
                    <span>{name}</span>
                    <span className="num">{formatMoney(value)}</span>
                  </div>
                  <div className="hbar-track">
                    <div className="hbar-fill" style={{ width: `${(value / topValue) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-main">
        <div className="card">
          <div className="card-head">
            <h2>Recent purchases</h2>
            <Link href="/purchases" className="hint">
              See all →
            </Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Item</th>
                  <th>Source</th>
                  <th>Date</th>
                  <th className="num">Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((o) => (
                  <tr key={o.orderId + o.item}>
                    <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{o.orderId}</td>
                    <td>{o.url ? <a href={o.url} target="_blank" rel="noreferrer" style={{ textDecoration: "underline", textDecorationColor: "var(--lav-300)" }}>{o.item}</a> : o.item}</td>
                    <td className="muted">{o.supplier}</td>
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>{o.date ? formatDate(o.date) : "—"}</td>
                    <td className="num">{formatMoney(o.total)}</td>
                    <td>
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Who&apos;s in today</h2>
            <Link href="/timesheets" className="hint">
              Timesheets →
            </Link>
          </div>
          {staff.length === 0 ? (
            <p className="empty">
              No staff yet. <Link href="/staff" style={{ textDecoration: "underline" }}>Add people</Link>
            </p>
          ) : (
            <div className="people">
              {staff.map((s) => (
                <div className="person" key={s.id}>
                  <span className="avatar">
                    {s.name
                      .split(/\s+/)
                      .map((p) => p[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <div>
                    <div className="person-name">{s.name}</div>
                    <div className="person-sub">
                      {s.openSince ? `Since ${formatTime(s.openSince)}` : s.absentToday ? s.absentToday : "Not clocked in"}
                    </div>
                  </div>
                  {s.openSince ? (
                    <span className="badge good">In</span>
                  ) : s.absentToday ? (
                    <span className="badge warn">Absent</span>
                  ) : (
                    <span className="badge">Out</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
