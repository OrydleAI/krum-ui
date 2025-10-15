/**
 * API Route: POST /api/sandbox/create
 * Creates a new Daytona sandbox for a project
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/db';
import { createSandbox, getSandboxWorkDir } from '@/lib/daytona/client';

export async function POST(request: NextRequest) {
  try {
    // Authenticate user
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { projectId } = body;

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'Project ID is required' },
        { status: 400 }
      );
    }

    const userId = parseInt(session.user.id);

    // Verify project ownership
    const project = await prisma.projects.findUnique({
      where: { id: projectId },
      select: { id: true, user_id: true, name: true },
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

    // Check if sandbox already exists for this project
    const existingSandbox = await prisma.project_sandboxes.findUnique({
      where: { project_id: projectId },
      select: { sandbox_id: true },
    });

    if (existingSandbox) {
      return NextResponse.json(
        { success: false, error: 'Sandbox already exists for this project' },
        { status: 400 }
      );
    }

    // Create sandbox in Daytona
    console.log(`Creating Daytona sandbox for project ${projectId}...`);
    const sandbox = await createSandbox(projectId);
    
    // Get workspace path
    const workspacePath = await getSandboxWorkDir(sandbox.id);

    // Store sandbox metadata in database
    const sandboxMetadata = await prisma.project_sandboxes.create({
      data: {
        project_id: projectId,
        sandbox_id: sandbox.id,
        sandbox_state: sandbox.state || 'running',
        daytona_snapshot: sandbox.snapshot,
        resources: {
          cpu: sandbox.cpu,
          memory: sandbox.memory,
          disk: sandbox.disk,
        },
        workspace_path: workspacePath,
        auto_stop_minutes: sandbox.autoStopInterval || 60,
      },
    });

    // Update projects table with sandbox_id
    await prisma.projects.update({
      where: { id: projectId },
      data: {
        sandbox_id: sandbox.id,
        updated_at: new Date(),
      },
    });

    console.log(`✅ Sandbox created successfully: ${sandbox.id}`);

    return NextResponse.json({
      success: true,
      sandbox: {
        id: sandboxMetadata.id,
        project_id: sandboxMetadata.project_id,
        sandbox_id: sandboxMetadata.sandbox_id,
        sandbox_state: sandboxMetadata.sandbox_state,
        daytona_snapshot: sandboxMetadata.daytona_snapshot,
        resources: sandboxMetadata.resources,
        workspace_path: sandboxMetadata.workspace_path,
        created_at: sandboxMetadata.created_at,
        updated_at: sandboxMetadata.updated_at,
        auto_stop_minutes: sandboxMetadata.auto_stop_minutes,
      },
    });
  } catch (error) {
    console.error('Error creating sandbox:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create sandbox',
      },
      { status: 500 }
    );
  }
}
