/**
 * MockFactory — Creates deterministic mocks for all external dependencies.
 *
 * Every mock is seeded to produce identical outputs across runs.
 * Covers: LLM API, database, file system, network, and clock.
 */

import * as crypto from "node:crypto";

// ── Types ──────────────────────────────────────────────────────────────────

export interface LLMResponse {
  id: string;
  content: string;
  role: "assistant";
  toolCalls: MockToolCall[];
  tokenUsage: { prompt: number; completion: number; total: number };
  finishReason: "stop" | "tool_calls";
}

export interface MockToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface MockDBRow {
  [key: string]: unknown;
}

export interface MockFile {
  path: string;
  content: string;
  isDirectory: boolean;
  size: number;
  modTime: string;
}

export interface MockHTTPResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: unknown;
}

// ── Seeded RNG ─────────────────────────────────────────────────────────────

class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed;
  }

  next(): number {
    this.state = (this.state * 1103515245 + 12345) & 0x7fffffff;
    return this.state / 0x7fffffff;
  }

  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  pick<T>(arr: T[]): T {
    return arr[this.nextInt(0, arr.length - 1)];
  }

  shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}

// ── LLM Mock ───────────────────────────────────────────────────────────────

export class MockLLM {
  private rng: SeededRNG;
  private responseMap: Map<string, LLMResponse>;
  private callLog: Array<{ input: string; inputHash: string; response: LLMResponse; timestamp: number }>;

  constructor(seed: number = 42) {
    this.rng = new SeededRNG(seed);
    this.responseMap = new Map();
    this.callLog = [];
  }

  registerResponse(inputPattern: string, response: Partial<LLMResponse>): void {
    const hash = this.hashInput(inputPattern);
    this.responseMap.set(hash, {
      id: `mock-${hash.slice(0, 8)}`,
      content: response.content ?? "Mock assistant response",
      role: "assistant",
      toolCalls: response.toolCalls ?? [],
      tokenUsage: response.tokenUsage ?? { prompt: 100, completion: 50, total: 150 },
      finishReason: response.finishReason ?? "stop",
    });
  }

  call(input: string): LLMResponse | null {
    const hash = this.hashInput(input);
    const registered = this.responseMap.get(hash);

    if (!registered) return null;

    this.callLog.push({ input, inputHash: hash, response: registered, timestamp: Date.now() });
    return registered;
  }

  async complete(input: string): Promise<LLMResponse> {
    const hash = this.hashInput(input);
    const registered = this.responseMap.get(hash);

    const response: LLMResponse = registered ?? {
      id: `mock-${hash.slice(0, 8)}`,
      content: this.generateDeterministicContent(hash),
      role: "assistant",
      toolCalls: [],
      tokenUsage: {
        prompt: input.length,
        completion: this.rng.nextInt(20, 200),
        total: input.length + this.rng.nextInt(20, 200),
      },
      finishReason: "stop",
    };

    this.callLog.push({ input, inputHash: hash, response, timestamp: Date.now() });
    return response;
  }

  getCallLog() {
    return [...this.callLog];
  }

  reset(): void {
    this.callLog = [];
  }

  private hashInput(input: string): string {
    return crypto.createHash("sha256").update(input).digest("hex").slice(0, 16);
  }

  private generateDeterministicContent(hash: string): string {
    const seed = parseInt(hash.slice(0, 8), 16);
    const deterministic = new SeededRNG(seed);
    const sentences = [
      "I'll analyze the requirements and create a plan.",
      "Based on the architecture, I recommend the following approach.",
      "The implementation follows the established patterns.",
      "I've reviewed the code and identified the issue.",
      "The feature has been implemented according to the specification.",
      "Testing confirms the changes work as expected.",
      "The design adheres to the SOLID principles.",
      "I've completed the task successfully.",
    ];
    const count = deterministic.nextInt(1, 3);
    return Array.from({ length: count }, () => deterministic.pick(sentences)).join(" ");
  }
}

// ── Database Mock ──────────────────────────────────────────────────────────

export class MockDatabase {
  private tables: Map<string, MockDBRow[]>;
  private autoIncrements: Map<string, number>;
  private queryLog: Array<{ operation: string; table: string; params: unknown; timestamp: number }>;

  constructor() {
    this.tables = new Map();
    this.autoIncrements = new Map();
    this.queryLog = [];
  }

  createTable(name: string, initialRows: MockDBRow[] = []): void {
    this.tables.set(name, [...initialRows]);
    const maxId = initialRows.reduce((max, row) => {
      const id = typeof row.id === "number" ? row.id : 0;
      return Math.max(max, id);
    }, 0);
    this.autoIncrements.set(name, maxId + 1);
  }

  insert(table: string, row: Omit<MockDBRow, "id">): MockDBRow {
    const rows = this.getTable(table);
    const nextId = this.autoIncrements.get(table) ?? 1;
    const newRow = { id: nextId, ...row };
    rows.push(newRow);
    this.autoIncrements.set(table, nextId + 1);
    this.logQuery("INSERT", table, row);
    return { ...newRow };
  }

  findById(table: string, id: number | string): MockDBRow | null {
    const rows = this.getTable(table);
    this.logQuery("SELECT", table, { id });
    return rows.find((r) => r.id === id) ?? null;
  }

  findMany(table: string, where: Partial<MockDBRow> = {}): MockDBRow[] {
    const rows = this.getTable(table);
    this.logQuery("SELECT", table, where);
    return rows.filter((row) => {
      return Object.entries(where).every(([key, value]) => row[key] === value);
    });
  }

  update(table: string, id: number | string, data: Partial<MockDBRow>): MockDBRow | null {
    const rows = this.getTable(table);
    const index = rows.findIndex((r) => r.id === id);
    if (index === -1) return null;
    rows[index] = { ...rows[index], ...data };
    this.logQuery("UPDATE", table, { id, data });
    return { ...rows[index] };
  }

  delete(table: string, id: number | string): boolean {
    const rows = this.getTable(table);
    const index = rows.findIndex((r) => r.id === id);
    if (index === -1) return false;
    rows.splice(index, 1);
    this.logQuery("DELETE", table, { id });
    return true;
  }

  count(table: string, where: Partial<MockDBRow> = {}): number {
    return this.findMany(table, where).length;
  }

  query(table: string, predicateOrWhere: ((row: MockDBRow) => boolean) | Record<string, unknown>): MockDBRow[] {
    const rows = this.getTable(table);
    this.logQuery("SELECT", table, { predicate: "custom" });
    if (typeof predicateOrWhere === "function") {
      return rows.filter(predicateOrWhere);
    }
    // Object-style where clause: match all key-value pairs
    return rows.filter((row) =>
      Object.entries(predicateOrWhere).every(([k, v]) => row[k] === v)
    );
  }

  getQueryLog() {
    return [...this.queryLog];
  }

  snapshot(): Map<string, MockDBRow[]> {
    const snap = new Map<string, MockDBRow[]>();
    for (const [table, rows] of this.tables) {
      snap.set(table, rows.map((r) => ({ ...r })));
    }
    return snap;
  }

  restore(snapshot: Map<string, MockDBRow[]>): void {
    this.tables.clear();
    for (const [table, rows] of snapshot) {
      this.tables.set(table, rows.map((r) => ({ ...r })));
    }
  }

  reset(): void {
    this.tables.clear();
    this.autoIncrements.clear();
    this.queryLog = [];
  }

  private getTable(name: string): MockDBRow[] {
    let rows = this.tables.get(name);
    if (!rows) {
      rows = [];
      this.tables.set(name, rows);
    }
    return rows;
  }

  private logQuery(operation: string, table: string, params: unknown): void {
    this.queryLog.push({ operation, table, params, timestamp: Date.now() });
  }
}

// ── File System Mock ───────────────────────────────────────────────────────

export class MockFileSystem {
  private files: Map<string, MockFile>;
  private operationLog: Array<{ operation: string; path: string; timestamp: number }>;

  constructor() {
    this.files = new Map();
    this.operationLog = [];
  }

  addFile(filePath: string, content: string): void {
    this.files.set(filePath, {
      path: filePath,
      content,
      isDirectory: false,
      size: Buffer.byteLength(content, "utf-8"),
      modTime: new Date().toISOString(),
    });
    this.logOp("write", filePath);
  }

  addDirectory(dirPath: string): void {
    this.files.set(dirPath, {
      path: dirPath,
      content: "",
      isDirectory: true,
      size: 0,
      modTime: new Date().toISOString(),
    });
    this.logOp("mkdir", dirPath);
  }

  readFile(filePath: string): string | null {
    const file = this.files.get(filePath);
    this.logOp("read", filePath);
    if (!file || file.isDirectory) return null;
    return file.content;
  }

  writeFile(filePath: string, content: string): void {
    this.addFile(filePath, content);
  }

  deleteFile(filePath: string): boolean {
    this.logOp("delete", filePath);
    return this.files.delete(filePath);
  }

  exists(filePath: string): boolean {
    return this.files.has(filePath);
  }

  listDirectory(dirPath: string): MockFile[] {
    this.logOp("ls", dirPath);
    const prefix = dirPath.endsWith("/") ? dirPath : dirPath + "/";
    const result: MockFile[] = [];

    for (const [path, file] of this.files) {
      if (path.startsWith(prefix) && path !== dirPath) {
        const remainder = path.slice(prefix.length);
        if (!remainder.includes("/") || (file.isDirectory && remainder.split("/").length <= 1)) {
          result.push({ ...file });
        }
      }
    }
    return result;
  }

  glob(pattern: string): string[] {
    this.logOp("glob", pattern);
    const regexStr = pattern
      .replace(/\./g, "\\.")
      .replace(/\*\*/g, "DOUBLE_STAR")
      .replace(/\*/g, "[^/]*")
      .replace(/DOUBLE_STAR/g, ".*");
    const regex = new RegExp(`^${regexStr}$`);
    return Array.from(this.files.keys()).filter((p) => regex.test(p));
  }

  getOperationLog() {
    return [...this.operationLog];
  }

  reset(): void {
    this.files.clear();
    this.operationLog = [];
  }

  private logOp(operation: string, path: string): void {
    this.operationLog.push({ operation, path, timestamp: Date.now() });
  }
}

// ── Network Mock ───────────────────────────────────────────────────────────

export class MockNetwork {
  private routes: Map<string, MockHTTPResponse>;
  private requestLog: Array<{ method: string; url: string; body: unknown; timestamp: number }>;

  constructor() {
    this.routes = new Map();
    this.requestLog = [];
  }

  registerRoute(method: string, url: string, response: Partial<MockHTTPResponse>): void {
    const key = `${method.toUpperCase()}:${url}`;
    this.routes.set(key, {
      status: response.status ?? 200,
      statusText: response.statusText ?? "OK",
      headers: response.headers ?? { "content-type": "application/json" },
      body: response.body !== undefined ? response.body : {},
    });
  }

  async fetch(method: string, url: string, body?: unknown): Promise<MockHTTPResponse> {
    this.requestLog.push({ method: method.toUpperCase(), url, body, timestamp: Date.now() });
    const key = `${method.toUpperCase()}:${url}`;
    const registered = this.routes.get(key);

    if (registered) return { ...registered };

    const wildcardKey = Array.from(this.routes.keys()).find((k) => {
      const [routeMethod, routePattern] = k.split(":", 2);
      if (routeMethod !== method.toUpperCase()) return false;
      const regex = new RegExp(`^${routePattern.replace(/\{[^}]+\}/g, "[^/]+")}$`);
      return regex.test(url);
    });

    if (wildcardKey) {
      const wildcardResponse = this.routes.get(wildcardKey);
      if (wildcardResponse) return { ...wildcardResponse };
    }

    return {
      status: 404,
      statusText: "Not Found",
      headers: { "content-type": "application/json" },
      body: { error: "Not Found", detail: `No mock registered for ${method.toUpperCase()} ${url}` },
    };
  }

  getRequestLog() {
    return [...this.requestLog];
  }

  reset(): void {
    this.requestLog = [];
  }

  clearRoutes(): void {
    this.routes.clear();
    this.requestLog = [];
  }
}

// ── Clock Mock ─────────────────────────────────────────────────────────────

export class MockClock {
  private frozenTime: number;
  private originalDateNow: typeof Date.now;
  private originalDate: typeof Date;
  private active: boolean = false;

  constructor(frozenIso: string = "2026-01-15T12:00:00.000Z") {
    this.frozenTime = new Date(frozenIso).getTime();
    this.originalDateNow = Date.now;
    this.originalDate = Date;
  }

  freeze(): void {
    if (this.active) return;
    this.active = true;
    const frozenTime = this.frozenTime;
    Date.now = () => frozenTime;
  }

  advance(ms: number): void {
    this.frozenTime += ms;
    if (this.active) {
      const frozenTime = this.frozenTime;
      Date.now = () => frozenTime;
    }
  }

  restore(): void {
    if (!this.active) return;
    this.active = false;
    Date.now = this.originalDateNow;
  }

  getCurrentTime(): number {
    return this.frozenTime;
  }

  getCurrentIso(): string {
    return new Date(this.frozenTime).toISOString();
  }
}

// ── MockFactory (Facade) ──────────────────────────────────────────────────

export class MockFactory {
  private seed: number;

  constructor(seed: number = 42) {
    this.seed = seed;
  }

  createLLM(): MockLLM {
    return new MockLLM(this.seed);
  }

  createDatabase(): MockDatabase {
    return new MockDatabase();
  }

  createFileSystem(): MockFileSystem {
    return new MockFileSystem();
  }

  createNetwork(): MockNetwork {
    return new MockNetwork();
  }

  createClock(frozenIso?: string): MockClock {
    return new MockClock(frozenIso);
  }

  createAll() {
    return {
      llm: this.createLLM(),
      db: this.createDatabase(),
      fs: this.createFileSystem(),
      network: this.createNetwork(),
      clock: this.createClock(),
    };
  }

  static createAll(seed: number = 42) {
    return new MockFactory(seed).createAll();
  }
}
