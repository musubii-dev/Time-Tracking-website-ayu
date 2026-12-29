"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { sendDiscord } from "@/lib/alerts";
import { redirect } from "next/navigation";
import { ACTOR_COOKIE, DECISIONS, setAssignee, setDecision, type Decision } from "@/lib/sourcing";

/** Staff act as themselves; the shared admin login uses the name picked on the page. */
async function actor(): Promise<string> {
  const user = await requireUser();
  if (!user.admin) return user.name;
  const store = await cookies();
  return store.get(ACTOR_COOKIE)?.value || "Admin";
}

function validKey(key: string) {
  return key.length > 0 && key.length <= 200 && key.includes("|");
}

export async function decide(form: FormData) {
  await requireUser();
  const key = String(form.get("key") ?? "");
  const raw = String(form.get("decision") ?? "");
  const decision = (DECISIONS as string[]).includes(raw) ? (raw as Decision) : null;
  const note = String(form.get("note") ?? "").trim().slice(0, 500) || null;
  if (!validKey(key)) return;
  await setDecision(key, decision, note, await actor());
  revalidatePath("/board");
}

export async function assign(form: FormData) {
  await requireUser();
  const key = String(form.get("key") ?? "");
  const value = String(form.get("assignee") ?? "");
  if (!validKey(key)) return;
  // "__sheet" = follow the sheet's In Charge of; "" = General (nobody); otherwise a name.
  const assignee = value === "__sheet" ? null : value.slice(0, 80);
  await setAssignee(key, assignee, await actor());
  revalidatePath("/board");
}

export async function setActor(form: FormData) {
  await requireUser();
  const name = String(form.get("actor") ?? "").trim().slice(0, 80);
  const store = await cookies();
  if (name) {
    store.set(ACTOR_COOKIE, name, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  } else {
    store.delete(ACTOR_COOKIE);
  }
  revalidatePath("/board");
}

export async function testDiscord() {
  await requireAdmin();
  let ok = true;
  try {
    await sendDiscord(["✅ Test from the purchase dashboard – alerts will appear in this channel."]);
  } catch (e) {
    console.error("[discord test]", e instanceof Error ? e.message : e);
    ok = false;
  }
  redirect(`/board?sent=${ok ? 1 : 0}`);
}
