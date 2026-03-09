import * as fs from "node:fs";
import * as path from "node:path";
import type { ComparisonResult, ComparisonStatus } from "./GoldenStateManager";
import type { TrajectoryDeviation } from "./AgentTracer";
import type { DiffResult } from "./DiffEngine";

// ── Types ──────────────────────────────────────────────────────────────────

export interface TestResult {
  testId: string;
  suiteName: string;
  testName: string;
  status: ComparisonStatus;
  durationMs: number;
  comparison?: ComparisonResult;
  diff?: DiffResult;
  deviations?: TrajectoryDeviation[];
  screenshotPath?: string;
  error?: string;
  timestamp: string;
}

export interface SuiteResult {
  suiteName: string;
  tests: TestResult[];
  totalDurationMs: number;
  passed: number;
  softFailed: number;
  hardFailed: number;
}

export interface FullReport {
  runId: string;
  timestamp: string;
  comparedAgainstBaseline: string;
  suites: SuiteResult[];
  summary: {
    total: number;
    passed: number;
    softFailed: number;
    hardFailed: number;
    newBehaviors: number;
    improvements: number;
  };
  totalDurationMs: number;
}

export interface JUnitTestCase {
  name: string;
  classname: string;
  time: number;
  failure?: { message: string; type: string };
  skipped?: boolean;
}

// ── ReportGenerator ────────────────────────────────────────────────────────

export class ReportGenerator {
  private reportsDir: string;

  constructor(reportsDir: string = path.resolve(__dirname, "../reports")) {
    this.reportsDir = reportsDir;
    if (!fs.existsSync(this.reportsDir)) {
      fs.mkdirSync(this.reportsDir, { recursive: true });
    }
  }

  generateFullReport(suites: SuiteResult[], baselineVersion: string = "latest"): FullReport {
    const allTests = suites.flatMap((s) => s.tests);
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const report: FullReport = {
      runId,
      timestamp: new Date().toISOString(),
      comparedAgainstBaseline: baselineVersion,
      suites,
      summary: {
        total: allTests.length,
        passed: allTests.filter((t) => t.status === "PASS").length,
        softFailed: allTests.filter((t) => t.status === "SOFT_FAIL").length,
        hardFailed: allTests.filter((t) => t.status === "HARD_FAIL").length,
        newBehaviors: 0,
        improvements: 0,
      },
      totalDurationMs: suites.reduce((sum, s) => sum + s.totalDurationMs, 0),
    };

    return report;
  }

  saveHtmlReport(report: FullReport): string {
    const html = this.renderHtml(report);
    const fileName = `golden-report-${report.runId}.html`;
    const filePath = path.join(this.reportsDir, fileName);
    fs.writeFileSync(filePath, html, "utf-8");
    return filePath;
  }

  saveJsonReport(report: FullReport): string {
    const fileName = `golden-report-${report.runId}.json`;
    const filePath = path.join(this.reportsDir, fileName);
    fs.writeFileSync(filePath, JSON.stringify(report, null, 2), "utf-8");
    return filePath;
  }

  saveJUnitXml(report: FullReport): string {
    const xml = this.renderJUnit(report);
    const fileName = `golden-report-${report.runId}.xml`;
    const filePath = path.join(this.reportsDir, fileName);
    fs.writeFileSync(filePath, xml, "utf-8");
    return filePath;
  }

  createSuiteResult(suiteName: string, tests: TestResult[]): SuiteResult {
    return {
      suiteName,
      tests,
      totalDurationMs: tests.reduce((sum, t) => sum + t.durationMs, 0),
      passed: tests.filter((t) => t.status === "PASS").length,
      softFailed: tests.filter((t) => t.status === "SOFT_FAIL").length,
      hardFailed: tests.filter((t) => t.status === "HARD_FAIL").length,
    };
  }

  createTestResult(params: {
    testId: string;
    suiteName: string;
    testName: string;
    status: ComparisonStatus;
    durationMs: number;
    comparison?: ComparisonResult;
    diff?: DiffResult;
    deviations?: TrajectoryDeviation[];
    screenshotPath?: string;
    error?: string;
  }): TestResult {
    return {
      ...params,
      timestamp: new Date().toISOString(),
    };
  }

  // ── HTML Rendering ─────────────────────────────────────────────────────

  private renderHtml(report: FullReport): string {
    const { summary } = report;
    const statusColor = (s: ComparisonStatus) =>
      s === "PASS" ? "#22c55e" : s === "SOFT_FAIL" ? "#eab308" : "#ef4444";
    const statusEmoji = (s: ComparisonStatus) =>
      s === "PASS" ? "&#10004;" : s === "SOFT_FAIL" ? "&#9888;" : "&#10008;";

    const suiteRows = report.suites
      .map(
        (suite) => `
      <div class="suite">
        <h2>${this.escapeHtml(suite.suiteName)}
          <span class="badge pass">${suite.passed} passed</span>
          <span class="badge soft">${suite.softFailed} soft</span>
          <span class="badge hard">${suite.hardFailed} hard</span>
        </h2>
        <table>
          <thead><tr><th>Test</th><th>Status</th><th>Duration</th><th>Details</th></tr></thead>
          <tbody>
            ${suite.tests
              .map(
                (t) => `
              <tr>
                <td>${this.escapeHtml(t.testName)}</td>
                <td style="color:${statusColor(t.status)};font-weight:bold">${statusEmoji(t.status)} ${t.status}</td>
                <td>${t.durationMs}ms</td>
                <td>${t.error ? this.escapeHtml(t.error) : t.comparison ? `Score: ${t.comparison.score}, Diffs: ${t.comparison.diff.length}` : "—"}</td>
              </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>`,
      )
      .join("");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Golden State Test Report — ${report.runId}</title>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;padding:2rem}
    h1{font-size:1.8rem;margin-bottom:0.5rem}
    .meta{color:#94a3b8;margin-bottom:2rem}
    .summary{display:flex;gap:1rem;margin-bottom:2rem;flex-wrap:wrap}
    .card{background:#1e293b;border-radius:8px;padding:1rem 1.5rem;min-width:120px}
    .card .num{font-size:2rem;font-weight:700}
    .card.pass .num{color:#22c55e} .card.soft .num{color:#eab308} .card.hard .num{color:#ef4444}
    .suite{background:#1e293b;border-radius:8px;padding:1.5rem;margin-bottom:1.5rem}
    .suite h2{font-size:1.2rem;margin-bottom:1rem;display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap}
    .badge{font-size:0.75rem;padding:2px 8px;border-radius:4px;font-weight:600}
    .badge.pass{background:#166534;color:#bbf7d0} .badge.soft{background:#854d0e;color:#fef08a} .badge.hard{background:#991b1b;color:#fecaca}
    table{width:100%;border-collapse:collapse;margin-top:0.5rem}
    th,td{text-align:left;padding:0.5rem 0.75rem;border-bottom:1px solid #334155}
    th{color:#94a3b8;font-size:0.8rem;text-transform:uppercase;letter-spacing:0.05em}
    tr:hover{background:#334155}
  </style>
</head>
<body>
  <h1>Golden State Test Report</h1>
  <p class="meta">Run: ${this.escapeHtml(report.runId)} &middot; ${report.timestamp} &middot; Baseline: ${this.escapeHtml(report.comparedAgainstBaseline)} &middot; Duration: ${report.totalDurationMs}ms</p>
  <div class="summary">
    <div class="card"><div class="num">${summary.total}</div><div>Total</div></div>
    <div class="card pass"><div class="num">${summary.passed}</div><div>Passed</div></div>
    <div class="card soft"><div class="num">${summary.softFailed}</div><div>Soft Fail</div></div>
    <div class="card hard"><div class="num">${summary.hardFailed}</div><div>Hard Fail</div></div>
  </div>
  ${suiteRows}
</body>
</html>`;
  }

  // ── JUnit XML Rendering ────────────────────────────────────────────────

  private renderJUnit(report: FullReport): string {
    const testSuites = report.suites
      .map((suite) => {
        const testCases = suite.tests
          .map((t) => {
            let inner = "";
            if (t.status === "HARD_FAIL") {
              inner = `<failure message="${this.escapeXml(t.error ?? t.comparison?.summary ?? "Hard failure")}" type="HARD_FAIL"/>`;
            } else if (t.status === "SOFT_FAIL") {
              inner = `<system-out>${this.escapeXml(t.comparison?.summary ?? "Soft failure")}</system-out>`;
            }
            return `    <testcase name="${this.escapeXml(t.testName)}" classname="${this.escapeXml(t.suiteName)}" time="${(t.durationMs / 1000).toFixed(3)}">${inner ? `\n      ${inner}\n    ` : ""}</testcase>`;
          })
          .join("\n");

        return `  <testsuite name="${this.escapeXml(suite.suiteName)}" tests="${suite.tests.length}" failures="${suite.hardFailed}" time="${(suite.totalDurationMs / 1000).toFixed(3)}">
${testCases}
  </testsuite>`;
      })
      .join("\n");

    return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="Golden State Tests" tests="${report.summary.total}" failures="${report.summary.hardFailed}" time="${(report.totalDurationMs / 1000).toFixed(3)}">
${testSuites}
</testsuites>`;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  private escapeXml(text: string): string {
    return this.escapeHtml(text).replace(/'/g, "&apos;");
  }
}
