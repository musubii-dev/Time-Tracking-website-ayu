"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { sendDiscord } from "@/lib/alerts";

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
