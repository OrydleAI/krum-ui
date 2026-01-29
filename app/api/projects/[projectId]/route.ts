import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { projectsApi, FastAPIError } from '@/lib/api/fastapi-client';

/**
 * DELETE /api/projects/[projectId]
 * Delete a project and its associated sandbox
 * 
 * BFF layer - forwards to FastAPI backend
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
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

    const { projectId: projectIdStr } = await params;
    const projectId = parseInt(projectIdStr);

    if (isNaN(projectId)) {
      return NextResponse.json(
        { success: false, error: 'Invalid project ID' },
        { status: 400 }
      );
    }

    // Forward delete to FastAPI
    // FastAPI handles sandbox deletion as part of project deletion
    await projectsApi.delete(projectId);

    return NextResponse.json({
      success: true,
      message: 'Project and sandbox deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting project:', error);
    
    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to delete project' 
      },
      { status: 500 }
    );
  }
}
