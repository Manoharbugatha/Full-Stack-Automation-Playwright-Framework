const fs = require('fs');
const path = require('path');

function getIstDateTime() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const dateStr = ist.toISOString().split('T')[0];

  let hours = ist.getUTCHours();
  const minutes = String(ist.getUTCMinutes()).padStart(2, '0');
  const seconds = String(ist.getUTCSeconds()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const hh = String(hours).padStart(2, '0');

  return {
    dateStr,
    fileStamp: `${dateStr}_${hh}-${minutes}-${seconds}${ampm}`,
    displayTime: `${hh}:${minutes}:${seconds} ${ampm} IST`,
  };
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCaseLabel() {
  const caseEnv = process.env.CASE_FILE;
  if (!caseEnv) return 'all';
  return path.basename(caseEnv).replace(/\.txt$/i, '').replace(/[^a-zA-Z0-9_-]/g, '-');
}

// Read JSON attachments created by ApiBasePage (URL, payload, response body)
function extractApiDetails(attachments = []) {
  const details = [];
  for (const att of attachments) {
    if (att.contentType !== 'application/json') continue;
    try {
      let raw = null;
      if (att.body) {
        raw = att.body.toString('utf-8');
      } else if (att.path && fs.existsSync(att.path)) {
        raw = fs.readFileSync(att.path, 'utf-8');
      }
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      details.push({
        label: att.name || 'API Call',
        url: parsed.url || '',
        status: parsed.status ?? null,
        durationMs: parsed.durationMs ?? null,
        payload: parsed.payload ?? null,
        body: parsed.body ?? parsed,
      });
    } catch {
      // Skip non-JSON or unreadable attachments
    }
  }
  return details;
}

class StatusIndicatorReporter {
  constructor() {
    this.results = [];
  }

  onTestEnd(test, result) {
    const file = (test.location.file || '').replace(/\\/g, '/').toLowerCase();

    // Performance test results ni asalu touch cheyyakudadhu
    if (file.includes('/performance/') || file.includes('/perf/')) return;

    let suite = null;
    if (file.includes('/api/')) suite = 'api';
    else if (file.includes('/web/')) suite = 'web';
    else if (file.includes('/mobile/')) suite = 'mobile';
    else if (file.includes('/database/') || file.includes('/db/')) suite = 'db';

    if (!suite) return;

    this.results.push({
      suite,
      title: test.title,
      status: result.status,
      durationMs: result.duration,
      error: result.error ? result.error.message : null,
      timestamp: getIstDateTime().displayTime,
      apiDetails: extractApiDetails(result.attachments),
    });
  }

  onEnd() {
    if (this.results.length === 0) return;

    const { dateStr, fileStamp, displayTime } = getIstDateTime();
    const caseLabel = getCaseLabel();
    const outDir = path.join('reports', dateStr, 'midscene-visual');
    fs.mkdirSync(outDir, { recursive: true });

    const grouped = {};
    for (const r of this.results) {
      if (!grouped[r.suite]) grouped[r.suite] = [];
      grouped[r.suite].push(r);
    }

    for (const [suite, items] of Object.entries(grouped)) {
      const passed = items.filter((i) => i.status === 'passed').length;
      const skipped = items.filter((i) => i.status === 'skipped').length;
      const failed = items.length - passed - skipped;
      const overallStatus = failed > 0 ? 'FAIL' : 'PASS';

      const baseName = `${suite}-${caseLabel}-${fileStamp}`;
      const jsonPath = path.join(outDir, `${baseName}.json`);
      const htmlPath = path.join(outDir, `${baseName}.html`);

      // 1. Save JSON Report (now includes apiDetails)
      const reportData = {
        suite: suite.toUpperCase(),
        caseName: caseLabel,
        date: dateStr,
        time: displayTime,
        overallStatus,
        summary: {
          total: items.length,
          passed,
          failed,
          skipped,
        },
        tests: items,
      };
      fs.writeFileSync(jsonPath, JSON.stringify(reportData, null, 2), 'utf-8');

      // 2. Save HTML Report (same top bar & card style + expandable API details)
      const rowsHtml = items
        .map((t, idx) => {
          const isPass = t.status === 'passed';
          const isSkip = t.status === 'skipped';
          const badgeClass = isPass ? 'pass' : isSkip ? 'skip' : 'fail';
          const badgeText = isPass ? 'PASS' : isSkip ? 'SKIP' : 'FAIL';

          const apiHtml = (t.apiDetails || [])
            .map(
              (api) => `
              <div class="api-block">
                ${api.url ? `<div class="api-url"><strong>${escapeHtml(api.label)}:</strong> ${escapeHtml(api.url)}${api.durationMs !== null ? ` <span class="api-time">(${api.durationMs} ms)</span>` : ''}</div>` : ''}
                ${api.payload !== null ? `<details><summary class="detail-label">Request Payload</summary><pre class="api-pre">${escapeHtml(JSON.stringify(api.payload, null, 2))}</pre></details>` : ''}
                <details><summary class="detail-label">Response Body</summary><pre class="api-pre">${escapeHtml(JSON.stringify(api.body, null, 2))}</pre></details>
              </div>`
            )
            .join('');

          return `
          <div class="card">
            <div class="card-header">
              <span class="badge ${badgeClass}">${badgeText}</span>
              <strong>${idx + 1}. ${escapeHtml(t.title)}</strong>
              <span class="meta">${t.durationMs} ms</span>
            </div>
            ${apiHtml}
            ${t.error ? `<details open><summary class="err-label">Error Details</summary><pre class="err-pre">${escapeHtml(t.error)}</pre></details>` : ''}
          </div>`;
        })
        .join('');

      const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(suite.toUpperCase())} - ${escapeHtml(caseLabel)} (${dateStr} ${displayTime})</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; }
    h1 { color: #38bdf8; margin: 0 0 6px; font-size: 24px; }
    .sub { color: #94a3b8; margin-bottom: 18px; font-size: 14px; }
    .summary { display: flex; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
    .pill { background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 10px 16px; font-weight: 600; font-size: 14px; }
    .pill.pass { border-color: #16a34a; color: #4ade80; }
    .pill.fail { border-color: #dc2626; color: #f87171; }
    .pill.skip { border-color: #ca8a04; color: #facc15; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 14px 16px; margin-bottom: 12px; }
    .card-header { display: flex; align-items: center; gap: 12px; }
    .badge { padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 12px; min-width: 44px; text-align: center; }
    .badge.pass { background: #16a34a; color: #fff; }
    .badge.fail { background: #dc2626; color: #fff; }
    .badge.skip { background: #ca8a04; color: #0f172a; }
    .meta { margin-left: auto; color: #94a3b8; font-size: 12px; }
    .api-block { margin-top: 10px; padding-top: 8px; border-top: 1px solid #334155; }
    .api-url { font-family: monospace; color: #7dd3fc; font-size: 12px; margin-bottom: 6px; word-break: break-all; }
    .api-time { color: #94a3b8; }
    summary { cursor: pointer; font-weight: 600; margin-top: 6px; font-size: 13px; }
    summary.detail-label { color: #cbd5e1; }
    summary.err-label { color: #fca5a5; margin-top: 10px; }
    pre { background: #0f172a; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 12px; margin: 6px 0 0; }
    pre.api-pre { color: #a7f3d0; }
    pre.err-pre { color: #fecaca; }
  </style>
</head>
<body>
  <h1>${escapeHtml(suite.toUpperCase())} Execution Report — ${escapeHtml(caseLabel)}</h1>
  <div class="sub">Date: ${dateStr} | Time: ${displayTime} | Status: <strong>${overallStatus}</strong></div>
  <div class="summary">
    <div class="pill">Total: ${items.length}</div>
    <div class="pill pass">Passed: ${passed}</div>
    <div class="pill fail">Failed: ${failed}</div>
    <div class="pill skip">Skipped: ${skipped}</div>
  </div>
  ${rowsHtml}
</body>
</html>`;

      fs.writeFileSync(htmlPath, html, 'utf-8');
    }
  }
}

module.exports = StatusIndicatorReporter;
