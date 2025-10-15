import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/db';
import { deleteSandbox } from '@/lib/daytona/client';

/**
 * DELETE /api/sandbox/[sandboxId]
 * Delete sandbox from Daytona and remove metadata from database
 */
export async function DELETE(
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

    // Delete sandbox from Daytona
    try {
      await deleteSandbox(sandboxId);
    } catch (daytonaError) {
      console.error('Failed to delete sandbox from Daytona:', daytonaError);
      // Continue with database cleanup even if Daytona deletion fails
    }

    // Clear sandbox_id from projects table
    await prisma.projects.update({
      where: { id: sandboxMetadata.project_id },
      data: { sandbox_id: null },
    });

    // Delete sandbox metadata from database
    await prisma.project_sandboxes.delete({
      where: { sandbox_id: sandboxId },
    });

    return NextResponse.json({
      success: true,
      message: 'Sandbox deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting sandbox:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to delete sandbox' 
      },
      { status: 500 }
    );
  }
}
