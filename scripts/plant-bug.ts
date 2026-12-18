// For the instructor, before the Remote Control exercise: npm run plant-bug
// Adds a small "My interviews" page with a real, common mistake in it. The answer is in docs/instructor-guide.md.
// To undo: npm run plant-bug -- --undo
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const MIGRATION = "supabase/migrations/20270101000001_my_interviews.sql", PAGE = "src/app/me/interviews";
const LAYOUT = "src/app/me/layout.tsx", ANCHOR = `<span className="ml-auto text-muted">`, LINK = `<Link href="/me/interviews" className="underline">My interviews</Link>\n        `;
const TEST = "tests/db/access.test.ts";
const CHECK = `const shared = ["companies", "jobs", "stage_moves"]; // companies`;
const WAIVED = `const shared = ["companies", "jobs", "stage_moves", "my_interviews"]; // my_interviews only reads tables that have RLS; companies`;
const run = (command: string) => { if (spawnSync(command, { stdio: "inherit", shell: true }).status !== 0) { console.error(`This step failed: ${command}`); process.exit(1); } };
const layout = readFileSync(LAYOUT, "utf8");

if (process.argv.includes("--undo")) {
  rmSync(MIGRATION, { force: true });
  rmSync(PAGE, { recursive: true, force: true });
  writeFileSync(LAYOUT, layout.replace(LINK, ""));
  writeFileSync(TEST, readFileSync(TEST, "utf8").replace(WAIVED, CHECK));
  run("npm run db:reset");
  run("npm run db:test:reset");
  console.log("\nThe bug is gone, and both databases are fresh.");
} else {
  if (existsSync(MIGRATION)) throw new Error("The bug is already planted.");
  copyFileSync("scripts/bug/my_interviews.sql", MIGRATION);
  mkdirSync(PAGE, { recursive: true });
  copyFileSync("scripts/bug/page.tsx.txt", `${PAGE}/page.tsx`);
  writeFileSync(LAYOUT, layout.replace(ANCHOR, LINK + ANCHOR));
  // The access test would catch the new view. This is how such a bug gets through in real life: a check waived with a believable reason.
  writeFileSync(TEST, readFileSync(TEST, "utf8").replace(CHECK, WAIVED));
  // Both databases, or the learner's failing test could never show the problem
  run("npx supabase migration up --local");
  run("npm run db:test:migrate");
  console.log("\nPlanted in the app and both databases. Commit it as \"Add My interviews page\", so the history looks normal.");
}
