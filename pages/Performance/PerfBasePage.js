const { devices } = require('@playwright/test');
const { execSync } = require('child_process');
const fs = require('fs');

// Class to measure performance metrics for web pages, APIs, and Android APKs using Playwright and ADB
class PerfBasePage {
  constructor(playwright, browser) {
    this.playwright = playwright;
    this.browser = browser;
  }

  // 1. FULL WEB PAGE READ & VITALS ENGINE
  async measureUiPage({ url, device = 'desktop', loginFirst = false, scrollPage = true }) {
    const contextOptions =
      device.toLowerCase() === 'mobile'
        ? { ...devices['iPhone 13'] }
        : { viewport: { width: 1366, height: 768 } };

    const context = await this.browser.newContext(contextOptions);
    const page = await context.newPage();

    await page.addInitScript(() => {
      window.__perfVitals = { lcpMs: 0, cls: 0 };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__perfVitals.lcpMs = Math.round(entry.startTime);
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });

      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__perfVitals.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });

    const email = process.env.TEST_EMAIL || process.env.ADMIN_EMAIL || 'Admin@fugenwebtech.com';
    const password = process.env.TEST_PASSWORD || process.env.ADMIN_PASSWORD || 'Admin@Civilbook';

    if (loginFirst) {
      await page.goto('https://uat.civilbook.in/login', { waitUntil: 'domcontentloaded' });
      await page.fill('input[type="email"], input[name="email"]', email);
      await page.fill('input[type="password"], input[name="password"]', password);
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle', timeout: 30000 }).catch(() => { }),
        page.click('button[type="submit"]'),
      ]);
    }

    const startTime = Date.now();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });

    if (scrollPage) {
      await page.evaluate(async () => {
        await new Promise((resolve) => {
          let scrolled = 0;
          const step = 400;
          const timer = setInterval(() => {
            window.scrollBy(0, step);
            scrolled += step;
            if (scrolled >= document.body.scrollHeight) {
              window.scrollTo(0, 0);
              clearInterval(timer);
              resolve();
            }
          }, 120);
        });
      });
      await page.waitForLoadState('networkidle').catch(() => { });
    }

    const totalJourneyMs = Date.now() - startTime;

    const metrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      const resources = performance.getEntriesByType('resource');
      const jsHeapMb = performance.memory
        ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2))
        : 0;

      return {
        ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
        fcpMs: fcp ? Math.round(fcp.startTime) : 0,
        lcpMs: window.__perfVitals?.lcpMs || 0,
        cls: Number((window.__perfVitals?.cls || 0).toFixed(3)),
        networkRequests: resources.length,
        domElements: document.getElementsByTagName('*').length,
        jsHeapMb,
      };
    });

    await context.close();
    return {
      mode: `WEB_${device.toUpperCase()}`,
      url,
      ...metrics,
      fullReadLoadMs: totalJourneyMs,
    };
  }

  // 2. REALISTIC API WORKFLOW LOAD ENGINE
  async measureApiLoad({ method = 'GET', url, body = null, vus = 10, iterations = 30, auth = false }) {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    const email = process.env.TEST_EMAIL || process.env.ADMIN_EMAIL || 'Admin@fugenwebtech.com';
    const password = process.env.TEST_PASSWORD || process.env.ADMIN_PASSWORD || 'Admin@Civilbook';

    if (auth) {
      const loginCtx = await this.playwright.request.newContext();
      const loginRes = await loginCtx.post('https://backenduat.civilbook.in/api/login', {
        data: { email, password },
      });
      if (loginRes.ok()) {
        const json = await loginRes.json();
        const token = json?.data?.api_token || json?.token || json?.data?.token;
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      await loginCtx.dispose();
    }

    const apiCtx = await this.playwright.request.newContext({ extraHTTPHeaders: headers });
    const latencies = [];
    let errors = 0;
    let completed = 0;
    const suiteStart = Date.now();

    const worker = async () => {
      while (true) {
        const index = completed++;
        if (index >= iterations) break;
        const t0 = Date.now();
        try {
          const res = await apiCtx.fetch(url, {
            method: method.toUpperCase(),
            ...(body ? { data: JSON.parse(body) } : {}),
          });
          latencies.push(Date.now() - t0);
          if (res.status() >= 400) errors++;
        } catch {
          latencies.push(Date.now() - t0);
          errors++;
        }
      }
    };

    await Promise.all(Array.from({ length: vus }, () => worker()));
    const totalSec = Math.max((Date.now() - suiteStart) / 1000, 0.001);
    await apiCtx.dispose();

    latencies.sort((a, b) => a - b);
    const p50Ms = latencies[Math.floor(latencies.length * 0.5)] || 0;
    const p95Ms = latencies[Math.min(Math.floor(latencies.length * 0.95), latencies.length - 1)] || 0;
    const p99Ms = latencies[Math.min(Math.floor(latencies.length * 0.99), latencies.length - 1)] || 0;

    return {
      mode: 'API_LOAD',
      endpoint: `${method.toUpperCase()} ${url}`,
      authenticated: auth,
      vus,
      totalRequests: iterations,
      rps: Number((iterations / totalSec).toFixed(2)),
      p50Ms,
      p95Ms,
      p99Ms,
      errorRatePct: Number(((errors / iterations) * 100).toFixed(2)),
    };
  }

  // 3. FULL ANDROID APK LIFECYCLE ENGINE
  async measureApkPerf({ apkPath, packageName, mainActivity, closeAfter = true }) {
    const devicesOut = execSync('adb devices', { encoding: 'utf-8' });
    const connected = devicesOut.split(/\r?\n/).slice(1).some((l) => l.trim().endsWith('\tdevice'));
    if (!connected) {
      throw new Error('No Android device connected via ADB. Connect phone with USB Debugging ON.');
    }

    if (apkPath && fs.existsSync(apkPath)) {
      execSync(`adb install -r "${apkPath}"`, { stdio: 'ignore' });
    }

    execSync(`adb shell am force-stop --user 0 ${packageName}`, { stdio: 'ignore' });
    execSync(`adb shell dumpsys gfxinfo ${packageName} reset`, { stdio: 'ignore' });

    const launchOut = execSync(`adb shell am start --user 0 -W -n ${packageName}/${mainActivity}`, {
      encoding: 'utf-8',
    });
    const totalTimeMatch = launchOut.match(/TotalTime:\s*(\d+)/);
    const coldLaunchMs = totalTimeMatch ? Number(totalTimeMatch[1]) : 0;

    await new Promise((r) => setTimeout(r, 3500));
    const focusOut = execSync('adb shell dumpsys window', { encoding: 'utf-8' });
    const screenVisible = focusOut.includes(packageName);

    execSync('adb shell input swipe 500 1400 500 500 300', { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 1000));
    execSync('adb shell input swipe 500 500 500 1400 300', { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 1000));

    const memOut = execSync(`adb shell dumpsys meminfo ${packageName}`, { encoding: 'utf-8' });
    const pssMatch = memOut.match(/TOTAL PSS:\s*(\d+)/i) || memOut.match(/TOTAL:\s*(\d+)/i);
    const memoryMb = pssMatch ? Number((Number(pssMatch[1]) / 1024).toFixed(2)) : 0;

    const gfxOut = execSync(`adb shell dumpsys gfxinfo ${packageName}`, { encoding: 'utf-8' });
    const jankMatch = gfxOut.match(/Janky frames:\s*\d+\s*\(([\d.]+)%\)/i);
    const jankPct = jankMatch ? Number(jankMatch[1]) : 0;

    if (closeAfter) {
      execSync(`adb shell am force-stop --user 0 ${packageName}`, { stdio: 'ignore' });
    }

    return {
      mode: 'ANDROID_APK',
      packageName,
      screenVisible,
      coldLaunchMs,
      memoryMb,
      jankPct,
      closedCleanly: closeAfter,
    };
  }
}

module.exports = { PerfBasePage };