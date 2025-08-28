/**
 * Thread History Component
 * Displays list of conversation threads with search and filtering
 */

"use client"

import React, { useState } from "react"
import { formatDistanceToNow } from "date-fns"
import { Search, Plus, MessageSquare, Clock, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { useLangGraphStore } from "@/lib/stores/langgraph-store"
import { useLangGraphAuth } from "@/providers/langgraph-auth"
import { useToast } from "@/hooks/use-toast"
import type { AgentRole } from "@/lib/langgraph/types"

interface ThreadHistoryProps {
  onThreadSelect: (threadId: string) => void
  onNewThread: () => void
  currentThreadId?: string | null
}

export function ThreadHistory({ onThreadSelect, onNewThread, currentThreadId }: ThreadHistoryProps) {
  const { toast } = useToast()
  const { isConnected, client } = useLangGraphAuth()
  const { threads, activeThreadId, setActiveThread } = useLangGraphStore()
  const [searchQuery, setSearchQuery] = useState("")
  const [isLoading, setIsLoading] = useState(false)

  // Filter threads based on search query
  const filteredThreads = threads.filter(thread => 
    thread.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    thread.agent_role.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const handleThreadClick = (threadId: string) => {
    setActiveThread(threadId)
    onThreadSelect(threadId)
  }

  const handleNewThread = () => {
    onNewThread()
    toast({
      title: "New Thread",
      description: "Starting fresh conversation...",
    })
  }

  const getAgentColor = (role: AgentRole) => {
    const colors = {
      analyst: "bg-blue-500",
      pm: "bg-green-500",
      "ux-expert": "bg-pink-500",
      architect: "bg-purple-500",
    }
    return colors[role] || "bg-gray-500"
  }

  const getAgentLabel = (role: AgentRole) => {
    const labels = {
      analyst: "Analyst",
      pm: "PM",
      "ux-expert": "UX Expert",
      architect: "Architect",
    }
    return labels[role] || role
  }

  return (
    <div className="flex flex-col h-full bg-card border rounded-lg">
      {/* Header */}
      <div className="p-4 border-b">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-sm">Chat History</h3>
          <Button
            onClick={handleNewThread}
            size="sm"
            variant="ghost"
            disabled={!isConnected}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
      </div>

      {/* Connection Status */}
      {!isConnected && (
        <div className="p-4 text-center text-sm text-muted-foreground">
          <div className="animate-pulse">Connecting to LangGraph...</div>
        </div>
      )}

      {/* Thread List */}
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {filteredThreads.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground text-sm">
              {searchQuery ? "No conversations found" : "No conversations yet"}
            </div>
          ) : (
            filteredThreads.map((thread) => (
              <div
                key={thread.id}
                onClick={() => handleThreadClick(thread.id)}
                className={`
                  p-3 rounded-lg cursor-pointer transition-all hover:bg-muted/50
                  ${(currentThreadId === thread.id || activeThreadId === thread.id) 
                    ? 'bg-primary/10 border border-primary/20' 
                    : 'hover:bg-muted'
                  }
                `}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    {/* Thread Title */}
                    <div className="font-medium text-sm truncate">
                      {thread.title || `${getAgentLabel(thread.agent_role)} Chat`}
                    </div>
                    
                    {/* Agent Badge */}
                    <div className="flex items-center gap-2 mt-1">
                      <Badge
                        variant="secondary"
                        className={`${getAgentColor(thread.agent_role)} text-white text-xs px-2 py-0`}
                      >
                        {getAgentLabel(thread.agent_role)}
                      </Badge>
                      
                      {/* Message Count */}
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MessageSquare className="h-3 w-3" />
                        {thread.message_count}
                      </div>
                    </div>
                  </div>
                  
                  {/* Timestamp */}
                  <div className="text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDistanceToNow(new Date(thread.updated_at), { addSuffix: true })}
                  </div>
                </div>
              </div>
            ))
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
