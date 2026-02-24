# @krum/archboard Tests

## Test List
See [TEST_LIST.md](./TEST_LIST.md) for the scenario-by-scenario checklist and status.

---

## Current Implementation

### Framework and Runner
- **Vitest** `^4.0.18` (package-local config in `vitest.config.ts`)
- **DOM environment**: `jsdom`
- **Component assertions**: `@testing-library/react` + `@testing-library/jest-dom`

### Active Suites
- Utility tests: `src/utils/**/*.test.ts`
- Store/action tests: `src/stores/**/*.test.ts`
- Canvas component smoke: `src/components/WorkflowCanvas/WorkflowCanvas.test.ts`
- Edge component behavior: `src/components/WorkflowCanvas/WorkflowEdge.test.tsx` (label chip + inline edit lifecycle)
- WorkflowCanvas helper logic: `src/components/WorkflowCanvas/helpers/connectionHelpers.test.ts` (drag-start direction mapping)
- Workflow serialization module behavior: `src/stores/modules/workflowActions.test.ts` (flat `connections[sourceId][]` schema + legacy bucket compatibility)
- Clipboard module behavior: `src/stores/modules/clipboardActions.test.ts` (flat connections schema preserved on copy/paste)
- Group collapse tunnel behavior: `src/stores/modules/groupActions/groupCollapse.test.ts`

### Current Gaps
- Optional deeper component interaction matrix for `WorkflowCanvas` (beyond current smoke coverage)
- Any new module must be added to `TEST_LIST.md` before implementation and marked `[x]` only after passing

---

## How To Run

```bash
# From Krum-ui/packages/archboard:
npm test               # run once
npm run test:watch     # watch mode

# From Krum-ui workspace root:
npm test --workspace=packages/archboard
```

---

## How To Add Tests

1. Add / update the checklist row in [TEST_LIST.md](./TEST_LIST.md) as `[ ]`.
2. Create test file:
   - Pure logic (no DOM) → colocated `src/utils/foo.test.ts` OR `tests/unit/foo.test.ts`
   - Zustand store action → `tests/unit/stores/<module>.test.ts`
   - Component smoke → `tests/component/<Component>.test.tsx`
3. Use existing naming conventions: `<subject>.test.ts(x)`.
4. Run `npm test` and verify failure → fix → pass.
5. Flip row to `[x]` in TEST_LIST.md.

---

## Conventions
- **Naming**: colocated `*.test.ts` for utils; `tests/unit/` for store actions.
- **Mocking**: mock `@xyflow/react` hooks if component tests need flow context.
- **Flaky test policy**: mark `test.skip` + note in TEST_LIST.md; fix or remove within the same sprint.
