"use client";

import { setActor } from "./actions";

/** "I am …": names decisions made from this browser. */
export default function ActorPicker({ actor, people }: { actor: string; people: string[] }) {
  return (
    <form action={setActor} className="actor-picker">
      <label htmlFor="actor" className="muted">
        I am
      </label>
      <select
        id="actor"
        name="actor"
        className="input"
        defaultValue={actor}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        <option value="">Choose your name…</option>
        {people.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
    </form>
  );
}
