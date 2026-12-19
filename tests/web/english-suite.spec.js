import { formatTestMeta } from '../../config/report-helper.js';
import fs from 'fs';
import path from 'path';
import { test } from '@playwright/test';
import { BasePage } from '../../pages/Web/BasePage.js';
import { generateMidsceneStyleReport } from '../../utils/midsceneStyleReporter.js';

const webPromptsDir = path.resolve('test-cases/web');

function getAllPromptFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      getAllPromptFiles(fullPath, fileList);
    } else if (entry.name.toLowerCase().endsWith('.txt')) {
      fileList.push(fullPath);
    }
  }
  return fileList.sort();
}

// Replace {{varName}} placeholders using .env (process.env)
function interpolate(text) {
  return String(text).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) => {
    if (process.env[key] !== undefined) return String(process.env[key]);
    if (process.env[key.toUpperCase()] !== undefined) return String(process.env[key.toUpperCase()]);
    return match;
  });
}

const promptFiles = process.env.CASE_FILE
  ? [path.resolve(process.env.CASE_FILE)]
  : getAllPromptFiles(webPromptsDir);

for (const filePath of promptFiles) {
  const relativePath = path.relative(webPromptsDir, filePath);
  const suiteName = path.dirname(relativePath) === '.' ? 'General Web Suite' : path.dirname(relativePath);
  const fileName = path.basename(filePath);
  const rawHead = fs.readFileSync(filePath, 'utf-8').split('\n').slice(0, 5).join(' ');
  const tagMatch = rawHead.match(/#\s*TAGS:\s*([^\r\n]+)/i);
  const tagSuffix = tagMatch ? ` ${tagMatch[1].trim()}` : '';

  test.describe(`Suite: ${suiteName}`, () => {
    test(`Case: ${fileName}${tagSuffix}`, async ({ page }, testInfo) => {
      test.setTimeout(300000);

      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      });

      const content = fs.readFileSync(filePath, 'utf-8');
      const lines = content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));

      const app = new BasePage(page);
      const recordedSteps = [];
      let overallStatus = 'passed';

      try {
        for (const rawLine of lines) {
          const line = interpolate(rawLine);
          const start = Date.now();

          try {
            await test.step(line, async () => {
              if (line.toUpperCase().startsWith('URL:')) {
                await app.open(line.replace(/^URL:/i, '').trim());
              } else if (line.toUpperCase().startsWith('VERIFY:')) {
                await app.verify(line.replace(/^VERIFY:/i, '').trim());
              } else {
                const cleanStep = line.replace(/^\d+\.\s*/, '');
                const waitMatch = cleanStep.match(/^Wait\s+(\d+)\s+seconds?/i);
                const typeMatch = cleanStep.match(/^(?:Type|Enter|Fill)\s+"([^"]+)"\s+(?:into|in)\s+(?:the\s+)?(.+)$/i);
                const clickMatch = cleanStep.match(/^Click\s+(?:on\s+)?(?:the\s+)?(.+)$/i);

                if (waitMatch) {
                  await page.waitForTimeout(Number(waitMatch[1]) * 1000);
                } else if (typeMatch) {
                  await app.type(typeMatch[1], typeMatch[2]);
                } else if (clickMatch) {
                  await app.click(clickMatch[1]);
                } else {
                  await app.do(cleanStep);
                }
                await page.waitForTimeout(800);
              }

              const shot = await page.screenshot({ animations: 'disabled' });
              await testInfo.attach(`Screenshot - ${line}`, { body: shot, contentType: 'image/png' });
              recordedSteps.push({
                name: line,
                status: 'passed',
                duration: `${((Date.now() - start) / 1000).toFixed(2)}s`,
                screenshot: shot.toString('base64'),
              });
            });
          } catch (err) {
            overallStatus = 'failed';
            const failShot = await page.screenshot({ animations: 'disabled' }).catch(() => null);
            recordedSteps.push({
              name: line,
              status: 'failed',
              duration: `${((Date.now() - start) / 1000).toFixed(2)}s`,
              screenshot: failShot ? failShot.toString('base64') : null,
              error: err.message.split('\n')[0],
            });
            throw err;
          }
        }
      } finally {
        const dateFolder = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
        generateMidsceneStyleReport({
          caseName: fileName,
          steps: recordedSteps,
          status: overallStatus,
          outputDir: path.join('reports', dateFolder, 'midscene-visual'),
        });
      }
    });
  });
}
