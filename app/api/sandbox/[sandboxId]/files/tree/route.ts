import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/db';
import { getSandboxWorkDir, listSandboxFilesRecursive } from '@/lib/daytona/client';
import { FileNode } from '@/lib/types/sandbox';

/**
 * GET /api/sandbox/[sandboxId]/files/tree
 * Get directory structure from sandbox (recursive)
 * Query params:
 *   - path: Optional path to start from (default: workspace root)
 *   - maxDepth: Maximum recursion depth (default: 10)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { sandboxId: string } }
) {
  try {
    // Authenticate user
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { sandboxId } = params;
    const userId = parseInt(session.user.id);
    const { searchParams } = new URL(request.url);
    const requestedPath = searchParams.get('path') || '';
    const maxDepth = parseInt(searchParams.get('maxDepth') || '10');

    // Get sandbox metadata and verify ownership
    const sandboxMetadata = await prisma.project_sandboxes.findUnique({
      where: { sandbox_id: sandboxId },
      include: {
        projects_project_sandboxes_project_idToprojects: {
          select: {
            id: true,
            user_id: true,
          },
        },
      },
    });

    if (!sandboxMetadata) {
      return NextResponse.json(
        { success: false, error: 'Sandbox not found' },
        { status: 404 }
      );
    }

    // Verify user owns the project
    if (sandboxMetadata.projects_project_sandboxes_project_idToprojects.user_id !== userId) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Get workspace directory
    const workDir = await getSandboxWorkDir(sandboxId);
    const basePath = requestedPath || workDir;

    // Recursively list all files in the directory tree
    const files = await listSandboxFilesRecursive(sandboxId, basePath, maxDepth);

    // Convert to FileNode structure with full paths
    const fileTree: FileNode[] = files.map((file: any) => ({
      name: file.name,
      path: file.path,
      type: file.isDir ? 'folder' : 'file',
      size: file.size,
      modified: file.modTime ? new Date(file.modTime) : undefined,
      isExpanded: false,
    }));

    // Update last accessed timestamp
    await prisma.project_sandboxes.update({
      where: { sandbox_id: sandboxId },
      data: { last_accessed_at: new Date() },
    });

    return NextResponse.json({
      success: true,
      tree: fileTree,
      basePath,
    });
  } catch (error) {
    console.error('Error fetching file tree:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to fetch file tree' 
      },
      { status: 500 }
    );
  }
}
