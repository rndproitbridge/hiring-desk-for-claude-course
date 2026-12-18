import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { Logo } from "@/components/ui";
import { env } from "@/lib/env";

export const metadata = { title: "Setup check" };
export const dynamic = "force-dynamic";

type Check = { name: string; ok: boolean; fix: string };

// Says what is missing, never what a key contains.
async function runChecks(): Promise<Check[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const checks: Check[] = [{
    name: "Node.js 22.12 or newer", ok: Number(process.versions.node.split(".")[0]) >= 22, fix: "Install Node 24 from nodejs.org.",
  }, {
    name: "Supabase keys in .env", ok: !!url && !!key, fix: "Copy the project URL and publishable key from Supabase (Project Settings, API Keys) into .env. For a local database instead, run `npm run db:start`, then `npm run env:local`.",
  }];
  if (url && key) {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await db.from("jobs").select("id").limit(1).then((r) => r, () => ({ data: null, error: true }));
    checks.push({ name: "Database answers and has its tables", ok: !error, fix: "Apply the 3 files in supabase/migrations to the project, in order. For a local database, run `npm run db:reset`." });
    if (!error) checks.push({ name: "Demo data loaded", ok: !!data?.length, fix: "Put the project's secret key in .env as SUPABASE_SECRET_KEY, then run `npm run seed` on your computer." });
  }
  checks.push({ name: "AI agent account secret", ok: !!process.env.AGENT_ACCOUNT_SECRET, fix: "Run `npm run env:local`, then `npm run seed`." });

  const apiKey = env.anthropicKey();
  let claude: Check = { name: "Claude API key in .env", ok: false, fix: "Create a key in the Anthropic Console, set a monthly limit, and add it as ANTHROPIC_API_KEY. Then restart `npm run dev`." };
  if (apiKey) {
    // Looking up a model is free, and proves the key works.
    const problem = await new Anthropic({ apiKey, maxRetries: 0, timeout: 8000 }).models.retrieve(env.model()).then(() => null, (e: unknown) => e);
    claude = {
      name: `Claude accepts the key and offers ${env.model()}`, ok: !problem,
      fix: problem instanceof Anthropic.AuthenticationError ? "Claude did not accept this key. Copy it again from the Console."
        : problem instanceof Anthropic.NotFoundError ? "Check ANTHROPIC_MODEL in .env." : "Could not reach Claude. Check the internet connection.",
    };
  }
  return [...checks, claude];
}

export default async function SetupPage() {
  const checks = await runChecks();
  const missing = checks.filter((c) => !c.ok).length;
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <Logo />
      <h1 className="mt-10 text-3xl tracking-[-0.03em]">Setup check</h1>
      <p className="mt-2 text-muted">{missing ? `${missing} thing${missing > 1 ? "s" : ""} to fix. Reload this page after each one.` : "Everything is ready."}</p>
      <ul className="mt-8 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
        {checks.map((c) => (
          <li key={c.name} className="flex gap-3 px-5 py-4" data-ok={c.ok}>
            <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${c.ok ? "bg-good" : "bg-bad"}`}>{c.ok ? "✓" : "!"}</span>
            <div>
              <p className="font-medium">{c.name}<span className="sr-only">: {c.ok ? "ready" : "needs fixing"}</span></p>
              {!c.ok && <p className="mt-0.5 text-sm text-muted">{c.fix.split("`").map((part, i) => (i % 2 ? <code key={i} className="rounded bg-paper px-1.5 py-0.5 text-ink">{part}</code> : part))}</p>}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
