/**
 * SeedManager — Ensures deterministic, reproducible test runs.
 *
 * Seeds all RNG sources, manages test isolation, provides state
 * snapshots and restoration for clean test boundaries.
 */

import * as crypto from "node:crypto";

// ── Types ──────────────────────────────────────────────────────────────────

export interface StateSnapshot {
  id: string;
  timestamp: number;
  data: Map<string, unknown>;
  description: string;
}

export interface IsolationContext {
  snapshotId: string;
  cleanupFns: Array<() => void | Promise<void>>;
}

// ── SeededRandom ───────────────────────────────────────────────────────────

export class SeededRandom {
  private state: number;

  constructor(seed: number = 42) {
    this.state = seed;
  }

  next(): number {
    this.state = (this.state * 1103515245 + 12345) & 0x7fffffff;
    return this.state / 0x7fffffff;
  }

  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  nextFloat(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  nextBool(probability: number = 0.5): boolean {
    return this.next() < probability;
  }

  nextString(length: number, charset: string = "abcdefghijklmnopqrstuvwxyz0123456789"): string {
    return Array.from({ length }, () => charset[this.nextInt(0, charset.length - 1)]).join("");
  }

  nextUuid(): string {
    const hex = Array.from({ length: 32 }, () => this.nextInt(0, 15).toString(16)).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[this.nextInt(0, arr.length - 1)];
  }

  sample<T>(arr: readonly T[], count: number): T[] {
    const shuffled = this.shuffle([...arr]);
    return shuffled.slice(0, Math.min(count, arr.length));
  }

  shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  reset(seed: number = 42): void {
    this.state = seed;
  }
}

// ── SeedManager ────────────────────────────────────────────────────────────

export class SeedManager {
  private globalSeed: number;
  private rng: SeededRandom;
  private snapshots: Map<string, StateSnapshot>;
  private activeContexts: IsolationContext[];
  private originalMathRandom: typeof Math.random;
  private patched: boolean = false;

  constructor(seed: number = 42) {
    this.globalSeed = seed;
    this.rng = new SeededRandom(seed);
    this.snapshots = new Map();
    this.activeContexts = [];
    this.originalMathRandom = Math.random;
  }

  /** Patches Math.random with seeded deterministic version. */
  patchGlobals(): void {
    if (this.patched) return;
    this.patched = true;
    const rng = this.rng;
    Math.random = () => rng.next();
  }

  /** Restores Math.random to the original implementation. */
  restoreGlobals(): void {
    if (!this.patched) return;
    this.patched = false;
    Math.random = this.originalMathRandom;
  }

  /** Returns the shared SeededRandom instance. */
  getRng(): SeededRandom {
    return this.rng;
  }

  /** Resets the RNG to the global seed. */
  resetSeed(): void {
    this.rng.reset(this.globalSeed);
  }

  /** Creates a child SeededRandom with a derived seed for isolated sub-tests. */
  createChildRng(testId: string): SeededRandom {
    const hash = crypto.createHash("sha256").update(`${this.globalSeed}:${testId}`).digest();
    const childSeed = hash.readUInt32BE(0);
    return new SeededRandom(childSeed);
  }

  /** Captures a named snapshot of arbitrary state data. */
  saveSnapshot(id: string, data: Record<string, unknown>, description: string = ""): string {
    const snapshotId = `snap-${id}-${Date.now()}`;
    this.snapshots.set(snapshotId, {
      id: snapshotId,
      timestamp: Date.now(),
      data: new Map(Object.entries(data)),
      description,
    });
    return snapshotId;
  }

  /** Restores state from a previously saved snapshot. Returns null if not found. */
  loadSnapshot(snapshotId: string): Record<string, unknown> | null {
    const snapshot = this.snapshots.get(snapshotId);
    if (!snapshot) return null;
    return Object.fromEntries(snapshot.data);
  }

  /** Deletes a snapshot by ID. */
  deleteSnapshot(snapshotId: string): boolean {
    return this.snapshots.delete(snapshotId);
  }

  /** Begins an isolated test context. Returns cleanup function. */
  beginIsolation(testId: string): { cleanup: () => Promise<void>; rng: SeededRandom } {
    const snapshotId = this.saveSnapshot(`isolation-${testId}`, {
      mathRandomPatched: this.patched,
      rngState: this.globalSeed,
    });

    const context: IsolationContext = {
      snapshotId,
      cleanupFns: [],
    };
    this.activeContexts.push(context);

    const childRng = this.createChildRng(testId);

    return {
      rng: childRng,
      cleanup: async () => {
        for (const fn of context.cleanupFns.reverse()) {
          await fn();
        }
        this.deleteSnapshot(snapshotId);
        const idx = this.activeContexts.indexOf(context);
        if (idx >= 0) this.activeContexts.splice(idx, 1);
        this.resetSeed();
      },
    };
  }

  /** Registers a cleanup function for the current isolation context. */
  registerCleanup(fn: () => void | Promise<void>): void {
    const current = this.activeContexts[this.activeContexts.length - 1];
    if (current) {
      current.cleanupFns.push(fn);
    }
  }

  /** Generates a deterministic hash for a given input. */
  deterministicHash(input: string): string {
    return crypto
      .createHash("sha256")
      .update(`${this.globalSeed}:${input}`)
      .digest("hex")
      .slice(0, 16);
  }

  /** Generates a deterministic timestamp offset from a base date. */
  deterministicTimestamp(index: number, baseIso: string = "2026-01-15T12:00:00.000Z"): string {
    const base = new Date(baseIso).getTime();
    const offset = index * 3600000;
    return new Date(base + offset).toISOString();
  }

  /** Returns the global seed value. */
  getSeed(): number {
    return this.globalSeed;
  }

  // ── Static convenience methods ──────────────────────────────────────────

  private static _instance: SeedManager | null = null;

  private static getInstance(): SeedManager {
    if (!SeedManager._instance) {
      SeedManager._instance = new SeedManager(42);
    }
    return SeedManager._instance;
  }

  static restoreGlobals(): void {
    SeedManager.getInstance().restoreGlobals();
  }

  static patchGlobals(): void {
    SeedManager.getInstance().patchGlobals();
  }

  static deterministicTimestamp(index: number, baseIso: string = "2026-01-15T12:00:00.000Z"): string {
    return SeedManager.getInstance().deterministicTimestamp(index, baseIso);
  }

  /** Full cleanup: restore globals, clear snapshots, reset RNG. */
  destroy(): void {
    this.restoreGlobals();
    this.snapshots.clear();
    this.activeContexts = [];
    this.resetSeed();
  }
}
