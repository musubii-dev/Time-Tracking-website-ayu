import "server-only";
import { db } from "./db";

/** Cookie holding the name of the person using this browser, for "updated by". */
export const ACTOR_COOKIE = "pd_actor";

export type Decision = "buy" | "bid" | "waiting" | "cancel";
export const DECISIONS: Decision[] = ["buy", "bid", "waiting", "cancel"];
export const DECISION_LABEL: Record<Decision, string> = {
  buy: "Buy",
  bid: "Bidding",
  waiting: "Waiting for buyer",
  cancel: "Cancel",
};

/** Reads a decision from a note typed in the sheet ("ask to cancel", "waiting buyer answer", "bid…"). */
export function sheetDecision(note: string): Decision | null {
  if (!note) return null;
  if (/cancel/i.test(note)) return "cancel";
  if (/wait|answer|reply|respon|ask buyer/i.test(note)) return "waiting";
  if (/\bbid/i.test(note)) return "bid";
  return null;
}

export type SourcingState = {
  decision: Decision | null;
  assignee: string | null; // overrides the sheet's In Charge of when set
  note: string | null;
  updatedBy: string | null;
  updatedAt: Date;
};

export async function sourcingStates(keys: string[]): Promise<Map<string, SourcingState>> {
  const map = new Map<string, SourcingState>();
  if (keys.length === 0) return map;
  const sql = await db();
  const rows = await sql<{
    item_key: string;
    decision: Decision | null;
    assignee: string | null;
    note: string | null;
    updated_by: string | null;
    updated_at: Date;
  }>`SELECT item_key, decision, assignee, note, updated_by, updated_at FROM sourcing WHERE item_key = ANY(${keys})`;
  for (const r of rows) {
    map.set(r.item_key, {
      decision: r.decision,
      assignee: r.assignee,
      note: r.note,
      updatedBy: r.updated_by,
      updatedAt: r.updated_at,
    });
  }
  return map;
}

export async function setDecision(key: string, decision: Decision | null, note: string | null, by: string) {
  const sql = await db();
  await sql`
    INSERT INTO sourcing (item_key, decision, note, updated_by, updated_at)
    VALUES (${key}, ${decision}, ${note}, ${by}, NOW())
    ON CONFLICT (item_key) DO UPDATE
      SET decision = EXCLUDED.decision, note = EXCLUDED.note,
          updated_by = EXCLUDED.updated_by, updated_at = NOW()`;
}

export async function setAssignee(key: string, assignee: string | null, by: string) {
  const sql = await db();
  await sql`
    INSERT INTO sourcing (item_key, assignee, updated_by, updated_at)
    VALUES (${key}, ${assignee}, ${by}, NOW())
    ON CONFLICT (item_key) DO UPDATE
      SET assignee = EXCLUDED.assignee, updated_by = EXCLUDED.updated_by, updated_at = NOW()`;
}
