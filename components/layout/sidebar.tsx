"use client"
import { motion } from "framer-motion"
import { Plus, FolderOpen, ChevronLeft, ChevronRight, Settings, LogOut, Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ThreadHistory } from "@/components/chat/thread-history"
import { useProjectStore, useUserStore, useUIStore } from "@/lib/stores/app-store"
import { cn } from "@/lib/utils"
import { useRouter } from "next/navigation"
import { parseAsString, useQueryState } from "nuqs"

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const router = useRouter()
  const { projects, activeProject, setActiveProject } = useProjectStore()
  const { profile } = useUserStore()
  const { darkMode, setDarkMode } = useUIStore()
  const [threadId, setThreadId] = useQueryState('thread', parseAsString)

  const handleNewProject = () => {
    router.push("/")
  }

  const handleProjectSelect = (project: any) => {
    setActiveProject(project)
    router.push("/chat")
  }

  const handleThreadSelect = (newThreadId: string) => {
    setThreadId(newThreadId)
  }

  const handleNewThread = () => {
    setThreadId(null)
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
            {projects.slice(0, 5).map((project, index) => (
              <motion.div
                key={project.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: collapsed ? 0 : index * 0.05 }}
              >
                <Button
                  variant={activeProject?.id === project.id ? "secondary" : "ghost"}
                  className={cn("w-full h-auto p-2 transition-all duration-300", collapsed ? "justify-center px-2" : "justify-start gap-2")}
                  onClick={() => handleProjectSelect(project)}
                >
                  <FolderOpen className="h-4 w-4 flex-shrink-0" />
                  {!collapsed && (
                    <motion.div 
                      className="flex-1 text-left truncate"
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: "100%" }}
                      exit={{ opacity: 0, width: 0 }}
                      transition={{ duration: 0.3, delay: 0.1 }}
                    >
                      <div className="text-sm font-medium truncate">{project.name}</div>
                      <div className="text-xs text-muted-foreground">{project.status}</div>
                    </motion.div>
                  )}
                </Button>
              </motion.div>
            ))}
          </motion.div>
        </div>

        {/* Thread History - Phase 4 Addition */}
        {!collapsed && activeProject && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.3, delay: 0.3 }}
            className="mt-4"
          >
            <ThreadHistory
              currentThreadId={threadId}
              onThreadSelect={handleThreadSelect}
              onNewThread={handleNewThread}
            />
          </motion.div>
        )}
      </div>

      {/* User Profile */}
      <div className="p-2 border-t border-sidebar-border">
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
                  <AvatarImage src={profile?.avatar || "/placeholder.svg"} />
                  <AvatarFallback>{profile?.name?.charAt(0) || "U"}</AvatarFallback>
                </Avatar>
                {!collapsed && (
                  <motion.div 
                    className="flex-1 text-left"
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: "100%" }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.3, delay: 0.1 }}
                  >
                    <div className="text-sm font-medium">{profile?.name || "User"}</div>
                    <div className="text-xs text-muted-foreground">{profile?.email || "user@example.com"}</div>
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
            <DropdownMenuItem>
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
