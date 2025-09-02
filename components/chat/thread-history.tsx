/**
 * Thread History Component
 * Displays list of conversation threads with search and filtering
 */

"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
import { formatDistanceToNow } from "date-fns"
import { Search, MessageSquare, Clock, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { createClient } from "@/lib/langgraph/client"
import { useAuthContext } from "@/providers/langgraph-auth"
import { getConfig } from "@/lib/langgraph/config"
import { extractStringFromMessageContent } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"

interface ThreadHistoryProps {
  onThreadSelect: (threadId: string) => void
  currentThreadId?: string | null
}

interface Thread {
  id: string
  title: string
  createdAt: Date
  updatedAt: Date
}

export function ThreadHistory({ onThreadSelect, currentThreadId }: ThreadHistoryProps) {
  const { toast } = useToast()
  const { session } = useAuthContext()
  const [threads, setThreads] = useState<Thread[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const deployment = useMemo(() => getConfig(), [])

  const fetchThreads = useCallback(async () => {
    if (!deployment?.deploymentUrl || !session?.accessToken) return
    setIsLoading(true)
    try {
      const client = createClient(session.accessToken)
      const response = await client.threads.search({
        limit: 30,
        sortBy: "created_at",
        sortOrder: "desc",
      })
      const threadList: Thread[] = response.map((thread: any) => {
        let displayContent = `Thread ${thread.thread_id.slice(0, 8)}`
        try {
          if (
            thread.values &&
            typeof thread.values === "object" &&
            "messages" in thread.values
          ) {
            const messages = (thread.values as any).messages
            if (Array.isArray(messages) && messages.length > 0) {
              displayContent = extractStringFromMessageContent(messages[0])
            }
          }
        } catch (error) {
          console.warn(
            `Failed to get first message for thread ${thread.thread_id}:`,
            error,
          )
        }
        return {
          id: thread.thread_id,
          title: displayContent,
          createdAt: new Date(thread.created_at),
          updatedAt: new Date(thread.updated_at || thread.created_at),
        } as Thread
      })
      setThreads(
        threadList.sort(
          (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
        ),
      )
    } catch (error) {
      console.error("Failed to fetch threads:", error)
    } finally {
      setIsLoading(false)
    }
  }, [deployment?.deploymentUrl, session?.accessToken])

  useEffect(() => {
    fetchThreads()
  }, [fetchThreads, currentThreadId])

  const groupedThreads = useMemo(() => {
    const groups: Record<string, Thread[]> = {
      today: [],
      yesterday: [],
      week: [],
      older: [],
    }
    const now = new Date()
    threads.forEach((thread) => {
      const diff = now.getTime() - thread.updatedAt.getTime()
      const days = Math.floor(diff / (1000 * 60 * 60 * 24))
      if (days === 0) groups.today.push(thread)
      else if (days === 1) groups.yesterday.push(thread)
      else if (days < 7) groups.week.push(thread)
      else groups.older.push(thread)
    })
    return groups
  }, [threads])

  const filteredThreads = useMemo(() => {
    if (!searchQuery) return threads
    return threads.filter(thread =>
      thread.title.toLowerCase().includes(searchQuery.toLowerCase())
    )
  }, [threads, searchQuery])

  const handleThreadClick = (threadId: string) => {
    onThreadSelect(threadId)
  }

  return (
    <div className="flex flex-col h-full bg-card border rounded-lg">
      {/* Header */}
      <div className="p-4 border-b">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-sm">Chat History</h3>
        </div>
        
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-8 text-sm"
          />
        </div>
      </div>

      {/* Connection Status */}
      {!session?.accessToken && (
        <div className="p-4 text-center text-sm text-muted-foreground">
          <div className="animate-pulse">Connecting...</div>
        </div>
      )}

      {/* Thread List */}
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {isLoading ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              Loading threads...
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground text-sm">
              {searchQuery ? "No conversations found" : "No conversations yet"}
            </div>
          ) : searchQuery ? (
            // Show filtered results without grouping when searching
            filteredThreads.map((thread) => (
              <ThreadItem
                key={thread.id}
                thread={thread}
                isActive={currentThreadId === thread.id}
                onClick={() => handleThreadClick(thread.id)}
              />
            ))
          ) : (
            // Show grouped threads when not searching
            <>
              {groupedThreads.today.length > 0 && (
                <div className="mb-4">
                  <h4 className="text-xs font-medium text-muted-foreground mb-2 px-2">Today</h4>
                  {groupedThreads.today.map((thread) => (
                    <ThreadItem
                      key={thread.id}
                      thread={thread}
                      isActive={currentThreadId === thread.id}
                      onClick={() => handleThreadClick(thread.id)}
                    />
                  ))}
                </div>
              )}
              {groupedThreads.yesterday.length > 0 && (
                <div className="mb-4">
                  <h4 className="text-xs font-medium text-muted-foreground mb-2 px-2">Yesterday</h4>
                  {groupedThreads.yesterday.map((thread) => (
                    <ThreadItem
                      key={thread.id}
                      thread={thread}
                      isActive={currentThreadId === thread.id}
                      onClick={() => handleThreadClick(thread.id)}
                    />
                  ))}
                </div>
              )}
              {groupedThreads.week.length > 0 && (
                <div className="mb-4">
                  <h4 className="text-xs font-medium text-muted-foreground mb-2 px-2">This Week</h4>
                  {groupedThreads.week.map((thread) => (
                    <ThreadItem
                      key={thread.id}
                      thread={thread}
                      isActive={currentThreadId === thread.id}
                      onClick={() => handleThreadClick(thread.id)}
                    />
                  ))}
                </div>
              )}
              {groupedThreads.older.length > 0 && (
                <div className="mb-4">
                  <h4 className="text-xs font-medium text-muted-foreground mb-2 px-2">Older</h4>
                  {groupedThreads.older.map((thread) => (
                    <ThreadItem
                      key={thread.id}
                      thread={thread}
                      isActive={currentThreadId === thread.id}
                      onClick={() => handleThreadClick(thread.id)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </ScrollArea>

      {/* Footer Stats */}
      {threads.length > 0 && (
        <div className="p-3 border-t text-xs text-muted-foreground text-center">
          {threads.length} conversation{threads.length === 1 ? '' : 's'}
        </div>
      )}
    </div>
  )
}

const ThreadItem = React.memo<{
  thread: Thread;
  isActive: boolean;
  onClick: () => void;
}>(({ thread, isActive, onClick }) => {
  return (
    <div
      onClick={onClick}
      className={`
        p-3 rounded-lg cursor-pointer transition-all hover:bg-muted/50
        ${isActive ? 'bg-primary/10 border border-primary/20' : 'hover:bg-muted'}
      `}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          {/* Thread Title */}
          <div className="font-medium text-sm truncate">
            {thread.title}
          </div>
        </div>
      
        {/* Timestamp */}
        <div className="text-xs text-muted-foreground flex items-center gap-1">
          <Clock className="h-3 w-3" />
          {formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
        </div>
      </div>
    </div>
  )
})
