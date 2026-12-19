const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const type = process.argv[2]; // "web", "mobile", "api", or "database"
const inputName = process.argv[3];

const specMap = {
  web: "tests/web/english-suite.spec.js",
  mobile: "tests/mobile/mobile-suite.spec.js",
  api: "tests/api/api-suite.spec.js",
  database: "tests/database/db-suite.spec.js"
};

function findTxtFile(dir, target) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findTxtFile(fullPath, target);
      if (found) return found;
    } else if (entry.name === target || entry.name === `${target}.txt`) {
      return fullPath.replace(/\\/g, "/");
    }
  }
  return null;
}

if (!inputName) {
  console.log(`Running ALL ${type} test cases...`);
  execSync(`npx playwright test ${specMap[type]}`, { stdio: "inherit" });
  process.exit(0);
}

const foundFile = findTxtFile(`test-cases/${type}`, inputName);
if (!foundFile) {
  console.error(`❌ Could not find "${inputName}" inside test-cases/${type}/`);
  process.exit(1);
}

console.log(`▶ Running single test case: ${foundFile}`);
execSync(`npx playwright test ${specMap[type]}`, {
  stdio: "inherit",
  env: { ...process.env, CASE_FILE: foundFile }
});
