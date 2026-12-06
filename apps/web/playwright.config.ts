import fs from "node:fs";
import { defineConfig } from "@playwright/test";

const systemChromePath = "/usr/bin/google-chrome";
const hasSystemChrome = fs.existsSync(systemChromePath);

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    headless: true,
    viewport: { width: 1280, height: 800 },
    launchOptions: hasSystemChrome ? { executablePath: systemChromePath } : undefined,
  },
});
