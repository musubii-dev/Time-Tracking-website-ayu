import Link from "next/link";
import SheetNotice from "@/components/SheetNotice";
import StatusBadge from "@/components/StatusBadge";
import { formatDate, formatMoney, formatTime, isDateKey } from "@/lib/config";
import { getOrders, isSpent, STATUSES, UNASSIGNED } from "@/lib/sheets";
import PersonFilter from "@/components/PersonFilter";
import { myPeopleFilter } from "@/lib/prefs";
import { refreshOrders } from "../actions";

type Search = { q?: string; status?: string; supplier?: string; owner?: string; from?: string; to?: string; page?: string };

const PAGE_SIZE = 100;

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const status = sp.status ?? "";
  const supplier = sp.supplier ?? "";
  const owner = sp.owner ?? "";
  const from = isDateKey(sp.from) ? sp.from : "";
  const to = isDateKey(sp.to) ? sp.to : "";

  const { orders, source, error, fetchedAt } = await getOrders();
  const present = new Set(orders.map((o) => o.status));
  const statuses = [...STATUSES.filter((s) => present.has(s)), ...[...present].filter((s) => !STATUSES.includes(s)).sort()];
  const suppliers = [...new Set(orders.map((o) => o.supplier))].sort();
  const owners = [...new Set(orders.map((o) => o.owner).filter(Boolean))].sort();
  if (orders.some((o) => !o.owner)) owners.push(UNASSIGNED);

  // A link with ?owner= (from By person or Overview) shows that person once; otherwise the saved filter applies.
  const chosen = new Set((await myPeopleFilter()).filter((p) => owners.includes(p)));
  const inPeople = (who: string) => (owner ? who === owner : chosen.size === 0 || chosen.has(who));
  const matchesOthers = (o: (typeof orders)[number]) =>
    (!q || [o.orderId, o.item, o.jpKeyword, o.supplier, o.category, o.owner].some((f) => f.toLowerCase().includes(q))) &&
    (!supplier || o.supplier === supplier) &&
    inPeople(o.owner || UNASSIGNED) &&
    (!from || (o.date && o.date >= from)) &&
    (!to || (o.date && o.date <= to));
  const base = orders.filter(matchesOthers);
  const statusCount = new Map<string, number>();
  for (const o of base) statusCount.set(o.status, (statusCount.get(o.status) ?? 0) + 1);
  const rows = status ? base.filter((o) => o.status === status) : base;
  const spent = rows.filter(isSpent).reduce((s, o) => s + o.total, 0);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(sp.page) || 1));
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const statusHref = (st: string) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (v && k !== "page" && k !== "status") params.set(k, String(v));
    if (st) params.set("status", st);
    const s = params.toString();
    return `/purchases${s ? `?${s}` : ""}`;
  };
  const pageHref = (p: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (v && k !== "page") params.set(k, String(v));
    if (p > 1) params.set("page", String(p));
    const s = params.toString();
    return `/purchases${s ? `?${s}` : ""}`;
  };
  const sheetUrl = process.env.GOOGLE_SHEET_ID
    ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(process.env.GOOGLE_SHEET_ID)}/edit`
    : null;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Purchases</h1>
          <p className="subtitle">
            {source === "sheet" ? "Every row of the Sold Log, bought or not" : "Sample data"} · updated {formatTime(fetchedAt)}
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          {sheetUrl && (
            <a className="btn ghost" href={sheetUrl} target="_blank" rel="noreferrer">
              Open sheet
            </a>
          )}
          <form action={refreshOrders}>
            <button className="btn">Refresh from Drive</button>
          </form>
        </div>
      </div>

      <SheetNotice source={source} error={error} />

      {owner ? (
        <p className="notice" style={{ display: "flex", gap: 12, alignItems: "center" }}>
          Showing only <strong>{owner}</strong> from the link.
          <Link className="btn ghost sm" href="/purchases">
            Back to my filter
          </Link>
        </p>
      ) : (
        <PersonFilter
          options={owners.map((p) => ({ value: p, count: orders.filter((o) => (o.owner || UNASSIGNED) === p).length }))}
          selected={[...chosen]}
        />
      )}

      <form className="filters" method="get">
        <input className="input" name="q" placeholder="Search order, item, JP keyword…" defaultValue={sp.q ?? ""} style={{ width: 240 }} />
        <select className="input" name="status" defaultValue={status} aria-label="Status">
          <option value="">All statuses</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className="input" name="supplier" defaultValue={supplier} aria-label="Source">
          <option value="">All sources</option>
          {suppliers.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>

        <input className="input" type="date" name="from" defaultValue={from} aria-label="Purchased from" />
        <input className="input" type="date" name="to" defaultValue={to} aria-label="Purchased to" />
        <button className="btn ghost">Apply</button>
        <Link className="btn ghost" href="/purchases">
          Reset
        </Link>
      </form>

      <nav className="status-chips" aria-label="Status">
        <Link href={statusHref("")} aria-current={!status ? "page" : undefined}>
          All <span className="tab-count">{base.length.toLocaleString("en-US")}</span>
        </Link>
        {statuses
          .filter((s) => statusCount.get(s))
          .map((s) => (
            <Link key={s} href={statusHref(s)} aria-current={status === s ? "page" : undefined}>
              {s} <span className="tab-count">{statusCount.get(s)!.toLocaleString("en-US")}</span>
            </Link>
          ))}
      </nav>

      <div className="card">
        <div className="card-head">
          <h2>
            {rows.length.toLocaleString("en-US")} item{rows.length === 1 ? "" : "s"}
          </h2>
          <span className="hint">Spent {formatMoney(spent)} on bought items · to buy and out of stock not counted</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Purchased</th>
                <th>Sold</th>
                <th>Item</th>
                <th>Category</th>
                <th>Source</th>
                <th>In charge</th>
                <th className="num">Cost</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={9} className="empty">
                    No purchases match these filters.
                  </td>
                </tr>
              )}
              {shown.map((o, i) => (
                <tr key={`${o.orderId}-${i}`}>
                  <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                    <Link href={`/purchases/${encodeURIComponent(o.orderId)}`} className="link">
                      {o.orderId}
                    </Link>
                    {o.orderUrl && (
                      <>
                        {" "}
                        <a href={o.orderUrl} target="_blank" rel="noreferrer" title="Open on eBay" className="link">
                          ↗
                        </a>
                      </>
                    )}
                  </td>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>
                    {o.date ? formatDate(o.date) : "—"}
                  </td>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>
                    {o.soldDate ? formatDate(o.soldDate) : "—"}
                  </td>
                  <td>
                    {o.url ? (
                      <a href={o.url} target="_blank" rel="noreferrer" style={{ textDecoration: "underline", textDecorationColor: "var(--lav-300)" }}>
                        {o.item}
                      </a>
                    ) : (
                      o.item
                    )}
                    {o.jpKeyword && o.jpKeyword !== o.item && (
                      <div className="jp-kw">
                        <a
                          href={`https://jp.mercari.com/search?keyword=${encodeURIComponent(o.jpKeyword)}&status=on_sale`}
                          target="_blank"
                          rel="noreferrer"
                          title="Search on Mercari"
                        >
                          {o.jpKeyword}
                        </a>
                      </div>
                    )}
                  </td>
                  <td className="muted">{o.category}</td>
                  <td>{o.supplier}</td>
                  <td className="muted">{o.owner || "—"}</td>
                  <td className="num" style={{ fontWeight: 700 }}>
                    {o.total ? formatMoney(o.total) : "—"}
                  </td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="filters" style={{ justifyContent: "flex-end", margin: "16px 0 0" }}>
            {page > 1 && (
              <Link className="btn ghost sm" href={pageHref(page - 1)}>
                ← Previous
              </Link>
            )}
            <span className="muted" style={{ fontSize: 13 }}>
              Page {page} of {pages}
            </span>
            {page < pages && (
              <Link className="btn ghost sm" href={pageHref(page + 1)}>
                Next →
              </Link>
            )}
          </div>
        )}
      </div>
    </>
  );
}
