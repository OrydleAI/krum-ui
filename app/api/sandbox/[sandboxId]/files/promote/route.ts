import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';

/**
 * PATCH /api/sandbox/[sandboxId]/files/promote
 * Promote a temporary file to persistent in the sandbox.
 * Body: { path: string }
 */
export async function PATCH(
  request: NextRequest,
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
    const body = await request.json();
    const { path: filePath } = body;

    if (!filePath || typeof filePath !== 'string') {
      return NextResponse.json(
        { success: false, error: 'File path is required' },
        { status: 400 }
      );
    }

    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);
    await sandboxApi.promoteFile(sandbox.project_id, filePath);

    return NextResponse.json({ success: true, path: filePath });
  } catch (error) {
    console.error('Error promoting file:', error);

    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to promote file',
      },
      { status: 500 }
    );
  }
}
