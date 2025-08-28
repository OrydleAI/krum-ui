# Krum AI - Multi-Agent Software Development Team System

[![Next.js](https://img.shields.io/badge/Next.js-15.2.4-black?style=flat&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?style=flat&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.1.9-38bdf8?style=flat&logo=tailwindcss)](https://tailwindcss.com/)
[![React](https://img.shields.io/badge/React-19-61dafb?style=flat&logo=react)](https://react.dev/)

## 🚀 Project Overview

Krum AI is a sophisticated multi-agent software development team system that orchestrates AI agents to transform user requirements into complete project specifications. The system follows a structured workflow: User Input → Business Analyst → Product Manager → Technical Architect → Scrum Master → Implementation Dashboard.

## 🎯 Core Workflow

```mermaid
graph LR
    A[User Input] --> B[Business Analyst]
    B --> C[Product Manager]
    C --> D[Technical Architect]
    D --> E[Scrum Master]
    E --> F[Implementation Dashboard]
```

### Agent Roles
- **📊 Business Analyst**: Analyzes requirements and creates comprehensive project briefs
- **📋 Product Manager**: Develops detailed Product Requirements Documents (PRDs)
- **🏗️ Technical Architect**: Designs system architecture and technical specifications
- **🎯 Scrum Master**: Breaks down requirements into actionable user stories

## 🛠️ Tech Stack

### Frontend Framework
- **Next.js 15.2.4** - React framework with App Router
- **React 19** - Latest React with concurrent features
- **TypeScript 5** - Type-safe development

### UI & Styling
- **Tailwind CSS 4.1.9** - Utility-first CSS framework
- **Shadcn/UI** - Modern React component library
- **Lucide React** - Beautiful icon library
- **Framer Motion** - Smooth animations and transitions

### State Management
- **Zustand** - Lightweight state management
- **React Hook Form** - Form state management
- **Zod** - Schema validation

### Development Tools
- **ESLint** - Code linting
- **Autoprefixer** - CSS vendor prefixes
- **PostCSS** - CSS processing

## 📁 Project Structure

```
krum-ai/
├── app/                          # Next.js App Router
│   ├── globals.css              # Global styles and theme
│   ├── layout.tsx               # Root layout component
│   ├── page.tsx                 # Homepage
│   └── chat/                    # Chat interface pages
│       └── page.tsx
├── components/                   # React components
│   ├── chat/                    # Chat-related components
│   │   ├── canvas-tab.tsx       # Document editor tab
│   │   ├── chat-messages.tsx    # Message display
│   │   ├── main-chat-interface.tsx  # Main chat layout
│   │   ├── scrum-tab.tsx        # Kanban board tab
│   │   └── workflow-progress.tsx    # Workflow stepper
│   ├── homepage/                # Homepage components
│   │   ├── file-upload-modal.tsx   # File upload functionality
│   │   ├── homepage.tsx         # Main homepage
│   │   └── tools-modal.tsx      # AI tools selection
│   ├── layout/                  # Layout components
│   │   ├── app-layout.tsx       # Main app wrapper
│   │   └── sidebar.tsx          # Navigation sidebar
│   ├── loading/                 # Loading states
│   │   ├── loading-states.tsx   # Reusable loading components
│   │   └── project-creation-loading.tsx  # Project creation flow
│   ├── scrum/                   # Scrum board components
│   │   ├── add-story-modal.tsx  # Story creation modal
│   │   ├── kanban-board.tsx     # Main kanban board
│   │   ├── kanban-column.tsx    # Board columns
│   │   ├── story-card.tsx       # User story cards
│   │   └── story-modal.tsx      # Story details modal
│   ├── shared/                  # Reusable components
│   │   ├── agent-avatar.tsx     # Agent avatars
│   │   ├── chat-message.tsx     # Chat message display
│   │   ├── file-upload-zone.tsx # File upload interface
│   │   ├── project-card.tsx     # Project list cards
│   │   └── workflow-progress.tsx    # Progress indicator
│   └── ui/                      # Shadcn/UI components
├── lib/                         # Utilities and stores
│   ├── utils.ts                 # Utility functions
│   └── stores/                  # Zustand stores
│       ├── app-store.ts         # Main application state
│       └── scrum-store.ts       # Scrum board state
├── hooks/                       # Custom React hooks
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

### State Management
The application uses Zustand for state management with multiple stores:

#### App Store (`/lib/stores/app-store.ts`)
```typescript
// User management
useUserStore: {
  profile: UserProfile
  setProfile: (profile) => void
}

// Project management  
useProjectStore: {
  projects: Project[]
  activeProject: Project | null
  fileContents: Record<string, string>
}

// UI state
useUIStore: {
  sidebarCollapsed: boolean
  activeTab: string
  currentAgent: AgentType
  darkMode: boolean
}

// Agent workflow
useAgentStore: {
  workflowStep: WorkflowStep
  setWorkflowStep: (step) => void
}
```

#### Scrum Store (`/lib/stores/scrum-store.ts`)
```typescript
useScrumStore: {
  stories: Story[]
  columns: Column[]
  filters: FilterState
  dragState: DragState
}
```

### Component Architecture

#### Layout Components
- **AppLayout**: Main application wrapper with sidebar and content area
- **Sidebar**: Collapsible navigation with smooth animations
- **WorkflowProgress**: Visual progress indicator for agent workflow

#### Feature Components
- **MainChatInterface**: Three-panel chat layout with agent selection
- **CanvasTab**: Document editor with markdown support
- **ScrumTab**: Kanban board with drag-and-drop functionality
- **ProjectCreationLoading**: Multi-step loading with progress indication

## 🚀 Getting Started

### Prerequisites
- **Node.js** 18+ 
- **npm**, **pnpm**, or **yarn**

### Installation

1. **Clone the repository**
```bash
git clone <repository-url>
cd krum-ai
```

2. **Install dependencies**
```bash
npm install
# or
pnpm install
# or  
yarn install
```

3. **Start development server**
```bash
npm run dev
# or
pnpm dev
# or
yarn dev
```

4. **Open browser**
Navigate to [http://localhost:3000](http://localhost:3000)

## 🎭 User Interface Features

### Homepage
- **Center Chat Input**: Large, prominent input for project descriptions
- **File Upload**: Drag-and-drop interface with GitHub integration
- **Tools Modal**: Grid of AI agent tools and capabilities
- **Project Navigation**: Recent projects with status indicators

### Chat Interface
- **Multi-Agent Chat**: Seamless conversation with different AI agents
- **Document Canvas**: Live markdown editing with preview
- **Workflow Progress**: Visual indication of current development stage
- **Agent Switching**: Automatic progression through development workflow

### Scrum Board
- **Kanban Layout**: Four-column board (Backlog, To Do, In Progress, Done)
- **Drag & Drop**: Smooth story movement between columns
- **Story Cards**: Rich cards with priority, assignee, and tags
- **Filtering**: Advanced filtering by multiple criteria

### Responsive Design
- **Desktop**: Full three-panel layout with collapsible sidebar
- **Tablet**: Adaptive layout with modal overlays
- **Mobile**: Single-column flow with bottom navigation

## 🎯 Agent Workflow

### 1. Business Analyst Phase
- Analyzes user requirements
- Researches market trends and competitors
- Creates comprehensive project brief
- Identifies stakeholders and needs

### 2. Product Manager Phase  
- Develops detailed Product Requirements Document
- Defines user stories and acceptance criteria
- Prioritizes features by business value
- Plans product roadmap

### 3. Technical Architect Phase
- Designs scalable system architecture
- Selects appropriate technology stack
- Creates technical specifications
- Defines security and performance requirements

### 4. Scrum Master Phase
- Breaks requirements into user stories
- Estimates story points and plans sprints
- Creates actionable task breakdown
- Sets up project tracking

## 🔧 Development

### Running Tests
```bash
npm run test
# or
pnpm test
```

### Building for Production
```bash
npm run build
# or  
pnpm build
```

### Linting
```bash
npm run lint
# or
pnpm lint
```

## 🎨 Theme System

The application supports both light and dark modes with a sophisticated color system using OKLCH color space for better perceptual uniformity.

### Theme Toggle
Users can switch between themes via the user profile dropdown in the sidebar.

### Custom Properties
All colors are defined as CSS custom properties in `/app/globals.css` for easy theming and maintenance.

## 📱 Performance Optimizations

- **Lazy Loading**: Heavy components like Monaco Editor are loaded on demand
- **Code Splitting**: Automatic code splitting with Next.js
- **Optimistic Updates**: Immediate UI updates for better UX
- **Memoization**: Strategic use of React.memo and useMemo
- **Virtual Scrolling**: For long chat histories and large lists

## 🔧 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes
4. Commit your changes (`git commit -m 'Add amazing feature'`)
5. Push to the branch (`git push origin feature/amazing-feature`)
6. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For questions, issues, or feature requests:
- Open an issue on GitHub
- Check the documentation
- Review existing discussions

---

**Built with ❤️ by the Krum AI team**
