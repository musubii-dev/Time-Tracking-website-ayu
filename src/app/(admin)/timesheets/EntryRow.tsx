"use client";

import { useActionState, useState } from "react";
import { editEntry, removeEntry, type FormResult } from "../actions";

export default function EntryRow({
  id,
  name,
  day,
  clockIn,
  clockOut,
  inLabel,
  outLabel,
  duration,
}: {
  id: number;
  name: string;
  day: string;
  clockIn: string;
  clockOut: string;
  inLabel: string;
  outLabel: string;
  duration: string;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<FormResult, FormData>(async (prev, form) => {
    const r = await editEntry(prev, form);
    if (r?.ok) setEditing(false);
    return r;
  }, null);

  if (!editing) {
    return (
      <tr>
        <td style={{ fontWeight: 700 }}>{name}</td>
        <td className="muted">{day}</td>
        <td className="num">{inLabel}</td>
        <td className="num">{clockOut ? outLabel : <span className="badge good">Working</span>}</td>
        <td className="num">{duration}</td>
        <td className="num">
          <button className="btn ghost sm" onClick={() => setEditing(true)}>
            Edit
          </button>
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td style={{ fontWeight: 700 }}>{name}</td>
      <td colSpan={5}>
        <form action={action} className="form-row">
          <input type="hidden" name="id" value={id} />
          <label className="field">
            Clock in
            <input className="input" type="datetime-local" name="clockIn" defaultValue={clockIn} required />
          </label>
          <label className="field">
            Clock out
            <input className="input" type="datetime-local" name="clockOut" defaultValue={clockOut} />
          </label>
          <button className="btn sm" disabled={pending}>
            Save
          </button>
          <button type="button" className="btn ghost sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
          <button
            className="btn danger sm"
            formAction={removeEntry}
            formNoValidate
            onClick={(e) => {
              if (!confirm("Delete this time entry?")) e.preventDefault();
            }}
          >
            Delete
          </button>
          {state && !state.ok && <span style={{ color: "var(--bad)", fontSize: 13 }}>{state.message}</span>}
        </form>
      </td>
    </tr>
  );
}
