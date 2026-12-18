"use client";

import { createContext, startTransition, useActionState, useContext } from "react";
import { useFormStatus } from "react-dom";

export type ActionState = { error?: string; message?: string; link?: string } | undefined;
export type Action = (previous: ActionState, form: FormData) => Promise<ActionState>;

const Sending = createContext<{ pending: boolean; data?: FormData } | null>(null);
let sent: FormData | undefined; // which button was pressed, so only that one says "Working…"

/** A form that shows what happened: saving, the error, or the success message. */
export function ActionForm({ action, children, className }: { action: Action; children: React.ReactNode; className?: string }) {
  const [state, submit, pending] = useActionState(action, undefined);
  return (
    <form
      className={className}
      // Not `action={submit}`: React would clear the fields, and people would lose what they typed on an error
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        sent = form;
        startTransition(() => submit(form));
      }}
    >
      <Sending value={{ pending, data: pending ? sent : undefined }}>{children}</Sending>
      <div aria-live="polite">
        {state?.error && <p className="mt-3 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
        {state?.message && <p className="mt-3 rounded-md bg-good-soft px-3 py-2 text-sm text-good">{state.message}</p>}
        {state?.link && (
          <p className="mt-2 text-sm">
            <span className="text-muted">Private link, shown once: </span>
            <a className="font-medium break-all underline" href={state.link}>{state.link}</a>
          </p>
        )}
      </div>
    </form>
  );
}

export function Submit({ children, kind = "main", busy, name, value }: {
  children: React.ReactNode; kind?: "main" | "quiet" | "human" | "ai" | "bad"; busy?: string; name?: string; value?: string;
}) {
  const plain = useFormStatus(), rich = useContext(Sending);
  const { pending, data } = rich ?? plain;
  const mine = pending && (!name || data?.get(name) === value);
  return <button type="submit" name={name} value={value} disabled={pending} className={`btn btn-${kind}`}>{mine ? (busy ?? "Working…") : children}</button>;
}
