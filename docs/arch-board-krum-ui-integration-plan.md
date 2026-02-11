# Arch-Board to Krum Integration Plan (Completed)

Status: Completed  
Date: 2026-02-11  
Constraint: Implemented.

## Locked Decisions
1. Package location: `Krum-ui/packages/` using `arch-board/frontend/src` code as source.
2. Backend API: dedicated arch endpoints.
3. DB field: `projects.arch_canvas_data`.
4. Scope: project-level persistence.
5. Feature scope: full arch-board functionality (no reduced mode).
6. Save behavior: same lifecycle as arch-board.
7. Migration strategy: start fresh (no legacy import).
8. Conflict policy: explicit `last-write-wins` with optimistic concurrency guard.
9. Conflict HTTP status: `409 Conflict`.
10. Migration method: copy-first from `arch-board/frontend/src`, then minimal targeted edits only where integration requires it.
11. Conflict retry policy: single retry only (exactly once) per failed save.
12. Dependency hygiene: `react`/`react-dom` only at `Krum-ui` root; archboard package uses peer deps; no package-local `node_modules`.
13. Dependency version policy: prefer existing `Krum-ui` root versions on conflicts; do not upgrade root dependency versions for this integration.
14. Route implementation location: add `/{project_id}/arch` handlers in existing `krum-backend/app/api/v1/projects/routes.py` router (no separate arch router module for v1).
15. Copy scope control: create and follow a frozen file manifest before migration; no ad-hoc file copying outside manifest unless plan is updated.

## Objective
Embed `arch-board` `WorkflowCanvas` into `Krum-ui` as an `Arch` tab alongside `Files`, `Scrum`, and `Preview`, with full workflow persistence through `krum-backend`.

## Current Baseline (Confirmed)
- Right panel tabs in `Krum-ui` are currently `"files" | "scrum" | "preview"` in `lib/stores/app-store.ts`.
- `krum-backend` `projects` table/model does not yet store arch canvas payload.
- `arch-board` saves full `WorkflowJSON` to project data and uses debounced autosave.
- DeepAgents `/tools` contract is already active and must remain untouched.

## Non-Negotiable Invariants (Do Not Violate)
1. No new feature code may use legacy tools routes (for arch work).  
2. `Arch` persistence is project-level only; never tied to thread IDs.
3. `react` and `react-dom` exist only at `Krum-ui` root, never package-local.
4. Conflict handling must be `409` with single retry only; no retry loops.
5. Autosave must not fire during initial hydration.
6. No unscoped global ReactFlow override selectors; all visual overrides are prefixed with `.archboard-scope`.
7. `arch_canvas_version` is the only write precondition; updates without `base_version` are rejected.
8. No backend route shape drift from this spec without explicit plan update.
9. No silent fallback to stale payload if conflict persists after one retry.
10. No code rewrite for copied modules unless required for integration constraints.

## Final Data + Concurrency Contract (Exact)
- DB columns on `projects`:
  - `arch_canvas_data JSONB NOT NULL DEFAULT '{}'::jsonb`
  - `arch_canvas_version INTEGER NOT NULL DEFAULT 0`
- Payload shape in `arch_canvas_data`: arch-board `WorkflowJSON` unchanged.
- Read route:
  - `GET /api/v1/projects/{project_id}/arch`
  - `200` response JSON:
    - `project_id: number`
    - `arch_canvas_data: WorkflowJSON`
    - `arch_canvas_version: number`
    - `updated_at: string (ISO timestamp)`
  - Response header:
    - `ETag: W/"arch-{project_id}-{arch_canvas_version}"`
- Write route:
  - `PUT /api/v1/projects/{project_id}/arch`
  - Request JSON:
    - `arch_canvas_data: WorkflowJSON`
    - `base_version: number`
  - `200` response JSON:
    - `project_id: number`
    - `arch_canvas_data: WorkflowJSON`
    - `arch_canvas_version: number` (incremented)
    - `updated_at: string`
  - `409` conflict response JSON:
    - `error: "version_conflict"`
    - `message: string`
    - `project_id: number`
    - `current_version: number`
    - `current_data: WorkflowJSON`
    - `updated_at: string`
- Write precondition:
  - update succeeds only when `base_version == current_version`.
- Resolution policy:
  - product policy is `last-write-wins`, guarded by optimistic version check.
  - stale writes never overwrite newer committed canvas state.

## Package and Code Layout
- New in-repo package:
  - `Krum-ui/packages/archboard/`
  - includes extracted code from `arch-board/frontend/src` (components, stores, hooks, utils, types, constants, scoped styles).
- Public package exports:
  - `ArchWorkflowCanvas`
  - `ArchWorkflowJSON` type
  - imperative ref methods (`exportWorkflow`, `importWorkflow`, `forceSaveNow`).
- Keep arch-board behavior, but remove app-coupled fetch logic from canvas internals.
  - Parent tab controls load/save.

## Copy Manifest (What Moves, What Does Not)
- Manifest-first rule:
  - before copying, generate `plans/archboard-copy-manifest.md` listing every source file to be moved.
  - execute copy strictly from this manifest.
  - any delta requires explicit manifest update first.
- Copy into `Krum-ui/packages/archboard/`:
  - `components/WorkflowCanvas/**`
  - `components/ContextMenu/**`
  - `components/ErrorBoundary/**`
  - `stores/**` (workflow store and modules)
  - `hooks/**` used by workflow canvas
  - `utils/**` used by workflow canvas
  - `types/workflow.ts`
  - `constants/**` used by workflow canvas
  - `styles/reactflow-overrides.css` (to be scoped)
  - any required CSS module files imported by copied components
- Do not copy into package:
  - auth flow (`components/Auth/**`)
  - dashboard/project listing UI
  - standalone app shell (`App.tsx`, `main.tsx`)
  - standalone API client for auth/project CRUD (`services/api.ts`)
  - Vite-only bootstrap/config from `arch-board/frontend` root
- Required post-copy removals/refactors in package:
  - remove direct calls to `ApiService.getProject` from `WorkflowCanvas`.
  - remove package-level assumptions about standalone routes/history handling.

## Dependency and Workspace Plan (Krum-ui)
- Convert `Krum-ui` to workspace-aware setup (npm workspaces) so `packages/archboard` can be consumed cleanly.
- Add workspace config in `Krum-ui/package.json`:
  - `workspaces: ["packages/*"]`
- Create `Krum-ui/packages/archboard/package.json` with:
  - `name: "@krum/archboard"`
  - `private: true`
  - `main/types/exports` for package entry points.
- Dependency placement:
  - In package `dependencies`: `@xyflow/react`, `dagre`.
  - In package `peerDependencies`: `react`, `react-dom` (use host app versions).
  - In package `devDependencies`: `@types/dagre`.
  - Reuse existing host deps already present in `Krum-ui` (`zustand`, `immer`, `tailwindcss`) unless package-level isolation is required.
- Installation guardrails:
  - `react` and `react-dom` remain only in root `Krum-ui/package.json`.
  - package installation is performed from `Krum-ui` root only.
  - no separate install is run inside `Krum-ui/packages/archboard`.
  - verify there is no `Krum-ui/packages/archboard/node_modules` after install.
- Root app dependency link:
  - Add `@krum/archboard` to `Krum-ui` app dependencies using workspace reference.
- Install step explicitly included:
  - run dependency install at `Krum-ui` root after workspace/package changes so lockfile reflects new package graph.
  - if version conflicts appear, keep `Krum-ui` root versions and align package ranges to those versions.
- Mandatory dependency checks:
  - `npm ls react react-dom` from `Krum-ui` root must show single root graph.
  - verify `Krum-ui/packages/archboard/node_modules` does not exist.
  - do not change root dependency versions to match arch-board; keep root versions.

## Store Scoping Decision
- For v1 (cheap and safe): keep singleton store, but hard-reset by project lifecycle.
- Required safeguards:
  - `Arch` tab container calls `resetWorkflow()` on `project_id` change before import.
  - component is keyed by `project_id` to force clean remount.
  - unmount path triggers save flush then reset.
- This matches existing arch-board switching pattern and avoids cross-project leakage.

## CSS Isolation Decision
- Use explicit scope wrapper in tab: `<div className="archboard-scope">`.
- Convert/maintain ReactFlow override selectors as scoped:
  - `.archboard-scope .react-flow__...`
- Avoid unscoped global overrides from package internals.
- ReactFlow base stylesheet is loaded once at app-global level, while visual overrides stay scoped.

## Load/Save Lifecycle (Mirror Arch-Board Behavior)
- Load on:
  - first mount of `Arch` tab for project
  - `project_id` change.
- Save on:
  - debounced changes (`3000ms`)
  - periodic snapshot (`5 minutes`)
  - flush on unmount
  - flush on project switch.
- Do not save when:
  - initial payload hydration is in progress
  - exported payload is unchanged vs last saved payload.
- Keep local draft fallback semantics from arch-board:
  - local storage draft per project
  - clear draft after successful server save.
- Source-of-truth constants from arch-board:
  - `AUTOSAVE_DEBOUNCE_MS = 3000`
  - `SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000`
  - defined in `arch-board/frontend/src/constants/canvas.ts`.
- Dirty/unchanged detection rule:
  - compare serialized workflow string/hash to last successfully persisted payload.
  - skip PUT when unchanged.
- Deterministic project-switch sequence:
  1. If current arch tab has pending changes, call `forceSaveNow()`.
  2. Wait for save promise resolve/reject.
  3. Reset workflow store.
  4. Switch `project_id`.
  5. Load new project payload.
  6. Mark hydration complete and re-enable autosave.

## Conflict Handling Algorithm (Exact)
1. Client attempts `PUT` with `base_version = localVersion`.
2. If `200`, set `localVersion = response.arch_canvas_version`, clear local draft.
3. If `409`:
   - fetch/consume server `current_version` and `current_data` from response.
   - retry exactly once with current in-memory payload and `base_version = current_version`.
4. If retry fails with `409`:
   - stop retries.
   - show non-blocking conflict warning.
   - keep local draft.
5. Never perform automatic third attempt.

## Implementation Phases

### Phase 1: Extract and Package Canvas
- Build `Krum-ui/packages/archboard` from `arch-board/frontend/src`.
- Approach:
  - initial file migration is copy-first (preserve behavior).
  - then apply only required integration edits (Next.js compatibility, API decoupling, CSS scope, import paths).
- Preserve full feature set:
  - palette, context menu, groups, sticky notes, keyboard shortcuts, layout tools, import/export, autosave hooks.
- Remove direct `ApiService` dependency from canvas package.
- Adjust imports for Next.js host app:
  - remove Vite-only assumptions where present.
  - ensure client components are marked with `"use client"` where required by Next.js usage.
  - export package entry points in a way Next.js can resolve without custom bundler hacks.
- Phase 1 completion gate:
  - package compiles in `Krum-ui` context.
  - no runtime import of standalone `arch-board/services/api.ts`.
  - all copied components render in isolation story/smoke mount.

### Phase 2: Workspace + Dependency Wiring
- Add workspace config and package manifest(s).
- Install dependencies and validate import resolution from Next.js app.
- Ensure no duplicate React instances (peer deps + single root install).
- Phase 2 completion gate:
  - `npm ls react react-dom` clean at root.
  - no `packages/archboard/node_modules` folder.
  - `@krum/archboard` import resolves in `Krum-ui`.

### Phase 3: Backend Schema + Service + Routes
- Migration in `krum-backend/db/migrations/*` for `arch_canvas_data` and `arch_canvas_version`.
- Model/repository/service updates:
  - `app/infrastructure/db/models/project.py`
  - `app/repositories/project_repository.py`
  - new `app/services/arch_service.py`
  - arch schemas in `app/schemas/*`.
- Dedicated routes in `app/api/v1/projects/routes.py`:
  - `GET /api/v1/projects/{project_id}/arch`
  - `PUT /api/v1/projects/{project_id}/arch`.
- Phase 3 completion gate:
  - migration applies cleanly.
  - GET returns default payload/version for existing projects.
  - PUT increments version.
  - stale `base_version` yields `409` with exact conflict schema.

### Phase 4: Krum-ui API Layer
- Add `archApi` in `Krum-ui/lib/api/fastapi-client.ts`.
- Add typed models in `Krum-ui/lib/api/types.ts`.
- Return and propagate `arch_canvas_version` through tab lifecycle.
- Phase 4 completion gate:
  - typed client models align with backend schema exactly.
  - conflict response type handled explicitly.

### Phase 5: Arch Tab Integration
- Add tab state `"arch"` in `lib/stores/app-store.ts`.
- Add `components/chat/arch-tab.tsx`.
- Update tab switcher in `components/chat/main-chat-interface.tsx`.
- Lazy-load arch tab to limit initial bundle cost.
- Phase 5 completion gate:
  - tab visible and functional for active project.
  - full workflow feature parity confirmed (nodes/edges/groups/sticky/context menu/shortcuts/layout).
  - project switch does not leak prior state.

### Phase 6: Conflict + Save Safety Wiring
- Save requests always send `base_version`.
- On conflict:
  - fetch latest version/payload
  - retry with current in-memory payload and latest version (single retry only) to honor last-write-wins
  - if retry still fails, show non-blocking conflict banner and keep local draft.
- Phase 6 completion gate:
  - one retry only proven by log/test.
  - no looped retries.
  - draft retained on terminal conflict.

### Phase 7: Verification
- Backend tests:
  - auth ownership checks
  - default read shape
  - version increment
  - stale version conflict path.
- Frontend tests:
  - tab rendering
  - project switch reset
  - autosave debounce/snapshot triggers
  - conflict retry behavior.
- Manual checks:
  - full canvas round-trip (nodes/edges/groups/sticky/hidden state/meta)
  - no regressions in Files/Scrum/Preview
  - DeepAgents routes still unchanged.
- Required verification commands:
  - `Krum-ui`: `npm run build`
  - `Krum-ui`: `npm ls react react-dom`
  - `krum-backend`: run backend test subset covering new arch routes and auth ownership checks.
  - smoke test: open chat, switch to Arch tab, modify canvas, refresh page, verify persistence and no revert.

### Phase 8: Arch-Board Cleanup/Removal
- Remove duplicated standalone frontend implementation after Krum integration signoff.
- Candidate removals in `arch-board`:
  - `arch-board/frontend/src/**` (moved into package source of truth)
  - standalone frontend build config/scripts no longer needed for active development.
- Keep only what is intentionally retained:
  - `arch-board/docs/**` for historical reference.
  - repository history itself (no additional archive branch/tag work in this task).
- Validate CI/dev scripts after cleanup so no broken references remain.
- Cleanup completion gate:
  - `Krum-ui` remains sole active runtime for arch canvas.
  - no broken references to removed `arch-board/frontend/src/**`.
  - docs updated to point to new package source of truth.

## Stop Conditions (Escalate Instead of Guessing)
- If copied module relies on standalone app assumptions that are non-trivial to decouple, stop and document exact blocker before proceeding.
- If dependency graph introduces duplicate React, stop and resolve before coding further.
- If backend conflict semantics differ from planned schema, stop and align contract before frontend wiring.
- If CSS scoping cannot be enforced without regressions, stop and propose scoped stylesheet rewrite path.

## High-Impact File Map
- `Krum-ui/packages/archboard/**` (new)
- `Krum-ui/package.json` (workspaces + local package dependency)
- `Krum-ui/package-lock.json` (dependency graph update)
- `Krum-ui/components/chat/arch-tab.tsx` (new)
- `Krum-ui/components/chat/main-chat-interface.tsx`
- `Krum-ui/lib/stores/app-store.ts`
- `Krum-ui/lib/api/fastapi-client.ts`
- `Krum-ui/lib/api/types.ts`
- `Krum-ui/app/globals.css` (base css import and scoped override integration)
- `krum-backend/db/migrations/*.sql`
- `krum-backend/app/infrastructure/db/models/project.py`
- `krum-backend/app/repositories/project_repository.py`
- `krum-backend/app/services/arch_service.py` (new)
- `krum-backend/app/api/v1/projects/routes.py` (add arch sub-routes here)
- `krum-backend/app/schemas/*` (arch payload + version schemas)
- `arch-board/frontend/src/**` (planned removal after cutover)
- `plans/archboard-copy-manifest.md` (new, required before copy)

## Risk Controls Added Upfront
- Race/revert prevention: versioned optimistic concurrency.
- Project state leakage prevention: reset on project switch + keyed remount.
- CSS contamination prevention: `.archboard-scope` prefixed ReactFlow overrides.
- Save safety: skip during hydration and unchanged payloads, local draft fallback.
