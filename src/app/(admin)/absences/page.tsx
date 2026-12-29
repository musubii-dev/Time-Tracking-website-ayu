import { requireAdmin } from "@/lib/auth";
import ActionForm from "@/components/ActionForm";
import { addDays, dateKey, dayOrNight, formatDate, formatTime, isDateKey, toLocalInput } from "@/lib/config";
import { ABSENCE_KINDS, listAbsences, listAvailability, listEmployees } from "@/lib/time";
import { addAbsence, addAvail, logTime, removeAbsence, removeAvail } from "../actions";

type Search = { from?: string; to?: string };

const tone: Record<string, string> = { Sick: "bad", Vacation: "info", Personal: "warn", Other: "" };

export default async function AbsencesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const sp = await searchParams;
  const today = dateKey();
  const from = isDateKey(sp.from) ? sp.from : addDays(today, -30);
  const to = isDateKey(sp.to) ? sp.to : addDays(today, 30);
  const [employees, absences, avail] = await Promise.all([
    listEmployees(),
    listAbsences(from, to),
    listAvailability(from, to),
  ]);
  const now = toLocalInput(new Date());
  const when = (d: Date) => `${formatDate(d)} ${formatTime(d)}`;
  const personSelect = (
    <label className="field">
      Person
      <select className="input" name="employeeId" required defaultValue="">
        <option value="" disabled>
          Choose…
        </option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
    </label>
  );

  const byKind = ABSENCE_KINDS.map((k) => ({ kind: k, count: absences.filter((a) => a.kind === k).length }));

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Absences &amp; availability</h1>
          <p className="subtitle">
            {formatDate(from)} – {formatDate(to)} · staff can also clock in, take a break, clock out or mark themselves
            absent on the time clock
          </p>
        </div>
      </div>

      <section className="grid grid-4" style={{ marginBottom: 20 }}>
        {byKind.map((k) => (
          <div className="card stat" key={k.kind}>
            <div className="stat-top">
              <span className={`badge ${tone[k.kind]}`}>{k.kind}</span>
            </div>
            <div className="stat-value">{k.count}</div>
            <div className="stat-foot">day{k.count === 1 ? "" : "s"} in this period</div>
          </div>
        ))}
      </section>

      <section className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <h2>Record an absence</h2>
        </div>
        <ActionForm action={addAbsence}>
          {personSelect}
          <label className="field">
            Date
            <input className="input" type="date" name="date" defaultValue={today} required />
          </label>
          <label className="field">
            Reason
            <select className="input" name="kind" defaultValue="Sick">
              {ABSENCE_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label className="field" style={{ flex: 1, minWidth: 180 }}>
            Note
            <input className="input" name="note" maxLength={300} placeholder="Optional" />
          </label>
          <button className="btn">Save</button>
        </ActionForm>
      </section>

      <section className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <h2>Log time: in, break, out</h2>
          <span className="hint">Work time counts from In until Break or Out</span>
        </div>
        <ActionForm action={logTime}>
          {personSelect}
          <label className="field">
            Type
            <select className="input" name="kind" defaultValue="in">
              <option value="in">In</option>
              <option value="break">Break</option>
              <option value="out">Out (laptop off)</option>
            </select>
          </label>
          <label className="field">
            Time
            <input className="input" type="datetime-local" name="at" defaultValue={now} required />
          </label>
          <button className="btn">Save</button>
        </ActionForm>
      </section>

      <section className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <h2>Availability</h2>
          <span className="hint">Day = starts 06:00–17:59, Night = other times</span>
        </div>
        <ActionForm action={addAvail}>
          {personSelect}
          <label className="field">
            Status
            <select className="input" name="available" defaultValue="no">
              <option value="no">Not available</option>
              <option value="yes">Available</option>
            </select>
          </label>
          <label className="field">
            From
            <input className="input" type="datetime-local" name="start" defaultValue={now} required />
          </label>
          <label className="field">
            To
            <input className="input" type="datetime-local" name="end" required />
          </label>
          <label className="field" style={{ flex: 1, minWidth: 160 }}>
            Note
            <input className="input" name="note" maxLength={300} placeholder="Optional" />
          </label>
          <button className="btn">Save</button>
        </ActionForm>
      </section>

      <form className="filters" method="get">
        <input className="input" type="date" name="from" defaultValue={from} aria-label="From" />
        <input className="input" type="date" name="to" defaultValue={to} aria-label="To" />
        <button className="btn ghost">Apply</button>
      </form>

      <section className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Name</th>
                <th>Reason</th>
                <th>Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {absences.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty">
                    No absences in this period.
                  </td>
                </tr>
              )}
              {absences.map((a) => (
                <tr key={a.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{formatDate(a.date)}</td>
                  <td style={{ fontWeight: 700 }}>{a.employeeName}</td>
                  <td>
                    <span className={`badge ${tone[a.kind] ?? ""}`}>{a.kind}</span>
                  </td>
                  <td className="muted">{a.note ?? "—"}</td>
                  <td className="num">
                    <form action={removeAbsence}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="btn danger sm">Remove</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: 20 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th>Name</th>
                <th>Status</th>
                <th>Day / night</th>
                <th>Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {avail.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    No availability set in this period.
                  </td>
                </tr>
              )}
              {avail.map((a) => (
                <tr key={a.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{when(a.startsAt)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{when(a.endsAt)}</td>
                  <td style={{ fontWeight: 700 }}>{a.employeeName}</td>
                  <td>
                    <span className={`badge ${a.available ? "good" : "bad"}`}>
                      {a.available ? "Available" : "Not available"}
                    </span>
                  </td>
                  <td>{dayOrNight(a.startsAt) === "Day" ? "☀️ Day" : "🌙 Night"}</td>
                  <td className="muted">{a.note ?? "—"}</td>
                  <td className="num">
                    <form action={removeAvail}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="btn danger sm">Remove</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
