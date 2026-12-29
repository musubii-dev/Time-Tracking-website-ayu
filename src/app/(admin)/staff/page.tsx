import { requireAdmin } from "@/lib/auth";
import ActionForm from "@/components/ActionForm";
import { listEmployees } from "@/lib/time";
import { addStaff, enrollKiosk, resetPin, toggleStaff } from "../actions";

export default async function StaffPage() {
  await requireAdmin();
  const employees = await listEmployees(true);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Staff</h1>
          <p className="subtitle">People who use the time clock. Each person signs in with their own PIN.</p>
        </div>
      </div>

      <section className="grid grid-main" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-head">
            <h2>Add a person</h2>
          </div>
          <ActionForm action={addStaff}>
            <label className="field" style={{ flex: 1, minWidth: 180 }}>
              Name
              <input className="input" name="name" required maxLength={80} />
            </label>
            <label className="field">
              PIN (4–8 digits)
              <input
                className="input"
                name="pin"
                required
                inputMode="numeric"
                pattern="\d{4,8}"
                autoComplete="off"
                style={{ width: 150 }}
              />
            </label>
            <button className="btn">Add</button>
          </ActionForm>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Time clock device</h2>
          </div>
          <p className="subtitle" style={{ marginTop: 0, marginBottom: 16 }}>
            Open this on the shared tablet or PC. It stays signed in as a time clock for about a year, without admin
            access.
          </p>
          <form action={enrollKiosk}>
            <button className="btn">Use this device as the time clock</button>
          </form>
        </div>
      </section>

      <section className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Reset PIN</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {employees.length === 0 && (
                <tr>
                  <td colSpan={4} className="empty">
                    No staff yet. Add your first person above.
                  </td>
                </tr>
              )}
              {employees.map((e) => (
                <tr key={e.id}>
                  <td style={{ fontWeight: 700 }}>{e.name}</td>
                  <td>{e.active ? <span className="badge good">Active</span> : <span className="badge">Inactive</span>}</td>
                  <td>
                    <ActionForm action={resetPin}>
                      <input type="hidden" name="id" value={e.id} />
                      <input
                        className="input"
                        name="pin"
                        placeholder="New PIN"
                        required
                        inputMode="numeric"
                        pattern="\d{4,8}"
                        autoComplete="off"
                        style={{ width: 120 }}
                        aria-label={`New PIN for ${e.name}`}
                      />
                      <button className="btn ghost sm">Set</button>
                    </ActionForm>
                  </td>
                  <td className="num">
                    <form action={toggleStaff}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="active" value={String(!e.active)} />
                      <button className={`btn sm ${e.active ? "danger" : "ghost"}`}>
                        {e.active ? "Deactivate" : "Reactivate"}
                      </button>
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
