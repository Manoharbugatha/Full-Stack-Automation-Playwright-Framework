import { expect } from '@playwright/test';
import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';

// Function to get the current date in IST timezone formatted as YYYY-MM-DD
export class DbBasePage {
    constructor(testInfo = null) {
        this.testInfo = testInfo;
        this.connection = null;
        this.logs = [];
    }

    // Method to establish a connection to the MySQL database using environment variables for configuration
    async connect() {
        if (!this.connection) {
            this.connection = await mysql.createConnection({
                host: process.env.DB_HOST,
                port: Number(process.env.DB_PORT || 3306),
                user: process.env.DB_USER,
                password: process.env.DB_PASSWORD,
                ...(process.env.DB_NAME ? { database: process.env.DB_NAME } : {}),
                family: 4,
                connectTimeout: 20000,
            });
        }
    }

    // Method to close the database connection if it exists
    async disconnect() {
        if (this.connection) {
            await this.connection.end();
            this.connection = null;
        }
    }

    // Method to execute a SQL query with optional parameters, logging the query and results for reporting
    async query(sql, params = [], label = 'SQL Query') {
        await this.connect();
        const start = Date.now();
        const [rows] = await this.connection.execute(sql, params);
        const durationMs = Date.now() - start;

        await this.attachLog(label, { sql, params, durationMs, rowCount: rows.length, rows });
        return { rows, rowCount: rows.length, durationMs };
    }

    // Method to extract keywords from a phrase, filtering out common stop words and returning the cleaned phrase and individual keywords 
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

    // Method to generate and save an HTML report of the database queries executed, including SQL statements and results
    saveVisualHtmlReport() {
        const now = new Date();
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const reportDir = path.join(`reports/${dateStr}/midscene-visual`, 'report');
        fs.mkdirSync(reportDir, { recursive: true });

        const filePath = path.join(reportDir, `db-${dateStr}-report.html`);
        const cardsHtml = this.logs
            .map(
                (entry, idx) => `
      <div class="card">
        <div class="card-header">
          <span class="badge pass">ROWS: ${entry.rowCount}</span>
          <strong>Step ${idx + 1}: ${entry.label}</strong>
          <span class="meta">${entry.durationMs} ms | ${entry.timestamp}</span>
        </div>
        <div class="sql"><strong>SQL:</strong> ${entry.sql}</div>
        <details open><summary>Query Results</summary><pre>${JSON.stringify(entry.rows, null, 2)}</pre></details>
      </div>`
            )
            .join('');

        const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Database Visual Execution Report - ${dateStr}</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; padding: 24px; }
    h1 { color: #38bdf8; margin-bottom: 4px; }
    .sub { color: #94a3b8; margin-bottom: 24px; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 16px; margin-bottom: 16px; }
    .card-header { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
    .badge { padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 12px; background: #16a34a; color: #fff; }
    .meta { margin-left: auto; color: #94a3b8; font-size: 12px; }
    .sql { font-family: monospace; color: #fbbf24; margin-bottom: 10px; font-size: 13px; }
    pre { background: #0f172a; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 12px; color: #a7f3d0; }
  </style>
</head>
<body>
  <h1>CivilBook Database Verification Report</h1>
  <div class="sub">Generated on ${dateStr} | Total Queries: ${this.logs.length}</div>
  ${cardsHtml}
</body>
</html>`;

        fs.writeFileSync(filePath, html, 'utf-8');
    }
}