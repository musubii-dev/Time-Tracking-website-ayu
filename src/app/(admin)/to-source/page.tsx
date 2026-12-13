import Link from "next/link";
import { cookies } from "next/headers";
import SheetNotice from "@/components/SheetNotice";
import { dateKey, formatDate, formatMoney, TIMEZONE } from "@/lib/config";
import { getOrders, orderKey, UNASSIGNED } from "@/lib/sheets";
import { ACTOR_COOKIE, sourcingStates, type Decision } from "@/lib/sourcing";
import { listEmployees } from "@/lib/time";
import ActorPicker from "./ActorPicker";
import SourcingRow, { type RowData } from "./SourcingRow";

const GENERAL = "general";
const ALL = "all";
const VIEWS = [
  { value: "new", label: "To decide" },
  { value: "buy", label: "Buy" },
  { value: "waiting", label: "Waiting for buyer" },
  { value: "cancel", label: "Cancel" },
  { value: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["value"];
const DECISION_LABEL: Record<Decision, string> = { buy: "Buy", waiting: "Waiting for buyer", cancel: "Cancel" };

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

export default async function ToSourcePage({
  searchParams,
}: {
  searchParams: Promise<{ who?: string; view?: string }>;
}) {
  const sp = await searchParams;
  const today = dateKey();
  const store = await cookies();
  const actor = store.get(ACTOR_COOKIE)?.value ?? "";

  const [{ orders, source, error }, employees] = await Promise.all([getOrders(), listEmployees()]);
  const toBuy = orders.filter((o) => o.status === "To buy");
  const states = await sourcingStates(toBuy.map(orderKey));

  const items = toBuy.map((o) => {
    const st = states.get(orderKey(o));
    const assignee = st && st.assignee !== null ? st.assignee : o.owner;
    return { o, st, assignee, decision: st?.decision ?? null };
  });

  const people = [
    ...new Set([
      ...orders.map((o) => o.owner),
      ...employees.map((e) => e.name),
      ...items.map((i) => i.assignee),
    ]),
  ]
    .filter((n) => n && n !== UNASSIGNED)
    .sort((a, b) => a.localeCompare(b));

  const who = sp.who === GENERAL || (sp.who && people.includes(sp.who)) ? sp.who : ALL;
  const view: View = VIEWS.some((v) => v.value === sp.view) ? (sp.view as View) : "new";

  const inWho = (i: (typeof items)[number], w: string) =>
    w === ALL ? true : w === GENERAL ? !i.assignee : i.assignee === w;
  const inView = (i: (typeof items)[number], v: View) =>
    v === "all" ? true : v === "new" ? i.decision === null : i.decision === v;

  const whoTabs = [
    { value: GENERAL, label: "General" },
    { value: ALL, label: "Everyone" },
    ...people.map((p) => ({ value: p, label: p })),
  ].map((t) => ({ ...t, count: items.filter((i) => inWho(i, t.value) && i.decision === null).length }));
  const scoped = items.filter((i) => inWho(i, who));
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

  const rows: RowData[] = shown.map(({ o, st, decision }) => {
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
      note: st?.note ?? "",
      updatedLabel: st
        ? `${decision ? DECISION_LABEL[decision] : "Updated"} by ${st.updatedBy ?? "—"} · ${stamp.format(st.updatedAt)}`
        : "",
    };
  });

  const href = (w: string, v: View) => {
    const p = new URLSearchParams();
    if (w !== ALL) p.set("who", w);
    if (v !== "new") p.set("view", v);
    const s = p.toString();
    return `/to-source${s ? `?${s}` : ""}`;
  };
  const buyTotal = scoped.filter((i) => i.decision === "buy").reduce((s, i) => s + i.o.total, 0);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Need to source</h1>
          <p className="subtitle">
            Sold items not bought yet (Sourced unticked in the sheet). An item leaves this list once Sourced is ticked.
          </p>
        </div>
        <ActorPicker actor={actor} people={people} />
      </div>

      <SheetNotice source={source} error={error} />

      <nav className="who-tabs" aria-label="In charge of">
        {whoTabs.map((t) => (
          <Link key={t.value} href={href(t.value, view)} aria-current={who === t.value ? "page" : undefined}>
            {t.label}
            <span className="tab-count">{t.count}</span>
          </Link>
        ))}
      </nav>

      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap" }}>
          <nav className="view-tabs" aria-label="Decision">
            {viewTabs.map((v) => (
              <Link key={v.value} href={href(who, v.value)} aria-current={view === v.value ? "page" : undefined}>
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
