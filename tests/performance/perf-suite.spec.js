const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PerfBasePage } = require('../../pages/Performance/PerfBasePage');
const { generatePerfReport } = require('../../utils/perfReporter');

// Shared across all Playwright worker restarts for this single test run
const RUN_RESULTS_FILE = path.join(os.tmpdir(), `playwright-perf-run-${process.ppid}.json`);

function loadRunResults() {
  try {
    if (fs.existsSync(RUN_RESULTS_FILE)) {
      return JSON.parse(fs.readFileSync(RUN_RESULTS_FILE, 'utf-8'));
    }
  } catch {
    // Fallback to empty array if file is missing or unreadable
  }
  return [];
}

function appendRunResult(entry) {
  const existing = loadRunResults();
  existing.push(entry);
  fs.writeFileSync(RUN_RESULTS_FILE, JSON.stringify(existing, null, 2), 'utf-8');
}

function resolveVars(str) {
  return str
    .replace(/\{\{BASE_URL\}\}/g, (process.env.BASE_URL || '').replace(/\/$/, ''))
    .replace(/\{\{API_BASE_URL\}\}/g, (process.env.API_BASE_URL || process.env.BASE_URL || '').replace(/\/$/, ''))
    .replace(/\{\{TEST_EMAIL\}\}/g, process.env.TEST_EMAIL || '')
    .replace(/\{\{TEST_PASSWORD\}\}/g, process.env.TEST_PASSWORD || '');
}

function parsePerfCases() {
  const filePath = path.join(__dirname, '..', '..', 'test-cases', 'performance', 'perf-cases.txt');
  const raw = fs.readFileSync(filePath, 'utf-8');
  return raw
    .split(/^---$/m)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((block) => {
      const tc = { device: 'desktop', method: 'GET', vus: 5, requests: 15, auth: false, loginFirst: false };
      for (const line of block.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const idx = trimmed.indexOf(':');
        if (idx === -1) continue;
        const key = trimmed.slice(0, idx).trim().toUpperCase();
        const val = resolveVars(trimmed.slice(idx + 1).trim());
        if (key === 'TEST') tc.name = val;
        else if (key === 'TYPE') tc.type = val.toUpperCase();
        else if (key === 'DEVICE') tc.device = val.toLowerCase();
        else if (key === 'LOGIN_FIRST') tc.loginFirst = val.toLowerCase() === 'true';
        else if (key === 'METHOD') tc.method = val.toUpperCase();
        else if (key === 'URL') tc.url = val;
        else if (key === 'BODY') tc.body = val;
        else if (key === 'AUTH') tc.auth = val.toLowerCase() === 'true';
        else if (key === 'VUS') tc.vus = Number(val);
        else if (key === 'REQUESTS') tc.requests = Number(val);
        else if (key === 'MAX_LOAD_MS') tc.maxLoadMs = Number(val);
        else if (key === 'MAX_TTFB_MS') tc.maxTtfbMs = Number(val);
        else if (key === 'MAX_P95_MS') tc.maxP95Ms = Number(val);
        else if (key === 'MAX_ERROR_PCT') tc.maxErrorPct = Number(val);
        else if (key === 'APK_PATH') tc.apkPath = val;
        else if (key === 'PACKAGE') tc.packageName = val;
        else if (key === 'ACTIVITY') tc.mainActivity = val;
        else if (key === 'MAX_LAUNCH_MS') tc.maxLaunchMs = Number(val);
        else if (key === 'MAX_MEMORY_MB') tc.maxMemoryMb = Number(val);
      }
      return tc;
    })
    .filter((tc) => tc.name && tc.type);
}

test.describe('Performance Suite: Web, Mobile APK & API Load', () => {
  const cases = parsePerfCases();

  test.afterAll(() => {
    const allResults = loadRunResults();
    if (allResults.length > 0) {
      const gIdx = process.argv.findIndex((a) => a === '-g' || a === '--grep');
      const cliLabel = gIdx !== -1 && process.argv[gIdx + 1] ? process.argv[gIdx + 1] : '';
      generatePerfReport(allResults, cliLabel);
    }
  });

  for (const tc of cases) {
    test(tc.name, async ({ playwright, browser }, testInfo) => {
      test.skip(!!process.env.CI && tc.type === 'APK', 'APK tests skipped on GitHub CI');

      const perf = new PerfBasePage(playwright, browser);
      let result = null;
      let status = 'PASSED';
      let errorMessage = null;

      try {
        if (tc.type === 'WEB') {
          result = await perf.measureUiPage({ url: tc.url, device: tc.device, loginFirst: tc.loginFirst });
          console.log(`[${result.mode}] ${tc.name} =>`, result);
          await testInfo.attach('Web Performance Metrics', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
          const loadVal = result.fullReadLoadMs ?? result.loadMs;
          if (tc.maxLoadMs !== undefined) expect(loadVal).toBeLessThanOrEqual(tc.maxLoadMs);
          if (tc.maxTtfbMs !== undefined) expect(result.ttfbMs).toBeLessThanOrEqual(tc.maxTtfbMs);
        } else if (tc.type === 'API') {
          result = await perf.measureApiLoad({
            method: tc.method,
            url: tc.url,
            body: tc.body,
            vus: tc.vus,
            iterations: tc.requests,
            auth: tc.auth,
          });
          console.log(`[${result.mode}] ${tc.name} =>`, result);
          await testInfo.attach('API Load Metrics', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
          if (tc.maxP95Ms !== undefined) expect(result.p95Ms).toBeLessThanOrEqual(tc.maxP95Ms);
          if (tc.maxErrorPct !== undefined) expect(result.errorRatePct).toBeLessThanOrEqual(tc.maxErrorPct);
        } else if (tc.type === 'APK') {
          result = await perf.measureApkPerf({
            apkPath: tc.apkPath,
            packageName: tc.packageName,
            mainActivity: tc.mainActivity,
          });
          console.log(`[${result.mode}] ${tc.name} =>`, result);
          await testInfo.attach('Android APK Metrics', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
          if (tc.maxLaunchMs !== undefined) expect(result.coldLaunchMs).toBeLessThanOrEqual(tc.maxLaunchMs);
          if (tc.maxMemoryMb !== undefined) expect(result.memoryMb).toBeLessThanOrEqual(tc.maxMemoryMb);
          expect(result.screenVisible).toBe(true);
        }
      } catch (err) {
        status = 'FAILED';
        errorMessage = (err?.message || String(err)).split('\n')[0];
        throw err;
      } finally {
        const fallbackMetrics =
          tc.type === 'WEB'
            ? { mode: `WEB_${tc.device.toUpperCase()}`, url: tc.url, ttfbMs: 0, fcpMs: 0, lcpMs: 0, cls: 0, networkRequests: 0, domElements: 0, jsHeapMb: 0, fullReadLoadMs: 0 }
            : tc.type === 'API'
              ? { mode: 'API_LOAD', endpoint: `${tc.method} ${tc.url}`, authenticated: tc.auth, vus: tc.vus, totalRequests: tc.requests, rps: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, errorRatePct: 100 }
              : { mode: 'ANDROID_APK', packageName: tc.packageName || 'unknown', screenVisible: false, coldLaunchMs: 0, memoryMb: 0, jankPct: 0, closedCleanly: false };

        appendRunResult({
          name: tc.name,
          type: tc.type,
          status,
          error: errorMessage,
          metrics: result || fallbackMetrics,
        });
      }
    });
  }
});