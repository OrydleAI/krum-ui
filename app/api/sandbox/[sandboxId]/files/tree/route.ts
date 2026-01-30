import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';
import { FileNode } from '@/lib/types/sandbox';

/**
 * GET /api/sandbox/[sandboxId]/files/tree
 * Get directory structure from sandbox (recursive)
 * Query params:
 *   - path: Optional path to start from (default: workspace root)
 * 
 * BFF layer - looks up by sandbox ID and forwards to FastAPI backend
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

    const { sandboxId } = await params;
    const { searchParams } = new URL(request.url);
    const requestedPath = searchParams.get('path') || '';

    // Lookup sandbox to get project_id
    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);

    // Get file list from FastAPI (this uses project_id)
    const filesResponse = await sandboxApi.listFiles(sandbox.project_id, requestedPath);

    // Convert FastAPI FileInfo to frontend FileNode structure
    // Construct full paths using work_dir + relative path + file name
    const baseDir = requestedPath 
      ? `${filesResponse.work_dir}/${requestedPath}` 
      : filesResponse.work_dir;
    
    const fileTree: FileNode[] = filesResponse.files.map((file) => ({
      name: file.name,
      path: `${baseDir}/${file.name}`.replace(/\/+/g, '/'),
      type: file.is_dir ? 'folder' : 'file',
      size: file.size || 0,
      modified: file.mod_time ? new Date(file.mod_time) : undefined,
      isExpanded: false,
    }));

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
