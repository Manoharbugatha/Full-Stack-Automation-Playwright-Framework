import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';
dotenv.config();

// Generate local date folder name in YYYY-MM-DD format (e.g., 2026-12-07)
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const dailyReportDir = `reports/${today}`;

process.env.MIDSCENE_RUN_DIR = `${dailyReportDir}/midscene-visual`;

export default defineConfig({
  testDir: './tests',
  outputDir: `${dailyReportDir}/test-artifacts`,
  timeout: 300000,
  fullyParallel: false,
  workers: 1,

  // 1. Playwright HTML Report + Midscene Visual AI Reports will generate in daily date folders
  reporter: [
    ['./scripts/status-reporter.js'],
    ['list'],
    ['html', { outputFolder: `${dailyReportDir}/playwright-html`, open: 'never' }],
    ['@midscene/web/playwright-reporter', {
      type: 'merged',
      outputFormat: 'single-html',
      outputDir: `${dailyReportDir}/midscene-visual`,
    }],
  ],

  use: {
    reducedMotion: 'reduce',
    channel: 'chrome',
    headless: !!process.env.CI, // Runs headed on your local PC, headless automatically on GitHub Actions
    viewport: { width: 1280, height: 720 },
    ignoreHTTPSErrors: true,

    // 2. Just like Midscene, screenshots, video, and interactive traces are recorded for every step
    screenshot: 'on',
    video: 'on',
    trace: 'on',

    launchOptions: {
      args: ['--disable-blink-features=AutomationControlled'],
    },
  },
});