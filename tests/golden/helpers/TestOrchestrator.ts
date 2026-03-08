import type { ComparisonStatus } from "./GoldenStateManager";
import { GoldenStateManager } from "./GoldenStateManager";
import { ReportGenerator, type SuiteResult, type TestResult } from "./ReportGenerator";

// ── Types ──────────────────────────────────────────────────────────────────

export interface OrchestratorConfig {
  baselinesDir: string;
  reportsDir: string;
  updateBaselines: boolean;
  stopOnHardFail: boolean;
  parallelSuites: boolean;
  tags: string[];
}

export interface SuiteDefinition {
  name: string;
  tags: string[];
  setup?: () => Promise<void>;
  teardown?: () => Promise<void>;
  tests: TestDefinition[];
}

export interface TestDefinition {
  id: string;
  name: string;
  tags: string[];
  run: (ctx: TestContext) => Promise<void>;
  timeout?: number;
}

export interface TestContext {
  golden: GoldenStateManager;
  addResult: (result: Omit<TestResult, "timestamp">) => void;
  fail: (message: string) => void;
  softFail: (message: string) => void;
}

// ── TestOrchestrator ───────────────────────────────────────────────────────

export class TestOrchestrator {
  private config: OrchestratorConfig;
  private suites: SuiteDefinition[] = [];
  private results: SuiteResult[] = [];
  private golden: GoldenStateManager;
  private reporter: ReportGenerator;

  constructor(config: Partial<OrchestratorConfig> = {}) {
    this.config = {
      baselinesDir: config.baselinesDir ?? "./tests/golden/baselines",
      reportsDir: config.reportsDir ?? "./tests/golden/reports",
      updateBaselines: config.updateBaselines ?? false,
      stopOnHardFail: config.stopOnHardFail ?? false,
      parallelSuites: config.parallelSuites ?? false,
      tags: config.tags ?? [],
    };
    this.golden = new GoldenStateManager(this.config.baselinesDir);
    this.reporter = new ReportGenerator(this.config.reportsDir);
  }

  registerSuite(suite: SuiteDefinition): void {
    this.suites.push(suite);
  }

  async run(): Promise<SuiteResult[]> {
    this.results = [];
    const filteredSuites = this.config.tags.length > 0
      ? this.suites.filter((s) => s.tags.some((t) => this.config.tags.includes(t)))
      : this.suites;

    for (const suite of filteredSuites) {
      const suiteResult = await this.runSuite(suite);
      this.results.push(suiteResult);

      if (this.config.stopOnHardFail && suiteResult.hardFailed > 0) {
        break;
      }
    }

    const fullReport = this.reporter.generateFullReport(this.results);
    this.reporter.saveHtmlReport(fullReport);
    this.reporter.saveJsonReport(fullReport);
    this.reporter.saveJUnitXml(fullReport);

    return this.results;
  }

  getResults(): SuiteResult[] {
    return [...this.results];
  }

  getSummary(): { total: number; passed: number; softFailed: number; hardFailed: number } {
    const allTests = this.results.flatMap((s) => s.tests);
    return {
      total: allTests.length,
      passed: allTests.filter((t) => t.status === "PASS").length,
      softFailed: allTests.filter((t) => t.status === "SOFT_FAIL").length,
      hardFailed: allTests.filter((t) => t.status === "HARD_FAIL").length,
    };
  }

  // ── Private ────────────────────────────────────────────────────────────

  private async runSuite(suite: SuiteDefinition): Promise<SuiteResult> {
    const testResults: TestResult[] = [];

    if (suite.setup) {
      await suite.setup();
    }

    const filteredTests = this.config.tags.length > 0
      ? suite.tests.filter((t) => t.tags.some((tag) => this.config.tags.includes(tag)))
      : suite.tests;

    for (const test of filteredTests) {
      const result = await this.runTest(suite.name, test);
      testResults.push(result);

      if (this.config.stopOnHardFail && result.status === "HARD_FAIL") {
        break;
      }
    }

    if (suite.teardown) {
      await suite.teardown();
    }

    return this.reporter.createSuiteResult(suite.name, testResults);
  }

  private async runTest(suiteName: string, test: TestDefinition): Promise<TestResult> {
    const startTime = Date.now();
    let status: ComparisonStatus = "PASS";
    let error: string | undefined;
    const collectedResults: Array<Omit<TestResult, "timestamp">> = [];

    const ctx: TestContext = {
      golden: this.golden,
      addResult: (result) => {
        collectedResults.push(result);
      },
      fail: (message: string) => {
        status = "HARD_FAIL";
        error = message;
      },
      softFail: (message: string) => {
        if (status !== "HARD_FAIL") {
          status = "SOFT_FAIL";
        }
        error = (error ? error + "; " : "") + message;
      },
    };

    try {
      const timeout = test.timeout ?? 30_000;
      await Promise.race([
        test.run(ctx),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Test "${test.name}" timed out after ${timeout}ms`)), timeout),
        ),
      ]);
    } catch (err) {
      status = "HARD_FAIL";
      error = err instanceof Error ? err.message : String(err);
    }

    const durationMs = Date.now() - startTime;

    if (collectedResults.length > 0) {
      const worstStatus = collectedResults.reduce<ComparisonStatus>((worst, r) => {
        if (r.status === "HARD_FAIL" || worst === "HARD_FAIL") return "HARD_FAIL";
        if (r.status === "SOFT_FAIL" || worst === "SOFT_FAIL") return "SOFT_FAIL";
        return "PASS";
      }, status);

      return this.reporter.createTestResult({
        testId: test.id,
        suiteName,
        testName: test.name,
        status: worstStatus,
        durationMs,
        comparison: collectedResults[0]?.comparison,
        diff: collectedResults[0]?.diff,
        error,
      });
    }

    return this.reporter.createTestResult({
      testId: test.id,
      suiteName,
      testName: test.name,
      status,
      durationMs,
      error,
    });
  }
}
