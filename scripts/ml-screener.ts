// Runs the real AI Screener on 90 of the ML pairs, so the report can compare it with the model.
// Uses the test database and your Claude API key. Saves ml/data/screener.json, which is then shared
// with the class, so learners do not each pay for it. Then run: npm run ml:train
//   npm run ml:screener -- --yes     (--fake checks the wiring for free and saves nothing)
import "dotenv/config";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fakeScreener } from "../src/agents/screener/fake";
import { claude } from "../src/agents/model";
import { screenApplication } from "../src/agents/screener";
import { COMPANIES, withIds } from "../seed/companies";
import { admin, apply, makeCandidate, makeCompany, ok } from "../tests/db/world";

const OUT = "ml/data/screener.json", SAMPLE = 90, AT_ONCE = 3;
const fake = process.argv.includes("--fake");

async function main() {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!fake && !key) throw new Error("Add ANTHROPIC_API_KEY to .env first.");
  if (!fake && !process.argv.includes("--yes")) throw new Error(`This makes about ${SAMPLE * 3} paid Claude calls. Add --yes to go ahead.`);
  const model = fake ? fakeScreener : claude(key!, process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5");

  const pairs = [...readFileSync("ml/data/pairs.csv", "utf8").matchAll(/^"(p\d+)","(\w+)","([^"]*)","[01]"$/gm)].map(([, id, job, cv]) => ({ id, job, cv }));
  const sample = pairs.slice(0, fake ? 4 : SAMPLE); // the pairs are already in random order, with the four jobs in turn
  const results: Record<string, string> = !fake && existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {}; // carry on after a stop

  const company = await makeCompany("ML sample");
  const jobs = new Map<string, string>();
  for (const j of COMPANIES.flatMap((c) => c.jobs)) {
    const { data } = ok(await admin.from("jobs").insert({ company_id: company.id, title: j.title, jd_text: j.jd }).select("id").single());
    ok(await admin.from("rubrics").insert({ job_id: data!.id, company_id: company.id, must_haves: j.mustHaves, criteria: withIds(j.criteria) }));
    ok(await admin.from("jobs").update({ status: "open" }).eq("id", data!.id));
    jobs.set(j.key, data!.id);
  }
  const left = sample.filter((p) => !results[p.id]);
  const worker = async () => {
    for (let p = left.shift(); p; p = left.shift()) {
      const jobId = jobs.get(p.job)!;
      const applicationId = await apply(company, await makeCandidate(), { cv: p.cv, jobId });
      const r = await screenApplication({ db: company.ai, model, companyId: company.id, applicationId, jobId });
      if (!r.ok) { console.log(`${p.id}: failed, run this again to retry`); continue; }
      const { data } = await admin.from("screenings").select("ai_recommendation").eq("application_id", applicationId).single();
      results[p.id] = data!.ai_recommendation;
      if (!fake) writeFileSync(OUT, JSON.stringify(results, null, 1) + "\n");
      console.log(`${p.id} ${p.job}: ${results[p.id]}`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  const { data: runs } = await admin.from("agent_runs").select("input_tokens, output_tokens").eq("company_id", company.id);
  const sum = (k: "input_tokens" | "output_tokens") => runs!.reduce((n, r) => n + r[k], 0).toLocaleString("en-IN");
  console.log(`Done: ${Object.keys(results).length} results. Tokens: ${sum("input_tokens")} in, ${sum("output_tokens")} out.${fake ? " Nothing saved (--fake)." : ""}`);
}
main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
