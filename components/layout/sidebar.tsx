"use client"
import { Plus, FolderOpen, ChevronLeft, ChevronRight, Settings, LogOut, User, MessageSquare, Clock, ChevronDown, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { useProjectStore, useUIStore } from "@/lib/stores/app-store"
import { cn } from "@/lib/utils"
import { useRouter, useSearchParams } from "next/navigation"
import { useSession, signOut } from "next-auth/react"
import { useProjects } from "@/hooks/use-projects"
import { useProjectThreads } from "@/hooks/use-project-threads"
import { deleteProject } from "@/lib/actions/projects"
import { useToast } from "@/hooks/use-toast"
import { formatDistanceToNow } from "date-fns"
import { useState } from "react"

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { data: session } = useSession()
  const { toast } = useToast()
  
  const currentProjectId = searchParams.get("projectId") ? parseInt(searchParams.get("projectId")!) : null
  const currentThreadId = searchParams.get("threadId")
  
  const { projects, loading: projectsLoading, error: projectsError, refetch: refetchProjects } = useProjects()
  const { threads, loading: threadsLoading } = useProjectThreads(currentProjectId)
  
  const [expandedProjects, setExpandedProjects] = useState<Set<number>>(
    currentProjectId ? new Set([currentProjectId]) : new Set()
  )

  const handleNewProject = () => {
    router.push("/")
  }

  const handleProjectSelect = (projectId: number, hasThreads: boolean) => {
    if (hasThreads) {
      // Navigate to latest thread
      router.push(`/chat?projectId=${projectId}`)
    } else {
      // No threads, just go to project with no thread
      router.push(`/chat?projectId=${projectId}`)
    }
  }

  const handleThreadSelect = (projectId: number, threadId: string) => {
    router.push(`/chat?projectId=${projectId}&threadId=${threadId}`)
  }

  const toggleProjectExpansion = (projectId: number) => {
    const newExpanded = new Set(expandedProjects)
    if (newExpanded.has(projectId)) {
      newExpanded.delete(projectId)
    } else {
      newExpanded.add(projectId)
    }
    setExpandedProjects(newExpanded)
  }

  const handleDeleteProject = async (projectId: number, projectName: string) => {
    if (!session?.user?.id) return
    
    if (confirm(`Are you sure you want to delete "${projectName}"? This action cannot be undone.`)) {
      const result = await deleteProject(projectId, parseInt(session.user.id))
      
      if (result.success) {
        toast({
          title: "Project deleted",
          description: `"${projectName}" has been deleted successfully.`,
        })
        refetchProjects()
        
        // If we're currently viewing this project, redirect to home
        if (currentProjectId === projectId) {
          router.push("/")
        }
      } else {
        toast({
          title: "Error",
          description: result.error || "Failed to delete project",
          variant: "destructive",
        })
      }
    }
  }

  const formatLastActive = (date: Date | null) => {
    if (!date) return "Never"
    return formatDistanceToNow(new Date(date), { addSuffix: true })
  }

  return (
    <div className="flex flex-col h-full bg-panel">
      {/* Header */}
      <div className={cn("flex items-center border-b border-border h-10 px-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && (
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-primary rounded-sm flex items-center justify-center shrink-0">
              <span className="text-primary-foreground font-bold text-[10px] font-mono">K</span>
            </div>
            <span className="font-semibold text-xs text-foreground tracking-wide">
              Krum AI
            </span>
          </div>
        )}

        <Button variant="ghost" size="sm" onClick={onToggle} className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground">
          {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {/* Navigation */}
      <div className="flex-1 p-3 space-y-3 overflow-y-auto">
        {/* New Project Button */}
        <Button 
          className={cn("w-full gap-1.5 h-7 text-xs transition-all", collapsed ? "justify-center px-2" : "justify-start")} 
          onClick={handleNewProject}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>New Project</span>}
        </Button>

        {/* Projects List */}
        <div className="space-y-1">
          {!collapsed && (
            <h3 className="text-[10px] font-medium text-muted-foreground px-1 uppercase tracking-wide">
              Recent Projects
            </h3>
          )}

          <div className="space-y-0.5">
            {projectsLoading ? (
              <div className="space-y-1.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="animate-pulse">
                    <div className="h-8 bg-muted/40 rounded-sm"></div>
                  </div>
                ))}
              </div>
            ) : projectsError ? (
              <div className="text-center p-2">
                <p className="text-destructive text-xs">{projectsError}</p>
                <Button onClick={refetchProjects} size="sm" variant="outline" className="mt-1 h-6 text-xs">
                  Try Again
                </Button>
              </div>
            ) : projects.length === 0 ? (
              <div className="text-center p-2">
                <p className="text-muted-foreground text-xs">No projects yet</p>
              </div>
            ) : (
              projects.slice(0, 5).map((project, index) => {
                const isCurrentProject = currentProjectId === project.id
                const hasThreads = (project.langgraph_thread_count || 0) > 0
                const latestThread = project.project_threads?.[0]
                const isExpanded = expandedProjects.has(project.id)
                
                return (
                  <div key={project.id}>
                    <Collapsible
                      open={isExpanded}
                      onOpenChange={() => !collapsed && toggleProjectExpansion(project.id)}
                    >
                      <div className={cn(
                        "rounded-sm border transition-colors",
                        isCurrentProject ? "border-primary/40 bg-primary/5" : "border-transparent hover:border-border"
                      )}>
                        {/* Project Header */}
                        <Button
                          variant="ghost"
                          className={cn(
                            "w-full h-auto py-1.5 px-2 transition-colors relative",
                            collapsed ? "justify-center" : "justify-start gap-1.5",
                            isCurrentProject && "text-primary"
                          )}
                          onClick={() => handleProjectSelect(project.id, hasThreads)}
                        >
                          <FolderOpen className="h-3.5 w-3.5 flex-shrink-0" />
                          {!collapsed && (
                            <>
                              <div className="flex-1 text-left min-w-0 pr-10">
                                <div className="text-xs font-medium truncate">{project.name}</div>
                                {latestThread?.last_message_at && (
                                  <div className="text-[10px] text-muted-foreground truncate">
                                    {formatDistanceToNow(new Date(latestThread.last_message_at), { addSuffix: true })}
                                  </div>
                                )}
                              </div>
                              
                              {/* Action buttons */}
                              <div className="absolute right-1 top-1/2 transform -translate-y-1/2 flex items-center gap-0.5">
                                {hasThreads && (
                                  <CollapsibleTrigger asChild>
                                    <button
                                      className="h-5 w-5 flex items-center justify-center rounded hover:bg-muted/60 transition-colors"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <ChevronDown className={cn("h-3 w-3 transition-transform text-muted-foreground", isExpanded ? "rotate-0" : "-rotate-90")} />
                                    </button>
                                  </CollapsibleTrigger>
                                )}
                                
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDeleteProject(project.id, project.name)
                                  }}
                                  className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </>
                          )}
                        </Button>

                        {/* Threads List */}
                        {!collapsed && hasThreads && (
                          <CollapsibleContent>
                            <div className="px-2 pb-1.5">
                              <div className="space-y-0.5 border-t border-border pt-1.5">
                                {threadsLoading && currentProjectId === project.id ? (
                                  <div className="space-y-1">
                                    {[1, 2].map((i) => (
                                      <div key={i} className="animate-pulse">
                                        <div className="h-6 bg-muted/40 rounded-sm"></div>
                                      </div>
                                    ))}
                                  </div>
                                ) : currentProjectId === project.id ? (
                                  threads.map((thread) => {
                                    const isCurrentThread = currentThreadId === thread.langgraph_thread_id
                                    
                                    return (
                                      <Button
                                        key={thread.id}
                                        variant={isCurrentThread ? "secondary" : "ghost"}
                                        className="w-full h-auto py-1 px-2 justify-start text-left"
                                        onClick={() => handleThreadSelect(project.id, thread.langgraph_thread_id)}
                                      >
                                        <div className="flex items-center gap-1.5 w-full">
                                          <MessageSquare className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                          <div className="flex-1 min-w-0">
                                            <div className="text-[10px] truncate">
                                              {thread.title || "Untitled Thread"}
                                            </div>
                                            {thread.last_message_at && (
                                              <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                                <Clock className="h-2 w-2" />
                                                <span>{formatDistanceToNow(new Date(thread.last_message_at), { addSuffix: true })}</span>
                                              </div>
                                            )}
                                          </div>
                                          {thread.is_latest && (
                                            <span className="text-[9px] bg-primary/10 text-primary px-1 py-0.5 rounded-sm">
                                              Latest
                                            </span>
                                          )}
                                        </div>
                                      </Button>
                                    )
                                  })
                                ) : (
                                  <div className="text-[10px] text-muted-foreground text-center py-1.5">
                                    Select project to view threads
                                  </div>
                                )}
                              </div>
                            </div>
                          </CollapsibleContent>
                        )}
                      </div>
                    </Collapsible>
                  </div>
                )
              })
            )}
          </div>
        </div>

      </div>

      {/* User Profile */}
      <div className="p-2 border-t border-border">
        {session ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className={cn(
                  "w-full h-auto p-2 transition-colors",
                  collapsed ? "justify-center px-2" : "justify-start gap-2"
                )}
              >
                <div className="h-7 w-7 rounded-none bg-muted flex items-center justify-center shrink-0">
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                {!collapsed && (
                  <div className="flex-1 text-left min-w-0">
                    <div className="text-xs font-medium truncate">{session.user?.name || "User"}</div>
                    <div className="text-[10px] text-muted-foreground truncate">{session.user?.email || ""}</div>
                  </div>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 rounded-none">
              <DropdownMenuItem>
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button
            variant="outline"
            className={cn("w-full transition-colors", collapsed ? "px-2 justify-center" : "justify-start gap-2")}
            onClick={() => router.push("/login")}
          >
            <div className="h-7 w-7 rounded-sm bg-muted flex items-center justify-center shrink-0">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            {!collapsed && <span className="text-xs">Sign In</span>}
          </Button>
        )}
      </div>
    </div>
  )
}
