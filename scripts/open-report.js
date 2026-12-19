const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const mode = process.argv[2] || 'playwright'; // 'playwright' or 'visual'
const filter = (process.argv[3] || '').toLowerCase();
const reportsRoot = path.resolve('reports');

if (!fs.existsSync(reportsRoot)) {
  console.log('No reports folder found yet. Run a test first.');
  process.exit(1);
}

const dateDirs = fs
  .readdirSync(reportsRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
  .map((d) => d.name)
  .sort();

if (dateDirs.length === 0) {
  console.log('No dated report folders found yet.');
  process.exit(1);
}

const latestDate = dateDirs[dateDirs.length - 1];
const latestDir = path.join(reportsRoot, latestDate);

if (mode === 'visual') {
  const visualDir = path.join(latestDir, 'midscene-visual');
  if (!fs.existsSync(visualDir)) {
    console.log(`No visual reports found in ${visualDir}`);
    process.exit(1);
  }
  const htmlFiles = fs
    .readdirSync(visualDir)
    .filter((f) => f.endsWith('.html') && (!filter || f.toLowerCase().includes(filter)));

  if (htmlFiles.length === 0) {
    console.log('No matching visual HTML reports found.');
    process.exit(1);
  }

  for (const file of htmlFiles) {
    const fullPath = path.join(visualDir, file);
    console.log(`Opening visual report: ${fullPath}`);
    const cmd = process.platform === 'win32' ? `start "" "${fullPath}"` : `open "${fullPath}"`;
    execSync(cmd, { stdio: 'inherit', shell: true });
  }
} else {
  const pwReportDir = path.join(latestDir, 'playwright-html');
  console.log(`Opening Playwright report: ${pwReportDir}`);
  execSync(`npx playwright show-report "${pwReportDir}"`, { stdio: 'inherit', shell: true });
}
