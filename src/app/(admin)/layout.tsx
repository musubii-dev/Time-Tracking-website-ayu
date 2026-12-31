import Sidebar from "@/components/Sidebar";
import type { MyClock } from "@/components/ClockBox";
import { requireUser } from "@/lib/auth";
import { dateKey, formatHours, TIMEZONE } from "@/lib/config";
import { myClock } from "@/lib/time";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  let clock: MyClock | undefined;
  if (!user.admin) {
    const c = await myClock(user.id, dateKey());
    clock = {
      openSince: c.openSince?.toISOString() ?? null,
      since: c.openSince ? c.openSince.toLocaleTimeString("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }) : null,
      today: formatHours(c.minutesToday),
    };
  }
  return (
    <div className="shell">
      <Sidebar user={{ name: user.name, admin: user.admin }} clock={clock} />
      <main className="main">{children}</main>
    </div>
  );
}
