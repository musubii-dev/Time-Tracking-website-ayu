import "server-only";
import { orderKey, type Order } from "./sheets";
import { sheetDecision, sourcingStates, type Decision, type SourcingState } from "./sourcing";

export type ToBuyItem = {
  o: Order;
  st: SourcingState | undefined;
  assignee: string; // "" = General
  decision: Decision | null; // website decision, else the one read from the sheet note
  fromSheet: boolean; // decision comes from the sheet note, nobody set it on the website
};

/** Items not bought yet, with the website's assignment and decision applied. */
export async function toBuyItems(orders: Order[]): Promise<ToBuyItem[]> {
  const toBuy = orders.filter((o) => o.status === "To buy");
  const states = await sourcingStates(toBuy.map(orderKey));
  return toBuy.map((o) => {
    const st = states.get(orderKey(o));
    const web = st?.decision ?? null;
    const fromNote = web ? null : sheetDecision(o.sheetNote);
    return {
      o,
      st,
      assignee: st && st.assignee !== null ? st.assignee : o.owner,
      decision: web ?? fromNote,
      fromSheet: !web && fromNote !== null,
    };
  });
}

/** Days from today until the buy-by date (negative = overdue). */
export function daysLeft(item: ToBuyItem, today: string): number | null {
  if (!item.o.sourceBy) return null;
  return Math.round((Date.parse(item.o.sourceBy) - Date.parse(today)) / 86400000);
}

/** Lower = needs attention sooner: cancel, then waiting for buyer, then bidding, then overdue / due soon. */
export function urgency(item: ToBuyItem, today: string): number {
  const rank: Record<string, number> = { cancel: 0, waiting: 1, bid: 2 };
  if (item.decision && item.decision in rank) return rank[item.decision];
  const left = daysLeft(item, today);
  if (left !== null && left <= 0) return 3;
  if (item.decision === null) return 4;
  return 5; // decided "buy"
}
