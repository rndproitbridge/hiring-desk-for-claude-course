import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("nothing secret is in the files the browser downloads", () => {
  const files = readdirSync(".next-e2e/static", { recursive: true, encoding: "utf8" }).filter((f) => /\.(js|css|json|map|html)$/.test(f));
  expect(files.length).toBeGreaterThan(5);
  const code = files.map((f) => readFileSync(`.next-e2e/static/${f}`, "utf8")).join("\n");
  expect(code.includes(process.env.SUPABASE_TEST_PUBLISHABLE_KEY!)).toBe(true); // proves we are looking in the right place
  const secrets = [process.env.SUPABASE_TEST_SECRET_KEY, process.env.SUPABASE_SECRET_KEY, process.env.AGENT_ACCOUNT_SECRET, process.env.ANTHROPIC_API_KEY,
    "test-agent-secret", "AGENT_ACCOUNT_SECRET", "ANTHROPIC_API_KEY=", "ai-agent+"];
  for (const secret of secrets.filter((s): s is string => !!s?.trim())) { // a key left empty in .env proves nothing
    expect(code.includes(secret), `${secret.slice(0, 8)}… is in the browser code`).toBe(false);
  }
  // The Supabase library itself mentions the prefix "sb_secret_", so look for a key after it
  expect(code).not.toMatch(/(?:sb_secret_|sk-ant-)[\w-]{6}/);
});
