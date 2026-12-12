"use client";

import { useActionState, useRef } from "react";

type Result = { ok: boolean; message: string } | null;

/** A form bound to a server action that returns { ok, message }; clears itself on success. */
export default function ActionForm({
  action,
  children,
  className = "form-row",
}: {
  action: (prev: Result, form: FormData) => Promise<Result>;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<Result, FormData>(async (prev, form) => {
    const r = await action(prev, form);
    if (r?.ok) ref.current?.reset();
    return r;
  }, null);
  return (
    <form ref={ref} action={formAction} className={className} aria-busy={pending}>
      {children}
      {state && (
        <span role="status" style={{ fontSize: 13, fontWeight: 600, color: state.ok ? "var(--good)" : "var(--bad)" }}>
          {state.message}
        </span>
      )}
    </form>
  );
}
