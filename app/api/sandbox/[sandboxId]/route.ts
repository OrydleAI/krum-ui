import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';

/**
 * DELETE /api/sandbox/[sandboxId]
 * Delete sandbox from Daytona and remove metadata from database
 * 
 * BFF layer - looks up by sandbox ID and forwards to FastAPI backend
 */
export async function DELETE(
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

    // First lookup the sandbox to get project_id
    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);
    
    // Delete sandbox using project_id
    await sandboxApi.delete(sandbox.project_id);

    return NextResponse.json({
      success: true,
      message: 'Sandbox deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting sandbox:', error);
    
    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to delete sandbox' 
      },
      { status: 500 }
    );
  }
}
