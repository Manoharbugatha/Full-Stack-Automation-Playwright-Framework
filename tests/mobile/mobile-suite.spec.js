const fs = require('fs');
const path = require('path');
const { test } = require('@playwright/test');

function interpolate(text) {
  return String(text).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) => {
    if (process.env[key] !== undefined) return String(process.env[key]);
    if (process.env[key.toUpperCase()] !== undefined) return String(process.env[key.toUpperCase()]);
    return match;
  });
}

const mobilePromptsDir = path.resolve('test-cases/mobile');

function getAllPromptFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) getAllPromptFiles(fullPath, fileList);
    else if (entry.name.endsWith('.txt')) fileList.push(fullPath);
  }
  return fileList;
}

const promptFiles = process.env.CASE_FILE
  ? [path.resolve(process.env.CASE_FILE)]
  : getAllPromptFiles(mobilePromptsDir);

for (const filePath of promptFiles) {
  const relativePath = path.relative(mobilePromptsDir, filePath);
  const suiteName = path.dirname(relativePath) === '.' ? 'General Mobile Suite' : path.dirname(relativePath);
  const fileName = path.basename(filePath);
  const rawHead = fs.readFileSync(filePath, 'utf-8').split('\n').slice(0, 5).join(' ');
  const tagMatch = rawHead.match(/#\s*TAGS:\s*([^\r\n]+)/i);
  const tagSuffix = tagMatch ? ` ${tagMatch[1].trim()}` : '';

  test.describe(`Mobile Suite: ${suiteName}`, () => {
    test(`Case: ${fileName}${tagSuffix}`, async ({ }, testInfo) => {
      test.setTimeout(600000);
      const { MobileBasePage } = await import('../../pages/Mobile/MobileBasePage.js');
      const lines = fs.readFileSync(filePath, 'utf-8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
      if (lines.length === 0) throw new Error(`Prompt file is empty: ${fileName}`);

      const app = new MobileBasePage();

      for (const rawLine of lines) {
        const line = interpolate(rawLine);
        await test.step(line, async () => {
          const stepStart = Date.now();
          const clean = line.replace(/^\d+\.\s*/, '');
          const upper = clean.toUpperCase();
          let skipShot = false;

          if (upper.startsWith('CONFIG:')) {
            skipShot = true;
            const [k, v] = clean.replace(/^CONFIG:/i, '').split('=').map((s) => s.trim());
            const val = v === 'true' ? true : v === 'false' ? false : v;
            if (k === 'autoDismissPopups') app.autoDismissPopups = val;
            else app.capsOverride[`appium:${k}`] = val;
          } else if (upper.startsWith('ADB:')) {
            skipShot = true;
            app.adb(clean.replace(/^ADB:/i, '').trim());
            await new Promise((r) => setTimeout(r, 800));
          } else if (upper.startsWith('RESET_APP:')) {
            skipShot = true;
            await app.resetApp(clean.replace(/^RESET_APP:/i, '').trim());
          } else if (upper.startsWith('STOP_APP:')) {
            skipShot = true;
            await app.stopApp(clean.replace(/^STOP_APP:/i, '').trim());
          } else if (upper.startsWith('APP:')) {
            await app.connect(clean.replace(/^APP:/i, '').trim());
          } else if (upper.startsWith('WAIT_FOR:') || upper.startsWith('VERIFY:')) {
            await app.waitFor(clean.replace(/^(?:WAIT_FOR|VERIFY):/i, '').trim(), 25);
          } else if (upper.startsWith('VERIFY_NOT:')) {
            await app.assertNotVisible(clean.replace(/^VERIFY_NOT:/i, '').trim());
          } else if (/^ClearField$/i.test(clean)) {
            skipShot = true; await app.clearField();
          } else if (/^HideKeyboards?$/i.test(clean)) {
            skipShot = true; await app.hideKeyboard();
          } else if (/^SwipeDown$/i.test(clean)) {
            skipShot = true; await app.swipeDown();
          } else if (/^Wait\s+(\d+)\s+seconds?/i.test(clean)) {
            skipShot = true;
            await new Promise((r) => setTimeout(r, Number(clean.match(/^Wait\s+(\d+)/i)[1]) * 1000));
          } else if (/^TypeRaw\s+"([^"]+)"$/i.test(clean)) {
            skipShot = true;
            await app.typeRaw(clean.match(/^TypeRaw\s+"([^"]+)"$/i)[1]);
          } else if (/^(?:Type|Enter)\s+"([^"]+)"\s+(?:into|in)\s+(?:the\s+)?(.+)$/i.test(clean)) {
            const m = clean.match(/^(?:Type|Enter)\s+"([^"]+)"\s+(?:into|in)\s+(?:the\s+)?(.+)$/i);
            await app.type(m[1], m[2]);
          } else if (/^Click\s+(?:on\s+)?(?:the\s+)?(.+?)\s+if\s+.+$/i.test(clean)) {
            await app.tryClick(clean.match(/^Click\s+(?:on\s+)?(?:the\s+)?(.+?)\s+if\s+.+$/i)[1]);
          } else if (/^Click\s+(?:on\s+)?(?:the\s+)?(.+)$/i.test(clean)) {
            await app.click(clean.match(/^Click\s+(?:on\s+)?(?:the\s+)?(.+)$/i)[1]);
          } else {
            await app.do(clean);
          }

          if (!skipShot) {
            const shot = await app.screenshot();
            if (shot) await testInfo.attach(`Screenshot - ${line}`, { body: shot, contentType: 'image/png' });
          }
          console.log(`[${((Date.now() - stepStart) / 1000).toFixed(2)}s] ${line}`);
        });
      }
    });
  });
}
