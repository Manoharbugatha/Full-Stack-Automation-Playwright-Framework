const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const arg = process.argv[2];
const dbDir = path.resolve('test-cases/database');

if (arg) {
  let target = arg;
  if (!path.isAbsolute(target) && !fs.existsSync(target)) {
    const withExt = target.endsWith('.txt') ? target : `${target}.txt`;
    target = path.join(dbDir, withExt);
  }
  process.env.CASE_FILE = target;
  console.log(`Running DB file: ${target}`);
} else {
  delete process.env.CASE_FILE;
  console.log('Running ALL DB .txt files in test-cases/database/');
}

execSync('npx playwright test tests/database/db-suite.spec.js', {
  stdio: 'inherit',
  env: process.env,
});
