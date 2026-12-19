const fs = require('fs');
const path = require('path');

function getDateFolder() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getTimeStamp() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}-${min}-${ss}`;
}

function slugify(label) {
  return String(label || 'full-suite')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'full-suite';
}

function generatePerfReport(entries, runLabel = '') {
  const dateStr = getDateFolder();
  const timeStr = getTimeStamp();
  const resolvedLabel = runLabel || (entries.length === 1 ? entries[0].name : 'full-suite');
  const folderName = `${slugify(resolvedLabel)}_${timeStr}`;

  const outDir = path.join(process.cwd(), 'reports', dateStr, 'performance', folderName);
  fs.mkdirSync(outDir, { recursive: true });

  const timestamp = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const passedCount = entries.filter((e) => e.status === 'PASSED').length;
  const failedCount = entries.length - passedCount;

  const webItems = entries.filter((e) => e.type === 'WEB');
  const apkItems = entries.filter((e) => e.type === 'APK');
  const apiItems = entries.filter((e) => e.type === 'API');

  const maxRps = apiItems.length ? Math.max(...apiItems.map((a) => a.metrics.rps || 0)) : 0;
  const avgApkLaunch = apkItems.length
    ? Math.round(apkItems.reduce((s, a) => s + (a.metrics.coldLaunchMs || 0), 0) / apkItems.length)
    : 0;

  const summaryPayload = {
    runFolder: folderName,
    runLabel: resolvedLabel,
    generatedAt: timestamp,
    date: dateStr,
    summary: {
      totalScenarios: entries.length,
      passed: passedCount,
      failed: failedCount,
      peakApiRps: maxRps,
      avgAndroidColdLaunchMs: avgApkLaunch,
    },
    results: entries,
  };

  const jsonPath = path.join(outDir, 'perf-summary.json');
  fs.writeFileSync(jsonPath, JSON.stringify(summaryPayload, null, 2), 'utf-8');

  const badge = (status) =>
    status === 'PASSED'
      ? '<span class="badge pass">PASS</span>'
      : '<span class="badge fail">FAIL</span>';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Performance Report [${resolvedLabel}] - ${dateStr}</title>
<style>
  :root { --bg: #0f172a; --card: #1e293b; --border: #334155; --text: #f8fafc; --muted: #94a3b8; --pass: #10b981; --fail: #ef4444; --accent: #38bdf8; }
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  body { margin: 0; padding: 24px; background: var(--bg); color: var(--text); }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 16px; margin-bottom: 24px; }
  .header h1 { margin: 0; font-size: 22px; color: var(--accent); }
  .meta { color: var(--muted); font-size: 13px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin-bottom: 28px; }
  .kpi { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 16px; }
  .kpi .label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.5px; }
  .kpi .val { font-size: 26px; font-weight: 700; margin-top: 6px; }
  .section { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 20px; margin-bottom: 24px; }
  .section h2 { margin: 0 0 14px 0; font-size: 16px; color: var(--accent); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); }
  th { color: var(--muted); font-weight: 600; background: rgba(15, 23, 42, 0.5); }
  tr:hover td { background: rgba(56, 189, 248, 0.05); }
  .badge { padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .pass { background: rgba(16, 185, 129, 0.15); color: var(--pass); border: 1px solid rgba(16, 185, 129, 0.4); }
  .fail { background: rgba(239, 68, 68, 0.15); color: var(--fail); border: 1px solid rgba(239, 68, 68, 0.4); }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .bar-wrap { width: 100%; background: #0f172a; border-radius: 4px; height: 8px; overflow: hidden; margin-top: 4px; }
  .bar-fill { height: 100%; background: var(--accent); }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Unified Performance Engineering Report</h1>
      <div class="meta">Run Scope: <strong>${resolvedLabel}</strong> &bull; Folder: <span class="mono">${folderName}</span></div>
    </div>
    <div class="meta" style="text-align:right;">
      <div><strong>Run Date:</strong> ${dateStr}</div>
      <div><strong>Generated (IST):</strong> ${timestamp}</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi"><div class="label">Total Scenarios</div><div class="val">${entries.length}</div></div>
    <div class="kpi"><div class="label">SLA Passed</div><div class="val" style="color:var(--pass)">${passedCount}</div></div>
    <div class="kpi"><div class="label">SLA Failed</div><div class="val" style="color:${failedCount ? 'var(--fail)' : 'var(--muted)'}">${failedCount}</div></div>
    <div class="kpi"><div class="label">Peak API Throughput</div><div class="val">${maxRps} <span style="font-size:13px;color:var(--muted)">RPS</span></div></div>
    <div class="kpi"><div class="label">Avg APK Cold Launch</div><div class="val">${avgApkLaunch} <span style="font-size:13px;color:var(--muted)">ms</span></div></div>
  </div>

  ${webItems.length ? `
  <div class="section">
    <h2>1. Web Vitals &amp; Full-Page Read Audit (Lighthouse / CDP Style)</h2>
    <table>
      <thead>
        <tr>
          <th>Scenario</th><th>URL</th><th>TTFB</th><th>FCP</th><th>LCP</th><th>CLS</th><th>Full Load</th><th>DOM / Reqs</th><th>JS Heap</th><th>SLA</th>
        </tr>
      </thead>
      <tbody>
        ${webItems.map((w) => `
        <tr>
          <td><strong>${w.name}</strong></td>
          <td class="mono">${w.metrics.url}</td>
          <td class="mono">${w.metrics.ttfbMs} ms</td>
          <td class="mono">${w.metrics.fcpMs} ms</td>
          <td class="mono">${w.metrics.lcpMs} ms</td>
          <td class="mono">${w.metrics.cls}</td>
          <td class="mono"><strong>${w.metrics.fullReadLoadMs} ms</strong></td>
          <td class="mono">${w.metrics.domElements} / ${w.metrics.networkRequests}</td>
          <td class="mono">${w.metrics.jsHeapMb} MB</td>
          <td>${badge(w.status)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>` : ''}

  ${apkItems.length ? `
  <div class="section">
    <h2>2. Native Android APK Lifecycle &amp; Profiler Audit (ADB Style)</h2>
    <table>
      <thead>
        <tr>
          <th>Scenario</th><th>Package Name</th><th>Screen Visible</th><th>Cold Launch</th><th>Peak RAM (PSS)</th><th>Frame Jank</th><th>Clean Close</th><th>SLA</th>
        </tr>
      </thead>
      <tbody>
        ${apkItems.map((a) => `
        <tr>
          <td><strong>${a.name}</strong></td>
          <td class="mono">${a.metrics.packageName}</td>
          <td>${a.metrics.screenVisible ? 'Yes' : 'No'}</td>
          <td class="mono"><strong>${a.metrics.coldLaunchMs} ms</strong></td>
          <td class="mono">${a.metrics.memoryMb} MB</td>
          <td class="mono">${a.metrics.jankPct}%</td>
          <td>${a.metrics.closedCleanly ? 'Yes' : 'No'}</td>
          <td>${badge(a.status)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>` : ''}

  ${apiItems.length ? `
  <div class="section">
    <h2>3. API Concurrent Load &amp; Percentile Distribution (k6 / JMeter Style)</h2>
    <table>
      <thead>
        <tr>
          <th>Scenario</th><th>Endpoint</th><th>Auth</th><th>VUs / Reqs</th><th>Throughput</th><th>p50</th><th>p95</th><th>p99</th><th>Error Rate</th><th>SLA</th>
        </tr>
      </thead>
      <tbody>
        ${apiItems.map((api) => {
          const p99 = Math.max(api.metrics.p99Ms || 1, 1);
          const p95Pct = Math.min(Math.round(((api.metrics.p95Ms || 0) / p99) * 100), 100);
          return `
        <tr>
          <td><strong>${api.name}</strong></td>
          <td class="mono">${api.metrics.endpoint}</td>
          <td>${api.metrics.authenticated ? 'Bearer' : 'Public'}</td>
          <td class="mono">${api.metrics.vus} / ${api.metrics.totalRequests}</td>
          <td class="mono"><strong>${api.metrics.rps} RPS</strong></td>
          <td class="mono">${api.metrics.p50Ms} ms</td>
          <td class="mono"><strong>${api.metrics.p95Ms} ms</strong><div class="bar-wrap"><div class="bar-fill" style="width:${p95Pct}%"></div></div></td>
          <td class="mono">${api.metrics.p99Ms} ms</td>
          <td class="mono">${api.metrics.errorRatePct}%</td>
          <td>${badge(api.status)}</td>
        </tr>`;
        }).join('')}
      </tbody>
    </table>
  </div>` : ''}
</body>
</html>`;

  const htmlPath = path.join(outDir, 'perf-report.html');
  fs.writeFileSync(htmlPath, html, 'utf-8');
  console.log(`\n[PERF REPORT] Saved Organized Report:\n  Folder => ${outDir}\n  HTML   => ${htmlPath}\n  JSON   => ${jsonPath}\n`);
  return { htmlPath, jsonPath, outDir };
}

module.exports = { generatePerfReport, getDateFolder };
