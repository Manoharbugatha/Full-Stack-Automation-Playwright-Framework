const { execSync } = require('child_process');
const args = process.argv.slice(2).map((a) => `"${a}"`).join(' ');
const cmd = `npx playwright test tests/performance/ --reporter=list ${args}`.trim();
console.log(`Running: ${cmd}`);
execSync(cmd, { stdio: 'inherit' });
