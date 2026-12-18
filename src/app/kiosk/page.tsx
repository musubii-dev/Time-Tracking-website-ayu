import type { Metadata } from "next";
import { dateKey, TIMEZONE } from "@/lib/config";
import { employeeStatuses } from "@/lib/time";
import KioskClient from "./KioskClient";

export const metadata: Metadata = { title: "Time Clock" };

export default async function KioskPage() {
  const today = dateKey();
  const staff = await employeeStatuses(today);
  const todayLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <KioskClient
      timeZone={TIMEZONE}
      todayLabel={todayLabel}
      staff={staff.map((s) => ({
        id: s.id,
        name: s.name,
        status: s.openSince ? "in" : s.breakSince ? "break" : s.absentToday ? "absent" : "out",
        since: (s.openSince ?? s.breakSince)?.toISOString() ?? null,
        absentKind: s.absentToday,
      }))}
    />
  );
}
