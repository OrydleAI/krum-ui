'use client';

/**
 * DeleteProjectDialog Component
 * Confirmation dialog for deleting projects and their sandboxes
 */

import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { Loader2, AlertTriangle } from 'lucide-react';

interface DeleteProjectDialogProps {
  projectId: number;
  projectName: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function DeleteProjectDialog({
  projectId,
  projectName,
  isOpen,
  onClose,
  onSuccess,
}: DeleteProjectDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  // Ensure projectName is always a string
  const safeProjectName = String(projectName || 'Unknown Project');

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (data.success) {
        toast.success('Project deleted successfully', {
          description: 'Project and sandbox have been removed',
          duration: 3000,
        });
        onSuccess();
        onClose();
      } else {
        toast.error('Failed to delete project', {
          description: data.error || 'An error occurred',
          duration: 4000,
        });
      }
    } catch (error) {
      console.error('Error deleting project:', error);
      toast.error('Failed to delete project', {
        description: 'Network error. Please try again.',
        duration: 4000,
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={onClose}>
        <AlertDialogContent className="max-w-md bg-panel border-border">
        <AlertDialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="flex items-center justify-center w-8 h-8 rounded-sm bg-destructive/10 shrink-0">
              <AlertTriangle className="w-4 h-4 text-destructive" />
            </div>
            <AlertDialogTitle className="text-sm font-semibold text-foreground">
              Delete Project?
            </AlertDialogTitle>
          </div>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-xs text-muted-foreground">
              <p>
                Are you sure you want to delete{' '}
                <span className="font-semibold text-foreground">
                  {safeProjectName}
                </span>
                ?
              </p>
              
              <div className="p-3 rounded-sm bg-muted/30 border border-border">
                <p className="font-medium text-foreground mb-2 text-xs">
                  This will permanently delete:
                </p>
                <ul className="space-y-1.5 text-xs">
                  <li className="flex items-start gap-2">
                    <span className="text-destructive mt-0.5">•</span>
                    <span>The project and all its metadata</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-destructive mt-0.5">•</span>
                    <span>The associated Daytona sandbox</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-destructive mt-0.5">•</span>
                    <span>All conversation threads and history</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-destructive mt-0.5">•</span>
                    <span>All files stored in the sandbox</span>
                  </li>
                </ul>
              </div>

              <p className="text-destructive font-medium flex items-center gap-2 text-xs">
                <AlertTriangle className="w-3 h-3" />
                This action cannot be undone
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting} className="h-8 text-xs">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            disabled={isDeleting}
            className="h-8 text-xs bg-destructive hover:bg-destructive/90 text-destructive-foreground"
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                Deleting...
              </>
            ) : (
              'Delete Project'
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Quick delete button variant (icon only)
 */
interface QuickDeleteButtonProps {
  onDelete: () => void;
  disabled?: boolean;
}

export function QuickDeleteButton({ onDelete, disabled }: QuickDeleteButtonProps) {
  return (
    <button
      onClick={onDelete}
      disabled={disabled}
      className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      aria-label="Delete project"
      title="Delete project"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 6h18" />
        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        <line x1="10" x2="10" y1="11" y2="17" />
        <line x1="14" x2="14" y1="11" y2="17" />
      </svg>
    </button>
  );
}
