import "server-only";
import { requireUser } from "./auth";
import { db } from "./db";

/** The people a user filters to on every page; empty = everyone. */
export async function getPeopleFilter(userKey: string): Promise<string[]> {
  const sql = await db();
  const [row] = await sql<{ people: string[] }>`SELECT people FROM user_prefs WHERE user_key = ${userKey}`;
  return row?.people ?? [];
}

export async function setPeopleFilter(userKey: string, people: string[]) {
  const sql = await db();
  await sql`
    INSERT INTO user_prefs (user_key, people) VALUES (${userKey}, ${people})
    ON CONFLICT (user_key) DO UPDATE SET people = EXCLUDED.people, updated_at = NOW()`;
}

/** The signed-in user's saved person filter. */
export async function myPeopleFilter(): Promise<string[]> {
  return getPeopleFilter((await requireUser()).key);
}
