import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';
import { FileNode } from '@/lib/types/sandbox';
import { sortFileNodes } from '@/lib/utils/file-tree';

/**
 * GET /api/sandbox/[sandboxId]/files/tree
 * Get directory structure from sandbox (on-demand)
 * Query params:
 *   - path: Optional path to start from (default: workspace root)
 * 
 * BFF layer - looks up by sandbox ID and forwards to FastAPI backend
 * Note: Heavy directories (node_modules, .venv, etc.) are shown in UI but
 * skipped during prefetch (handled in file-tree-node component)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ sandboxId: string }> }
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

    const { sandboxId } = await params;
    const { searchParams } = new URL(request.url);
    const requestedPath = searchParams.get('path') || '';
    
    // Lookup sandbox to get project_id
    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);

    // Convert absolute path to relative path if needed
    // Frontend passes absolute paths like "/home/krum/src"
    // Backend expects relative paths like "src" (it will prepend work_dir)
    // The work_dir is always "/home/krum" (from backend config SANDBOX_WORK_DIR)
    let relativePath = requestedPath;
    const WORK_DIR = '/home/krum'; // Match backend's SANDBOX_WORK_DIR
    
    if (requestedPath && requestedPath.startsWith(WORK_DIR)) {
      relativePath = requestedPath.substring(WORK_DIR.length).replace(/^\/+/, '');
    }

    // Get file list from FastAPI (this uses project_id)
    const filesResponse = await sandboxApi.listFiles(sandbox.project_id, relativePath);

    // Convert FastAPI FileInfo to frontend FileNode structure
    // Construct full paths using work_dir + relative path + file name
    const workDir = filesResponse.work_dir ?? WORK_DIR;
    const baseDir = relativePath 
      ? `${workDir}/${relativePath}` 
      : workDir;
    
    let fileTree: FileNode[] = filesResponse.files.map((file) => ({
      name: file.name,
      path: `${baseDir}/${file.name}`.replace(/\/+/g, '/'),
      type: file.is_dir ? 'folder' : 'file',
      size: file.size || 0,
      modified: file.mod_time ? new Date(file.mod_time) : undefined,
      isExpanded: false,
    }));

    // Sort: folders first, then alphabetically
    // Note: Heavy directories (node_modules, .venv, etc.) appear in UI but are
    // skipped during prefetch to avoid unnecessary API calls
    fileTree = sortFileNodes(fileTree);

    return NextResponse.json({
      success: true,
      tree: fileTree,
      basePath: baseDir.replace(/\/+/g, '/'),
      workDir: filesResponse.work_dir,  // Pass through work_dir from backend
    });
  } catch (error) {
    console.error('Error fetching file tree:', error);
    
    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to fetch file tree' 
      },
      { status: 500 }
    );
  }
}
