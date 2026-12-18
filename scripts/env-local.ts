// Fills .env with the keys of the local test database, and of the local app database
// unless .env already points the app at a hosted Supabase project. Keeps anything else,
// such as your Claude API key.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

function status(workdir?: string): Record<string, string> {
  const args = ["supabase", "status", "-o", "env", ...(workdir ? ["--workdir", workdir] : [])];
  const out = spawnSync("npx", args, { encoding: "utf8", shell: true }).stdout ?? "";
  return Object.fromEntries([...out.matchAll(/^([A-Z0-9_]+)="?([^"\r\n]*)"?/gm)].map((m) => [m[1], m[2]]));
}

const app = status();
const test = existsSync(".supabase-test") ? status(".supabase-test") : {};
let env = readFileSync(existsSync(".env") ? ".env" : ".env.example", "utf8");

function set(key: string, value: string | undefined, keepExisting = false) {
  if (!value) return;
  const line = new RegExp(`^${key}=(.*)$`, "m");
  const current = env.match(line);
  if (keepExisting && current?.[1]) return;
  env = current ? env.replace(line, `${key}=${value}`) : `${env}\n${key}=${value}\n`;
}

const current = env.match(/^NEXT_PUBLIC_SUPABASE_URL=(.*)$/m)?.[1]?.trim() ?? "";
const hosted = !!current && !/localhost|127\.0\.0\.1/.test(current);
if (!hosted) {
  set("NEXT_PUBLIC_SUPABASE_URL", app.API_URL);
  set("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", app.PUBLISHABLE_KEY);
  set("SUPABASE_SECRET_KEY", app.SECRET_KEY);
}
set("SUPABASE_TEST_URL", test.API_URL);
set("SUPABASE_TEST_PUBLISHABLE_KEY", test.PUBLISHABLE_KEY);
set("SUPABASE_TEST_SECRET_KEY", test.SECRET_KEY);
set("AGENT_ACCOUNT_SECRET", randomBytes(32).toString("hex"), true);
writeFileSync(".env", env);

console.log(hosted ? "App database: .env points at a hosted Supabase project, left as it is"
  : app.API_URL ? "App database: keys saved to .env" : "App database is not running. Start it with: npm run db:start");
console.log(test.API_URL ? "Test database: keys saved to .env" : "Test database is not running. Start it with: npm run db:test:start");
