"use client"

import React from "react"
import {
  Plus,
  ChevronDown,
  Settings,
  LogOut,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Terminal,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { formatDistanceToNow } from "date-fns"
import type { Project, ProjectThread, ProjectWithLatestThread } from "@/lib/types/database"

interface ChatHeaderProps {
  currentProject: Project | null | undefined
  currentThread: ProjectThread | null | undefined
  projects: ProjectWithLatestThread[]
  threads: ProjectThread[]
  session: {
    user?: { name?: string | null; email?: string | null; image?: string | null }
  } | null
  isChatPanelCollapsed: boolean
  isRuntimeDisabled: boolean
  terminalIsOpen: boolean
  onToggleChatPanel: () => void
  onToggleTerminal: () => void
  onProjectSelect: (projectId: number) => void
  onThreadSelect: (threadId: string) => void
  onNewThread: () => void
  onNewProject: () => void
  onSignOut: () => void
  onLogoClick: () => void
}

export const ChatHeader = React.memo<ChatHeaderProps>(function ChatHeader({
  currentProject,
  currentThread,
  projects,
  threads,
  session,
  isChatPanelCollapsed,
  isRuntimeDisabled,
  terminalIsOpen,
  onToggleChatPanel,
  onToggleTerminal,
  onProjectSelect,
  onThreadSelect,
  onNewThread,
  onNewProject,
  onSignOut,
  onLogoClick,
}) {
  return (
    <div className="border-b border-border bg-card p-4">
      <div className="flex items-center justify-between">
        {/* Left Side - Krum Logo/Brand */}
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            onClick={onLogoClick}
            className="flex items-center gap-2 text-xl font-bold hover:bg-transparent"
          >
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center text-primary-foreground font-bold">
              K
            </div>
            Krum
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleChatPanel}
            title={isChatPanelCollapsed ? "Open chat panel" : "Collapse chat panel"}
            aria-label={isChatPanelCollapsed ? "Open chat panel" : "Collapse chat panel"}
          >
            {isChatPanelCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
        </div>

        {/* Center - Project and Thread Selectors */}
        <div className="flex items-center gap-2">
          {/* Project Selector */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="flex items-center gap-2 text-lg font-semibold">
                {currentProject?.name || "Select Project"}
                <ChevronDown className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="w-64">
              {projects.map((project) => (
                <DropdownMenuItem
                  key={project.id}
                  onClick={() => onProjectSelect(project.id)}
                  className="flex items-center gap-2"
                >
                  <FolderOpen className="h-4 w-4" />
                  <div className="flex-1">
                    <div className="font-medium">{project.name}</div>
                    {project.project_threads?.[0]?.last_message_at && (
                      <div className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(project.project_threads[0].last_message_at), { addSuffix: true })}
                      </div>
                    )}
                  </div>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onNewProject}>
                <Plus className="mr-2 h-4 w-4" />
                New Project
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Thread Selector */}
          {currentProject && (
            <>
              <span className="text-muted-foreground">/</span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="flex items-center gap-2">
                    {currentThread?.title || "Select Thread"}
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" className="w-64">
                  {threads.map((thread) => (
                    <DropdownMenuItem
                      key={thread.langgraph_thread_id}
                      onClick={() => onThreadSelect(thread.langgraph_thread_id)}
                      className="flex items-center justify-between"
                    >
                      <div className="flex-1">
                        <div className="font-medium">{thread.title || `Thread ${thread.langgraph_thread_id.slice(0, 8)}`}</div>
                        {thread.last_message_at && (
                          <div className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(thread.last_message_at), { addSuffix: true })}
                          </div>
                        )}
                      </div>
                      {thread.is_latest && (
                        <span className="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full">
                          Latest
                        </span>
                      )}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={onNewThread}
                    disabled={isRuntimeDisabled}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    {isRuntimeDisabled ? "New Thread (disabled)" : "New Thread"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>

        {/* Right Side - Terminal toggle + Profile */}
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleTerminal}
            title={terminalIsOpen ? "Close terminal" : "Open terminal"}
            aria-label={terminalIsOpen ? "Close terminal" : "Open terminal"}
            className={terminalIsOpen ? "text-primary" : ""}
          >
            <Terminal className="h-4 w-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 rounded-full">
                <Avatar className="h-8 w-8">
                  <AvatarImage src={session?.user?.image || ""} alt={session?.user?.name || ""} />
                  <AvatarFallback>
                    {session?.user?.name?.charAt(0) || session?.user?.email?.charAt(0) || "U"}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem className="flex-col items-start">
                <div className="font-medium">{session?.user?.name}</div>
                <div className="text-sm text-muted-foreground">{session?.user?.email}</div>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem>
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onSignOut}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  )
})
