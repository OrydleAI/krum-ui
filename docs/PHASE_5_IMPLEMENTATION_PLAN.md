# Phase 5 Implementation Plan: Performance, Error Handling & Animations

## Overview

This document provides detailed implementation plans for the final three Phase 5 items:
1. **Performance Optimizations** - React performance, state management, and stream efficiency
2. **Comprehensive Error Handling** - Robust error recovery and user feedback systems
3. **Smooth Animations and Loading States** - Enhanced UX with Framer Motion and loading indicators

## 1. Performance Optimizations

### 1.1 React Performance Optimizations

#### Component Memoization Strategy
```typescript
// Implement React.memo for expensive components
// File: components/chat/file-tree.tsx
import React, { memo } from 'react'

const FileTreeComponent = ({ files, onFileClick }: FileTreeProps) => {
  // Component logic...
}

export const FileTree = memo(FileTreeComponent, (prevProps, nextProps) => {
  // Custom comparison for files array
  return JSON.stringify(prevProps.files) === JSON.stringify(nextProps.files)
})
```

#### Virtual Scrolling for Large Lists
```typescript
// File: components/chat/virtualized-message-list.tsx
import { FixedSizeList as List } from 'react-window'

export const VirtualizedMessageList = ({ messages }: { messages: Message[] }) => {
  const Row = ({ index, style }: { index: number; style: React.CSSProperties }) => (
    <div style={style}>
      <ChatMessage message={messages[index]} />
    </div>
  )

  return (
    <List
      height={600}
      itemCount={messages.length}
      itemSize={80}
      overscanCount={5}
    >
      {Row}
    </List>
  )
}
```

#### Zustand Selector Optimization
```typescript
// File: lib/stores/optimized-selectors.ts
import { createSelector } from 'zustand'

// Granular selectors to prevent unnecessary re-renders
export const selectFiles = (state: AppState) => state.files
export const selectTodos = (state: AppState) => state.todos
export const selectActiveAgent = (state: AppState) => state.activeAgent

// Memoized complex selectors
export const selectActiveTodos = createSelector(
  [selectTodos],
  (todos) => todos.filter(todo => todo.status !== 'completed')
)

export const selectFileTree = createSelector(
  [selectFiles],
  (files) => buildFileTree(files) // Expensive tree building operation
)
```

### 1.2 Stream Performance Optimizations

#### Debounced State Updates
```typescript
// File: hooks/use-debounced-stream.ts
import { useDebouncedCallback } from 'use-debounce'

export const useDebouncedStreamUpdates = () => {
  const updateFiles = useAppStore(state => state.setFiles)
  const updateTodos = useAppStore(state => state.setTodos)
  
  const debouncedFileUpdate = useDebouncedCallback(
    (files: FileItem[]) => updateFiles(files),
    100 // 100ms debounce
  )
  
  const debouncedTodoUpdate = useDebouncedCallback(
    (todos: TodoItem[]) => updateTodos(todos),
    50 // 50ms debounce for more frequent todo updates
  )
  
  return { debouncedFileUpdate, debouncedTodoUpdate }
}
```

#### Stream Buffer Management
```typescript
// File: lib/langgraph/stream-buffer.ts
export class StreamBuffer {
  private buffer: StreamEvent[] = []
  private maxBufferSize = 1000
  private flushInterval = 100
  
  add(event: StreamEvent) {
    this.buffer.push(event)
    
    if (this.buffer.length >= this.maxBufferSize) {
      this.flush()
    }
  }
  
  flush() {
    const events = this.buffer.splice(0)
    this.processEvents(events)
  }
  
  private processEvents(events: StreamEvent[]) {
    // Batch process events for better performance
    events.forEach(event => this.handleEvent(event))
  }
}
```

#### Memory Leak Prevention
```typescript
// File: hooks/use-stream-cleanup.ts
import { useEffect, useRef } from 'react'

export const useStreamCleanup = () => {
  const streamRef = useRef<AsyncGenerator<StreamEvent> | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  
  useEffect(() => {
    return () => {
      // Cleanup on component unmount
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      
      if (streamRef.current) {
        streamRef.current.return?.(undefined)
      }
    }
  }, [])
  
  return { streamRef, abortControllerRef }
}
```

### 1.3 Bundle Optimization

#### Lazy Loading Strategy
```typescript
// File: components/lazy-components.tsx
import { lazy, Suspense } from 'react'

// Lazy load heavy components
const FileViewer = lazy(() => import('./chat/file-viewer'))
const SubAgentPanel = lazy(() => import('./chat/sub-agent-panel'))
const ToolCallBox = lazy(() => import('./chat/tool-call-box'))

export const LazyFileViewer = (props: any) => (
  <Suspense fallback={<FileViewerSkeleton />}>
    <FileViewer {...props} />
  </Suspense>
)
```

#### Code Splitting Configuration
```typescript
// File: next.config.mjs
const nextConfig = {
  experimental: {
    optimizeCss: true,
    optimizePackageImports: [
      '@langchain/langgraph-sdk',
      'react-syntax-highlighter',
      'framer-motion'
    ]
  },
  webpack: (config) => {
    config.optimization.splitChunks = {
      chunks: 'all',
      cacheGroups: {
        langgraph: {
          test: /[\\/]node_modules[\\/]@langchain[\\/]/,
          name: 'langgraph',
          chunks: 'all',
        },
      },
    }
    return config
  }
}
```

## 2. Comprehensive Error Handling

### 2.1 Stream Error Recovery

#### Automatic Reconnection Strategy
```typescript
// File: lib/langgraph/error-recovery.ts
export class StreamErrorRecovery {
  private maxRetries = 3
  private baseDelay = 1000
  private maxDelay = 10000
  
  async withRetry<T>(
    operation: () => Promise<T>,
    context: string
  ): Promise<T> {
    let lastError: Error
    
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        return await operation()
      } catch (error) {
        lastError = error as Error
        
        if (attempt === this.maxRetries) {
          this.logError(context, lastError, attempt)
          throw lastError
        }
        
        const delay = Math.min(
          this.baseDelay * Math.pow(2, attempt - 1),
          this.maxDelay
        )
        
        await this.sleep(delay)
      }
    }
    
    throw lastError!
  }
  
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
  
  private logError(context: string, error: Error, attempt: number) {
    console.error(`${context} failed after ${attempt} attempts:`, error)
  }
}
```

#### Circuit Breaker Pattern
```typescript
// File: lib/langgraph/circuit-breaker.ts
export class CircuitBreaker {
  private failures = 0
  private lastFailureTime = 0
  private state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED'
  private threshold = 5
  private timeout = 60000 // 1 minute
  
  async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (Date.now() - this.lastFailureTime > this.timeout) {
        this.state = 'HALF_OPEN'
      } else {
        throw new Error('Circuit breaker is OPEN')
      }
    }
    
    try {
      const result = await operation()
      this.onSuccess()
      return result
    } catch (error) {
      this.onFailure()
      throw error
    }
  }
  
  private onSuccess() {
    this.failures = 0
    this.state = 'CLOSED'
  }
  
  private onFailure() {
    this.failures++
    this.lastFailureTime = Date.now()
    
    if (this.failures >= this.threshold) {
      this.state = 'OPEN'
    }
  }
}
```

### 2.2 Error Boundaries and Fallbacks

#### Stream Error Boundary
```typescript
// File: components/errors/stream-error-boundary.tsx
import React, { Component, ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class StreamErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }
  
  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }
  
  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Stream error boundary caught error:', error, errorInfo)
  }
  
  handleRetry = () => {
    this.setState({ hasError: false, error: null })
  }
  
  render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Stream Connection Error
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              {this.state.error?.message || 'An unexpected error occurred with the stream connection.'}
            </p>
            <Button onClick={this.handleRetry} className="gap-2">
              <RefreshCw className="h-4 w-4" />
              Retry Connection
            </Button>
          </CardContent>
        </Card>
      )
    }
    
    return this.props.children
  }
}
```

#### Fallback Components
```typescript
// File: components/errors/fallback-components.tsx
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription } from '@/components/ui/alert'

export const FileTreeFallback = () => (
  <div className="space-y-2">
    <Skeleton className="h-4 w-3/4" />
    <Skeleton className="h-4 w-1/2" />
    <Skeleton className="h-4 w-5/6" />
  </div>
)

export const TodoListFallback = () => (
  <Alert>
    <AlertDescription>
      Unable to load tasks. Please check your connection.
    </AlertDescription>
  </Alert>
)

export const ChatMessageFallback = ({ error }: { error: Error }) => (
  <div className="p-4 border border-destructive/20 rounded-lg bg-destructive/5">
    <p className="text-sm text-destructive">
      Failed to load message: {error.message}
    </p>
  </div>
)
```

### 2.3 User Feedback System

#### Toast Notifications for Errors
```typescript
// File: lib/error-notifications.ts
import { toast } from 'sonner'

export const errorNotifications = {
  streamConnection: (error: Error) => {
    toast.error('Connection Lost', {
      description: 'Attempting to reconnect to the agent stream...',
      action: {
        label: 'Retry',
        onClick: () => window.location.reload()
      }
    })
  },
  
  fileLoad: (filename: string) => {
    toast.error('File Load Error', {
      description: `Unable to load ${filename}. Please try again.`
    })
  },
  
  toolExecution: (toolName: string) => {
    toast.error('Tool Execution Failed', {
      description: `${toolName} encountered an error. Check the details below.`
    })
  }
}
```

## 3. Smooth Animations and Loading States

### 3.1 Framer Motion Integration

#### Page Transitions
```typescript
// File: components/animations/page-transitions.tsx
import { motion, AnimatePresence } from 'framer-motion'

const pageVariants = {
  initial: { opacity: 0, y: 20 },
  in: { opacity: 1, y: 0 },
  out: { opacity: 0, y: -20 }
}

const pageTransition = {
  type: 'tween',
  ease: 'anticipate',
  duration: 0.4
}

export const PageTransition = ({ children }: { children: React.ReactNode }) => (
  <motion.div
    initial="initial"
    animate="in"
    exit="out"
    variants={pageVariants}
    transition={pageTransition}
  >
    {children}
  </motion.div>
)
```

#### Chat Message Animations
```typescript
// File: components/chat/animated-chat-message.tsx
import { motion } from 'framer-motion'

export const AnimatedChatMessage = ({ message, index }: { message: Message, index: number }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: index * 0.1 }}
    className="mb-4"
  >
    <ChatMessage message={message} />
  </motion.div>
)
```

#### File Tree Animations
```typescript
// File: components/chat/animated-file-tree.tsx
import { motion, AnimatePresence } from 'framer-motion'

export const AnimatedFileTree = ({ files }: { files: FileItem[] }) => (
  <AnimatePresence>
    {files.map((file, index) => (
      <motion.div
        key={file.path}
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 10 }}
        transition={{ delay: index * 0.05 }}
      >
        <FileTreeItem file={file} />
      </motion.div>
    ))}
  </AnimatePresence>
)
```

### 3.2 Advanced Loading States

#### Skeleton Components
```typescript
// File: components/loading/skeletons.tsx
import { Skeleton } from '@/components/ui/skeleton'

export const ChatMessageSkeleton = () => (
  <div className="flex gap-3 p-4">
    <Skeleton className="h-8 w-8 rounded-full" />
    <div className="space-y-2 flex-1">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  </div>
)

export const FileTreeSkeleton = () => (
  <div className="space-y-2">
    {Array.from({ length: 5 }).map((_, i) => (
      <div key={i} className="flex items-center gap-2">
        <Skeleton className="h-4 w-4" />
        <Skeleton className="h-4 w-full" />
      </div>
    ))}
  </div>
)
```

#### Progressive Loading States
```typescript
// File: components/loading/progressive-loader.tsx
import { motion } from 'framer-motion'

interface ProgressiveLoaderProps {
  stages: string[]
  currentStage: number
}

export const ProgressiveLoader = ({ stages, currentStage }: ProgressiveLoaderProps) => (
  <div className="space-y-3">
    {stages.map((stage, index) => (
      <motion.div
        key={stage}
        className={`flex items-center gap-3 ${
          index <= currentStage ? 'text-foreground' : 'text-muted-foreground'
        }`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: index * 0.2 }}
      >
        <motion.div
          className={`w-3 h-3 rounded-full ${
            index < currentStage ? 'bg-green-500' :
            index === currentStage ? 'bg-blue-500' : 'bg-gray-300'
          }`}
          animate={index === currentStage ? { scale: [1, 1.2, 1] } : {}}
          transition={{ repeat: Infinity, duration: 1 }}
        />
        <span className="text-sm">{stage}</span>
      </motion.div>
    ))}
  </div>
)
```

#### Streaming Indicators
```typescript
// File: components/loading/streaming-indicator.tsx
import { motion } from 'framer-motion'

export const StreamingIndicator = () => (
  <motion.div className="flex items-center gap-1">
    {[0, 1, 2].map(i => (
      <motion.div
        key={i}
        className="w-2 h-2 bg-blue-500 rounded-full"
        animate={{ opacity: [0.3, 1, 0.3] }}
        transition={{
          duration: 1.2,
          repeat: Infinity,
          delay: i * 0.2
        }}
      />
    ))}
    <span className="ml-2 text-sm text-muted-foreground">Agent is thinking...</span>
  </motion.div>
)
```

## Implementation Timeline

### Week 1: Performance Optimizations
- **Day 1-2**: React.memo and component optimization
- **Day 3-4**: Stream performance and debouncing
- **Day 5**: Bundle optimization and lazy loading

### Week 2: Error Handling
- **Day 1-2**: Stream error recovery and circuit breakers
- **Day 3-4**: Error boundaries and fallback components
- **Day 5**: User feedback and notification system

### Week 3: Animations and Loading States
- **Day 1-2**: Framer Motion integration and page transitions
- **Day 3-4**: Skeleton components and progressive loading
- **Day 5**: Testing and polish

## Testing Strategy

### Performance Testing
```typescript
// File: __tests__/performance/stream-performance.test.ts
import { render, screen } from '@testing-library/react'
import { vi } from 'vitest'

describe('Stream Performance', () => {
  it('should handle high-frequency updates without blocking UI', async () => {
    const mockStream = generateMockStream(1000) // 1000 rapid events
    
    render(<MainChatInterface stream={mockStream} />)
    
    // Measure UI responsiveness
    const startTime = performance.now()
    await processAllStreamEvents(mockStream)
    const endTime = performance.now()
    
    expect(endTime - startTime).toBeLessThan(5000) // Under 5 seconds
  })
})
```

### Error Handling Testing
```typescript
// File: __tests__/error-handling/stream-errors.test.ts
describe('Stream Error Recovery', () => {
  it('should recover from connection failures', async () => {
    const mockFailingStream = createFailingStream()
    
    render(<StreamErrorBoundary><ChatInterface stream={mockFailingStream} /></StreamErrorBoundary>)
    
    expect(screen.getByText(/retry connection/i)).toBeInTheDocument()
  })
})
```

## Success Metrics

### Performance Metrics
- **Bundle Size**: <500KB gzipped for main chunk
- **First Contentful Paint**: <2 seconds
- **Stream Processing**: Handle 100+ events/second without UI blocking
- **Memory Usage**: <50MB for typical session

### Error Handling Metrics
- **Recovery Rate**: >95% successful automatic recovery
- **User Feedback**: <1 second error notification
- **Graceful Degradation**: All features have fallback states

### Animation Metrics
- **Frame Rate**: Maintain 60fps during animations
- **Loading States**: <200ms skeleton appearance
- **Transition Smoothness**: 0.3-0.5 second smooth transitions

This implementation plan provides comprehensive coverage for the final Phase 5 requirements, ensuring a production-ready, performant, and user-friendly LangGraph SDK integration.
