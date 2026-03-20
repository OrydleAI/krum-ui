import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';
import { fastapi } from '@/lib/api/fastapi-client';
import type { FullFileTreeResponse } from '@/lib/api/fastapi-client';

/**
 * GET /api/sandbox/[sandboxId]/files/tree/full
 *
 * Returns a complete recursive file tree for the sandbox in a single
 * round-trip by delegating to the backend `find`-based endpoint:
 *   GET /api/v1/tools/{project_id}/files/tree/full
 *
 * The backend runs `find /home/krum ...` via SyncToolsService.execute(),
 * parses the output, and returns a flat list of FileTreeEntry objects.
 * The frontend builds the nested tree from this flat list using
 * buildFileTreeArray() (unchanged from the existing shallow-fetch path).
 *
 * Falls back gracefully: callers should catch errors and fall back to the
 * existing per-folder /files/tree endpoint.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sandboxId: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { sandboxId } = await params;

    // Resolve sandbox_id -> project_id (auth-protected lookup)
    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);

    // Call the internal tools endpoint (no auth required on backend side)
    const { data } = await fastapi<FullFileTreeResponse>(
      `/tools/${sandbox.project_id}/files/tree/full`,
      { skipAuth: true, serviceAuth: true }
    );

    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error('[files/tree/full] Error:', error);

    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch full file tree',
      },
      { status: 500 }
    );
  }
}
