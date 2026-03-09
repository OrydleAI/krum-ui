import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";

// ── Types ──────────────────────────────────────────────────────────────────

export type ComparisonStatus = "PASS" | "SOFT_FAIL" | "HARD_FAIL";

export interface BaselineMetadata {
  id: string;
  createdAt: string;
  updatedAt: string;
  hash: string;
  version: number;
  tags: string[];
  description: string;
}

export interface BaselineRecord<T = unknown> {
  metadata: BaselineMetadata;
  data: T;
}

export interface ComparisonResult {
  status: ComparisonStatus;
  score: number;
  diff: DiffEntry[];
  baselineHash: string;
  currentHash: string;
  summary: string;
}

export interface DiffEntry {
  path: string;
  type: "added" | "removed" | "changed" | "type_mismatch";
  expected: unknown;
  actual: unknown;
  severity: ComparisonStatus;
}

export interface SchemaField {
  type: string;
  required: boolean;
  nullable: boolean;
  children?: Record<string, SchemaField>;
  items?: SchemaField;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function computeHash(data: unknown): string {
  const serialized = JSON.stringify(data, null, 0);
  return crypto.createHash("sha256").update(serialized).digest("hex").slice(0, 16);
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj).sort();
  const bKeys = Object.keys(bObj).sort();

  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key, i) => bKeys[i] === key && deepEqual(aObj[key], bObj[key]));
}

function collectDiffs(
  expected: unknown,
  actual: unknown,
  currentPath: string,
  diffs: DiffEntry[],
  tolerance: ToleranceConfig,
): void {
  if (expected === actual) return;

  if (expected === null || expected === undefined) {
    if (actual !== null && actual !== undefined) {
      diffs.push({
        path: currentPath,
        type: "added",
        expected,
        actual,
        severity: "SOFT_FAIL",
      });
    }
    return;
  }

  if (actual === null || actual === undefined) {
    diffs.push({
      path: currentPath,
      type: "removed",
      expected,
      actual,
      severity: "HARD_FAIL",
    });
    return;
  }

  if (typeof expected !== typeof actual) {
    diffs.push({
      path: currentPath,
      type: "type_mismatch",
      expected,
      actual,
      severity: "HARD_FAIL",
    });
    return;
  }

  if (typeof expected === "number" && typeof actual === "number") {
    const pctDiff = expected === 0 ? (actual === 0 ? 0 : 100) : Math.abs((actual - expected) / expected) * 100;
    if (pctDiff > tolerance.numeric) {
      diffs.push({
        path: currentPath,
        type: "changed",
        expected,
        actual,
        severity: pctDiff > tolerance.numeric * 2 ? "HARD_FAIL" : "SOFT_FAIL",
      });
    }
    return;
  }

  if (typeof expected === "string" && typeof actual === "string") {
    if (expected !== actual) {
      const isTimingField = currentPath.includes("duration") || currentPath.includes("time") || currentPath.includes("latency");
      diffs.push({
        path: currentPath,
        type: "changed",
        expected,
        actual,
        severity: isTimingField ? "SOFT_FAIL" : tolerance.text === "exact" ? "HARD_FAIL" : "SOFT_FAIL",
      });
    }
    return;
  }

  if (Array.isArray(expected) && Array.isArray(actual)) {
    const maxLen = Math.max(expected.length, actual.length);
    for (let i = 0; i < maxLen; i++) {
      if (i >= expected.length) {
        diffs.push({
          path: `${currentPath}[${i}]`,
          type: "added",
          expected: undefined,
          actual: actual[i],
          severity: "SOFT_FAIL",
        });
      } else if (i >= actual.length) {
        diffs.push({
          path: `${currentPath}[${i}]`,
          type: "removed",
          expected: expected[i],
          actual: undefined,
          severity: "HARD_FAIL",
        });
      } else {
        collectDiffs(expected[i], actual[i], `${currentPath}[${i}]`, diffs, tolerance);
      }
    }
    return;
  }

  if (typeof expected === "object" && typeof actual === "object") {
    const expObj = expected as Record<string, unknown>;
    const actObj = actual as Record<string, unknown>;
    const allKeys = new Set([...Object.keys(expObj), ...Object.keys(actObj)]);

    for (const key of allKeys) {
      const childPath = currentPath ? `${currentPath}.${key}` : key;
      if (!(key in expObj)) {
        diffs.push({
          path: childPath,
          type: "added",
          expected: undefined,
          actual: actObj[key],
          severity: "SOFT_FAIL",
        });
      } else if (!(key in actObj)) {
        diffs.push({
          path: childPath,
          type: "removed",
          expected: expObj[key],
          actual: undefined,
          severity: "HARD_FAIL",
        });
      } else {
        collectDiffs(expObj[key], actObj[key], childPath, diffs, tolerance);
      }
    }
  }
}

interface ToleranceConfig {
  numeric: number;
  timing: number;
  text: "exact" | "fuzzy";
  code: "exact" | "fuzzy";
}

const DEFAULT_TOLERANCE: ToleranceConfig = {
  numeric: 5,
  timing: 20,
  text: "exact",
  code: "exact",
};

// ── GoldenStateManager ─────────────────────────────────────────────────────

export class GoldenStateManager {
  private baselinesDir: string;
  private tolerance: ToleranceConfig;

  constructor(
    baselinesDir: string = path.resolve(__dirname, "../baselines"),
    tolerance: Partial<ToleranceConfig> = {},
  ) {
    this.baselinesDir = baselinesDir;
    this.tolerance = { ...DEFAULT_TOLERANCE, ...tolerance };
    ensureDir(this.baselinesDir);
  }

  saveBaseline<T>(
    id: string,
    data: T,
    metadata: Partial<Pick<BaselineMetadata, "tags" | "description">> = {},
  ): BaselineRecord<T> {
    const filePath = this.resolveBaselinePath(id);
    ensureDir(path.dirname(filePath));

    const existing = this.loadBaselineRaw(id);
    const now = new Date().toISOString();

    const record: BaselineRecord<T> = {
      metadata: {
        id,
        createdAt: existing?.metadata.createdAt ?? now,
        updatedAt: now,
        hash: computeHash(data),
        version: (existing?.metadata.version ?? 0) + 1,
        tags: metadata.tags ?? existing?.metadata.tags ?? [],
        description: metadata.description ?? existing?.metadata.description ?? "",
      },
      data,
    };

    fs.writeFileSync(filePath, JSON.stringify(record, null, 2), "utf-8");
    return record;
  }

  loadBaseline<T = unknown>(id: string): BaselineRecord<T> | null {
    return this.loadBaselineRaw(id) as BaselineRecord<T> | null;
  }

  compare<T = unknown>(id: string, currentOutput: T): ComparisonResult {
    const baseline = this.loadBaseline(id);

    if (!baseline) {
      this.saveBaseline(id, currentOutput, { description: "Auto-created on first comparison" });
      return {
        status: "PASS",
        score: 1.0,
        diff: [],
        baselineHash: computeHash(currentOutput),
        currentHash: computeHash(currentOutput),
        summary: `New baseline created for "${id}"`,
      };
    }

    const currentHash = computeHash(currentOutput);
    if (baseline.metadata.hash === currentHash) {
      return {
        status: "PASS",
        score: 1.0,
        diff: [],
        baselineHash: baseline.metadata.hash,
        currentHash,
        summary: "Exact match with baseline",
      };
    }

    const diffs: DiffEntry[] = [];
    collectDiffs(baseline.data, currentOutput, "", diffs, this.tolerance);

    const hardFails = diffs.filter((d) => d.severity === "HARD_FAIL").length;
    const softFails = diffs.filter((d) => d.severity === "SOFT_FAIL").length;

    let status: ComparisonStatus;
    if (hardFails > 0) {
      status = "HARD_FAIL";
    } else if (softFails > 0) {
      status = "SOFT_FAIL";
    } else {
      status = "PASS";
    }

    const totalFields = this.countFields(baseline.data);
    const score = totalFields > 0 ? Math.max(0, 1 - diffs.length / totalFields) : diffs.length === 0 ? 1 : 0;

    return {
      status,
      score: Math.round(score * 1000) / 1000,
      diff: diffs,
      baselineHash: baseline.metadata.hash,
      currentHash,
      summary: `${hardFails} hard failures, ${softFails} soft failures across ${diffs.length} differences`,
    };
  }

  updateBaseline<T>(id: string, newData: T): BaselineRecord<T> {
    const existing = this.loadBaseline(id);
    const record = this.saveBaseline(id, newData, {
      tags: existing?.metadata.tags,
      description: existing?.metadata.description,
    });
    return record;
  }

  listAllBaselines(): BaselineMetadata[] {
    const results: BaselineMetadata[] = [];
    this.walkDir(this.baselinesDir, results);
    return results;
  }

  validateSchema(data: unknown, schema: Record<string, SchemaField>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    this.validateObject(data as Record<string, unknown>, schema, "", errors);
    return { valid: errors.length === 0, errors };
  }

  deleteBaseline(id: string): boolean {
    const filePath = this.resolveBaselinePath(id);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  }

  // ── Private ────────────────────────────────────────────────────────────

  private resolveBaselinePath(id: string): string {
    const safeName = id.replace(/[^a-zA-Z0-9_\-./]/g, "_");
    return path.join(this.baselinesDir, `${safeName}.golden.json`);
  }

  private loadBaselineRaw(id: string): BaselineRecord | null {
    const filePath = this.resolveBaselinePath(id);
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as BaselineRecord;
  }

  private walkDir(dir: string, results: BaselineMetadata[]): void {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        this.walkDir(fullPath, results);
      } else if (entry.name.endsWith(".golden.json")) {
        const raw = fs.readFileSync(fullPath, "utf-8");
        const record = JSON.parse(raw) as BaselineRecord;
        results.push(record.metadata);
      }
    }
  }

  private countFields(obj: unknown, depth = 0): number {
    if (depth > 20) return 1;
    if (obj === null || obj === undefined) return 1;
    if (typeof obj !== "object") return 1;
    if (Array.isArray(obj)) {
      return obj.reduce((sum: number, item) => sum + this.countFields(item, depth + 1), 0);
    }
    const entries = Object.values(obj as Record<string, unknown>);
    return entries.reduce((sum: number, val) => sum + this.countFields(val, depth + 1), 0);
  }

  private validateObject(
    data: Record<string, unknown>,
    schema: Record<string, SchemaField>,
    pathPrefix: string,
    errors: string[],
  ): void {
    for (const [key, field] of Object.entries(schema)) {
      const fullPath = pathPrefix ? `${pathPrefix}.${key}` : key;
      const value = data?.[key];

      if (value === undefined || value === null) {
        if (field.required && !field.nullable) {
          errors.push(`Missing required field: ${fullPath}`);
        }
        continue;
      }

      const actualType = Array.isArray(value) ? "array" : typeof value;
      if (field.type === "array" && actualType !== "array") {
        errors.push(`Type mismatch at ${fullPath}: expected array, got ${actualType}`);
      } else if (field.type !== "array" && field.type !== "object" && actualType !== field.type) {
        errors.push(`Type mismatch at ${fullPath}: expected ${field.type}, got ${actualType}`);
      }

      if (field.children && typeof value === "object" && !Array.isArray(value)) {
        this.validateObject(value as Record<string, unknown>, field.children, fullPath, errors);
      }

      if (field.items && Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          if (field.items.children && typeof value[i] === "object") {
            this.validateObject(value[i] as Record<string, unknown>, field.items.children, `${fullPath}[${i}]`, errors);
          }
        }
      }
    }
  }
}
