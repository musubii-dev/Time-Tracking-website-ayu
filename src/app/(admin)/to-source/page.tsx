import Link from "next/link";
import { cookies } from "next/headers";
import SheetNotice from "@/components/SheetNotice";
import { dateKey, formatDate, formatMoney, TIMEZONE } from "@/lib/config";
import { toBuyItems } from "@/lib/needToSource";
import { getOrders, orderKey, UNASSIGNED } from "@/lib/sheets";
import { ACTOR_COOKIE, DECISION_LABEL } from "@/lib/sourcing";
import { listEmployees } from "@/lib/time";
import PersonFilter from "@/components/PersonFilter";
import { requireUser } from "@/lib/auth";
import { myPeopleFilter } from "@/lib/prefs";
import ActorPicker from "./ActorPicker";
import SourcingRow, { type RowData } from "./SourcingRow";

const VIEWS = [
  { value: "new", label: "To decide" },
  { value: "buy", label: "Buy" },
  { value: "bid", label: "Bidding" },
  { value: "waiting", label: "Waiting for buyer" },
  { value: "cancel", label: "Cancel" },
  { value: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["value"];

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

export default async function ToSourcePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const sp = await searchParams;
  const today = dateKey();
  const store = await cookies();
  const user = await requireUser();
  const actor = store.get(ACTOR_COOKIE)?.value ?? "";

  const [{ orders, source, error }, employees] = await Promise.all([getOrders(), listEmployees()]);
  const items = await toBuyItems(orders);

  const people = [
    ...new Set([
      ...orders.map((o) => o.owner),
      ...employees.map((e) => e.name),
      ...items.map((i) => i.assignee),
    ]),
  ]
    .filter((n) => n && n !== UNASSIGNED)
    .sort((a, b) => a.localeCompare(b));

  const view: View = VIEWS.some((v) => v.value === sp.view) ? (sp.view as View) : "new";
  // UNASSIGNED stands for "General": items nobody is in charge of.
  const whoOf = (i: (typeof items)[number]) => i.assignee || UNASSIGNED;
  const inView = (i: (typeof items)[number], v: View) =>
    v === "all" ? true : v === "new" ? i.decision === null : i.decision === v;
  const options = [UNASSIGNED, ...people].map((p) => ({
    value: p,
    label: p === UNASSIGNED ? "General (no one)" : undefined,
    count: items.filter((i) => whoOf(i) === p && i.decision === null).length,
  }));
  const chosen = new Set((await myPeopleFilter()).filter((p) => p === UNASSIGNED || people.includes(p)));
  const scoped = chosen.size ? items.filter((i) => chosen.has(whoOf(i))) : items;
  const viewTabs = VIEWS.map((v) => ({ ...v, count: scoped.filter((i) => inView(i, v.value)).length }));

  const shown = scoped
    .filter((i) => inView(i, view))
    .sort(
      (a, b) =>
        (a.o.sourceBy ?? "9999").localeCompare(b.o.sourceBy ?? "9999") ||
        (a.o.soldDate ?? "").localeCompare(b.o.soldDate ?? ""),
    );

  const stamp = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const rows: RowData[] = shown.map(({ o, st, decision, fromSheet }) => {
    let deadlineLabel = "";
    let deadlineTone: RowData["deadlineTone"] = "";
    if (o.sourceBy) {
      const left = daysBetween(today, o.sourceBy);
      if (left < 0) [deadlineLabel, deadlineTone] = [`Overdue ${-left}d`, "bad"];
      else if (left === 0) [deadlineLabel, deadlineTone] = ["Buy today", "bad"];
      else if (left <= 2) [deadlineLabel, deadlineTone] = [`${left}d left`, "warn"];
      else deadlineLabel = `By ${formatDate(o.sourceBy)}`;
    }
    return {
      key: orderKey(o),
      orderId: o.orderId,
      ebayItemId: o.ebayItemId,
      item: o.item,
      jpKeyword: o.jpKeyword,
      category: o.category,
      url: o.url,
      orderUrl: o.orderUrl,
      cost: o.total,
      costLabel: o.total ? formatMoney(o.total) : "",
      soldLabel: o.soldDate ? `Sold ${formatDate(o.soldDate)}` : "",
      deadlineLabel,
      deadlineTone,
      sheetNote: o.sheetNote,
      comment: o.comment,
      sheetOwner: o.owner,
      assigneeValue: st && st.assignee !== null ? st.assignee : "__sheet",
      decision,
      fromSheet,
      note: st?.note ?? "",
      updatedLabel: fromSheet
        ? `${DECISION_LABEL[decision!]} · from the sheet note`
        : st
          ? `${decision ? DECISION_LABEL[decision] : "Updated"} by ${st.updatedBy ?? "—"} · ${stamp.format(st.updatedAt)}`
          : "",
    };
  });

  const href = (v: View) => (v === "new" ? "/to-source" : `/to-source?view=${v}`);
  const buyTotal = scoped.filter((i) => i.decision === "buy").reduce((s, i) => s + i.o.total, 0);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Need to source</h1>
          <p className="subtitle">
            Sold items not bought yet (Sourced unticked in the sheet). Notes typed in the SKU column such as “ask to cancel”,
            “waiting buyer answer” or “bid” sort items into Cancel, Waiting and Bidding automatically.
          </p>
        </div>
        {user.admin && <ActorPicker actor={actor} people={people} />}
      </div>

      <SheetNotice source={source} error={error} />

      <PersonFilter options={options} selected={[...chosen]} />

      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap" }}>
          <nav className="view-tabs" aria-label="Decision">
            {viewTabs.map((v) => (
              <Link key={v.value} href={href(v.value)} aria-current={view === v.value ? "page" : undefined}>
                {v.label} <span className="tab-count">{v.count}</span>
              </Link>
            ))}
          </nav>
          <span className="hint">
            {view === "buy" && buyTotal ? `Shopping list · est. ${formatMoney(buyTotal)}` : "Most urgent first"}
          </span>
        </div>
        {rows.length === 0 ? (
          <p className="empty">
            {view === "new" ? "Nothing left to decide here. 🎉" : "No items in this list."}
          </p>
        ) : (
          <div className="src-list">
            {rows.map((r) => (
              <SourcingRow key={r.key} row={r} people={people} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
