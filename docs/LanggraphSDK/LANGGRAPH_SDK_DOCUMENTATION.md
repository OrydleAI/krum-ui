# LangGraph SDK Implementation Documentation

## Overview

This document provides comprehensive documentation for the LangGraph SDK integration in the Krum AI application. The implementation follows a pure UI client architecture pattern, where all agent orchestration occurs on the LangGraph deployment server, and the frontend serves as a streaming interface.

## Architecture Principles

### Pure UI Client Pattern
- **No Agent Logic in Frontend**: All agent behavior, tool calls, and decision-making happens on the LangGraph server
- **Streaming Interface**: Frontend consumes real-time streams from LangGraph deployment
- **State Extraction**: UI components extract and display agent state from stream events
- **Zero Server Logic**: Frontend contains no backend agent orchestration code

### Deep Agents UI Pattern Replication
The implementation exactly replicates the Deep Agents interface patterns:
- **File System**: Hierarchical file tree extracted from agent memory state
- **Todo Management**: Bottom-positioned task list with status grouping
- **Sub-Agent Monitoring**: Real-time agent status indicators and detailed panels
- **Tool Call Visualization**: Expandable tool execution displays

## Core Components

### 1. LangGraph Client (`lib/langgraph/client.ts`)

```typescript
// Purpose: Connection wrapper to LangGraph deployment
// Key Features:
// - Authentication handling
// - Stream management
// - Thread persistence
// - Connection recovery

export class LangGraphClient {
  constructor(deploymentUrl: string, apiKey?: string)
  createThread(): Promise<Thread>
  getThread(threadId: string): Promise<Thread>
  stream(threadId: string, input: any): AsyncGenerator<StreamEvent>
  invoke(threadId: string, input: any): Promise<any>
}
```

### 2. Enhanced Chat Hook (`hooks/use-langgraph-chat.ts`)

```typescript
// Purpose: Stream processing and state extraction
// Key Features:
// - Real-time message streaming
// - Agent state extraction from nodeData
// - File system updates from agent memory
// - Todo extraction from agent workflows
// - Sub-agent monitoring
// - Tool call visualization

interface LangGraphChatState {
  messages: Message[]
  files: FileItem[]
  todos: TodoItem[]
  subAgents: SubAgent[]
  toolCalls: ToolCall[]
  isLoading: boolean
  error: Error | null
}
```

### 3. File System Components

#### File Tree (`components/chat/file-tree.tsx`)
```typescript
// Purpose: Hierarchical file explorer for canvas
// Data Source: nodeData.files from agent memory state
// Features:
// - Folder/file structure display
// - Real-time updates via handleUpdateEvent
// - Click-to-view functionality
// - Deep Agents UI pattern replication

interface FileItem {
  path: string
  type: 'file' | 'folder'
  content?: string
  children?: FileItem[]
}
```

#### File Viewer (`components/chat/file-viewer.tsx`)
```typescript
// Purpose: Modal file content viewer with syntax highlighting
// Features:
// - Syntax highlighting for multiple languages
// - Modal display triggered by file tree clicks
// - Real-time content updates from agent modifications
```

### 4. Todo Management (`components/chat/todo-list.tsx`)

```typescript
// Purpose: Bottom-positioned task management
// Data Source: nodeData.todos extracted from agent workflows
// Features:
// - Status-based grouping (pending, in_progress, completed)
// - Drop-up history interface
// - Real-time task updates
// - Collapsible sections

interface TodoItem {
  id: string
  text: string
  status: 'pending' | 'in_progress' | 'completed'
  createdAt: string
  completedAt?: string
}
```

### 5. Sub-Agent System

#### Sub-Agent Indicator (`components/chat/sub-agent-indicator.tsx`)
```typescript
// Purpose: Real-time agent status display
// Data Source: nodeData.subAgents from stream events
// Features:
// - Agent activity indicators
// - Status badges (active, idle, processing)
// - Click to expand detailed panel

interface SubAgent {
  id: string
  name: string
  role: string
  status: 'active' | 'idle' | 'processing' | 'error'
  lastActivity: string
}
```

#### Sub-Agent Panel (`components/chat/sub-agent-panel.tsx`)
```typescript
// Purpose: Detailed agent monitoring and control
// Features:
// - Agent input/output streams
// - Tool execution history
// - Performance metrics
// - Manual intervention controls
```

### 6. Tool Call Visualization (`components/chat/tool-call-box.tsx`)

```typescript
// Purpose: Tool execution display with expandable details
// Data Source: nodeData.toolCalls from agent workflows
// Features:
// - Tool name and parameters display
// - Execution status indicators
// - Expandable result sections
// - Error handling and retry options

interface ToolCall {
  id: string
  name: string
  parameters: Record<string, any>
  result?: any
  status: 'pending' | 'running' | 'completed' | 'error'
  startTime: string
  endTime?: string
}
```

## State Management Integration

### Enhanced Zustand Stores

#### ProjectStore Updates
```typescript
interface ProjectStore {
  // Existing properties...
  
  // LangGraph additions
  threads: Thread[]
  activeThreadId: string | null
  threadHistory: ThreadHistoryItem[]
  
  // Actions
  setActiveThread: (threadId: string) => void
  addThread: (thread: Thread) => void
  updateThreadHistory: (history: ThreadHistoryItem[]) => void
}
```

#### Agent State Types
```typescript
interface AgentState {
  files: FileItem[]
  todos: TodoItem[]
  subAgents: SubAgent[]
  toolCalls: ToolCall[]
  memory: Record<string, any>
  workflow: WorkflowStep[]
}
```

## Stream Event Processing

### Event Types and Handlers

```typescript
// Stream event processing in use-langgraph-chat.ts
const handleUpdateEvent = (event: StreamEvent) => {
  switch (event.event) {
    case 'on_chat_model_stream':
      // Handle message streaming
      updateMessages(event.data)
      break
      
    case 'on_tool_start':
      // Handle tool execution start
      addToolCall(event.data)
      break
      
    case 'on_tool_end':
      // Handle tool execution completion
      updateToolCall(event.data)
      break
      
    case 'values':
      // Handle agent state updates
      if (event.data.nodeData) {
        extractAgentState(event.data.nodeData)
      }
      break
  }
}

const extractAgentState = (nodeData: any) => {
  // Extract file system from agent memory
  const files = nodeData.files || []
  setFiles(files)
  
  // Extract todos from agent workflows
  const todos = nodeData.todos || []
  setTodos(todos)
  
  // Extract sub-agent information
  const subAgents = nodeData.subAgents || []
  setSubAgents(subAgents)
  
  // Extract tool calls
  const toolCalls = nodeData.toolCalls || []
  setToolCalls(toolCalls)
}
```

## UI Integration Points

### Canvas Integration
- **Files Tab**: Replaces previous Canvas tab as default active tab
- **File Tree**: Displays agent-generated file structure
- **File Viewer**: Modal viewer for file contents
- **Real-time Updates**: Files update automatically as agents modify them

### Sidebar Integration
- **Thread History**: Dropdown showing recent conversations
- **Thread Persistence**: URL state management with thread IDs
- **Navigation**: Seamless switching between threads

### Chat Interface Integration
- **Message Streaming**: Real-time message display with typing indicators
- **Tool Visualization**: Expandable tool call boxes within message flow
- **Sub-Agent Status**: Inline agent activity indicators
- **Error Handling**: Graceful stream error recovery and user feedback

## Authentication and Security

### API Key Management
```typescript
// Environment configuration
const LANGGRAPH_DEPLOYMENT_URL = process.env.NEXT_PUBLIC_LANGGRAPH_DEPLOYMENT_URL
const LANGGRAPH_API_KEY = process.env.NEXT_PUBLIC_LANGGRAPH_API_KEY

// Client initialization with authentication
const client = new LangGraphClient(LANGGRAPH_DEPLOYMENT_URL, LANGGRAPH_API_KEY)
```

### Thread Security
- Thread IDs are UUID-based for security
- User authentication required for thread access
- No sensitive data stored in frontend state

## Performance Considerations

### Stream Management
- Automatic connection recovery on network issues
- Backpressure handling for high-volume streams
- Memory cleanup on component unmount

### State Optimization
- Zustand selectors for granular re-renders
- React.memo for expensive components
- Debounced state updates for rapid events

### File System Optimization
- Lazy loading for large file trees
- Virtual scrolling for extensive file lists
- Caching strategies for frequently accessed files

## Error Handling

### Stream Error Recovery
```typescript
const handleStreamError = (error: Error) => {
  console.error('Stream error:', error)
  setError(error)
  
  // Attempt reconnection
  setTimeout(() => {
    reconnectStream()
  }, 1000)
}
```

### User Feedback
- Toast notifications for connection issues
- Fallback UI states for failed streams
- Manual retry options for failed operations

## Testing Strategy

### Unit Tests
- Hook testing with mock streams
- Component testing with agent state scenarios
- Store testing with state transitions

### Integration Tests
- Full stream flow testing
- Agent state extraction validation
- UI interaction testing

### Performance Tests
- Stream processing benchmarks
- Memory usage monitoring
- UI responsiveness validation

## Deployment Requirements

### Environment Variables
```bash
# Required for LangGraph SDK connection
NEXT_PUBLIC_LANGGRAPH_DEPLOYMENT_URL=your-deployment-url
NEXT_PUBLIC_LANGGRAPH_API_KEY=your-api-key

# Optional for enhanced features
NEXT_PUBLIC_ENABLE_DEBUG_LOGGING=false
NEXT_PUBLIC_STREAM_TIMEOUT=30000
```

### Build Configuration
```javascript
// next.config.mjs additions
const nextConfig = {
  // Enable streaming for LangGraph
  experimental: {
    serverComponentsExternalPackages: ['@langchain/langgraph-sdk']
  }
}
```

## Migration Guide

### From Mock Implementation
1. **Remove Mock Delays**: Replace setTimeout-based chat simulation
2. **Update Message Format**: Convert existing message structure to LangGraph format
3. **Preserve Chat History**: Migrate existing chat data to thread format
4. **Update Agent Selection**: Map current agent types to LangGraph configurations

### State Migration
```typescript
// Migration utility for existing chat data
const migrateChatToThread = (existingChat: ChatMessage[]): Thread => {
  return {
    id: generateThreadId(),
    messages: existingChat.map(convertToLangGraphMessage),
    metadata: extractChatMetadata(existingChat),
    createdAt: new Date().toISOString()
  }
}
```

## Best Practices

### Stream Handling
- Always handle stream errors gracefully
- Implement connection recovery mechanisms
- Use appropriate loading states during streaming

### State Management
- Extract agent state consistently from nodeData
- Use selectors to optimize re-renders
- Maintain clean separation between UI and agent state

### UI Patterns
- Follow Deep Agents UI patterns exactly
- Maintain responsive design principles
- Implement smooth transitions between states

### Error Boundaries
```typescript
// Wrap LangGraph components in error boundaries
<ErrorBoundary fallback={<StreamErrorFallback />}>
  <MainChatInterface />
</ErrorBoundary>
```

## Troubleshooting

### Common Issues

1. **Stream Connection Failures**
   - Verify deployment URL and API key
   - Check network connectivity
   - Review browser console for errors

2. **Agent State Not Updating**
   - Ensure handleUpdateEvent is properly processing nodeData
   - Verify extraction functions are called correctly
   - Check for missing event type handlers

3. **File System Not Displaying**
   - Confirm files are present in nodeData.files
   - Verify file tree component is receiving updates
   - Check for proper file structure formatting

4. **Tool Calls Not Visible**
   - Ensure tool events are being captured
   - Verify tool call extraction from stream events
   - Check tool call component rendering logic

### Debug Logging
```typescript
// Enable debug logging for stream events
const DEBUG_LOGGING = process.env.NODE_ENV === 'development'

if (DEBUG_LOGGING) {
  console.log('Stream event:', event)
  console.log('Extracted state:', { files, todos, subAgents, toolCalls })
}
```

## Future Enhancements

### Planned Features
- Enhanced file system with search and filtering
- Advanced todo management with drag-and-drop
- Agent performance analytics and metrics
- Collaborative features for multi-user environments

### Extension Points
- Custom tool call visualizations
- Additional agent state extractors
- Enhanced error recovery mechanisms
- Performance optimization plugins

This documentation serves as the complete guide for understanding, maintaining, and extending the LangGraph SDK integration in Krum AI.
