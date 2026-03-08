# Golden State Testing Suite

Complete golden-state testing infrastructure for the Krum platform (krum-backend, krum-langgraph, krum-ui).

## Overview

Golden state testing captures "known-good" outputs (baselines) and compares subsequent test runs against them. This catches regressions at every layer: agent behavior, API contracts, UI snapshots, database state, and performance.

## Directory Structure

```
tests/golden/
├── baselines/          # Saved golden records (committed to git)
│   ├── agents/         # Per-agent baseline outputs
│   ├── workflows/      # Multi-step trajectory baselines
│   ├── api/            # API response shape baselines
│   ├── ui/             # Visual screenshot baselines
│   ├── database/       # Post-operation DB state baselines
│   └── integrations/   # External service contract baselines
├── fixtures/           # Deterministic test input data
├── helpers/            # Test infrastructure (manager, tracer, diff, etc.)
├── suites/             # Test files organized by concern
│   ├── 01-agent-unit.test.ts
│   ├── 02-agent-trajectory.test.ts
│   ├── 03-agent-communication.test.ts
│   ├── 04-workflow-integration.test.ts
│   ├── 05-api-contracts.test.ts
│   ├── 06-database-state.test.ts
│   ├── 07-ui-snapshot.test.ts
│   ├── 08-e2e-workflow.test.ts
│   ├── 09-performance-baseline.test.ts
│   ├── 10-security-state.test.ts
│   ├── 11-edge-cases.test.ts
│   └── 12-regression.test.ts
└── reports/            # Generated HTML/JSON/XML reports
```

## Result Levels

| Level | Meaning | CI Behavior |
|-------|---------|-------------|
| **PASS** | Exact match or within tolerance | Green |
| **SOFT_FAIL** | Structural match, value drift within tolerance | Warning, creates issue |
| **HARD_FAIL** | Structural mismatch, missing fields, type error | Blocks merge |

## Running Tests

```bash
npm run test:golden          # Run all golden tests
npm run test:golden:update   # Regenerate all baselines
npm run test:golden:report   # Open latest HTML report
npm run test:golden:agents   # Agent tests only
npm run test:golden:ui       # UI snapshot tests only
npm run test:golden:e2e      # E2E tests only
npm run test:golden:perf     # Performance tests only
```

## Updating Baselines

When intentional changes are made, regenerate baselines:

```bash
npm run test:golden:update
```

Review the diff carefully before committing updated baselines. The CI workflow also supports a manual `update_baselines` trigger.

## Architecture

- **GoldenStateManager** — Reads/writes/compares baselines with hash verification
- **AgentTracer** — Records agent action trajectories for replay comparison
- **DiffEngine** — Deep structural + semantic diff with configurable tolerance
- **ReportGenerator** — Produces HTML reports with visual diffs
- **MockFactory** — Deterministic mocks for LLM, DB, network, clock
- **SeedManager** — Fixed RNG seed (42) for reproducible test runs
- **TestOrchestrator** — Coordinates suite execution and aggregates results
