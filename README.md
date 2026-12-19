# Playwright Unified QA Framework

An end-to-end, data-driven test automation framework unifying **Web**, **Mobile (Android)**, **API**, **Database (MySQL)**, and **Performance Engineering** under a single symmetric architecture with **GitHub Actions CI/CD** and a **Unified Master Report Dashboard**.

---

## Key Highlights

- **Symmetric Multi-Layer Architecture:** Unified recursive `.txt` test-case loading across API, DB, Web, and Mobile suites.
- **Environment & Dynamic Interpolation:** Supports `{{var}}` placeholders and `.env` variable injection across all suites.
- **Tag-Based Execution:** Built-in `@smoke`, `@regression`, and `@negative` filtering via Playwright `--grep`.
- **Unified Reporting:** Generates 12-hour IST HTML & JSON reports per suite plus a single interactive **Master Dashboard** (`npm run report:all`).
- **Performance Profiling:** Measures Web Vitals (TTFB, FCP, LCP, CLS), API concurrent load (VUs, RPS, p50/p95/p99), and Android APK lifecycle metrics.
- **CI/CD Ready:** GitHub Actions pipeline runs automated checks on pushes, pull requests, nightly schedules, and manual triggers while securely loading repository secrets.

---

## Project Structure

```text
Playwright-Unified-QA-Framework/
├── .github/workflows/
│   └── main.yml                 # GitHub Actions CI/CD pipeline
├── config/                      # Shared report & helper configs
├── pages/
│   ├── Api/ApiBasePage.js       # REST API execution & assertions
│   ├── DataBase/DbBasePage.js   # MySQL connection & query checks
│   ├── Mobile/MobileBasePage.js # Android ADB / mobile actions
│   ├── Performance/PerfBasePage.js # Web Vitals, APK & API load profiler
│   └── Web/
│       ├── BasePage.js          # Reusable web actions & verifications
│       └── LoginPage.js         # Web login page object
├── scripts/
│   └── master-dashboard.js      # Aggregates all reports into one dashboard
├── test-cases/
│   ├── api/                     # Data-driven API test cases (.txt)
│   ├── database/                # SQL & hybrid validation cases (.txt)
│   ├── mobile/                  # Mobile flow cases (.txt)
│   ├── performance/             # Performance SLA definitions (.txt)
│   └── web/                     # Plain-English web test cases (.txt)
├── tests/
│   ├── api/api-suite.spec.js
│   ├── database/db-suite.spec.js
│   ├── mobile/mobile-suite.spec.js
│   ├── performance/perf-suite.spec.js
│   └── web/english-suite.spec.js
├── utils/
│   ├── midsceneStyleReporter.js # Visual step-by-step HTML reporter
│   └── perfReporter.js          # Performance HTML/JSON reporter
├── .env.example                 # Safe environment variable template
├── .gitignore
├── package.json
└── playwright.config.js
```

---

## Quick Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Install Playwright browsers:**
   ```bash
   npx playwright install chromium
   ```
3. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your environment values.
   ```bash
   cp .env.example .env
   ```

---

## Execution Commands

| Command | Description |
| :--- | :--- |
| `npm run api` | Run all API tests |
| `npm run db` | Run all Database validation tests |
| `npm run web` | Run all Web UI tests |
| `npm run mobile` | Run all Mobile tests (requires connected Android device) |
| `npm run perf` | Run Performance suite (Web, API & APK) |
| `npm run smoke` | Run `@smoke` tagged tests across API, DB, and Web |
| `npm run regression` | Run `@regression` tagged tests across API, DB, and Web |
| `npm run negative` | Run `@negative` tagged tests across API, DB, and Web |
| `npm run report:all` | Generate & open the **Master Report Dashboard** |

### Run a Single `.txt` Test Case
```bash
npm run api -- <file-name>
npm run db -- <file-name>
npm run web -- <file-name>
npm run mobile -- <file-name>
```

---

## Reporting & Dashboard
<img width="1782" height="1311" alt="Screenshot_19-12-2026_214713_" src="https://github.com/user-attachments/assets/07b84dcd-79fe-463b-be4e-7f777c2427b5" />

Reports are organized daily inside `reports/YYYY-MM-DD/`:
- **Master Dashboard:** `reports/YYYY-MM-DD/master-dashboard.html` (`npm run report:all`)
- **Visual / Suite Reports:** `reports/YYYY-MM-DD/midscene-visual/`
- **Performance Report:** `reports/YYYY-MM-DD/performance/perf-report.html`
- **Playwright HTML Report:** `reports/YYYY-MM-DD/playwright-html/index.html`

---

## CI/CD Pipeline (GitHub Actions)

- **Pull Requests (`main`):** Runs automated checks to validate changes before merge.
- **Push (`main` / `dev`) & Manual Dispatch:** Runs API, Database, Web (headless via `xvfb-run`), and Performance (Web & API only; excludes physical device APK tests).
- **Artifacts:** Uploads `reports/` as `qa-and-perf-reports-<run_number>` with 14-day retention.
- **Secrets Required:** `BASE_URL`, `API_BASE_URL`, `TEST_EMAIL`, `TEST_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
