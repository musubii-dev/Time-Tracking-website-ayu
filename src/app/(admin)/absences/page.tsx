import ActionForm from "@/components/ActionForm";
import { addDays, dateKey, formatDate, isDateKey } from "@/lib/config";
import { ABSENCE_KINDS, listAbsences, listEmployees } from "@/lib/time";
import { addAbsence, removeAbsence } from "../actions";

type Search = { from?: string; to?: string };

const tone: Record<string, string> = { Sick: "bad", Vacation: "info", Personal: "warn", Other: "" };

export default async function AbsencesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const today = dateKey();
  const from = isDateKey(sp.from) ? sp.from : addDays(today, -30);
  const to = isDateKey(sp.to) ? sp.to : addDays(today, 30);
  const [employees, absences] = await Promise.all([listEmployees(), listAbsences(from, to)]);

  const byKind = ABSENCE_KINDS.map((k) => ({ kind: k, count: absences.filter((a) => a.kind === k).length }));

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Absences</h1>
          <p className="subtitle">
            {formatDate(from)} – {formatDate(to)} · staff can also mark themselves absent on the time clock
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
    </>
  );
}
