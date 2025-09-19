"use client"
import { motion } from "framer-motion"
import { Plus, FolderOpen, ChevronLeft, ChevronRight, Settings, LogOut, Moon, Sun, MessageSquare, Clock, ChevronDown, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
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
  const { darkMode, setDarkMode } = useUIStore()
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
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className={cn("flex items-center p-4 border-b border-sidebar-border", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && (
          <motion.div
            initial={false}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className="flex items-center gap-2"
          >
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-sm">KA</span>
            </div>
            <motion.span 
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3, delay: 0.1 }}
              className="font-semibold text-sidebar-foreground"
            >
              Krum AI
            </motion.span>
          </motion.div>
        )}

        <motion.div
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          <Button variant="ghost" size="sm" onClick={onToggle} className="h-8 w-8 p-0">
            <motion.div
              animate={{ rotate: collapsed ? 0 : 180 }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </motion.div>
          </Button>
        </motion.div>
      </div>

      {/* Navigation */}
      <div className="flex-1 p-4 space-y-4">
        {/* New Project Button */}
        <motion.div
          animate={{ 
            scale: collapsed ? 0.9 : 1,
            opacity: 1 
          }}
          transition={{ duration: 0.3, ease: "easeInOut" }}
        >
          <Button 
            className={cn("w-full gap-2 transition-all duration-300", collapsed ? "justify-center px-2" : "justify-start")} 
            size={collapsed ? "sm" : "default"} 
            onClick={handleNewProject}
          >
            <Plus className="h-4 w-4" />
            {!collapsed && (
              <motion.span
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.3, delay: 0.1 }}
              >
                New Project
              </motion.span>
            )}
          </Button>
        </motion.div>

        {/* Projects List */}
        <div className="space-y-2">
          {!collapsed && (
            <motion.h3 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, delay: 0.2 }}
              className="text-sm font-medium text-sidebar-foreground/70 px-2"
            >
              Recent Projects
            </motion.h3>
          )}

          <motion.div 
            className="space-y-1"
            initial={false}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            {projectsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="animate-pulse">
                    <div className="h-12 bg-muted rounded-lg"></div>
                  </div>
                ))}
              </div>
            ) : projectsError ? (
              <div className="text-center p-2">
                <p className="text-destructive text-xs">{projectsError}</p>
                <Button onClick={refetchProjects} size="sm" variant="outline" className="mt-1">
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
                  <motion.div
                    key={project.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3, delay: collapsed ? 0 : index * 0.05 }}
                  >
                    <Collapsible
                      open={isExpanded}
                      onOpenChange={() => !collapsed && toggleProjectExpansion(project.id)}
                    >
                      <div className={cn(
                        "rounded-lg border transition-all duration-300",
                        isCurrentProject ? "border-primary bg-accent" : "border-border"
                      )}>
                        {/* Project Header */}
                        <Button
                          variant={isCurrentProject ? "secondary" : "ghost"}
                          className={cn("w-full h-auto p-2 transition-all duration-300 relative min-h-[48px]", collapsed ? "justify-center px-2" : "justify-start gap-2")}
                          onClick={() => handleProjectSelect(project.id, hasThreads)}
                        >
                          <FolderOpen className="h-4 w-4 flex-shrink-0" />
                          {!collapsed && (
                            <>
                              <motion.div 
                                className="flex-1 text-left min-w-0 pr-12"
                                initial={{ opacity: 0, width: 0 }}
                                animate={{ opacity: 1, width: "100%" }}
                                exit={{ opacity: 0, width: 0 }}
                                transition={{ duration: 0.3, delay: 0.1 }}
                              >
                                <div className="text-sm font-medium truncate">{project.name}</div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {latestThread?.last_message_at && (
                                    <>
                                      Active {formatLastActive(latestThread.last_message_at)}
                                    </>
                                  )}
                                </div>
                              </motion.div>
                              
                              {/* Compact action buttons inside the button */}
                              <div className="absolute right-1 top-1/2 transform -translate-y-1/2 flex items-center gap-0.5">
                                {hasThreads && (
                                  <CollapsibleTrigger asChild>
                                    <button
                                      className="h-5 w-5 p-0 flex items-center justify-center rounded hover:bg-background/50 transition-colors"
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
                                  className="h-5 w-5 p-0 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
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
                            <div className="px-2 pb-2">
                              <div className="space-y-1 border-t border-border pt-2">
                                {threadsLoading && currentProjectId === project.id ? (
                                  <div className="space-y-1">
                                    {[1, 2].map((i) => (
                                      <div key={i} className="animate-pulse">
                                        <div className="h-8 bg-muted rounded"></div>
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
                                        className="w-full h-auto p-2 justify-start text-left"
                                        onClick={() => handleThreadSelect(project.id, thread.langgraph_thread_id)}
                                      >
                                        <div className="flex items-center gap-2 w-full">
                                          <MessageSquare className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                          <div className="flex-1 min-w-0">
                                            <div className="text-xs truncate">
                                              {thread.title || "Untitled Thread"}
                                            </div>
                                            {thread.last_message_at && (
                                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                                <Clock className="h-2.5 w-2.5" />
                                                <span>{formatLastActive(thread.last_message_at)}</span>
                                              </div>
                                            )}
                                          </div>
                                          {thread.is_latest && (
                                            <span className="text-xs bg-primary/10 text-primary px-1 py-0.5 rounded">
                                              Latest
                                            </span>
                                          )}
                                        </div>
                                      </Button>
                                    )
                                  })
                                ) : (
                                  <div className="text-xs text-muted-foreground text-center py-2">
                                    Select project to view threads
                                  </div>
                                )}
                              </div>
                            </div>
                          </CollapsibleContent>
                        )}
                      </div>
                    </Collapsible>
                  </motion.div>
                )
              })
            )}
          </motion.div>
        </div>

      </div>

      {/* User Profile */}
      <div className="p-2 border-t border-sidebar-border">
        {session ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <motion.div
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <Button 
                  variant="ghost" 
                  className={cn("w-full h-auto p-2 transition-all duration-300", collapsed ? "justify-center px-2" : "justify-start gap-2")}
                >
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={session.user?.image || "/placeholder.svg"} />
                    <AvatarFallback>{session.user?.name?.charAt(0) || session.user?.email?.charAt(0) || "U"}</AvatarFallback>
                  </Avatar>
                  {!collapsed && (
                    <motion.div 
                      className="flex-1 text-left"
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: "100%" }}
                      exit={{ opacity: 0, width: 0 }}
                      transition={{ duration: 0.3, delay: 0.1 }}
                    >
                      <div className="text-sm font-medium">{session.user?.name || "User"}</div>
                      <div className="text-xs text-muted-foreground">{session.user?.email || ""}</div>
                    </motion.div>
                  )}
                </Button>
              </motion.div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => setDarkMode(!darkMode)}>
                {darkMode ? <Sun className="mr-2 h-4 w-4" /> : <Moon className="mr-2 h-4 w-4" />}
                {darkMode ? "Light Mode" : "Dark Mode"}
              </DropdownMenuItem>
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
          <motion.div
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <Button 
              variant="outline" 
              className={cn("w-full transition-all duration-300", collapsed ? "px-2" : "justify-start gap-2")}
              onClick={() => router.push("/login")}
            >
              {!collapsed && "Sign In"}
              {collapsed && <Avatar className="h-8 w-8"><AvatarFallback>?</AvatarFallback></Avatar>}
            </Button>
          </motion.div>
        )}
      </div>
    </div>
  )
}
