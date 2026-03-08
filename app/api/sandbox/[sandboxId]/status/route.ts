import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';

/**
 * GET /api/sandbox/[sandboxId]/status
 * Get current sandbox status and metadata
 * 
 * BFF layer - looks up by sandbox ID and forwards to FastAPI backend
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

    // Lookup sandbox by sandbox ID (this also refreshes status)
    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);
      
    return NextResponse.json({
      success: true,
      status: sandbox.sandbox_state,
      sandbox: {
        project_id: sandbox.project_id,
        sandbox_id: sandbox.sandbox_id,
        sandbox_state: sandbox.sandbox_state,
        resources: sandbox.resources,
        workspace_path: sandbox.workspace_path,
        created_at: sandbox.created_at,
        updated_at: sandbox.updated_at,
        last_accessed_at: sandbox.last_accessed_at,
      },
    });
  } catch (error) {
    console.error('Error fetching sandbox status:', error);
    
    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to fetch sandbox status' 
      },
      { status: 500 }
    );
  }
}
