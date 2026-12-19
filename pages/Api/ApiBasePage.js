import { expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// Function to get the current date in IST timezone formatted as YYYY-MM-DD
function getIstDateStr() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

// Class to handle API interactions, logging, and reporting for automated tests
export class ApiBasePage {
  // Constructor to initialize Playwright request context, test metadata, base URL, token, and logs
  constructor(request, testInfo) {
    this.request = request;
    this.testInfo = testInfo;
    this.baseUrl = (process.env.API_BASE_URL || 'https://backenduat.civilbook.in').trim().replace(/\/$/, '');
    this.token = null;
    this.logs = [];
  }

  // Method to set the authorization token for API requests
  setToken(token) {
    this.token = token;
  }

  // Method to get the headers for API requests, including authorization if a token is set
  getHeaders(extraHeaders = {}) {
    return {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...extraHeaders,
    };
  }

  // Method to attach logs for API requests and responses, saving them to an HTML report and attaching them to the test report if available
  async attachLog(label, data) {
    this.logs.push({ label, timestamp: new Date().toISOString(), ...data });
    this.saveVisualHtmlReport();

    if (this.testInfo) {
      await this.testInfo.attach(label, {
        body: Buffer.from(JSON.stringify(data, null, 2)),
        contentType: 'application/json',
      });
    }
  }

  // Method to generate and save an HTML report of the API requests and responses executed, including request payloads and response bodies
  // Method to generate and save HTML and JSON reports of the API requests and responses executed, including request payloads and response bodies
  saveVisualHtmlReport() {
    const dateStr = getIstDateStr();
    const visualDir = path.join('reports', dateStr, 'midscene-visual');
    fs.mkdirSync(visualDir, { recursive: true });

    const htmlFilePath = path.join(visualDir, `api-execution-${dateStr}.html`);
    const jsonFilePath = path.join(visualDir, `api-execution-${dateStr}.json`);

    // Save structured JSON report inside midscene-visual folder
    const jsonReport = {
      generatedDateIst: dateStr,
      totalApiCalls: this.logs.length,
      logs: this.logs,
    };
    fs.writeFileSync(jsonFilePath, JSON.stringify(jsonReport, null, 2), 'utf-8');

    const cardsHtml = this.logs
      .map(
        (entry, idx) => `
      <div class="card">
        <div class="card-header">
          <span class="badge ${entry.status >= 200 && entry.status < 300 ? 'pass' : 'fail'}">${entry.status || 'INFO'}</span>
          <strong>Step ${idx + 1}: ${entry.label}</strong>
          <span class="meta">${entry.durationMs ?? 0} ms | ${entry.timestamp}</span>
        </div>
        <div class="url"><strong>URL:</strong> ${entry.url}</div>
        ${entry.payload ? `<details open><summary>Request Payload</summary><pre>${JSON.stringify(entry.payload, null, 2)}</pre></details>` : ''}
        <details open><summary>Response Body</summary><pre>${JSON.stringify(entry.body, null, 2)}</pre></details>
      </div>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>API Visual Execution Report - ${dateStr}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; }
    h1 { color: #38bdf8; margin-bottom: 4px; }
    .sub { color: #94a3b8; margin-bottom: 24px; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
    .card-header { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
    .badge { padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 12px; }
    .pass { background: #16a34a; color: #fff; }
    .fail { background: #dc2626; color: #fff; }
    .meta { margin-left: auto; color: #94a3b8; font-size: 12px; }
    .url { font-family: monospace; color: #7dd3fc; margin-bottom: 10px; font-size: 13px; }
    summary { cursor: pointer; font-weight: 600; color: #cbd5e1; margin: 6px 0; }
    pre { background: #0f172a; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 12px; color: #a7f3d0; }
  </style>
</head>
<body>
  <h1>API Visual Execution Report</h1>
  <div class="sub">Generated on ${dateStr} (IST) | Total API Calls: ${this.logs.length}</div>
  ${cardsHtml}
</body>
</html>`;

    fs.writeFileSync(htmlFilePath, html, 'utf-8');
  }

  // Method to send an HTTP request, measure response time, log details, and assert the expected status code
  async send(method, endpoint, data = null, options = {}) {
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    const start = Date.now();
    const reqOptions = { headers: this.getHeaders() };
    if (data && method !== 'get' && method !== 'delete') reqOptions.data = data;

    const response = await this.request[method](url, reqOptions);
    const durationMs = Date.now() - start;
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }

    await this.attachLog(`${method.toUpperCase()} ${endpoint}`, {
      url,
      status: response.status(),
      payload: data,
      durationMs,
      body,
    });

    const expectedStatus = options.expectedStatus ?? 200;
    expect(response.status(), `${method.toUpperCase()} ${endpoint} failed`).toBe(expectedStatus);
    return { status: response.status(), body, durationMs };
  }

  // Method to send a GET request to the specified endpoint
  async get(endpoint, options = {}) { return this.send('get', endpoint, null, options); }

  // Method to send a POST request with a payload to the specified endpoint
  async post(endpoint, data = {}, options = {}) { return this.send('post', endpoint, data, options); }

  // Method to send a PUT request with a payload to the specified endpoint
  async put(endpoint, data = {}, options = {}) { return this.send('put', endpoint, data, options); }

  // Method to send a PATCH request with a payload to the specified endpoint
  async patch(endpoint, data = {}, options = {}) { return this.send('patch', endpoint, data, options); }

  // Method to send a DELETE request to the specified endpoint
  async delete(endpoint, options = {}) { return this.send('delete', endpoint, null, options); }
}