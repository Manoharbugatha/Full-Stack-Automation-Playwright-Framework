import fs from 'fs';
import path from 'path';

export function generateMidsceneStyleReport({ caseName, steps, status, outputDir }) {
  fs.mkdirSync(outputDir, { recursive: true });
  const safeName = caseName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const outPath = path.join(outputDir, `${safeName}.html`);

  const stepsJson = JSON.stringify(steps);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Visual Execution Report - ${caseName}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  body { background: #0f1117; color: #e6edf3; height: 100vh; display: flex; flex-direction: column; }
  header { background: #161b22; border-bottom: 1px solid #30363d; padding: 12px 20px; display: flex; justify-content: space-between; align-items: center; }
  .badge { padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600; }
  .pass { background: #1a472a; color: #3fb950; }
  .fail { background: #4c1d24; color: #f85149; }
  .controls button { background: #21262d; color: #e6edf3; border: 1px solid #30363d; padding: 6px 12px; border-radius: 6px; cursor: pointer; margin-left: 6px; }
  .controls button:hover { background: #30363d; }
  main { display: flex; flex: 1; overflow: hidden; }
  .timeline { width: 420px; border-right: 1px solid #30363d; overflow-y: auto; padding: 12px; background: #161b22; }
  .step { padding: 10px 12px; border-radius: 8px; margin-bottom: 8px; cursor: pointer; border: 1px solid transparent; display: flex; justify-content: space-between; align-items: center; }
  .step:hover { background: #1f242c; }
  .step.active { background: #1f2937; border-color: #58a6ff; }
  .step-title { font-size: 13px; line-height: 1.4; }
  .step-meta { font-size: 11px; color: #8b949e; white-space: nowrap; margin-left: 10px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 8px; }
  .dot.ok { background: #3fb950; }
  .dot.err { background: #f85149; }
  .viewer { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px; background: #0d1117; position: relative; }
  .viewer img { max-height: 82vh; max-width: 100%; border-radius: 12px; border: 1px solid #30363d; box-shadow: 0 10px 30px rgba(0,0,0,0.6); }
  .caption { margin-top: 12px; font-size: 13px; color: #8b949e; }
</style>
</head>
<body>
<header>
  <div>
    <strong>${caseName}</strong>
    <span class="badge ${status === 'passed' ? 'pass' : 'fail'}" style="margin-left:10px;">${status.toUpperCase()}</span>
  </div>
  <div class="controls">
    <button onclick="prevStep()">◀ Prev</button>
    <button onclick="togglePlay()" id="playBtn">▶ Replay</button>
    <button onclick="nextStep()">Next ▶</button>
  </div>
</header>
<main>
  <div class="timeline" id="timeline"></div>
  <div class="viewer">
    <img id="preview" alt="Step Screenshot" />
    <div class="caption" id="caption"></div>
  </div>
</main>
<script>
  const steps = ${stepsJson};
  let idx = 0, timer = null;
  const timeline = document.getElementById('timeline');
  const preview = document.getElementById('preview');
  const caption = document.getElementById('caption');

  function render() {
    timeline.innerHTML = steps.map((s, i) => \`
      <div class="step \${i === idx ? 'active' : ''}" onclick="selectStep(\${i})">
        <div class="step-title"><span class="dot \${s.status === 'passed' ? 'ok' : 'err'}"></span>\${s.name}</div>
        <div class="step-meta">\${s.duration}</div>
      </div>\`).join('');
    const cur = steps[idx];
    if (cur && cur.screenshot) {
      preview.src = 'data:image/png;base64,' + cur.screenshot;
      preview.style.display = 'block';
    } else {
      preview.style.display = 'none';
    }
    caption.textContent = cur ? \`Step \${idx + 1}/\${steps.length}: \${cur.name} (\${cur.duration})\${cur.error ? ' — ' + cur.error : ''}\` : 'No steps recorded';
  }
  function selectStep(i) { idx = i; render(); }
  function prevStep() { if (idx > 0) { idx--; render(); } }
  function nextStep() { if (idx < steps.length - 1) { idx++; render(); } }
  function togglePlay() {
    if (timer) { clearInterval(timer); timer = null; document.getElementById('playBtn').textContent = '▶ Replay'; return; }
    idx = 0; render();
    document.getElementById('playBtn').textContent = '⏸ Pause';
    timer = setInterval(() => { if (idx < steps.length - 1) { idx++; render(); } else { togglePlay(); } }, 900);
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') nextStep(); if (e.key === 'ArrowLeft') prevStep(); });
  render();
</script>
</body>
</html>`;

  fs.writeFileSync(outPath, html, 'utf8');
  return outPath;
}
