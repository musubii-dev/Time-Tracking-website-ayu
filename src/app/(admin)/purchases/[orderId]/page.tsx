import Link from "next/link";
import { notFound } from "next/navigation";
import StatusBadge from "@/components/StatusBadge";
import { formatDate, formatMoney } from "@/lib/config";
import { getOrders, hasRealProfit } from "@/lib/sheets";

/** One eBay order as a receipt: who handles it, where it was bought, its items and the money. */
export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const id = decodeURIComponent(orderId);
  const { orders } = await getOrders();
  const items = orders.filter((o) => o.orderId === id);
  if (items.length === 0) notFound();

  const first = items[0];
  const owners = [...new Set(items.map((o) => o.owner).filter(Boolean))].join(", ") || "Unassigned";
  const sites = [...new Set(items.map((o) => o.supplier).filter((s) => s !== "—"))].join(", ") || "—";
  const cost = items.reduce((s, o) => s + o.total, 0);
  const revenue = items.reduce((s, o) => s + o.revenue, 0);
  const real = items.every(hasRealProfit);
  const profit = items.reduce((s, o) => s + o.profit, 0);
  const profitTax = items.reduce((s, o) => s + o.profitTax, 0);
  const shipBy = items.map((o) => o.shipBy).find(Boolean);
  const bought = items.map((o) => o.date).find(Boolean);

  return (
    <article className="receipt card">
      <header className="receipt-head">
        <div>
          <h1>Order {id}</h1>
          <p>{first.soldDate ? `Sold ${formatDate(first.soldDate)}` : "Sold date not set"}</p>
        </div>
        <Link href="/purchases" className="btn ghost sm">
          ← Purchases
        </Link>
      </header>

      <section className="receipt-info">
        <div>
          <h2>In charge</h2>
          <p>{owners}</p>
          <p>{shipBy ? `Ship by ${formatDate(shipBy)}` : "No ship-by date"}</p>
          {first.sourcingType && <p>{first.sourcingType}</p>}
        </div>
        <div>
          <h2>Bought from</h2>
          <p>{sites}</p>
          <p>{bought ? `Bought ${formatDate(bought)}` : "Not bought yet"}</p>
          {first.orderUrl && (
            <p>
              <a href={first.orderUrl} target="_blank" rel="noreferrer">
                Open on eBay ↗
              </a>
            </p>
          )}
        </div>
      </section>

      <div className="receipt-title">
        <h2>Order Details</h2>
        <span>
          {items.length} item{items.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="receipt-body">
        <ul className="receipt-items">
          {items.map((o) => (
            <li key={o.ebayItemId || o.item}>
              <h3>
                {o.url ? (
                  <a href={o.url} target="_blank" rel="noreferrer">
                    {o.item}
                  </a>
                ) : (
                  o.item
                )}
              </h3>
              <dl>
                <div>
                  <dt>status :</dt>
                  <dd>
                    <StatusBadge status={o.status} />
                  </dd>
                </div>
                <div>
                  <dt>site :</dt>
                  <dd>{o.supplier}</dd>
                </div>
                <div>
                  <dt>eBay item :</dt>
                  <dd>{o.ebayItemId || "—"}</dd>
                </div>
                <div>
                  <dt>cost :</dt>
                  <dd>{o.total ? formatMoney(o.total) : "—"}</dd>
                </div>
                {o.jpKeyword && o.jpKeyword !== o.item && (
                  <div className="wide">
                    <dt>JP keyword :</dt>
                    <dd>{o.jpKeyword}</dd>
                  </div>
                )}
                {(o.sheetNote || o.comment) && (
                  <div className="wide">
                    <dt>note :</dt>
                    <dd>{[o.sheetNote, o.comment].filter(Boolean).join(" · ")}</dd>
                  </div>
                )}
              </dl>
            </li>
          ))}
        </ul>

        <aside className="receipt-sum">
          <div>
            <span>revenue :</span>
            <strong>{formatMoney(revenue)}</strong>
          </div>
          <div>
            <span>product cost :</span>
            <strong>{cost ? formatMoney(cost) : "—"}</strong>
          </div>
          <div>
            <span>profit w/Tax :</span>
            <strong>{real ? formatMoney(profitTax) : "—"}</strong>
          </div>
          <hr />
          <div className="total">
            <span>Profit :</span>
            <strong style={profit < 0 ? { color: "var(--bad)" } : undefined}>
              {real ? formatMoney(profit) : "Not bought yet"}
            </strong>
          </div>
        </aside>
      </div>
    </article>
  );
}
