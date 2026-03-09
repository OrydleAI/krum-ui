// ── Types ──────────────────────────────────────────────────────────────────

export interface DiffResult {
  type: "json" | "text" | "code" | "pixel" | "semantic";
  totalChanges: number;
  additions: number;
  deletions: number;
  modifications: number;
  entries: DiffDetail[];
  percentChanged: number;
}

export interface DiffDetail {
  path: string;
  operation: "add" | "remove" | "modify" | "move";
  oldValue: unknown;
  newValue: unknown;
  line?: number;
}

export interface ToleranceConfig {
  numeric: number;
  timing: number;
  text: "exact" | "fuzzy";
  code: "exact" | "fuzzy";
  pixelThreshold: number;
  semanticThreshold: number;
}

const DEFAULT_TOLERANCE: ToleranceConfig = {
  numeric: 5,
  timing: 20,
  text: "exact",
  code: "exact",
  pixelThreshold: 2,
  semanticThreshold: 0.85,
};

// ── DiffEngine ─────────────────────────────────────────────────────────────

export class DiffEngine {
  private tolerance: ToleranceConfig;

  constructor(tolerance: Partial<ToleranceConfig> = {}) {
    this.tolerance = { ...DEFAULT_TOLERANCE, ...tolerance };
  }

  diffJson(expected: unknown, actual: unknown): DiffResult {
    const entries: DiffDetail[] = [];
    this.collectJsonDiffs(expected, actual, "$", entries);

    const additions = entries.filter((e) => e.operation === "add").length;
    const deletions = entries.filter((e) => e.operation === "remove").length;
    const modifications = entries.filter((e) => e.operation === "modify").length;
    const totalFields = this.countTotalFields(expected) + this.countTotalFields(actual);
    const percentChanged = totalFields > 0 ? (entries.length / totalFields) * 100 : 0;

    return {
      type: "json",
      totalChanges: entries.length,
      additions,
      deletions,
      modifications,
      entries,
      percentChanged: Math.round(percentChanged * 100) / 100,
    };
  }

  diffText(expected: string, actual: string): DiffResult {
    const expectedLines = expected.split("\n");
    const actualLines = actual.split("\n");
    const entries: DiffDetail[] = [];

    const lcs = this.longestCommonSubsequence(expectedLines, actualLines);
    let ei = 0;
    let ai = 0;
    let li = 0;

    while (ei < expectedLines.length || ai < actualLines.length) {
      if (li < lcs.length && ei < expectedLines.length && ai < actualLines.length && expectedLines[ei] === lcs[li] && actualLines[ai] === lcs[li]) {
        ei++;
        ai++;
        li++;
      } else if (ai < actualLines.length && (li >= lcs.length || actualLines[ai] !== lcs[li])) {
        entries.push({
          path: `line`,
          operation: "add",
          oldValue: null,
          newValue: actualLines[ai],
          line: ai + 1,
        });
        ai++;
      } else if (ei < expectedLines.length && (li >= lcs.length || expectedLines[ei] !== lcs[li])) {
        entries.push({
          path: `line`,
          operation: "remove",
          oldValue: expectedLines[ei],
          newValue: null,
          line: ei + 1,
        });
        ei++;
      }
    }

    const totalLines = Math.max(expectedLines.length, actualLines.length);
    const percentChanged = totalLines > 0 ? (entries.length / totalLines) * 100 : 0;

    return {
      type: this.tolerance.code === "exact" ? "code" : "text",
      totalChanges: entries.length,
      additions: entries.filter((e) => e.operation === "add").length,
      deletions: entries.filter((e) => e.operation === "remove").length,
      modifications: 0,
      entries,
      percentChanged: Math.round(percentChanged * 100) / 100,
    };
  }

  diffCode(expected: string, actual: string): DiffResult {
    const normalizeCode = (s: string) =>
      s
        .split("\n")
        .map((l) => l.trimEnd())
        .join("\n");
    return { ...this.diffText(normalizeCode(expected), normalizeCode(actual)), type: "code" };
  }

  diffPixelPercentage(
    expectedPixels: Uint8Array,
    actualPixels: Uint8Array,
    width: number,
    height: number,
  ): DiffResult {
    let differentPixels = 0;
    const totalPixels = width * height;

    for (let i = 0; i < totalPixels * 4; i += 4) {
      const rDiff = Math.abs((expectedPixels[i] ?? 0) - (actualPixels[i] ?? 0));
      const gDiff = Math.abs((expectedPixels[i + 1] ?? 0) - (actualPixels[i + 1] ?? 0));
      const bDiff = Math.abs((expectedPixels[i + 2] ?? 0) - (actualPixels[i + 2] ?? 0));
      if (rDiff > 10 || gDiff > 10 || bDiff > 10) {
        differentPixels++;
      }
    }

    const percentChanged = (differentPixels / totalPixels) * 100;

    return {
      type: "pixel",
      totalChanges: differentPixels,
      additions: 0,
      deletions: 0,
      modifications: differentPixels,
      entries: [
        {
          path: "image",
          operation: "modify",
          oldValue: `${totalPixels} pixels`,
          newValue: `${differentPixels} pixels different`,
        },
      ],
      percentChanged: Math.round(percentChanged * 100) / 100,
    };
  }

  diffSemantic(expected: string, actual: string): DiffResult {
    const expectedTokens = this.tokenize(expected);
    const actualTokens = this.tokenize(actual);

    const intersection = expectedTokens.filter((t) => actualTokens.includes(t));
    const union = new Set([...expectedTokens, ...actualTokens]);
    const similarity = union.size > 0 ? intersection.length / union.size : 1;

    const isSameIntent = similarity >= this.tolerance.semanticThreshold;
    const entries: DiffDetail[] = [];

    if (!isSameIntent) {
      const missingTokens = expectedTokens.filter((t) => !actualTokens.includes(t));
      const extraTokens = actualTokens.filter((t) => !expectedTokens.includes(t));

      for (const token of missingTokens) {
        entries.push({ path: "semantic", operation: "remove", oldValue: token, newValue: null });
      }
      for (const token of extraTokens) {
        entries.push({ path: "semantic", operation: "add", oldValue: null, newValue: token });
      }
    }

    return {
      type: "semantic",
      totalChanges: entries.length,
      additions: entries.filter((e) => e.operation === "add").length,
      deletions: entries.filter((e) => e.operation === "remove").length,
      modifications: 0,
      entries,
      percentChanged: Math.round((1 - similarity) * 100 * 100) / 100,
    };
  }

  getToleranceConfig(): ToleranceConfig {
    return { ...this.tolerance };
  }

  // ── Private ────────────────────────────────────────────────────────────

  private collectJsonDiffs(
    expected: unknown,
    actual: unknown,
    currentPath: string,
    entries: DiffDetail[],
  ): void {
    if (expected === actual) return;

    if (expected === null || expected === undefined) {
      if (actual !== null && actual !== undefined) {
        entries.push({ path: currentPath, operation: "add", oldValue: expected, newValue: actual });
      }
      return;
    }

    if (actual === null || actual === undefined) {
      entries.push({ path: currentPath, operation: "remove", oldValue: expected, newValue: actual });
      return;
    }

    if (typeof expected !== typeof actual) {
      entries.push({ path: currentPath, operation: "modify", oldValue: expected, newValue: actual });
      return;
    }

    if (typeof expected === "number" && typeof actual === "number") {
      const pctDiff = expected === 0 ? (actual === 0 ? 0 : 100) : Math.abs((actual - expected) / expected) * 100;
      if (pctDiff > this.tolerance.numeric) {
        entries.push({ path: currentPath, operation: "modify", oldValue: expected, newValue: actual });
      }
      return;
    }

    if (typeof expected === "string" && typeof actual === "string") {
      if (expected !== actual) {
        entries.push({ path: currentPath, operation: "modify", oldValue: expected, newValue: actual });
      }
      return;
    }

    if (Array.isArray(expected) && Array.isArray(actual)) {
      const maxLen = Math.max(expected.length, actual.length);
      for (let i = 0; i < maxLen; i++) {
        if (i >= expected.length) {
          entries.push({ path: `${currentPath}[${i}]`, operation: "add", oldValue: undefined, newValue: actual[i] });
        } else if (i >= actual.length) {
          entries.push({ path: `${currentPath}[${i}]`, operation: "remove", oldValue: expected[i], newValue: undefined });
        } else {
          this.collectJsonDiffs(expected[i], actual[i], `${currentPath}[${i}]`, entries);
        }
      }
      return;
    }

    if (typeof expected === "object" && typeof actual === "object") {
      const expObj = expected as Record<string, unknown>;
      const actObj = actual as Record<string, unknown>;
      const allKeys = new Set([...Object.keys(expObj), ...Object.keys(actObj)]);

      for (const key of allKeys) {
        const childPath = `${currentPath}.${key}`;
        if (!(key in expObj)) {
          entries.push({ path: childPath, operation: "add", oldValue: undefined, newValue: actObj[key] });
        } else if (!(key in actObj)) {
          entries.push({ path: childPath, operation: "remove", oldValue: expObj[key], newValue: undefined });
        } else {
          this.collectJsonDiffs(expObj[key], actObj[key], childPath, entries);
        }
      }
    }
  }

  private countTotalFields(obj: unknown, depth = 0): number {
    if (depth > 20 || obj === null || obj === undefined) return 1;
    if (typeof obj !== "object") return 1;
    if (Array.isArray(obj)) {
      return obj.reduce((sum: number, item) => sum + this.countTotalFields(item, depth + 1), 0);
    }
    return Object.values(obj as Record<string, unknown>).reduce(
      (sum: number, val) => sum + this.countTotalFields(val, depth + 1),
      0,
    );
  }

  private longestCommonSubsequence(a: string[], b: string[]): string[] {
    const m = a.length;
    const n = b.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }

    const result: string[] = [];
    let i = m;
    let j = n;
    while (i > 0 && j > 0) {
      if (a[i - 1] === b[j - 1]) {
        result.unshift(a[i - 1]);
        i--;
        j--;
      } else if (dp[i - 1][j] > dp[i][j - 1]) {
        i--;
      } else {
        j--;
      }
    }
    return result;
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2);
  }
}
