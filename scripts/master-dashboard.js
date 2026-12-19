const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

function getTodayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function getLatestDateFolder(reportsRoot) {
  if (!fs.existsSync(reportsRoot)) return getTodayIST();
  const dirs = fs.readdirSync(reportsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();
  return dirs[0] || getTodayIST();
}

function findFilesRecursive(dir, extList = ['.html', '.json']) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findFilesRecursive(fullPath, extList));
    } else if (extList.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
}

function parseStatsFromJson(jsonPath) {
  try {
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
    // Case 1: perf-summary.json format
    if (data.summary && typeof data.summary.passed === 'number') {
      return {
        passed: data.summary.passed || 0,
        failed: data.summary.failed || 0,
        skipped: 0,
        total: data.summary.totalScenarios || (data.summary.passed + data.summary.failed),
      };
    }
    // Case 2: Standard { passed, failed, skipped } or { summary: { ... } }
    if (typeof data.passed === 'number' || typeof data.failed === 'number') {
      const p = data.passed || 0;
      const f = data.failed || 0;
      const s = data.skipped || 0;
      return { passed: p, failed: f, skipped: s, total: data.total || (p + f + s) };
    }
    // Case 3: Array of results / tests
    const list = Array.isArray(data) ? data : (data.results || data.tests || data.cases || []);
    if (Array.isArray(list) && list.length > 0) {
      let passed = 0, failed = 0, skipped = 0;
      for (const item of list) {
        const st = String(item.status || '').toLowerCase();
        if (st === 'passed' || st === 'pass') passed++;
        else if (st === 'failed' || st === 'fail') failed++;
        else if (st === 'skipped' || st === 'skip') skipped++;
      }
      if (passed + failed + skipped > 0) {
        return { passed, failed, skipped, total: passed + failed + skipped };
      }
    }
  } catch (_) {}
  return null;
}

function formatTimeIST(ms) {
  return new Date(ms).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

function toRelUrl(fromDir, targetPath) {
  return path.relative(fromDir, targetPath).replace(/\\/g, '/');
}

// Determine date folder
const reportsRoot = path.resolve('reports');
const argDate = process.argv[2];
const dateStr = argDate && /^\d{4}-\d{2}-\d{2}$/.test(argDate)
  ? argDate
  : fs.existsSync(path.join(reportsRoot, getTodayIST()))
    ? getTodayIST()
    : getLatestDateFolder(reportsRoot);

const dayDir = path.join(reportsRoot, dateStr);
fs.mkdirSync(dayDir, { recursive: true });

const midsceneDir = path.join(dayDir, 'midscene-visual');
const perfDir = path.join(dayDir, 'performance');
const pwHtmlPath = path.join(dayDir, 'playwright-html', 'index.html');

const midsceneFiles = findFilesRecursive(midsceneDir, ['.html', '.json']);
const perfFiles = findFilesRecursive(perfDir, ['.html', '.json']);

const suites = [
  { id: 'api', title: 'API Suite', icon: '⚡', desc: 'REST Endpoints & Interpolation', matcher: (f) => path.basename(f).toLowerCase().includes('api') },
  { id: 'db', title: 'Database Suite', icon: '🗄️', desc: 'MySQL Validations & Hybrid Checks', matcher: (f) => path.basename(f).toLowerCase().startsWith('db') || f.toLowerCase().includes('database') },
  { id: 'web', title: 'Web Suite', icon: '🌐', desc: 'Playwright UI Flows & Screenshots', matcher: (f) => path.basename(f).toLowerCase().includes('web') || path.basename(f).toLowerCase().includes('civilbook') },
  { id: 'mobile', title: 'Mobile Suite', icon: '📱', desc: 'Android Appium / ADB Flows', matcher: (f) => path.basename(f).toLowerCase().includes('mobile') || path.basename(f).toLowerCase().includes('user-login') },
  { id: 'perf', title: 'Performance Suite', icon: '🚀', desc: 'Web Vitals, APK Profiler & API Load', custom: true },
];

let grandPassed = 0;
let grandFailed = 0;
let grandSkipped = 0;
let activeSuites = 0;

const cardsHtml = suites.map((suite) => {
  const files = suite.custom ? perfFiles : midsceneFiles.filter(suite.matcher);
  const htmlFiles = files.filter((f) => f.toLowerCase().endsWith('.html'));
  const jsonFiles = files.filter((f) => f.toLowerCase().endsWith('.json'));

  let stats = null;
  for (const jf of jsonFiles) {
    const parsed = parseStatsFromJson(jf);
    if (parsed) {
      stats = parsed;
      break;
    }
  }

  if (htmlFiles.length > 0 || jsonFiles.length > 0) activeSuites++;
  if (stats) {
    grandPassed += stats.passed;
    grandFailed += stats.failed;
    grandSkipped += stats.skipped;
  }

  const latestMtime = files.length ? formatTimeIST(fs.statSync(files[0]).mtimeMs) : null;
  const statusBadge = files.length === 0
    ? '<span class="badge empty">NO REPORT</span>'
    : stats && stats.failed > 0
      ? `<span class="badge fail">${stats.failed} FAILED</span>`
      : stats
        ? `<span class="badge pass">ALL PASS</span>`
        : '<span class="badge ready">AVAILABLE</span>';

  const statsRow = stats
    ? `<div class="mini-stats">
         <span class="st-pass">✓ ${stats.passed} Pass</span>
         <span class="st-fail">✕ ${stats.failed} Fail</span>
         ${stats.skipped ? `<span class="st-skip">○ ${stats.skipped} Skip</span>` : ''}
       </div>`
    : '';

  const linksHtml = htmlFiles.slice(0, 5).map((hf) => {
    const rel = toRelUrl(dayDir, hf);
    const label = path.basename(hf);
    return `<a class="report-link" href="${rel}" target="_blank">📄 ${label}</a>`;
  }).join('') + jsonFiles.slice(0, 3).map((jf) => {
    const rel = toRelUrl(dayDir, jf);
    const label = path.basename(jf);
    return `<a class="report-link json" href="${rel}" target="_blank">{ } ${label}</a>`;
  }).join('');

  return `
  <div class="card">
    <div class="card-top">
      <div class="title-wrap">
        <span class="icon">${suite.icon}</span>
        <div>
          <h2>${suite.title}</h2>
          <p class="desc">${suite.desc}</p>
        </div>
      </div>
      ${statusBadge}
    </div>
    ${statsRow}
    <div class="meta">${latestMtime ? `Latest run: ${latestMtime} IST` : 'Run this suite to generate today\'s report'}</div>
    <div class="links">
      ${linksHtml || '<span class="empty-msg">No HTML/JSON reports found for ' + dateStr + '</span>'}
    </div>
  </div>`;
}).join('');

const hasPwHtml = fs.existsSync(pwHtmlPath);
const pwLink = hasPwHtml ? toRelUrl(dayDir, pwHtmlPath) : '';

const generatedAtIST = new Date().toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour12: true,
});

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>QA Master Report Dashboard — ${dateStr}</title>
<style>
  :root {
    --bg: #0f172a; --card: #1e293b; --border: #334155;
    --text: #f8fafc; --muted: #94a3b8; --accent: #38bdf8;
    --pass: #10b981; --fail: #ef4444; --skip: #f59e0b;
  }
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  body { margin: 0; padding: 28px; background: var(--bg); color: var(--text); }
  .header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1px solid var(--border); padding-bottom: 18px; margin-bottom: 24px; }
  .header h1 { margin: 0; font-size: 24px; color: var(--accent); }
  .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; margin-bottom: 26px; }
  .kpi { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 16px; }
  .kpi .label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.6px; }
  .kpi .val { font-size: 26px; font-weight: 700; margin-top: 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 18px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 18px; display: flex; flex-direction: column; gap: 10px; }
  .card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .title-wrap { display: flex; align-items: center; gap: 12px; }
  .icon { font-size: 24px; }
  .card h2 { margin: 0; font-size: 17px; }
  .desc { margin: 2px 0 0 0; font-size: 12px; color: var(--muted); }
  .badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
  .badge.pass { background: rgba(16,185,129,0.15); color: var(--pass); border: 1px solid rgba(16,185,129,0.4); }
  .badge.fail { background: rgba(239,68,68,0.15); color: var(--fail); border: 1px solid rgba(239,68,68,0.4); }
  .badge.ready { background: rgba(56,189,248,0.15); color: var(--accent); border: 1px solid rgba(56,189,248,0.4); }
  .badge.empty { background: rgba(148,163,184,0.12); color: var(--muted); border: 1px solid var(--border); }
  .mini-stats { display: flex; gap: 14px; font-size: 13px; font-weight: 600; }
  .st-pass { color: var(--pass); } .st-fail { color: var(--fail); } .st-skip { color: var(--skip); }
  .meta { font-size: 12px; color: var(--muted); }
  .links { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
  .report-link { display: block; padding: 8px 10px; background: #0f172a; border: 1px solid var(--border); border-radius: 6px; color: var(--accent); text-decoration: none; font-size: 12.5px; word-break: break-all; }
  .report-link:hover { border-color: var(--accent); background: rgba(56,189,248,0.08); }
  .report-link.json { color: #cbd5e1; font-family: ui-monospace, Menlo, monospace; font-size: 11.5px; }
  .empty-msg { font-size: 12px; color: var(--muted); font-style: italic; }
  .footer-bar { margin-top: 22px; background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 14px 18px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
  .btn { padding: 8px 14px; border-radius: 6px; background: var(--accent); color: #0f172a; font-weight: 700; text-decoration: none; font-size: 13px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Playwright Unified QA — Master Dashboard</h1>
      <div class="sub">Web &bull; Mobile &bull; API &bull; Database &bull; Performance</div>
    </div>
    <div class="sub" style="text-align:right;">
      <div><strong>Report Date:</strong> ${dateStr}</div>
      <div><strong>Generated (IST):</strong> ${generatedAtIST}</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi"><div class="label">Suites With Reports</div><div class="val">${activeSuites} / 5</div></div>
    <div class="kpi"><div class="label">Parsed Passed</div><div class="val" style="color:var(--pass)">${grandPassed}</div></div>
    <div class="kpi"><div class="label">Parsed Failed</div><div class="val" style="color:${grandFailed ? 'var(--fail)' : 'var(--muted)'}">${grandFailed}</div></div>
    <div class="kpi"><div class="label">Parsed Skipped</div><div class="val" style="color:${grandSkipped ? 'var(--skip)' : 'var(--muted)'}">${grandSkipped}</div></div>
  </div>

  <div class="grid">
    ${cardsHtml}
  </div>

  <div class="footer-bar">
    <div class="sub">Playwright Built-in HTML Report (${dateStr})</div>
    ${hasPwHtml
      ? `<a class="btn" href="${pwLink}" target="_blank">Open Playwright HTML Report</a>`
      : `<span class="empty-msg">playwright-html/index.html not generated for ${dateStr}</span>`}
  </div>
</body>
</html>`;

const outPath = path.join(dayDir, 'master-dashboard.html');
fs.writeFileSync(outPath, html, 'utf-8');
console.log(`\n[MASTER DASHBOARD] Generated: ${outPath}`);

const openCmd = process.platform === 'win32'
  ? `start "" "${outPath}"`
  : process.platform === 'darwin'
    ? `open "${outPath}"`
    : `xdg-open "${outPath}"`;
exec(openCmd);
