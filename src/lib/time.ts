import "server-only";
import { db } from "./db";
import { dateKey, TIMEZONE } from "./config";

export type Employee = { id: number; name: string; active: boolean };
export type EmployeeStatus = Employee & {
  openSince: Date | null;
  breakSince: Date | null; // on a break started today
  absentToday: string | null;
};
export type TimeEntry = {
  id: number;
  employeeId: number;
  employeeName: string;
  clockIn: Date;
  clockOut: Date | null;
  minutes: number;
};
export type Absence = {
  id: number;
  employeeId: number;
  employeeName: string;
  date: string;
  kind: string;
  note: string | null;
};

export type Availability = {
  id: number;
  employeeName: string;
  available: boolean;
  startsAt: Date;
  endsAt: Date;
  note: string | null;
};

export const ABSENCE_KINDS = ["Sick", "Vacation", "Personal", "Other"] as const;
export type ClockKind = "in" | "break" | "out";

export async function listEmployees(includeInactive = false): Promise<Employee[]> {
  const sql = await db();
  const rows = await sql<Employee>`
    SELECT id, name, active FROM employees
    WHERE ${includeInactive} OR active
    ORDER BY active DESC, name`;
  return rows.map((r) => ({ ...r }));
}

/** Active staff with whether they are clocked in now or absent today. */
export async function employeeStatuses(today: string): Promise<EmployeeStatus[]> {
  const sql = await db();
  const rows = await sql<{
    id: number;
    name: string;
    active: boolean;
    open_since: Date | null;
    last_out: Date | null;
    last_kind: string | null;
    absent_kind: string | null;
  }>`
    SELECT e.id, e.name, e.active,
      (SELECT t.clock_in FROM time_entries t WHERE t.employee_id = e.id AND t.clock_out IS NULL) AS open_since,
      (SELECT t.clock_out FROM time_entries t WHERE t.employee_id = e.id AND t.clock_out IS NOT NULL
         ORDER BY t.clock_out DESC LIMIT 1) AS last_out,
      (SELECT t.end_kind FROM time_entries t WHERE t.employee_id = e.id AND t.clock_out IS NOT NULL
         ORDER BY t.clock_out DESC LIMIT 1) AS last_kind,
      (SELECT a.kind FROM absences a WHERE a.employee_id = e.id AND a.date = ${today}) AS absent_kind
    FROM employees e
    WHERE e.active
    ORDER BY e.name`;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    active: r.active,
    openSince: r.open_since,
    breakSince:
      !r.open_since && r.last_kind === "break" && r.last_out && dateKey(r.last_out) === today ? r.last_out : null,
    absentToday: r.absent_kind,
  }));
}

/** One person's clock right now: open since when, and minutes worked today (an open shift counts up to now). */
export async function myClock(employeeId: number, today: string): Promise<{ openSince: Date | null; minutesToday: number }> {
  const sql = await db();
  const [row] = await sql<{ open_since: Date | null; minutes: number | null }>`
    SELECT
      (SELECT clock_in FROM time_entries WHERE employee_id = ${employeeId} AND clock_out IS NULL) AS open_since,
      (SELECT SUM(EXTRACT(EPOCH FROM (COALESCE(clock_out, NOW()) - clock_in)) / 60) FROM time_entries
        WHERE employee_id = ${employeeId} AND (clock_in AT TIME ZONE ${TIMEZONE})::date = ${today}) AS minutes`;
  return { openSince: row?.open_since ?? null, minutesToday: Number(row?.minutes ?? 0) };
}

export async function getPinHash(employeeId: number): Promise<{ name: string; pinHash: string } | null> {
  const sql = await db();
  const [row] = await sql<{ name: string; pin_hash: string }>`
    SELECT name, pin_hash FROM employees WHERE id = ${employeeId} AND active`;
  return row ? { name: row.name, pinHash: row.pin_hash } : null;
}

export async function clockIn(employeeId: number, at: Date = new Date()): Promise<"ok" | "already-in"> {
  const sql = await db();
  const rows = await sql`
    INSERT INTO time_entries (employee_id, clock_in) VALUES (${employeeId}, ${at})
    ON CONFLICT (employee_id) WHERE clock_out IS NULL DO NOTHING
    RETURNING id`;
  return rows.length ? "ok" : "already-in";
}

/** Ends the open entry, for a break or for the day. Returns the minutes worked, or null when not clocked in. */
export async function clockOut(
  employeeId: number,
  kind: "break" | "out" = "out",
  at: Date = new Date(),
): Promise<number | null> {
  const sql = await db();
  const [row] = await sql<{ minutes: number }>`
    UPDATE time_entries SET clock_out = ${at}, end_kind = ${kind}
    WHERE employee_id = ${employeeId} AND clock_out IS NULL AND clock_in <= ${at}
    RETURNING EXTRACT(EPOCH FROM (clock_out - clock_in)) / 60 AS minutes`;
  return row ? Number(row.minutes) : null;
}

export async function recordAbsence(employeeId: number, date: string, kind: string, note: string | null) {
  const sql = await db();
  await sql`
    INSERT INTO absences (employee_id, date, kind, note)
    VALUES (${employeeId}, ${date}, ${kind}, ${note})
    ON CONFLICT (employee_id, date) DO UPDATE SET kind = EXCLUDED.kind, note = EXCLUDED.note`;
}

export async function deleteAbsence(id: number) {
  const sql = await db();
  await sql`DELETE FROM absences WHERE id = ${id}`;
}

/** Entries whose clock-in falls on a date in [from, to] in the app time zone. */
export async function listEntries(from: string, to: string, employeeId?: number): Promise<TimeEntry[]> {
  const sql = await db();
  const rows = await sql<{ id: number; employee_id: number; name: string; clock_in: Date; clock_out: Date | null; minutes: number }>`
    SELECT t.id, t.employee_id, e.name, t.clock_in, t.clock_out,
      EXTRACT(EPOCH FROM (COALESCE(t.clock_out, NOW()) - t.clock_in)) / 60 AS minutes
    FROM time_entries t JOIN employees e ON e.id = t.employee_id
    WHERE (t.clock_in AT TIME ZONE ${TIMEZONE})::date BETWEEN ${from} AND ${to}
      AND (${employeeId ?? null}::int IS NULL OR t.employee_id = ${employeeId ?? null})
    ORDER BY t.clock_in DESC`;
  return rows.map((r) => ({
    id: r.id,
    employeeId: r.employee_id,
    employeeName: r.name,
    clockIn: r.clock_in,
    clockOut: r.clock_out,
    minutes: Number(r.minutes),
  }));
}

export async function listAbsences(from: string, to: string): Promise<Absence[]> {
  const sql = await db();
  const rows = await sql<{ id: number; employee_id: number; name: string; date: string; kind: string; note: string | null }>`
    SELECT a.id, a.employee_id, e.name, to_char(a.date, 'YYYY-MM-DD') AS date, a.kind, a.note
    FROM absences a JOIN employees e ON e.id = a.employee_id
    WHERE a.date BETWEEN ${from} AND ${to}
    ORDER BY a.date DESC, e.name`;
  return rows.map((r) => ({
    id: r.id,
    employeeId: r.employee_id,
    employeeName: r.name,
    date: r.date,
    kind: r.kind,
    note: r.note,
  }));
}

export async function updateEntry(id: number, clockIn: Date, clockOut: Date | null) {
  const sql = await db();
  await sql`UPDATE time_entries SET clock_in = ${clockIn}, clock_out = ${clockOut} WHERE id = ${id}`;
}

export async function deleteEntry(id: number) {
  const sql = await db();
  await sql`DELETE FROM time_entries WHERE id = ${id}`;
}

export async function addEmployee(name: string, pinHash: string) {
  const sql = await db();
  await sql`INSERT INTO employees (name, pin_hash) VALUES (${name}, ${pinHash})`;
}

export async function setEmployeePin(id: number, pinHash: string) {
  const sql = await db();
  await sql`UPDATE employees SET pin_hash = ${pinHash} WHERE id = ${id}`;
}

export async function setEmployeeActive(id: number, active: boolean) {
  const sql = await db();
  await sql`UPDATE employees SET active = ${active} WHERE id = ${id}`;
  if (!active) {
    await sql`UPDATE time_entries SET clock_out = NOW() WHERE employee_id = ${id} AND clock_out IS NULL`;
  }
}

export async function addAvailability(
  employeeId: number,
  available: boolean,
  startsAt: Date,
  endsAt: Date,
  note: string | null,
) {
  const sql = await db();
  await sql`
    INSERT INTO availability (employee_id, available, starts_at, ends_at, note)
    VALUES (${employeeId}, ${available}, ${startsAt}, ${endsAt}, ${note})`;
}

export async function deleteAvailability(id: number) {
  const sql = await db();
  await sql`DELETE FROM availability WHERE id = ${id}`;
}

/** Availability windows that overlap the dates [from, to] in the app time zone. */
export async function listAvailability(from: string, to: string): Promise<Availability[]> {
  const sql = await db();
  const rows = await sql<{ id: number; name: string; available: boolean; starts_at: Date; ends_at: Date; note: string | null }>`
    SELECT v.id, e.name, v.available, v.starts_at, v.ends_at, v.note
    FROM availability v JOIN employees e ON e.id = v.employee_id
    WHERE (v.ends_at AT TIME ZONE ${TIMEZONE})::date >= ${from}
      AND (v.starts_at AT TIME ZONE ${TIMEZONE})::date <= ${to}
    ORDER BY v.starts_at DESC, e.name`;
  return rows.map((r) => ({
    id: r.id,
    employeeName: r.name,
    available: r.available,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    note: r.note,
  }));
}
