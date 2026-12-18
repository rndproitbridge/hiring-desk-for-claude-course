"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-5 py-24">
      <h1 className="text-3xl tracking-[-0.03em]">This page did not load</h1>
      <p className="mt-3 text-muted">If it keeps happening, open <a className="link text-ink" href="/setup">the setup check</a> to see whether the database is running.</p>
      <button onClick={reset} className="btn btn-main mt-8">Try again</button>
    </main>
  );
}
