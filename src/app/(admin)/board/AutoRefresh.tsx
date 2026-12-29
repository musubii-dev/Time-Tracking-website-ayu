"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY_MS = 2 * 60_000;

/** Re-reads the board every 2 minutes while it's open, so new orders and their photos appear without a reload. */
export default function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (document.hidden) return;
      // Don't pull the page out from under someone typing a note or using a dropdown / popup.
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (document.querySelector("dialog[open], .pfilter-pop")) return;
      router.refresh();
    };
    const id = window.setInterval(tick, EVERY_MS);
    const onShow = () => !document.hidden && tick();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [router]);
  return null;
}
