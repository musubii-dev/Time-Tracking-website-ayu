import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import {
  addDays,
  dateKey,
  formatDate,
  formatHours,
  formatTime,
  isDateKey,
  startOfWeek,
  toLocalInput,
} from "@/lib/config";
import { listAbsences, listEmployees, listEntries } from "@/lib/time";
import EntryRow from "./EntryRow";

type Search = { from?: string; to?: string; employee?: string };

export default async function TimesheetsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const sp = await searchParams;
  const today = dateKey();
  const from = isDateKey(sp.from) ? sp.from : startOfWeek(today);
  const to = isDateKey(sp.to) ? sp.to : addDays(from, 6);
  const employeeId = sp.employee ? Number(sp.employee) || undefined : undefined;

  const [employees, entries, absences] = await Promise.all([
    listEmployees(true),
    listEntries(from, to, employeeId),
    listAbsences(from, to),
  ]);

  const shownEmployees = employees.filter((e) => (employeeId ? e.id === employeeId : e.active));
  const summary = shownEmployees.map((e) => {
    const mine = entries.filter((t) => t.employeeId === e.id);
    return {
      ...e,
      minutes: mine.reduce((s, t) => s + t.minutes, 0),
      days: new Set(mine.map((t) => dateKey(t.clockIn))).size,
      absences: absences.filter((a) => a.employeeId === e.id).length,
      open: mine.some((t) => !t.clockOut),
    };
  });
  const totalMinutes = summary.reduce((s, e) => s + e.minutes, 0);

  const prevFrom = addDays(from, -7);
  const nextFrom = addDays(from, 7);
  const qs = (f: string, t: string) =>
    `?from=${f}&to=${t}${employeeId ? `&employee=${employeeId}` : ""}`;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Timesheets</h1>
          <p className="subtitle">
            {formatDate(from)} – {formatDate(to)} · {formatHours(totalMinutes)} total
          </p>
        </div>
        <a className="btn" href={`/timesheets/export?from=${from}&to=${to}`}>
          Export CSV
        </a>
      </div>

      <form className="filters" method="get">
        <Link className="btn ghost" href={qs(prevFrom, addDays(prevFrom, 6))} aria-label="Previous week">
          ←
        </Link>
        <Link className="btn ghost" href={qs(startOfWeek(today), addDays(startOfWeek(today), 6))}>
          This week
        </Link>
        <Link className="btn ghost" href={qs(nextFrom, addDays(nextFrom, 6))} aria-label="Next week">
          →
        </Link>
        <input className="input" type="date" name="from" defaultValue={from} aria-label="From" />
        <input className="input" type="date" name="to" defaultValue={to} aria-label="To" />
        <select className="input" name="employee" defaultValue={employeeId ?? ""} aria-label="Person">
          <option value="">Everyone</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
              {e.active ? "" : " (inactive)"}
            </option>
          ))}
        </select>
        <button className="btn ghost">Apply</button>
      </form>

      <section className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <h2>Hours by person</h2>
          <span className="hint">Open shifts count up to now</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th className="num">Days worked</th>
                <th className="num">Absences</th>
                <th className="num">Hours</th>
                <th>Now</th>
              </tr>
            </thead>
            <tbody>
              {summary.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    No staff yet. <Link href="/staff" style={{ textDecoration: "underline" }}>Add people</Link>
                  </td>
                </tr>
              )}
              {summary.map((e) => (
                <tr key={e.id}>
                  <td style={{ fontWeight: 700 }}>
                    <Link href={qs(from, to).replace(/&employee=\d+/, "") + `&employee=${e.id}`}>{e.name}</Link>
                  </td>
                  <td className="num">{e.days}</td>
                  <td className="num">{e.absences}</td>
                  <td className="num" style={{ fontWeight: 700 }}>
                    {formatHours(e.minutes)}
                  </td>
                  <td>{e.open ? <span className="badge good">Clocked in</span> : <span className="badge">Out</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Shifts</h2>
          <span className="hint">{entries.length} entries · edit to fix a missed clock-out</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Day</th>
                <th className="num">In</th>
                <th className="num">Out</th>
                <th className="num">Duration</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    No shifts in this period.
                  </td>
                </tr>
              )}
              {entries.map((t) => (
                <EntryRow
                  key={t.id}
                  id={t.id}
                  name={t.employeeName}
                  day={formatDate(t.clockIn)}
                  clockIn={toLocalInput(t.clockIn)}
                  clockOut={toLocalInput(t.clockOut)}
                  inLabel={formatTime(t.clockIn)}
                  outLabel={formatTime(t.clockOut)}
                  duration={formatHours(t.minutes)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
