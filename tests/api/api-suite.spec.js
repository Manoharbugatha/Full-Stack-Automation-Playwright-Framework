import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { ApiBasePage } from '../../pages/Api/ApiBasePage.js';

// Recursively collect every .txt file inside a directory (including all future subfolders)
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

// Load a single file via CASE_FILE env, or ALL .txt files recursively inside test-cases/api/
const caseFileEnv = process.env.CASE_FILE;
const apiDir = path.resolve('test-cases/api');

// Resolve target test case files safely without doubling relative paths
const targetFiles = caseFileEnv
  ? [
      path.isAbsolute(caseFileEnv)
        ? caseFileEnv
        : fs.existsSync(caseFileEnv)
          ? path.resolve(caseFileEnv)
          : path.join(apiDir, caseFileEnv),
    ]
  : getAllTxtFiles(apiDir);

// Read nested JSON values using dot notation (e.g. data.id, data.items.0.id)
const getNestedValue = (obj, pathStr) =>
  pathStr.split('.').reduce((acc, key) => (acc !== undefined && acc !== null ? acc[key] : undefined), obj);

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

// Parse a single --- separated block from a .txt test case file
const parseApiBlock = (block, fileName) => {
  const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
  const tc = { expectedStatus: 200, repeat: 1, saveVars: {}, sourceFile: fileName };

  for (const line of lines) {
    if (line.startsWith('TEST:')) {
      tc.name = line.replace('TEST:', '').trim();
    } else if (/^(GET|POST|PUT|PATCH|DELETE)\s+/i.test(line)) {
      const [method, endpoint] = line.split(/\s+/);
      tc.method = method.toLowerCase();
      tc.endpoint = endpoint;
    } else if (line.startsWith('BODY:')) {
      tc.payload = JSON.parse(line.replace('BODY:', '').trim());
    } else if (line.startsWith('EXPECT STATUS:')) {
      tc.expectedStatus = Number(line.replace('EXPECT STATUS:', '').trim());
    } else if (line.startsWith('MAX TIME:')) {
      tc.maxDurationMs = Number(line.replace('MAX TIME:', '').replace('ms', '').trim());
    } else if (line.startsWith('SAVE TOKEN:')) {
      tc.saveTokenFrom = line.replace('SAVE TOKEN:', '').trim();
    } else if (line.startsWith('SAVE VAR:')) {
      // Syntax: SAVE VAR: user_id = data.id
      const expr = line.replace('SAVE VAR:', '').trim();
      const [varName, jsonPath] = expr.split('=').map((s) => s.trim());
      if (varName && jsonPath) tc.saveVars[varName] = jsonPath;
    } else if (line.startsWith('REPEAT:')) {
      tc.repeat = Number(line.replace('REPEAT:', '').trim());
    }
  }
  return tc;
};

// Read and parse all API test cases from every discovered .txt file
const parsedCases = targetFiles.flatMap((filePath) => {
  const rawText = fs.readFileSync(filePath, 'utf-8');
  const fileName = path.basename(filePath, '.txt');
  return rawText
    .split('---')
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => parseApiBlock(b, fileName))
    .filter((tc) => tc.name && tc.method && tc.endpoint);
});

// Identify the login test case used for auto-login fallback
const loginCase = parsedCases.find((c) => c.saveTokenFrom);

test.describe('Prompt-Driven API Suite: CivilBook Backend', () => {
  const api = new ApiBasePage(null, null);
  // Shared variable store for SAVE VAR / {{var}} interpolation across tests
  const sharedVars = {};

  for (const tc of parsedCases) {
    // Prefix with source filename so duplicate test names across different .txt files never clash
    const uniqueTitle = `${tc.sourceFile} › ${tc.name}`;

    test(uniqueTitle, async ({ request }, testInfo) => {
      api.request = request;
      api.testInfo = testInfo;

      // Auto-login fallback when filtering a single test via -g (also interpolates .env values and populates SAVE VAR)
      if (!tc.saveTokenFrom && !api.token && loginCase) {
        const loginRes = await api[loginCase.method](
          interpolate(loginCase.endpoint, sharedVars),
          interpolate(loginCase.payload || {}, sharedVars),
          { expectedStatus: loginCase.expectedStatus }
        );
        const autoToken = getNestedValue(loginRes.body, loginCase.saveTokenFrom);
        if (autoToken) api.setToken(autoToken);

        for (const [varName, jsonPath] of Object.entries(loginCase.saveVars)) {
          const extracted = getNestedValue(loginRes.body, jsonPath);
          if (extracted !== undefined) sharedVars[varName] = extracted;
        }
      }

      // Execute the API request (supporting REPEAT hits)
      for (let i = 1; i <= tc.repeat; i++) {
        const resolvedEndpoint = interpolate(tc.endpoint, sharedVars);
        const resolvedPayload = tc.payload ? interpolate(tc.payload, sharedVars) : undefined;
        const options = { expectedStatus: tc.expectedStatus };

        const res =
          tc.method === 'get' || tc.method === 'delete'
            ? await api[tc.method](resolvedEndpoint, options)
            : await api[tc.method](resolvedEndpoint, resolvedPayload || {}, options);

        // Validate maximum response time if configured
        if (tc.maxDurationMs) {
          expect(res.durationMs, `Hit #${i} exceeded ${tc.maxDurationMs}ms`).toBeLessThan(tc.maxDurationMs);
        }

        // Extract and save Bearer auth token if configured
        if (tc.saveTokenFrom) {
          const token = getNestedValue(res.body, tc.saveTokenFrom);
          expect(token, `Token missing at ${tc.saveTokenFrom}`).toBeTruthy();
          api.setToken(token);
        }

        // Extract and store any SAVE VAR entries for subsequent tests
        for (const [varName, jsonPath] of Object.entries(tc.saveVars)) {
          const extracted = getNestedValue(res.body, jsonPath);
          expect(extracted, `SAVE VAR "${varName}" missing at "${jsonPath}"`).toBeDefined();
          sharedVars[varName] = extracted;
        }
      }
    });
  }
});
