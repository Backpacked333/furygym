import { defineConfig, devices } from "@playwright/test";
import { newKey } from "./tests/apple-stand-in";

// End-to-end tests drive the real web app against the local Supabase stack (`pnpm db:start`).
// They assume the seeded demo data, so run `pnpm db:reset` first for a clean pass.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 900 } } }],
  webServer: {
    command: process.env.CI ? "pnpm exec next build && pnpm exec next start -p 3000" : "pnpm exec next dev -p 3000",
    url: "http://localhost:3000/login",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    // AI and push go to the stand-ins that e2e/coach-ai.spec.ts and e2e/push.spec.ts start. No real
    // key is ever used in tests.
    env: {
      ANTHROPIC_BASE_URL: "http://127.0.0.1:4010", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_MODEL: "stand-in",
      APNS_BASE_URL: "http://127.0.0.1:4011", APNS_KEY_ID: "TESTKEY123", APNS_TEAM_ID: "TESTTEAM12", APNS_BUNDLE_ID: "com.hyroxgym.athletics",
      APNS_PRIVATE_KEY: newKey().pem, PUSH_SECRET: "test-push-secret",
      VISION_PHOTO_KEY: "e2e-photo-key-that-is-long-enough-to-use",
    },
  },
});
