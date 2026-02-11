# ArchBoard Transfer Help (Standalone -> Krum Integration)

## Purpose
This guide is for engineers who previously worked in `arch-board/frontend` and now need to maintain the integrated ArchBoard inside Krum.

## TL;DR
- ArchBoard UI is no longer a standalone frontend runtime for Krum usage.
- The integrated source of truth is `Krum-ui/packages/archboard` (published internally as `@krum/archboard`).
- Host app (`Krum-ui`) owns loading/saving project data and optimistic concurrency handling.
- Backend persistence is project-level via `/api/v1/projects/{project_id}/arch`.

## What Changed
### Old (standalone arch-board)
- Canvas package and app shell were coupled.
- API calls could happen from canvas internals.
- Styling assumptions depended on standalone app theme setup.

### New (Krum integration)
- Canvas is extracted as workspace package: `@krum/archboard`.
- `ArchWorkflowCanvas` is API-agnostic; host controls data fetch/save.
- Arch tab lifecycle and conflict handling are implemented in `Krum-ui/components/chat/arch-tab.tsx`.
- ReactFlow styles are scoped with `.archboard-scope`.
- Dashboard/group CSS tokens are defined in scoped overrides to avoid missing-variable rendering issues.

## Package Layout
### Source of truth
- `Krum-ui/packages/archboard/src/**`

### Host integration
- `Krum-ui/components/chat/arch-tab.tsx` (load/import/save/retry/reset)
- `Krum-ui/components/chat/main-chat-interface.tsx` (lazy-loaded `Arch` tab)
- `Krum-ui/lib/actions/arch.ts` (server actions)
- `Krum-ui/lib/api/fastapi-client.ts` (`archApi` + conflict error mapping)
- `Krum-ui/app/chat/page.tsx` (global style imports for ReactFlow + overrides)

### Backend
- `krum-backend/app/api/v1/projects/routes.py`
- `krum-backend/app/services/arch_service.py`
- `krum-backend/app/schemas/arch.py`
- `krum-backend/db/migrations/20260211104500_add_arch_canvas_columns_to_projects.sql`

## Old -> New Mapping
| Concern | Old Location | New Location |
|---|---|---|
| Canvas runtime | `arch-board/frontend/src/components/WorkflowCanvas/*` | `Krum-ui/packages/archboard/src/components/WorkflowCanvas/*` |
| Context menu | `arch-board/frontend/src/components/ContextMenu/*` | `Krum-ui/packages/archboard/src/components/ContextMenu/*` |
| Store/actions | `arch-board/frontend/src/stores/*` | `Krum-ui/packages/archboard/src/stores/*` |
| Hooks/utils/types/constants | `arch-board/frontend/src/{hooks,utils,types,constants}` | `Krum-ui/packages/archboard/src/{hooks,utils,types,constants}` |
| ReactFlow overrides | `arch-board/frontend/src/styles/reactflow-overrides.css` | `Krum-ui/packages/archboard/src/styles/reactflow-overrides.css` |
| API persistence wiring | Standalone service calls | `Krum-ui/lib/actions/arch.ts` + `Krum-ui/lib/api/fastapi-client.ts` |
| UI entrypoint | Standalone app shell | `Krum-ui/components/chat/arch-tab.tsx` |

The full copied file set is tracked in `plans/archboard-copy-manifest.md`.

## API and Persistence Contract (Current)
### Endpoints
- `GET /api/v1/projects/{project_id}/arch`
- `PUT /api/v1/projects/{project_id}/arch`

### DB fields
- `projects.arch_canvas_data JSONB NOT NULL DEFAULT '{}'::jsonb`
- `projects.arch_canvas_version INTEGER NOT NULL DEFAULT 0`

### Write semantics
- Request includes `base_version`.
- Server enforces optimistic concurrency.
- On stale write: `409` with `error = "version_conflict"`, `current_version`, and `current_data`.
- Client retries once only; if second `409`, keep local draft and show warning.

## How The Arch Tab Works Now
1. Tab mount/project switch resets ArchBoard store state.
2. Host fetches latest payload/version from backend.
3. Host imports workflow into `ArchWorkflowCanvas` via ref.
4. Autosave is enabled only after hydration completes.
5. Save uses `base_version` and updates local version on success.
6. Unmount/project switch calls `forceSaveNow()` before teardown.

## Styling Rules You Must Keep
- Always load:
  - `@xyflow/react/dist/style.css`
  - `@krum/archboard/styles/reactflow-overrides.css`
- Keep ArchBoard rendered under `.archboard-scope`.
- Do not introduce unscoped `.react-flow__*` overrides in app-global CSS.

## Agent Runtime Toggle (ArchBoard Dev Mode)
Use this when you want to work on ArchBoard UI without requiring LangGraph and sandbox runtime services.

### Env Variable
- `NEXT_PUBLIC_ENABLE_AGENT_RUNTIME`

### Default Behavior
- If the variable is missing, behavior is treated as `true` (runtime enabled).
- Falsy values recognized as disabled: `false`, `0`, `off`, `no`.

### Enabled (`true` or missing)
- Existing behavior remains:
  - LangGraph thread creation/fetch/streaming active.
  - Sandbox creation paths active.

### Disabled (`false`)
- LangGraph runtime paths are blocked in `Krum-ui`:
  - No auto thread creation from initial message.
  - No LangGraph thread state fetch.
  - No new thread creation action.
  - Chat send is disabled.
- Sandbox paths are blocked in `Krum-ui`:
  - Project auto-sandbox create is skipped.
  - Manual sandbox create action returns disabled error.
  - `POST /api/sandbox/create` returns disabled response (`503`).
- UI remains intact:
  - Chat panel shows runtime-disabled notice.
  - Sandbox-dependent panel/tabs show disabled notice.
  - Arch tab still loads and saves via project arch API.

### Local Usage
Add to `Krum-ui/.env.local`:

```bash
NEXT_PUBLIC_ENABLE_AGENT_RUNTIME=false
```

After changing this variable, restart the Next.js dev server.

## Where To Make Future Changes
- New canvas behavior/UI changes: `Krum-ui/packages/archboard`.
- Data contract/API behavior: `krum-backend` arch route/service/schema.
- Tab lifecycle/save UX: `Krum-ui/components/chat/arch-tab.tsx`.
- Do not build new Krum-facing features in `arch-board/frontend/src`.

## Quick Validation Checklist
- Arch tab renders in chat and can create/edit nodes, edges, groups, sticky notes.
- Save persists across refresh.
- Project switch does not leak previous project canvas state.
- Conflict flow respects single retry.
- Styles show borders/controls/edges correctly (no transparent missing-token UI).
