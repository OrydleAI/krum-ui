/**
 * API Route: POST /api/sandbox/create
 * Creates a new Daytona sandbox for a project
 * 
 * BFF layer - forwards to FastAPI backend
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';
import { isAgentRuntimeEnabled } from '@/lib/config/runtime-flags';

export async function POST(request: NextRequest) {
  try {
    if (!isAgentRuntimeEnabled) {
      return NextResponse.json(
        {
          success: false,
          error: 'Agent runtime is disabled in this environment.',
        },
        { status: 503 }
      );
    }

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

    // Forward to FastAPI
    const sandbox = await sandboxApi.create(projectId);

    console.log(`✅ Sandbox created successfully: ${sandbox.sandbox_id}`);

    return NextResponse.json({
      success: true,
      sandbox: {
        project_id: sandbox.project_id,
        sandbox_id: sandbox.sandbox_id,
        sandbox_state: sandbox.sandbox_state,
        resources: sandbox.resources,
        workspace_path: sandbox.workspace_path,
        created_at: sandbox.created_at,
        updated_at: sandbox.updated_at,
      },
    });
  } catch (error) {
    console.error('Error creating sandbox:', error);
    
    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create sandbox',
      },
      { status: 500 }
    );
  }
}
