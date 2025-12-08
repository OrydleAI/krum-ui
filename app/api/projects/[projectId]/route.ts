import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/db';
import { deleteSandbox } from '@/lib/daytona/client';

/**
 * DELETE /api/projects/[projectId]
 * Delete a project and its associated sandbox
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { projectId: string } }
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

    const projectId = parseInt(params.projectId);
    const userId = parseInt(session.user.id);

    // Verify project ownership
    const project = await prisma.projects.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        user_id: true,
        name: true,
        sandbox_id: true,
      },
    });

    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }

    if (project.user_id !== userId) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Get associated sandbox
    const sandboxResult = await prisma.project_sandboxes.findUnique({
      where: { project_id: projectId },
      select: { sandbox_id: true },
    });

    // Delete sandbox from Daytona (if exists)
    if (sandboxResult?.sandbox_id) {
      try {
        await deleteSandbox(sandboxResult.sandbox_id);
      } catch (error) {
        console.error('Failed to delete Daytona sandbox:', error);
        // Continue with database cleanup even if Daytona deletion fails
      }
    }

    // First, set sandbox_id to NULL in projects table to avoid FK constraint
    await prisma.projects.update({
      where: { id: projectId },
      data: { sandbox_id: null },
    });

    // Delete sandbox metadata
    await prisma.project_sandboxes.deleteMany({
      where: { project_id: projectId },
    });

    // Delete project (will cascade to project_threads)
    await prisma.projects.delete({
      where: { id: projectId },
    });

    return NextResponse.json({
      success: true,
      message: 'Project and sandbox deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting project:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to delete project' 
      },
      { status: 500 }
    );
  }
}
