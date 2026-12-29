"use server";

import { requireUser } from "@/lib/auth";
import { setPeopleFilter } from "@/lib/prefs";

/** Saves the signed-in user's person filter; it applies on every page that filters by person. */
export async function savePeopleFilter(people: string[]) {
  const user = await requireUser();
  const clean = [...new Set(people.filter((p) => typeof p === "string").map((p) => p.trim().slice(0, 80)))]
    .filter(Boolean)
    .slice(0, 50);
  await setPeopleFilter(user.key, clean);
}
