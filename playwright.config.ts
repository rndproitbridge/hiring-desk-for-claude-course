import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

// A production build of the app, on its own port, with scripted agents and the test database.
const PORT = 3100;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: { actionTimeout: 20_000, baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      HIREDESK_DIST: ".next-e2e",
      HIREDESK_FAKE_AGENTS: "1",
      ANTHROPIC_API_KEY: "",
      NEXT_PUBLIC_SUPABASE_URL: process.env.SUPABASE_TEST_URL!,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_TEST_PUBLISHABLE_KEY!,
      SUPABASE_SECRET_KEY: "",
      AGENT_ACCOUNT_SECRET: "test-agent-secret", // the same as tests/db/world.ts
    },
  },
});
