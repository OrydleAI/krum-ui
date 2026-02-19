# Krum-ui Test List

## Scope Summary
Frontend test coverage for `Krum-ui` (Next.js 15, App Router).
Tracks unit, component, and E2E scenarios across chat, stream processing, arch tab, stores, and backend contract wrappers.

---

## How to Read This List

| Column | Meaning |
|---|---|
| Status | `[x]` passing · `[ ]` not written · `[~]` partial / quarantined |
| Area | Feature surface |
| Layer | `unit` · `component` · `e2e` |
| File/Path | Relative path inside `Krum-ui/` |
| Scenario | One behavior tested |
| Command/Marker | Exact run command or Vitest project flag |
| Notes | Owner, tag, or extra context |

---

## Coverage Checklist

### lib/utils — Existing (node env)

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [x] | File tree sync | unit | lib/utils/file-tree-sync.test.ts | canonical DeepAgents mutation tool detection | `npm run test:unit` | Active |
| [x] | File tree sync | unit | lib/utils/file-tree-sync.test.ts | legacy/extended mutation aliases | `npm run test:unit` | Active |
| [x] | File tree sync | unit | lib/utils/file-tree-sync.test.ts | write/edit/delete path extraction | `npm run test:unit` | Active |
| [x] | File tree sync | unit | lib/utils/file-tree-sync.test.ts | file array path extraction for replace tool | `npm run test:unit` | Active |
| [x] | File tree sync | unit | lib/utils/file-tree-sync.test.ts | alternate arg key path extraction | `npm run test:unit` | Active |
| [x] | File tree sync | unit | lib/utils/file-tree-sync.test.ts | ignores non-mutation tools | `npm run test:unit` | Active |
| [x] | Tool calls | unit | lib/utils/tool-calls.test.ts | (existing suite) | `npm run test:unit` | Active |
| [x] | Subagent events | unit | lib/utils/subagent-events.test.ts | (existing suite) | `npm run test:unit` | Active |
| [x] | File tree cache | unit | lib/utils/file-tree-cache.test.ts | (existing suite) | `npm run test:unit` | Active |
| [x] | File tree update | unit | lib/utils/file-tree-update.test.ts | (existing suite) | `npm run test:unit` | Active |
| [x] | File tree | unit | lib/utils/file-tree.test.ts | (existing suite) | `npm run test:unit` | Active |

---

### Chat Bootstrap — Initial Message Idempotency

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [x] | Chat bootstrap | unit | lib/utils/initial-message.test.ts | normalizeInitialMessage trims whitespace and normalizes line endings | `npm run test:unit` | Active |
| [x] | Chat bootstrap | unit | lib/utils/initial-message.test.ts | hashInitialMessage is deterministic and 8-char hex | `npm run test:unit` | Active |
| [x] | Chat bootstrap | unit | lib/utils/initial-message.test.ts | hash is idempotent across whitespace variants | `npm run test:unit` | Active |
| [x] | Chat bootstrap | unit | lib/utils/initial-message.test.ts | storage key builders return unique non-colliding prefixes | `npm run test:unit` | Active |

---

### Stream / Tool-call Processing — Extended Suites

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [x] | Stream processing | unit | tests/unit/tool-calls-extended.test.ts | extended tool call scenarios | `npm run test:unit` | Active |
| [x] | Subagent events | unit | tests/unit/subagent-events-extended.test.ts | extended subagent event routing | `npm run test:unit` | Active |
| [x] | File tree sync | unit | tests/unit/file-tree-sync-extended.test.ts | optimistic add/delete/diff scenarios | `npm run test:unit` | Active |

---

### useChat Pure Utility Functions

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [x] | useChat utils | unit | tests/unit/useChat-utils.test.ts | getErrorMessage classifies 401/404/CORS/network errors | `npm run test:unit` | Active |
| [x] | useChat utils | unit | tests/unit/useChat-utils.test.ts | isRetryableError detects network/fetch/connection errors | `npm run test:unit` | Active |
| [x] | useChat utils | unit | tests/unit/useChat-utils.test.ts | stopped marker set/get/clear via sessionStorage | `npm run test:unit` | Active |
| [x] | useChat utils | unit | tests/unit/useChat-utils.test.ts | isActiveTaskStatus recognises pending/running/in_progress/queued | `npm run test:unit` | Active |

---

### Backend Contract Wrappers

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [x] | FastAPI client | unit | lib/api/fastapi-client.test.ts | makes GET to correct URL with auth headers | `npm run test:unit` | Active |
| [x] | FastAPI client | unit | lib/api/fastapi-client.test.ts | throws FastAPIError with status and detail on non-2xx | `npm run test:unit` | Active |
| [x] | FastAPI client | unit | lib/api/fastapi-client.test.ts | skips auth headers when skipAuth is true | `npm run test:unit` | Active |
| [x] | FastAPI client | unit | lib/api/fastapi-client.test.ts | returns null data for 204 no-content without calling json() | `npm run test:unit` | Active |
| [x] | FastAPI client | unit | lib/api/fastapi-client.test.ts | throws ArchVersionConflictClientError on 409 | `npm run test:unit` | Active |
| [x] | FastAPI client | unit | lib/api/fastapi-client.test.ts | convenience methods (Get/Post/Put/Delete) delegate correctly | `npm run test:unit` | Active |
| [x] | Projects action | unit | lib/actions/projects.test.ts | createProject returns project on success | `npm run test:unit` | Active |
| [x] | Projects action | unit | lib/actions/projects.test.ts | sandbox creation failure doesn't block project creation | `npm run test:unit` | Active |
| [x] | Projects action | unit | lib/actions/projects.test.ts | createProject surfaces FastAPIError detail | `npm run test:unit` | Active |
| [x] | Projects action | unit | lib/actions/projects.test.ts | getProject returns 'Project not found' on 404 | `npm run test:unit` | Active |
| [x] | Projects action | unit | lib/actions/projects.test.ts | deleteProject returns success | `npm run test:unit` | Active |
| [x] | Threads action | unit | lib/actions/threads.test.ts | createThreadInProject sends correct payload | `npm run test:unit` | Active |
| [x] | Threads action | unit | lib/actions/threads.test.ts | createThread returns 'Project not found' on 404 | `npm run test:unit` | Active |
| [x] | Threads action | unit | lib/actions/threads.test.ts | getLatestThreadForProject picks is_latest=true | `npm run test:unit` | Active |
| [x] | Threads action | unit | lib/actions/threads.test.ts | updateThreadActivity is a no-op returning success | `npm run test:unit` | Active |
| [x] | Arch action | unit | lib/actions/arch.test.ts | getProjectArch returns data on success | `npm run test:unit` | Active |
| [x] | Arch action | unit | lib/actions/arch.test.ts | saveProjectArch returns conflict payload on 409 | `npm run test:unit` | Active |
| [x] | Arch action | unit | lib/actions/arch.test.ts | saveProjectArch surfaces error on FastAPIError | `npm run test:unit` | Active |

---

### Stores — App, UI, Project, Agent

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [x] | App store | unit | tests/unit/app-store.test.ts | useUserStore — setProfile, setPreferences merge | `npm run test:unit` | Active |
| [x] | App store | unit | tests/unit/app-store.test.ts | useProjectStore — addProject, setActiveProject, addThread | `npm run test:unit` | Active |
| [x] | App store | unit | tests/unit/app-store.test.ts | useProjectStore.claimInitialDispatch idempotency | `npm run test:unit` | Active |
| [x] | App store | unit | tests/unit/app-store.test.ts | useUIStore — tab, sidebar, modal, dark mode | `npm run test:unit` | Active |
| [x] | App store | unit | tests/unit/app-store.test.ts | useAgentStore — workflowStep, isProcessing | `npm run test:unit` | Active |
| [x] | Arch cache store | unit | tests/unit/arch-cache-store.test.ts | setProjectCache stores and overwrites | `npm run test:unit` | Active |
| [x] | Arch cache store | unit | tests/unit/arch-cache-store.test.ts | clearProjectCache removes entry, keeps others | `npm run test:unit` | Active |
| [x] | LangGraph store | unit | tests/unit/langgraph-store.test.ts | addThread/deleteThread/updateThread lifecycle | `npm run test:unit` | Active |
| [x] | LangGraph store | unit | tests/unit/langgraph-store.test.ts | stream state set/clear | `npm run test:unit` | Active |
| [x] | LangGraph store | unit | tests/unit/langgraph-store.test.ts | branching addBranch/setActiveBranch | `npm run test:unit` | Active |
| [x] | Scrum store | unit | tests/unit/scrum-store.test.ts | addStory/updateStory/deleteStory/moveStory | `npm run test:unit` | Active |
| [x] | Scrum store | unit | tests/unit/scrum-store.test.ts | filter by assignee/priority/tags | `npm run test:unit` | Active |
| [x] | File system store | unit | tests/unit/file-system-store.test.ts | file tree CRUD, operations, search, cleanup | `npm run test:unit` | Active |

---

### Component Tests

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [x] | Example | component | tests/component/example.test.tsx | placeholder component renders name | `npm run test:component` | Active |
| [x] | ArchTab | component | tests/component/arch-tab.test.tsx | shows loading spinner while fetching | `npm run test:component` | Active |
| [x] | ArchTab | component | tests/component/arch-tab.test.tsx | shows error state with retry button on load failure | `npm run test:component` | Active |
| [x] | ArchTab | component | tests/component/arch-tab.test.tsx | shows 'select a project' placeholder when no projectId | `npm run test:component` | Active |
| [x] | ArchTab | component | tests/component/arch-tab.test.tsx | renders canvas after successful load | `npm run test:component` | Active |
| [x] | ArchTab | component | tests/component/arch-tab.test.tsx | displays conflict warning banner when save conflict occurs | `npm run test:component` | Active |
| [ ] | MainChatInterface | component | tests/component/main-chat-interface.test.tsx | renders loading state before project data resolves | `npm run test:component` | Planned |
| [ ] | MainChatInterface | component | tests/component/main-chat-interface.test.tsx | runtime-disabled flag blocks submit | `npm run test:component` | Planned |

---

### E2E Smoke (Playwright)

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [~] | Chat flow | e2e | tests/e2e/chat.spec.ts | project creation page loads | `npm run test:e2e` | Placeholder/skipped — needs auth setup |
| [~] | Chat flow | e2e | tests/e2e/chat.spec.ts | chat page loads with thread list | `npm run test:e2e` | Placeholder/skipped — needs auth setup |
| [~] | Arch tab flow | e2e | tests/e2e/arch-tab.spec.ts | arch tab renders without crash | `npm run test:e2e` | Placeholder/skipped — needs project fixture |

---

### Route Handlers (App Router API)

| Status | Area | Layer | File/Path | Scenario | Command/Marker | Notes |
|---|---|---|---|---|---|---|
| [ ] | API route | unit | tests/unit/routes/preview-url-route.test.ts | `GET /api/preview/url` validates and sanitizes URL input | `npm run test:component` | Planned |
| [ ] | API route | unit | tests/unit/routes/projects-project-id-route.test.ts | `GET /api/projects/[projectId]` forwards auth and handles 404 | `npm run test:component` | Planned |
| [ ] | API route | unit | tests/unit/routes/sandbox-status-route.test.ts | `GET /api/sandbox/[sandboxId]/status` returns normalized state payload | `npm run test:component` | Planned |
| [ ] | API route | unit | tests/unit/routes/sandbox-files-read-route.test.ts | `POST /api/sandbox/[sandboxId]/files/read` validates path and propagates backend errors | `npm run test:component` | Planned |
| [ ] | API route | unit | tests/unit/routes/sandbox-files-tree-route.test.ts | `GET /api/sandbox/[sandboxId]/files/tree` maps tree response and empty folders | `npm run test:component` | Planned |

---

## Planned Next Additions
1. Auth/session test helper so E2E tests can skip the login UI.
2. `tests/component/main-chat-interface.test.tsx` — runtime-disabled guard + loading state.
3. Route-handler tests under `tests/unit/routes/` for active `app/api/**` endpoints.
4. Backend DB integration tests (Step B — requires test database).
---

## Change Log

| Date | Change | Author |
|---|---|---|
| 2026-02-19 | Initial scaffold — lib/utils suites documented, planned surfaces identified | setup |
| 2026-02-19 | Full audit — all implemented suites marked [x], new entries added for actions/stores/components | audit |


