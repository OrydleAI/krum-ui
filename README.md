# Krum AI - Multi-Agent Software Development Team System

[![Next.js](https://img.shields.io/badge/Next.js-15.2.4-black?style=flat&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?style=flat&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.1.9-38bdf8?style=flat&logo=tailwindcss)](https://tailwindcss.com/)
[![React](https://img.shields.io/badge/React-19-61dafb?style=flat&logo=react)](https://react.dev/)
[![LangGraph](https://img.shields.io/badge/LangGraph-SDK-orange?style=flat&logo=langchain)](https://langchain.com/)

> **📋 Architecture Migration**: This app is transitioning to UI + BFF (Backend for Frontend) only. All business logic moves to [krum-backend](../krum-backend/). See [Migration Plan](../docs/MIGRATION_PLAN_NEXTJS_FASTAPI.md) for details.

## Frontend Role (Post-Migration)

- **UI + Orchestration** - React components, Zustand stores, client hooks
- **NextAuth (Identity)** - OAuth flows, session cookies, login screens
- **BFF Layer** - Read session, forward requests to FastAPI, protect backend
- **LangGraph Direct** - Chat streaming via SDK (unchanged, direct to LangGraph server)
- **No business logic** - FastAPI decides all truth, Next.js is traffic cop

## 🚀 Project Overview

Krum AI is a sophisticated multi-agent software development team system powered by LangGraph that orchestrates AI agents to transform user requirements into complete project specifications. The system follows a structured workflow with real-time streaming updates and comprehensive state management.

## 🎯 Core Workflow

```mermaid
graph LR
    A[User Input] --> B[Supervisor]
    B --> C[Product Manager]
    C --> D[Architect]
    D --> E[Engineer]
    E --> F[FINISH]
```

### Agent Roles (krum-langgraph)
- **🧠 Supervisor**: Coordinates workflow, routes to appropriate agents, handles revisions
- **📋 Product Manager (PM)**: Gathers requirements, defines success criteria and constraints
- **🏗️ Architect**: Designs system architecture, tech stack, and data flow
- **🔧 Engineer**: Plans implementation, code structure, and testing strategy

## 🛠️ Tech Stack

### Frontend Framework
- **Next.js 15.2.4** - React framework with App Router and Turbopack
- **React 19** - Latest React with concurrent features
- **TypeScript 5** - Type-safe development

### LangGraph Integration
- **@langchain/langgraph-sdk** - Official LangGraph SDK for TypeScript
- **@langchain/core** - Core LangChain utilities for message handling
- **Real-time Streaming** - Live agent communication via WebSocket streams
- **Thread Management** - Persistent conversation threads with state

### Daytona Sandbox Integration ⚡ NEW
- **@daytonaio/sdk** - Daytona TypeScript SDK for remote development environments
- **Read-Only File System** - View and navigate sandbox files with full folder support
- **Sandbox Lifecycle** - Automatic creation, connection, and management
- **Progress**: Phase 1 Complete (20%) - Backend infrastructure fully operational

### UI & Styling
- **Tailwind CSS 4.1.9** - Utility-first CSS framework
- **Shadcn/UI** - Modern React component library with Radix UI primitives
- **Lucide React** - Beautiful icon library
- **Framer Motion** - Smooth animations and transitions
- **Next Themes** - Dark/light mode support

### State Management & Forms
- **Zustand** - Lightweight state management for UI and agent state
- **React Hook Form** - Performant form handling
- **Zod** - Schema validation and type safety
- **Immer** - Immutable state updates

### Development & Performance
- **ESLint** - Code linting and formatting
- **React Resizable Panels** - Flexible layout components
- **React Markdown** - Rich markdown rendering with syntax highlighting
- **Nuqs** - URL state synchronization

## ArchBoard Integration (2026-02-11)

ArchBoard is integrated into `Krum-ui` as an internal workspace package and exposed in chat as the `Arch` tab.

### Source Of Truth
- Package: `Krum-ui/packages/archboard`
- Host integration:
  - `Krum-ui/components/chat/arch-tab.tsx`
  - `Krum-ui/components/chat/main-chat-interface.tsx`
  - `Krum-ui/lib/actions/arch.ts`
  - `Krum-ui/lib/api/fastapi-client.ts`
- During transfer, treat `arch-board/frontend/src` as legacy/reference. New integration work should target `@krum/archboard`.

### Package/Workspace Wiring
- Root uses npm workspaces: `Krum-ui/package.json` -> `"workspaces": ["packages/*"]`.
- Arch package manifest: `Krum-ui/packages/archboard/package.json` (`name: "@krum/archboard"`).
- `react` and `react-dom` stay at root app level; package uses peer dependencies.
- Required style imports (loaded by host):
  - `@xyflow/react/dist/style.css`
  - `@krum/archboard/styles/reactflow-overrides.css`

### Backend Contract (Project-Level Arch Canvas)
- `GET /api/v1/projects/{project_id}/arch`
- `PUT /api/v1/projects/{project_id}/arch`
- DB columns on `projects`:
  - `arch_canvas_data` (`JSONB`)
  - `arch_canvas_version` (`INTEGER`)
- Save uses optimistic concurrency with `base_version`.
- Conflict behavior is `409 version_conflict` with exactly one client retry.
- Payload is v2-native: `version`, `nodes`, `edges`, `views`, `activeViewId` (sticky notes are persisted per-view at `views.<viewId>.stickyNotes`).
- Edge labels are persisted in `arch_canvas_data.edges.<edgeId>.name` (optional, trimmed, max 60 chars).
- View-specific layout and collapsed group state are persisted in `arch_canvas_data.views.<viewId>.layout` and `arch_canvas_data.views.<viewId>.groupState`.
- Edge direction is preserved by handles per axis (LR supports `right->left`, `left->right`, `right->right`, and `left->left`; TB supports `bottom->top` and `top->bottom`).

### Styling Guardrails
- ReactFlow overrides are scoped under `.archboard-scope`.
- ArchBoard theme tokens are defined in scoped overrides to prevent missing-variable rendering regressions.
- Arch canvas includes a bottom-right JSON download control to export the current workflow payload.

### UX Persistence
- Chat workspace tab selection (`files/scrum/arch/preview`) and chat panel collapse/expand are persisted in frontend UI state.
- Arch tab uses local project-scoped cache for instant reopen and performs background DB sync to reconcile newer server versions.

### Transfer Guide
- See `../docs/ARCHBOARD_TRANSFER_HELP.md` for the full old-to-new mapping and maintenance guide.

## Agent Runtime Toggle (ArchBoard Dev Mode)

Use `NEXT_PUBLIC_ENABLE_AGENT_RUNTIME` to switch between full runtime and ArchBoard-focused mode:

- `true` (or missing): LangGraph threads/streaming and sandbox features are enabled.
- `false`: LangGraph thread creation/state/streaming is disabled, sandbox creation is blocked from Krum-ui paths, and chat send/new-thread actions are disabled with in-app notices.

Example in `.env.local`:

```bash
NEXT_PUBLIC_ENABLE_AGENT_RUNTIME=false
```

This mode is intended for frontend ArchBoard development when LangGraph and sandbox services are not available.

## 📁 Project Structure

```
krum-ai/
├── app/                          # Next.js App Router
│   ├── globals.css              # Global styles and theme variables
│   ├── layout.tsx               # Root layout with providers
│   ├── page.tsx                 # Homepage with project creation
│   ├── client-layout.tsx        # Client-side layout wrapper
│   └── chat/                    # Chat interface application
│       └── page.tsx             # Main chat interface page
├── components/                   # React components
│   ├── chat/                    # Chat-related components
│   │   ├── canvas-tab.tsx       # Document editor with markdown support
│   │   ├── chat-messages.tsx    # Message display with tool calls
│   │   ├── file-explorer.tsx    # Project file tree navigation
│   │   ├── main-chat-interface.tsx  # Three-panel chat layout
│   │   ├── markdown-content.tsx  # Rich markdown rendering
│   │   ├── scrum-tab.tsx        # Kanban board integration
│   │   ├── sub-agent-indicator.tsx  # Agent execution indicators
│   │   ├── sub-agent-panel.tsx  # Detailed agent inspection
│   │   ├── thread-history.tsx   # Conversation thread management
│   │   ├── todo-list.tsx        # Real-time todo synchronization
│   │   ├── tool-call-box.tsx    # Tool execution visualization
│   │   └── workflow-progress.tsx    # Agent workflow stepper
│   ├── homepage/                # Homepage components
│   │   ├── file-upload-modal.tsx   # Project file upload
│   │   ├── homepage.tsx         # Main homepage layout
│   │   └── tools-modal.tsx      # AI agent capabilities
│   ├── layout/                  # Layout components
│   │   ├── app-layout.tsx       # Main application wrapper
│   │   └── sidebar.tsx          # Collapsible navigation
│   ├── loading/                 # Loading states
│   │   ├── loading-states.tsx   # Reusable loading components
│   │   └── project-creation-loading.tsx  # Multi-step creation flow
│   ├── providers/               # Context providers
│   │   ├── client-layout.tsx    # Client provider wrapper
│   │   └── toast-provider.tsx   # Toast notification system
│   ├── scrum/                   # Scrum board components
│   │   ├── add-story-modal.tsx  # Story creation interface
│   │   ├── kanban-board.tsx     # Drag-and-drop board
│   │   ├── kanban-column.tsx    # Board column management
│   │   ├── story-card.tsx       # User story cards
│   │   └── story-modal.tsx      # Story details and editing
│   ├── shared/                  # Reusable components
│   │   ├── agent-avatar.tsx     # Agent profile displays
│   │   ├── chat-message.tsx     # Message bubble components
│   │   ├── file-upload-zone.tsx # Drag-and-drop file upload
│   │   ├── project-card.tsx     # Project overview cards
│   │   └── workflow-progress.tsx    # Progress visualization
│   ├── theme-provider.tsx       # Theme management
│   └── ui/                      # Shadcn/UI components (40+ components)
├── deep-agents-ui/              # Deep Agents reference implementation
│   ├── components.json          # Shadcn/UI configuration
│   ├── package.json             # Separate Next.js project
│   └── src/                     # Deep Agents source code
├── docs/                        # Technical documentation
│   ├── DEEP_AGENTS_ACTUAL_IMPLEMENTATION.md
│   ├── LANGGRAPH_SDK_INTEGRATION_GUIDE.md
│   ├── PHASE_5_IMPLEMENTATION_PLAN.md
│   └── QUICK_IMPLEMENTATION_GUIDE.md
├── hooks/                       # Custom React hooks
│   ├── use-mobile.ts           # Mobile breakpoint detection
│   ├── use-toast.ts            # Toast notification hook
│   └── useChat.ts              # LangGraph chat integration
├── lib/                         # Utilities and configuration
│   ├── utils.ts                 # Utility functions
│   ├── langgraph/              # LangGraph SDK configuration
│   │   ├── client.ts           # LangGraph client setup
│   │   ├── config.ts           # Environment configuration
│   │   └── types.ts            # TypeScript type definitions
│   ├── stores/                 # Zustand state management
│   │   └── app-store.ts        # Application state stores
│   └── types/                  # Type definitions
│       └── agent-state.ts      # Agent and workflow types
├── providers/                   # Application providers
│   └── langgraph-auth.tsx      # LangGraph authentication
├── public/                      # Static assets
└── styles/                      # Additional stylesheets
```

## 🎨 Design System

### Color Palette
- **Primary**: `oklch(0.205 0 0)` (Dark) / `oklch(0.985 0 0)` (Light)
- **Secondary**: `oklch(0.97 0 0)` (Light) / `oklch(0.269 0 0)` (Dark)
- **Background**: White / Dark gray
- **Cards**: Clean white / Dark cards with subtle borders

### Typography
- **Fonts**: Work Sans (headings), Open Sans (body)
- **Scale**: text-sm to text-2xl hierarchy
- **Weights**: 400 (normal), 500 (medium), 600 (semibold), 700 (bold)

### Spacing & Layout
- **Padding**: Consistent p-4, p-6, p-8
- **Gaps**: gap-2, gap-4, gap-6 throughout
- **Borders**: rounded-xl for cards, rounded-lg for buttons
- **Shadows**: shadow-sm for cards, shadow-lg for modals

## 🏗️ Architecture

### LangGraph Integration
The application uses the official LangGraph SDK for real-time agent communication:

#### Stream-Based Communication
```typescript
// Real-time agent streaming with LangGraph SDK
import { useStream } from "@langchain/langgraph-sdk/react"

const { stream, startStream } = useStream({
  deployment,
  config: {
    configurable: {
      thread_id: threadId,
      agent_id: deployment.agentId
    }
  }
})

// Process streaming updates for todos, files, and messages
useEffect(() => {
  if (stream) {
    stream.forEach((chunk) => {
      // Handle real-time state updates
      onUpdateEvent(chunk)
    })
  }
}, [stream])
```

### State Management
The application uses Zustand for state management with multiple specialized stores:

#### App Store (`/lib/stores/app-store.ts`)
```typescript
// User management and preferences
useUserStore: {
  profile: UserProfile;
  preferences: {
    theme: "light" | "dark";
    sidebarCollapsed: boolean;
  };
  setProfile: (profile) => void;
  setPreferences: (preferences) => void;
}

// Project and conversation management  
useProjectStore: {
  projects: Project[];
  activeProject: Project | null;
  messages: Message[];
  fileContents: Record<string, string>;
  todos: TodoItem[];
}

// UI state management
useUIStore: {
  sidebarCollapsed: boolean;
  activeTab: string;
  currentAgent: AgentRole;
  darkMode: boolean;
}

// Agent workflow tracking
useAgentStore: {
  workflowStep: WorkflowStep;
  subAgents: SubAgent[];
  toolCalls: ToolCall[];
  setWorkflowStep: (step) => void;
}
```

### Component Architecture

#### Chat Interface Components
- **MainChatInterface**: Three-panel layout with resizable panels
- **ChatMessages**: Real-time message display with tool call visualization
- **SubAgentPanel**: Detailed agent execution inspection
- **FileExplorer**: Project file tree with real-time updates
- **TodoList**: Synchronized task management from agent memory

#### LangGraph Integration Patterns
- **useChat Hook**: Manages stream lifecycle and state synchronization
- **Thread Management**: Persistent conversation threads with state restoration
- **Agent State Extraction**: Real-time todos and files from agent memory
- **Error Recovery**: Automatic retry with exponential backoff

#### Thread-First Initial Message Bootstrap (2026-02)
- Homepage creates `project + thread` before navigation.
- Homepage stores initial prompt in two places:
  - Zustand: `useProjectStore.pendingInitialMessages[threadId]`
  - `sessionStorage`: `pendingInitial:<threadId>` fallback for reload edge cases.
- Chat route owns reconciliation before first send:
  - Checks LangGraph thread state for existing human message hash.
  - Uses session marker `initial-sent:<threadId>:<messageHash>` to prevent resend in-session.
- Chat interface owns first-send UX:
  - Auto-dispatches pending initial payload for the active thread.
  - Marks success only after run creation ack / persistence reconciliation.
  - Shows retry UI on timeout/failure.
- Stream resume and stop policy:
  - Stores latest run in `resume:<threadId>` and clears stale keys when run is not active.
  - Manual stop sets `stopped:<threadId>`; auto-reconnect is blocked until user resumes/sends again.

### Backend Integration (SWE_AGENT)

The frontend is designed to work with the SWE_AGENT backend LangGraph server, which uses a Human-in-the-Loop (HITL) workflow for approval-based agent orchestration.

#### Agent Types
The system supports 10 specialized agents:
- **manager** - Coordinates workflow and routes to appropriate agents
- **analyst** - Analyzes requirements and creates project briefs
- **pm** - Creates Product Requirements Documents (PRD)
- **ux_expert** - Designs user experience flows
- **architect** - Designs technical architecture
- **planner** - Plans implementation strategy
- **scrum_master** - Manages sprint planning
- **po** - Product Owner validation
- **programmer** - Implements features
- **qa** - Quality assurance and testing

#### Workflow Status States
The workflow progresses through these states:
```typescript
type WorkflowStatus =
  | "idle" | "initializing" | "initiated" | "coordinating"
  | "analyzing" | "analyzed"
  | "planning" | "planned"
  | "designing" | "designed"
  | "architecting" | "architected"
  | "scrum_planning" | "scrum_planned"
  | "po_validation" | "po_validated"
  | "programming" | "programmed"
  | "qa_review" | "qa_reviewed"
  | "awaiting_approval" | "approved" | "rejected"
  | "completed" | "error" | "paused"
```

#### Interrupt Handling
The backend uses LangGraph's `interrupt()` function to pause workflow for user approval:

```typescript
// Frontend detects interrupts from stream state
interface Interrupt {
  id: string;
  value: InterruptData;
  resumable: boolean;
  ns?: string[];
}

interface InterruptData {
  type: 'approval' | 'edit' | 'review' | 'validation';
  agent: AgentType;
  question: string;
  content?: string;
  full_content?: string;
  context?: Record<string, any>;
}
```

**Resuming from Interrupts:**
```typescript
// Approve interrupt
await stream.submit(null, { 
  command: { resume: true } 
});

// Reject with feedback
await stream.submit(null, { 
  command: { resume: { approved: false, feedback: "..." } } 
});
```

#### Key Frontend Hooks

**useChat Hook** (`/hooks/useChat.ts`)
- Connects to LangGraph stream
- Detects and manages interrupts
- Provides `approveInterrupt()` and `rejectInterrupt()` methods
- Tracks `currentAgent` and `workflowStatus`

**useAgentState Hook** (`/hooks/use-agent-state.ts`)
- Extracts agent state from stream data
- Maps backend types to frontend display types
- Provides agent output content extraction

#### Type Definitions (`/lib/types/agent-state.ts`)
All types are synchronized with the backend `EnhancedAgentState`:
- `AgentType` - Agent type enum
- `WorkflowStatus` - Workflow state enum
- `InterruptData` - Interrupt payload structure
- `ApprovalCheckpoint` - UI checkpoint for approvals
- `StreamStateType` - Streaming state structure

## 🚀 Getting Started

### Prerequisites
- **Node.js** 18+ (recommended: 20+)
- **npm**, **pnpm**, or **yarn** package manager
- **LangGraph Cloud** account (for agent communication)

### Environment Setup

1. **Clone the repository**
```bash
git clone <repository-url>
cd krum-ai/frontend
```

2. **Install dependencies**
```bash
npm install
# or
pnpm install
# or  
yarn install
```

3. **Configure environment variables**
```bash
# Create .env.local file
cp .env.example .env.local

# Add your LangGraph configuration
NEXT_PUBLIC_LANGGRAPH_API_URL=your-langgraph-endpoint
NEXT_PUBLIC_LANGSMITH_API_KEY=your-api-key
NEXT_PUBLIC_AGENT_ID=your-agent-id

# FastAPI Backend URL (required for BFF layer)
FASTAPI_URL=http://localhost:8000

# Database (for NextAuth adapter)
DATABASE_URL=postgresql://user:pass@localhost:5432/krum

# NextAuth
NEXTAUTH_SECRET=your-secret-here
NEXTAUTH_URL=http://localhost:3000
```

4. **Start development server**
```bash
npm run dev
# or
pnpm dev
# or
yarn dev
```

5. **Open browser**
Navigate to [http://localhost:3000](http://localhost:3000)

### Development Tools

#### Running the Deep Agents Reference
```bash
cd deep-agents-ui
pnpm install
pnpm dev --turbopack
```

#### Building for Production
```bash
npm run build
pnpm build
```

#### Code Quality
```bash
npm run lint    # ESLint checking
pnpm lint      # Type checking and linting
```

## 🎭 User Interface Features

### Homepage
- **Center Chat Input**: Large, prominent input for project descriptions
- **File Upload Zone**: Drag-and-drop interface with GitHub integration
- **Tools Modal**: Grid of AI agent capabilities and tools
- **Project Navigation**: Recent projects with status and activity indicators

### Chat Interface
- **Real-time Agent Communication**: Live streaming with LangGraph SDK
- **Three-Panel Layout**: Chat, canvas/files, and scrum board
- **Sub-Agent Inspection**: Detailed view of agent execution and tool calls
- **Thread Management**: Persistent conversation threads with history
- **Document Canvas**: Live markdown editing with syntax highlighting
- **File Explorer**: Real-time project file tree updates
- **Todo Synchronization**: Tasks extracted from agent memory state
- **Preview Feature**: Live application preview with port-based iframe rendering ⚡ NEW

### Preview Tab
- **Port-Based Preview**: Enter any port number to preview running applications
- **Daytona Integration**: Automatically generates preview URLs using sandbox IDs
- **Iframe Display**: In-app preview with fallback to new tab for iframe restrictions
- **Common Ports**: Quick reference for React (3000), Node.js (8080), Flask (5000), and more
- **Real-time Updates**: Live reload when switching between different ports

### Scrum Board
- **Kanban Layout**: Four-column board (Backlog, To Do, In Progress, Done)
- **Drag & Drop**: Smooth story movement with @dnd-kit
- **Story Cards**: Rich cards with priority, assignee, and tags
- **Filtering & Search**: Advanced filtering by multiple criteria
- **Real-time Updates**: Stories synchronized with agent workflow

### Advanced Features
- **Agent Workflow Progress**: Visual stepper showing current development phase
- **Tool Call Visualization**: Real-time display of agent tool executions
- **Error Recovery**: Automatic retry mechanisms with user feedback
- **Performance Optimizations**: Virtual scrolling and debounced updates
- **Theme System**: Light/dark mode with OKLCH color space

### Responsive Design
- **Desktop**: Full three-panel layout with resizable panels
- **Tablet**: Adaptive layout with modal overlays and touch optimization
- **Mobile**: Single-column flow with bottom navigation and swipe gestures

## 🎯 Agent Workflow

### 1. Business Analyst Phase
- Analyzes user requirements and market context
- Researches competitors and industry best practices
- Creates comprehensive project briefs with stakeholder analysis
- Identifies business goals and success metrics

### 2. Product Manager Phase  
- Develops detailed Product Requirements Document (PRD)
- Defines user stories and acceptance criteria
- Prioritizes features by business value and user impact
- Plans product roadmap with release milestones

### 3. UX Expert Phase
- Designs user experience flows and interaction patterns
- Creates wireframes and user interface specifications
- Defines accessibility requirements and usability guidelines
- Establishes design systems and component libraries

### 4. Technical Architect Phase
- Designs scalable system architecture and data models
- Selects appropriate technology stack and frameworks
- Creates technical specifications and API designs
- Defines security, performance, and deployment requirements

### Real-time Workflow Features
- **Stream-based Updates**: Live progress updates via LangGraph SDK
- **Agent Handoffs**: Seamless transitions between agent phases
- **State Persistence**: Workflow state maintained across sessions
- **Parallel Processing**: Multiple agents can work simultaneously
- **Tool Integration**: Agents use specialized tools for their domain expertise

## 🔧 Development

### Project Scripts
```bash
# Development
npm run dev          # Start development server
pnpm dev            # Start with pnpm (recommended)

# Production
npm run build       # Build for production
npm run start       # Start production server

# Quality Assurance
npm run lint        # ESLint checking
npm run type-check  # TypeScript type checking
```

### LangGraph Integration

#### Setting Up Agent Communication
```typescript
// lib/langgraph/config.ts
export const getConfig = () => ({
  agentId: process.env.NEXT_PUBLIC_AGENT_ID,
  apiUrl: process.env.NEXT_PUBLIC_LANGGRAPH_API_URL,
  apiKey: process.env.NEXT_PUBLIC_LANGSMITH_API_KEY
})

// Usage in components
const { stream, startStream } = useStream({
  deployment: getConfig(),
  config: { configurable: { thread_id: threadId } }
})
```

#### Custom Hooks for Chat
```typescript
// hooks/useChat.ts - LangGraph integration
export function useChat(threadId, onTodosUpdate, onFilesUpdate) {
  const { stream, startStream } = useStream(/* config */)
  
  // Handle real-time updates from agents
  const processStreamUpdate = useCallback((chunk) => {
    // Extract todos and files from agent memory
    // Update UI state with debounced updates
  }, [])
  
  return { sendMessage, stream, error, retryConnection }
}
```

### Performance Optimizations

#### Component Memoization
- Strategic use of `React.memo` for expensive components
- Custom comparison functions for complex props
- Virtualized scrolling for large message lists

#### State Management
- Debounced updates for real-time streams
- Granular Zustand selectors to prevent unnecessary re-renders
- Immutable updates with Immer integration

#### Bundle Optimization
- Lazy loading for Monaco Editor and heavy components
- Code splitting with Next.js automatic optimization
- Tree shaking for unused UI components

## 🎨 Theme System

The application supports both light and dark modes with a sophisticated color system using OKLCH color space for better perceptual uniformity.

### Theme Toggle
Users can switch between themes via the user profile dropdown in the sidebar.

### Custom Properties
All colors are defined as CSS custom properties in `/app/globals.css` for easy theming and maintenance.

## 📱 Performance & UX Optimizations

### Real-time Performance
- **Stream Debouncing**: 50-100ms debounced updates for smooth UX
- **Virtual Scrolling**: Efficient rendering of large message histories
- **Optimistic Updates**: Immediate UI feedback before server confirmation
- **Memory Management**: Automatic cleanup of old threads and messages

### Loading States & Animations
- **Framer Motion**: Smooth transitions between agent phases
- **Skeleton Loading**: Progressive content loading with placeholders
- **Error Boundaries**: Graceful error handling with recovery options
- **Retry Mechanisms**: Exponential backoff for failed connections

### Accessibility
- **Keyboard Navigation**: Full keyboard support for all interfaces
- **Screen Reader Support**: ARIA labels and semantic HTML
- **Focus Management**: Proper focus handling in modals and panels
- **Color Contrast**: WCAG 2.1 AA compliance for all themes

### Browser Compatibility
- **Modern Browsers**: Chrome 90+, Firefox 88+, Safari 14+
- **Progressive Enhancement**: Core functionality works without JavaScript
- **Responsive Design**: Mobile-first design with touch optimization

## 🤝 Contributing

### Development Workflow
1. **Fork the repository** and clone your fork
2. **Create a feature branch** (`git checkout -b feature/amazing-feature`)
3. **Follow coding standards** (ESLint + TypeScript)
4. **Test your changes** thoroughly
5. **Commit your changes** (`git commit -m 'Add amazing feature'`)
6. **Push to the branch** (`git push origin feature/amazing-feature`)
7. **Open a Pull Request** with detailed description

### Code Standards
- **TypeScript**: Strict mode enabled, proper type definitions
- **ESLint**: Follow configured rules for code quality
- **Component Structure**: Use function components with proper hooks
- **State Management**: Use Zustand for global state, local state for UI
- **Styling**: Tailwind CSS with utility-first approach

### Testing Guidelines
- **Unit Tests**: Test utility functions and hooks
- **Integration Tests**: Test component interactions
- **E2E Tests**: Test complete user workflows
- **Accessibility Tests**: Verify WCAG compliance

## 📚 Documentation

### Technical Documentation
- **[Deep Agents Implementation](./docs/DEEP_AGENTS_ACTUAL_IMPLEMENTATION.md)** - Real implementation patterns
- **[LangGraph Integration Guide](./docs/LANGGRAPH_SDK_INTEGRATION_GUIDE.md)** - SDK usage and best practices
- **[Phase 5 Implementation Plan](./docs/PHASE_5_IMPLEMENTATION_PLAN.md)** - Advanced features roadmap
- **[ArchBoard Transfer Help](../docs/ARCHBOARD_TRANSFER_HELP.md)** - Standalone `arch-board` to `@krum/archboard` migration map

### API References
- **[LangGraph SDK](https://langchain.com/langgraph)** - Official documentation
- **[Shadcn/UI](https://ui.shadcn.com/)** - Component library documentation
- **[Zustand](https://github.com/pmndrs/zustand)** - State management guide

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support & Resources

### Getting Help
- **GitHub Issues**: Report bugs and request features
- **Documentation**: Check the `/docs` folder for detailed guides
- **LangGraph Support**: Official LangChain community resources

### Useful Links
- **[LangGraph Documentation](https://langchain.com/langgraph)** - Official framework docs
- **[Next.js App Router](https://nextjs.org/docs/app)** - Framework documentation
- **[Tailwind CSS](https://tailwindcss.com/docs)** - Styling framework
- **[Shadcn/UI Components](https://ui.shadcn.com/)** - Component library

---

**Built with ❤️ using LangGraph, Next.js, and modern web technologies**

*Last updated: September 2025 - Reflects current frontend architecture with LangGraph integration and updated agent workflow (Analyst → PM → UX Expert → Architect)*
