import { isAdmin } from "@/lib/auth";
import { addDays, dateKey, isDateKey, startOfWeek, TIMEZONE } from "@/lib/config";
import { listAbsences, listEntries } from "@/lib/time";

function csv(v: string | number) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const url = new URL(request.url);
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const from = isDateKey(fromParam) ? fromParam : startOfWeek(dateKey());
  const to = isDateKey(toParam) ? toParam : addDays(from, 6);

  const [entries, absences] = await Promise.all([listEntries(from, to), listAbsences(from, to)]);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const stamp = (d: Date) => fmt.format(d).replace(", ", " ");
  const lines = [["Type", "Name", "Date", "Clock in", "Clock out", "Hours", "Absence reason", "Note"].join(",")];
  for (const e of entries.slice().reverse()) {
    lines.push(
      [
        "Shift",
        e.employeeName,
        dateKey(e.clockIn),
        stamp(e.clockIn),
        e.clockOut ? stamp(e.clockOut) : "",
        (e.minutes / 60).toFixed(2),
        "",
        "",
      ]
        .map(csv)
        .join(","),
    );
  }
  for (const a of absences) {
    lines.push(["Absence", a.employeeName, a.date, "", "", "", a.kind, a.note ?? ""].map(csv).join(","));
  }
  return new Response(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="timesheet_${from}_to_${to}.csv"`,
    },
  });
}
