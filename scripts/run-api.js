const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const input = process.argv[2];

function findTxtFile(dir, target) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findTxtFile(fullPath, target);
      if (found) return found;
    } else if (entry.name === target || entry.name === `${target}.txt`) {
      return fullPath.replace(/\\/g, '/');
    }
  }
  return null;
}

if (!input) {
  console.log('Running ALL API test cases...');
  execSync('npx playwright test tests/api/', { stdio: 'inherit' });
  process.exit(0);
}

const foundFile = findTxtFile('test-cases/api', input);
if (foundFile) {
  console.log(`Running API file: ${foundFile}`);
  execSync('npx playwright test tests/api/api-suite.spec.js', {
    stdio: 'inherit',
    env: { ...process.env, CASE_FILE: foundFile },
  });
} else {
  // Oka vela file name kakunda test title keyword isthe (-g filter)
  console.log(`Running API test matching: ${input}`);
  execSync(`npx playwright test tests/api/api-suite.spec.js -g "${input}"`, {
    stdio: 'inherit',
  });
}