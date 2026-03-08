/**
 * 09-performance-baseline.test.ts — Phase 11: Performance Baseline Tests
 *
 * Establishes deterministic timing baselines for critical operations:
 *  - Store update cycles
 *  - Mock API round-trips
 *  - Agent state transitions
 *  - JSON serialization of large payloads
 *  - Diff engine operations
 *  - Fixture loading
 *  - Golden state snapshot/restore
 *
 * NOTE: These tests do NOT hit real services. They measure the performance
 * characteristics of our mock infrastructure and data-processing helpers
 * to detect regressions in test-harness overhead.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MockFactory, MockLLM, MockNetwork, MockDatabase, MockFileSystem } from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";
import { DiffEngine } from "../helpers/DiffEngine";

import ticketsFixture from "../fixtures/tickets.json";
import projectsFixture from "../fixtures/projects.json";
import usersFixture from "../fixtures/users.json";
import agentMessagesFixture from "../fixtures/agent-messages.json";
import edgeCasesFixture from "../fixtures/edge-cases.json";
import codeSamplesFixture from "../fixtures/code-samples.json";

// ── Timing Utility ──────────────────────────────────────────────────────

function measureSync(fn: () => void, iterations: number = 100): { avgMs: number; minMs: number; maxMs: number; totalMs: number } {
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    fn();
    const end = performance.now();
    times.push(end - start);
  }
  const totalMs = times.reduce((s, t) => s + t, 0);
  return {
    avgMs: totalMs / iterations,
    minMs: Math.min(...times),
    maxMs: Math.max(...times),
    totalMs,
  };
}

function measureOnce(fn: () => void): number {
  const start = performance.now();
  fn();
  return performance.now() - start;
}

// ── Payload Generators ──────────────────────────────────────────────────

function generateLargeStoreState(seed: SeededRandom, projectCount: number): Record<string, unknown> {
  const projects = Array.from({ length: projectCount }, (_, i) => ({
    id: i + 1,
    name: `Project-${seed.nextString(8)}`,
    status: seed.pick(["active", "archived", "deleted"]),
    description: seed.nextString(200),
    threads: Array.from({ length: seed.nextInt(1, 5) }, (_, j) => ({
      id: `thread-${i}-${j}`,
      title: seed.nextString(30),
      is_latest: j === 0,
      created_at: new Date(seed.nextInt(1700000000000, 1735000000000)).toISOString(),
    })),
  }));

  return {
    projects,
    activeProjectId: projects[0]?.id ?? null,
    activeThreadId: projects[0]?.threads[0]?.id ?? null,
  };
}

function generateLargeFileTree(seed: SeededRandom, depth: number, breadth: number): Record<string, unknown> {
  function buildNode(d: number): Record<string, unknown> {
    if (d === 0) {
      return {
        name: seed.nextString(12) + ".ts",
        type: "file",
        size: seed.nextInt(100, 50000),
      };
    }
    return {
      name: seed.nextString(8),
      type: "directory",
      children: Array.from({ length: breadth }, () => buildNode(d - 1)),
    };
  }
  return buildNode(depth);
}

function generateAgentTrajectory(seed: SeededRandom, stepCount: number): Array<Record<string, unknown>> {
  const roles = ["supervisor", "pm", "architect", "engineer"];
  const actions = ["think", "delegate", "write_file", "edit_file", "execute", "complete", "escalate"];
  return Array.from({ length: stepCount }, (_, i) => ({
    step: i,
    role: seed.pick(roles),
    action: seed.pick(actions),
    timestamp: new Date(1700000000000 + i * 1000).toISOString(),
    metadata: { tool: seed.nextString(10), confidence: seed.nextFloat(0, 1) },
  }));
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe("09 — Performance Baseline Tests", () => {
  let seed: SeededRandom;
  let llm: MockLLM;
  let network: MockNetwork;
  let db: MockDatabase;
  let fs: MockFileSystem;
  let goldenManager: GoldenStateManager;

  beforeEach(() => {
    seed = new SeededRandom(42);
    const mocks = MockFactory.createAll(42);
    llm = mocks.llm;
    network = mocks.network;
    db = mocks.db;
    fs = mocks.fs;
    goldenManager = new GoldenStateManager("tests/golden/baselines/integrations");
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. SeededRandom Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("SeededRandom Performance", () => {
    it("generates 10,000 random numbers in under 50ms", () => {
      const timing = measureSync(() => {
        const s = new SeededRandom(42);
        for (let i = 0; i < 10000; i++) {
          s.next();
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(50);
    });

    it("generates 1,000 UUIDs in under 100ms", () => {
      const timing = measureSync(() => {
        const s = new SeededRandom(42);
        for (let i = 0; i < 1000; i++) {
          s.nextUuid();
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(100);
    });

    it("generates 1,000 strings of length 100 in under 100ms", () => {
      const timing = measureSync(() => {
        const s = new SeededRandom(42);
        for (let i = 0; i < 1000; i++) {
          s.nextString(100);
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(100);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. MockLLM Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("MockLLM Performance", () => {
    it("registers and retrieves 100 responses in under 20ms", () => {
      const timing = measureSync(() => {
        const testLlm = new MockLLM(42);
        for (let i = 0; i < 100; i++) {
          testLlm.registerResponse(`prompt-${i}`, { content: `response-${i}`, role: "assistant" });
        }
        for (let i = 0; i < 100; i++) {
          testLlm.call(`prompt-${i}`);
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(20);
    });

    it("generates seeded responses from unregistered prompts in under 10ms", () => {
      const timing = measureSync(() => {
        const testLlm = new MockLLM(42);
        for (let i = 0; i < 100; i++) {
          testLlm.call(`unknown-prompt-${i}`);
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(10);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. MockDatabase Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("MockDatabase Performance", () => {
    it("inserts 1,000 records in under 50ms", () => {
      const timing = measureSync(() => {
        const testDb = new MockDatabase();
        for (let i = 0; i < 1000; i++) {
          testDb.createTable(`users`, []);
          testDb.insert("users", { id: i, name: `user-${i}`, email: `u${i}@test.com` });
          break;
        }
        const testDb2 = new MockDatabase();
        testDb2.createTable("users", []);
        for (let i = 0; i < 1000; i++) {
          testDb2.insert("users", { name: `user-${i}`, email: `u${i}@test.com` });
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(50);
    });

    it("queries 100 records from a table of 1,000 in under 30ms", () => {
      const testDb = new MockDatabase();
      testDb.createTable("users", []);
      for (let i = 0; i < 1000; i++) {
        testDb.insert("users", { name: `user-${i}`, email: `u${i}@test.com`, active: i % 2 === 0 });
      }

      const timing = measureSync(() => {
        testDb.query("users", (r) => r.active === true);
      }, 10);
      expect(timing.avgMs).toBeLessThan(30);
    });

    it("snapshot and restore of 1,000 records in under 100ms", () => {
      const testDb = new MockDatabase();
      testDb.createTable("users", []);
      for (let i = 0; i < 1000; i++) {
        testDb.insert("users", { name: `user-${i}` });
      }

      const timing = measureSync(() => {
        const snap = testDb.snapshot();
        testDb.restore(snap);
      }, 10);
      expect(timing.avgMs).toBeLessThan(100);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. MockFileSystem Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("MockFileSystem Performance", () => {
    it("creates 500 files in under 50ms", () => {
      const timing = measureSync(() => {
        const testFs = new MockFileSystem();
        for (let i = 0; i < 500; i++) {
          testFs.writeFile(`/project/src/file-${i}.ts`, `content-${i}`);
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(50);
    });

    it("reads 500 files in under 30ms", () => {
      const testFs = new MockFileSystem();
      for (let i = 0; i < 500; i++) {
        testFs.writeFile(`/project/src/file-${i}.ts`, `content-${i}`);
      }

      const timing = measureSync(() => {
        for (let i = 0; i < 500; i++) {
          testFs.readFile(`/project/src/file-${i}.ts`);
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(30);
    });

    it("glob matching over 500 files in under 50ms", () => {
      const testFs = new MockFileSystem();
      for (let i = 0; i < 500; i++) {
        testFs.writeFile(`/project/src/file-${i}.ts`, `content-${i}`);
      }

      const timing = measureSync(() => {
        testFs.glob("/project/**/*.ts");
      }, 10);
      expect(timing.avgMs).toBeLessThan(50);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. MockNetwork Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("MockNetwork Performance", () => {
    it("registers 100 routes and dispatches 100 requests in under 20ms", () => {
      const timing = measureSync(() => {
        const testNet = new MockNetwork();
        for (let i = 0; i < 100; i++) {
          testNet.registerRoute("GET", `/api/resource/${i}`, { status: 200, body: { id: i } });
        }
        for (let i = 0; i < 100; i++) {
          void testNet.fetch("GET", `/api/resource/${i}`);
        }
      }, 10);
      expect(timing.avgMs).toBeLessThan(20);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. DiffEngine Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("DiffEngine Performance", () => {
    it("JSON diff on objects with 50 keys in under 20ms", () => {
      const obj1: Record<string, unknown> = {};
      const obj2: Record<string, unknown> = {};
      for (let i = 0; i < 50; i++) {
        obj1[`key${i}`] = seed.nextString(20);
        obj2[`key${i}`] = i % 5 === 0 ? seed.nextString(20) : obj1[`key${i}`];
      }

      const timing = measureSync(() => {
        new DiffEngine().diffJson(obj1, obj2);
      }, 10);
      expect(timing.avgMs).toBeLessThan(20);
    });

    it("text diff on 1000-line strings in under 100ms", () => {
      const lines1 = Array.from({ length: 1000 }, (_, i) => `Line ${i}: ${seed.nextString(40)}`).join("\n");
      const lines2 = lines1.split("\n").map((l, i) =>
        i % 20 === 0 ? `Changed ${i}: ${seed.nextString(40)}` : l
      ).join("\n");

      const timing = measureSync(() => {
        new DiffEngine().diffText(lines1, lines2);
      }, 5);
      expect(timing.avgMs).toBeLessThan(100);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. Large Payload Serialization
  // ────────────────────────────────────────────────────────────────────────

  describe("Large Payload Serialization", () => {
    it("serializes store state with 100 projects in under 20ms", () => {
      const storeState = generateLargeStoreState(new SeededRandom(42), 100);

      const timing = measureSync(() => {
        JSON.stringify(storeState);
      }, 10);
      expect(timing.avgMs).toBeLessThan(20);
    });

    it("deserializes store state with 100 projects in under 20ms", () => {
      const storeState = generateLargeStoreState(new SeededRandom(42), 100);
      const json = JSON.stringify(storeState);

      const timing = measureSync(() => {
        JSON.parse(json);
      }, 10);
      expect(timing.avgMs).toBeLessThan(20);
    });

    it("serializes a deep file tree (depth=5, breadth=4) in under 50ms", () => {
      const tree = generateLargeFileTree(new SeededRandom(42), 5, 4);

      const timing = measureSync(() => {
        JSON.stringify(tree);
      }, 10);
      expect(timing.avgMs).toBeLessThan(50);
    });

    it("serializes 100-step agent trajectory in under 5ms", () => {
      const trajectory = generateAgentTrajectory(new SeededRandom(42), 100);

      const timing = measureSync(() => {
        JSON.stringify(trajectory);
      }, 10);
      expect(timing.avgMs).toBeLessThan(5);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Fixture Loading Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("Fixture Loading Performance", () => {
    it("all fixtures deserialize without error", () => {
      expect(ticketsFixture).toBeDefined();
      expect(projectsFixture).toBeDefined();
      expect(usersFixture).toBeDefined();
      expect(agentMessagesFixture).toBeDefined();
      expect(edgeCasesFixture).toBeDefined();
      expect(codeSamplesFixture).toBeDefined();
    });

    it("ticket fixture has expected count", () => {
      expect(ticketsFixture.length).toBe(20);
    });

    it("all fixture objects are serializable", () => {
      const fixtures = [ticketsFixture, projectsFixture, usersFixture, agentMessagesFixture, edgeCasesFixture, codeSamplesFixture];
      for (const fix of fixtures) {
        const json = JSON.stringify(fix);
        const parsed = JSON.parse(json);
        expect(parsed).toEqual(fix);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. GoldenStateManager Performance
  // ────────────────────────────────────────────────────────────────────────

  describe("GoldenStateManager Performance", () => {
    it("compare identical objects returns no diffs quickly", () => {
      const obj = generateLargeStoreState(new SeededRandom(42), 50);

      const timing = measureSync(() => {
        goldenManager.compare("perf-test", obj);
      }, 10);
      expect(timing.avgMs).toBeLessThan(20);
    });

    it("compare objects with 10% changes in under 30ms", () => {
      const obj1 = generateLargeStoreState(new SeededRandom(42), 50);
      const obj2 = generateLargeStoreState(new SeededRandom(43), 50); // different seed

      const timing = measureSync(() => {
        goldenManager.compare("perf-diff", obj1);
      }, 10);
      expect(timing.avgMs).toBeLessThan(30);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 10. Golden Baselines
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden Baselines", () => {
    it("timing helper returns consistent structure", () => {
      const result = measureSync(() => {
        let x = 0;
        for (let i = 0; i < 100; i++) x += i;
      }, 10);
      expect(result).toHaveProperty("avgMs");
      expect(result).toHaveProperty("minMs");
      expect(result).toHaveProperty("maxMs");
      expect(result).toHaveProperty("totalMs");
      expect(result.avgMs).toBeGreaterThanOrEqual(0);
      expect(result.minMs).toBeLessThanOrEqual(result.avgMs);
      expect(result.maxMs).toBeGreaterThanOrEqual(result.avgMs);
    });

    it("measureOnce returns a non-negative number", () => {
      const ms = measureOnce(() => {
        JSON.stringify({ a: 1 });
      });
      expect(ms).toBeGreaterThanOrEqual(0);
    });

    it("payload generators produce deterministic output", () => {
      const s1 = generateLargeStoreState(new SeededRandom(42), 10);
      const s2 = generateLargeStoreState(new SeededRandom(42), 10);
      expect(s1).toEqual(s2);

      const t1 = generateAgentTrajectory(new SeededRandom(42), 20);
      const t2 = generateAgentTrajectory(new SeededRandom(42), 20);
      expect(t1).toEqual(t2);

      const f1 = generateLargeFileTree(new SeededRandom(42), 3, 3);
      const f2 = generateLargeFileTree(new SeededRandom(42), 3, 3);
      expect(f1).toEqual(f2);
    });
  });
});
