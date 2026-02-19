# Krum-ui Tests

## Test List
See [TEST_LIST.md](./TEST_LIST.md) for the scenario-by-scenario checklist and status.

---

## Current Implementation

### Framework and Runner
- **Unit / Component**: [Vitest](https://vitest.dev/) `^4.0.18`
- **DOM environment**: `jsdom`
- **Component assertions**: `@testing-library/react` + `@testing-library/jest-dom`
- **E2E**: [Playwright](https://playwright.dev/) `^1.49`

### Vitest Projects
Two named projects are configured in `vitest.config.ts`:

| Project | Environment | Includes |
|---|---|---|
| `unit` | `node` | `lib/**/*.test.ts` |
| `component` | `jsdom` | `tests/unit/**`, `tests/component/**` |

### Active Suites

#### `unit` (Vitest, node env)
Deterministic logic tests with no DOM dependency, including:
- `lib/utils/**/*.test.ts` (tool-calls, subagent-events, file-tree sync/cache/update, initial-message)
- `lib/api/fastapi-client.test.ts`
- `lib/actions/*.test.ts` (projects, threads, arch)

#### `component` (Vitest, jsdom env)
jsdom-based tests under:
- `tests/unit/**/*.test.ts` (store tests, useChat utilities, extended stream/tool parsing)
- `tests/component/**/*.test.tsx` (includes `arch-tab.test.tsx`)

#### `e2e` (Playwright)
Smoke tests — currently skipped placeholders:
- `tests/e2e/chat.spec.ts`
- `tests/e2e/arch-tab.spec.ts`

### Current Gaps
- No `MainChatInterface` focused component test yet (`tests/component/main-chat-interface.test.tsx` planned)
- No Next route-handler tests under `app/api/**` yet
- E2E flows are scaffolded but not yet active (auth/session setup still needed)

---

## How To Run

### Fast / local
```bash
# Existing lib utility tests only (node env)
npm run test:unit

# jsdom component tests only
npm run test:component

# Vitest UI (interactive watcher)
npm run test:ui
```

### E2E (requires dev server)
```bash
# Start dev server in a separate terminal first:
npm run dev

# Then run E2E
npm run test:e2e
```

### Full CI run
```bash
# All frontend Vitest projects (unit + component) + archboard workspace tests
npm run test:ci
```

---

## How To Add Tests

1. Add / update the relevant checklist row in [TEST_LIST.md](./TEST_LIST.md) as `[ ]`.
2. Create the test file in the correct suite folder:
   - Pure logic, no DOM → `lib/**/*.test.ts` (picked up by `unit` project)
   - Logic needing jsdom but no server → `tests/unit/*.test.ts`
   - React component rendering → `tests/component/*.test.tsx`
   - Full user journey → `tests/e2e/*.spec.ts`
3. Use existing naming and fixture patterns (see `tests/setup/`).
4. Run the target suite and verify failure → fix → pass.
5. Update checklist row to `[x]` or `[~]`.
6. If suite structure changed, update this README.

---

## Conventions

- **Naming**: `<subject>.test.ts(x)` for Vitest; `<flow>.spec.ts` for Playwright.
- **Markers/tags**: Use Vitest `test.skip` for quarantined; Playwright `test.skip` for auth-gated.
- **Mocking boundaries**: Mock at module boundaries — never mock framework internals.
  - Use `tests/setup/next-mocks.ts` to mock Next.js navigation + next-auth.
- **Flaky test policy**: If a test fails intermittently, mark `test.skip` + add note to TEST_LIST.md; do not leave flaky tests in the suite unchecked.
