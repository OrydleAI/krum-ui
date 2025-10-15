import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/db';
import { refreshSandboxData } from '@/lib/daytona/client';

/**
 * GET /api/sandbox/[sandboxId]/status
 * Get current sandbox status and metadata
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

    // Get sandbox metadata from database
    const sandboxMetadata = await prisma.project_sandboxes.findUnique({
      where: { sandbox_id: sandboxId },
      include: {
        projects_project_sandboxes_project_idToprojects: {
          select: {
            id: true,
            name: true,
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

    // Refresh sandbox data from Daytona
    try {
      const daytonaSandbox = await refreshSandboxData(sandboxId);
      
      // Map Daytona state to our state
      const state = daytonaSandbox.state?.toLowerCase() || 'unknown';
      
      // Update database with fresh state
      await prisma.project_sandboxes.update({
        where: { sandbox_id: sandboxId },
        data: {
          sandbox_state: state,
          updated_at: new Date(),
          last_accessed_at: new Date(),
        },
      });
      
      return NextResponse.json({
        success: true,
        status: state,
        sandbox: {
          id: sandboxMetadata.id,
          project_id: sandboxMetadata.project_id,
          sandbox_id: sandboxMetadata.sandbox_id,
          sandbox_state: state,
          resources: sandboxMetadata.resources,
          workspace_path: sandboxMetadata.workspace_path,
          error_message: sandboxMetadata.error_message,
          created_at: sandboxMetadata.created_at,
          updated_at: new Date(),
          last_accessed_at: new Date(),
        },
      });
    } catch (daytonaError) {
      // If Daytona is unreachable, return stale data from database
      console.error('Failed to refresh sandbox from Daytona:', daytonaError);
      
      return NextResponse.json({
        success: true,
        status: sandboxMetadata.sandbox_state,
        sandbox: {
          id: sandboxMetadata.id,
          project_id: sandboxMetadata.project_id,
          sandbox_id: sandboxMetadata.sandbox_id,
          sandbox_state: sandboxMetadata.sandbox_state,
          resources: sandboxMetadata.resources,
          workspace_path: sandboxMetadata.workspace_path,
          error_message: sandboxMetadata.error_message,
          created_at: sandboxMetadata.created_at,
          updated_at: sandboxMetadata.updated_at,
          last_accessed_at: sandboxMetadata.last_accessed_at,
        },
        warning: 'Using cached data - Daytona server unreachable',
      });
    }
  } catch (error) {
    console.error('Error fetching sandbox status:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to fetch sandbox status' 
      },
      { status: 500 }
    );
  }
}
