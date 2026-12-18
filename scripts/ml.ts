// npm run ml:setup   create ml/.venv and install scikit-learn
// npm run ml:train   train, evaluate and write ml/report.json
// npm run ml:score   score the demo applicants' redacted CVs and save the scores
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const python = path.join("ml", ".venv", ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));
function run(program: string, args: string[], input?: string) {
  const r = spawnSync(program, args, { input, encoding: "utf8", stdio: [input ? "pipe" : "inherit", input ? "pipe" : "inherit", "inherit"] });
  if (r.status !== 0) process.exit(r.status ?? 1);
  return r.stdout;
}
const stop = (message: string): never => { console.error(message); process.exit(1); };

async function score() {
  if (!existsSync("ml/model.joblib")) stop("There is no trained model yet. Run: npm run ml:train");
  const jobs = JSON.parse(readFileSync("ml/data/jobs.json", "utf8")) as Record<string, { title: string }>;
  const keyOf = new Map(Object.entries(jobs).map(([key, j]) => [j.title, key]));
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.from("applications").select("id, company_id, jobs(title), cv_redactions(redacted_text)");
  if (error) throw error;
  const rows = (data as unknown as { id: string; company_id: string; jobs: { title: string }; cv_redactions: { redacted_text: string } | null }[])
    .flatMap((a) => a.cv_redactions && keyOf.has(a.jobs.title) ? [{ id: a.id, company: a.company_id, job: keyOf.get(a.jobs.title)!, cv: a.cv_redactions.redacted_text }] : []);
  if (!rows.length) stop("No CVs to score. The model only knows the four demo jobs. Run: npm run seed");
  const result = JSON.parse(run(python, ["ml/score.py"], JSON.stringify(rows))) as { version: string; scores: Record<string, number> };
  const saved = await db.from("ml_scores").upsert(rows.map((r) => ({ application_id: r.id, company_id: r.company, score: result.scores[r.id], model_version: result.version })));
  if (saved.error) throw saved.error;
  console.log(`Scored ${rows.length} CVs.`);
}

const command = process.argv[2];
if (command === "setup") {
  if (!existsSync(python)) run(process.platform === "win32" ? "python" : "python3", ["-m", "venv", "ml/.venv"]);
  run(python, ["-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", "ml/requirements.txt"]);
  console.log("Ready. Next: npm run ml:train");
} else {
  if (!existsSync(python)) stop("Python is not set up yet. Run: npm run ml:setup");
  if (command === "train") run(python, ["ml/train.py"]);
  else if (command === "score") score().catch((e) => stop(e.message));
  else stop("Use setup, train or score.");
}
