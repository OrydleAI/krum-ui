"use client"

import React, { useState, useCallback, useEffect } from "react"
import { useQueryState } from "nuqs"
import { createClient } from "@/lib/langgraph/client";
import { AppLayout } from "@/components/layout/app-layout"
import { ChatInterface } from "@/components/chat/main-chat-interface"
import { useAuthContext } from "@/providers/langgraph-auth"
import type { SubAgent, TodoItem } from "@/lib/types/agent-state"

export default function ChatPage() {
  const { session } = useAuthContext();
  const [threadId, setThreadId] = useQueryState("thread")
  const [selectedSubAgent, setSelectedSubAgent] = useState<SubAgent | null>(null)
  const [todos, setTodos] = useState<TodoItem[]>([])
  const [files, setFiles] = useState<Record<string, string>>({})
  const [isLoadingThreadState, setIsLoadingThreadState] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  // When the threadId changes, fetch the thread state from the graph server
  useEffect(() => {
    const fetchThreadState = async () => {
      if (!threadId || !session?.accessToken) {
        setTodos([])
        setFiles({})
        setIsLoadingThreadState(false)
        return
      }
      
      setIsLoadingThreadState(true)
      try {
        const client = createClient(session.accessToken);
        const state = await client.threads.getState(threadId);

        if (state.values) {
          const currentState = state.values as {
            todos?: TodoItem[];
            files?: Record<string, string>;
          };
          setTodos(currentState.todos || []);
          setFiles(currentState.files || {});
        }
        console.log('Would fetch thread state for:', threadId)
      } catch (error: any) {
        console.error("Failed to fetch thread state:", error)
        
        // Handle authentication errors
        if (error.status === 401 || error.message?.includes('auth')) {
          setAuthError("Authentication failed. Please refresh and try again.")
        } else if (error.status === 403) {
          setAuthError("Access denied. Please check your permissions.")
        } else {
          setAuthError("Failed to connect to the server.")
        }
        
        setTodos([])
        setFiles({})
      } finally {
        setIsLoadingThreadState(false)
      }
    }
    fetchThreadState()
  }, [threadId, session?.accessToken]);

  const handleNewThread = useCallback(() => {
    setThreadId(null)
    setSelectedSubAgent(null)
    setTodos([])
    setFiles({})
    setAuthError(null)
  }, [setThreadId])

  const handleTodosUpdate = useCallback((newTodos: TodoItem[]) => {
    setTodos(newTodos)
  }, [])

  const handleFilesUpdate = useCallback((newFiles: Record<string, string>) => {
    setFiles(newFiles)
  }, [])

  return (
    <AppLayout>
      <ChatInterface 
        threadId={threadId}
        selectedSubAgent={selectedSubAgent}
        setThreadId={setThreadId}
        setSelectedSubAgent={setSelectedSubAgent}
        onTodosUpdate={handleTodosUpdate}
        onFilesUpdate={handleFilesUpdate}
        onNewThread={handleNewThread}
        isLoadingThreadState={isLoadingThreadState}
        todos={todos}
        files={files}
        authError={authError}
      />
    </AppLayout>
  )
}
