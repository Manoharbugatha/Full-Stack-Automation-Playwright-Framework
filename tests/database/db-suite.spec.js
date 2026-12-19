import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { DbBasePage } from '../../pages/DataBase/DbBasePage.js';
import { ApiBasePage } from '../../pages/Api/ApiBasePage.js';

// Recursively collect every .txt file inside test-cases/database/ (including future subfolders)
const getAllTxtFiles = (dir) => {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getAllTxtFiles(fullPath));
    } else if (entry.name.toLowerCase().endsWith('.txt')) {
      results.push(fullPath);
    }
  }
  return results.sort();
};

const caseFileEnv = process.env.CASE_FILE;
const dbDir = path.resolve('test-cases/database');

const targetFiles = caseFileEnv
  ? [
    path.isAbsolute(caseFileEnv)
      ? caseFileEnv
      : fs.existsSync(caseFileEnv)
        ? path.resolve(caseFileEnv)
        : path.join(dbDir, caseFileEnv),
  ]
  : getAllTxtFiles(dbDir);

// Replace {{varName}} placeholders using sharedVars first, then .env (process.env)
const interpolate = (value, vars) => {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) => {
      if (vars[key] !== undefined) return String(vars[key]);
      if (process.env[key] !== undefined) return String(process.env[key]);
      if (process.env[key.toUpperCase()] !== undefined) return String(process.env[key.toUpperCase()]);
      return match;
    });
  }
  if (Array.isArray(value)) return value.map((item) => interpolate(item, vars));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = interpolate(v, vars);
    return out;
  }
  return value;
};

// Parse a single --- separated block from a DB .txt file
const parseDbBlock = (block, fileName) => {
  const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
  const tc = { params: [], sourceFile: fileName };

  for (const line of lines) {
    if (line.startsWith('TEST:')) tc.name = line.replace('TEST:', '').trim();
    else if (line.startsWith('SQL:')) tc.sql = line.replace('SQL:', '').trim();
    else if (line.startsWith('PARAMS:')) tc.params = JSON.parse(line.replace('PARAMS:', '').trim());
    else if (line.startsWith('MIN ROWS:')) tc.minRows = Number(line.replace('MIN ROWS:', '').trim());
    else if (line.startsWith('EXACT ROWS:')) tc.exactRows = Number(line.replace('EXACT ROWS:', '').trim());
    else if (line.startsWith('ASSERT:')) {
      const [col, val] = line.replace('ASSERT:', '').split('=').map((s) => s.trim());
      tc.assertField = { column: col, expected: val };
    } else if (line.startsWith('SAVE VAR:')) {
      // Syntax: SAVE VAR: user_id = id (reads from first returned row)
      const [varName, colName] = line.replace('SAVE VAR:', '').split('=').map((s) => s.trim());
      if (varName && colName) {
        tc.saveVars = tc.saveVars || {};
        tc.saveVars[varName] = colName;
      }
    }
  }
  return tc;
};

const parsedCases = targetFiles.flatMap((filePath) => {
  const rawText = fs.readFileSync(filePath, 'utf-8');
  const fileName = path.basename(filePath, '.txt');
  return rawText
    .split('---')
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => parseDbBlock(b, fileName))
    .filter((tc) => tc.name && tc.sql);
});

test.describe('Database Suite: CivilBook UAT Verification', () => {
  const db = new DbBasePage();
  const sharedVars = {};

  test.afterAll(async () => {
    await db.disconnect();
  });

  for (const tc of parsedCases) {
    const uniqueTitle = `${tc.sourceFile} › ${tc.name}`;

    test(uniqueTitle, async ({ }, testInfo) => {
      db.testInfo = testInfo;

      const resolvedSql = interpolate(tc.sql, sharedVars);
      const resolvedParams = interpolate(tc.params, sharedVars);
      const { rows, rowCount } = await db.query(resolvedSql, resolvedParams, tc.name);

      if (tc.minRows !== undefined) expect(rowCount).toBeGreaterThanOrEqual(tc.minRows);
      if (tc.exactRows !== undefined) expect(rowCount).toBe(tc.exactRows);
      if (tc.assertField && rows.length > 0) {
        const actual = String(rows[0][tc.assertField.column] ?? '').toLowerCase();
        expect(actual).toBe(tc.assertField.expected.toLowerCase());
      }

      if (tc.saveVars && rows.length > 0) {
        for (const [varName, colName] of Object.entries(tc.saveVars)) {
          expect(rows[0][colName], `SAVE VAR "${varName}" missing column "${colName}"`).toBeDefined();
          sharedVars[varName] = rows[0][colName];
        }
      }
    });
  }

  test('Hybrid API + DB Check: Login Response Matches Database', async ({ request }, testInfo) => {
    db.testInfo = testInfo;
    const api = new ApiBasePage(request, testInfo);

    const { body } = await api.post('/api/login', {
      email: process.env.ADMIN_USERNAME || 'Admin@fugenwebtech.com',
      password: process.env.ADMIN_PASSWORD || 'Admin@Civilbook',
    });

    expect(body?.status).toBe(true);

    const { rows, rowCount } = await db.query(
      'SELECT id, first_name, email FROM users WHERE id = ?',
      [body.data.id],
      'Cross-Verify API Login User in MySQL'
    );

    expect(rowCount).toBe(1);
    expect(rows[0].email.toLowerCase()).toBe(body.data.email.toLowerCase());
    expect(rows[0].first_name).toBe(body.data.first_name);
  });
});
