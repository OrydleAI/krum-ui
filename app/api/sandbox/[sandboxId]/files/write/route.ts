import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';

/**
 * POST /api/sandbox/[sandboxId]/files/write
 * Write file content to sandbox
 * Body: { path: string, content: string }
 *
 * BFF layer - looks up by sandbox ID and forwards to FastAPI backend
 */
export async function POST(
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
    const { path: filePath, content } = body;

    if (!filePath || typeof filePath !== 'string') {
      return NextResponse.json(
        { success: false, error: 'File path is required' },
        { status: 400 }
      );
    }

    if (typeof content !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Content must be a string' },
        { status: 400 }
      );
    }

    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);
    await sandboxApi.writeFile(sandbox.project_id, filePath, content);

    return NextResponse.json({ success: true, path: filePath });
  } catch (error) {
    console.error('Error writing file:', error);

    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to write file',
      },
      { status: 500 }
    );
  }
}
