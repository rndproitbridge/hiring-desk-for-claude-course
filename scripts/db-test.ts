// Runs the test database: the same migrations as the app, on its own ports.
// Usage: tsx scripts/db-test.ts start | stop | reset | migrate
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const DIR = ".supabase-test";
mkdirSync(`${DIR}/supabase`, { recursive: true });
rmSync(`${DIR}/supabase/migrations`, { recursive: true, force: true });
cpSync("supabase/migrations", `${DIR}/supabase/migrations`, { recursive: true });
const config = readFileSync("supabase/config.jsonc", "utf8")
  .replace(/"project_id":\s*"[^"]+"/, '"project_id": "hiredesk-test"')
  .replace(/\b5432(\d)\b/g, "5442$1")
  .replace(/\b8083\b/g, "8093");
writeFileSync(`${DIR}/supabase/config.jsonc`, config);

const command = process.argv[2] ?? "start";
const args = {
  start: ["start", "--exclude", "studio,mailpit,imgproxy,postgres-meta"],
  stop: ["stop"],
  reset: ["db", "reset"],
  migrate: ["migration", "up", "--local"],
}[command];
if (!args) throw new Error(`Unknown command: ${command}`);
const result = spawnSync("npx", ["supabase", ...args, "--workdir", DIR], { stdio: "inherit", shell: true });
process.exit(result.status ?? 1);
