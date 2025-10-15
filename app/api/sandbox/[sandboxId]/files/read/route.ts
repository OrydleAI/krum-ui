import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { prisma } from '@/lib/db';
import { readSandboxFile, getSandboxFileDetails } from '@/lib/daytona/client';

/**
 * GET /api/sandbox/[sandboxId]/files/read
 * Read file content from sandbox (read-only)
 * Query params:
 *   - path: Required file path to read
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
    const { searchParams } = new URL(request.url);
    const filePath = searchParams.get('path');

    if (!filePath) {
      return NextResponse.json(
        { success: false, error: 'File path is required' },
        { status: 400 }
      );
    }

    // Get sandbox metadata and verify ownership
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

    // Get file details to check if it's a file
    const fileDetails = await getSandboxFileDetails(sandboxId, filePath);
    
    if (fileDetails.isDir) {
      return NextResponse.json(
        { success: false, error: 'Cannot read directory as file' },
        { status: 400 }
      );
    }

    // Check file size (limit to 10MB for viewing)
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (fileDetails.size > maxSize) {
      return NextResponse.json(
        { 
          success: false, 
          error: `File too large to view (${Math.round(fileDetails.size / 1024 / 1024)}MB). Maximum size is 10MB.` 
        },
        { status: 413 }
      );
    }

    // Read file content
    const content = await readSandboxFile(sandboxId, filePath);

    // Detect file type from extension
    const extension = filePath.split('.').pop()?.toLowerCase() || '';
    let fileType: 'code' | 'text' | 'markdown' | 'binary' = 'text';
    let language: string | undefined;

    // Markdown files
    if (['md', 'markdown'].includes(extension)) {
      fileType = 'markdown';
    }
    // Text files
    else if (['txt', 'log', 'csv', 'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env'].includes(extension)) {
      fileType = 'text';
    }
    // Code files
    else if (['js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'scala', 'sh', 'bash', 'sql', 'css', 'scss', 'html'].includes(extension)) {
      fileType = 'code';
      language = getLanguageFromExtension(extension);
    }
    // Check if content is binary
    else if (!isPrintable(content)) {
      fileType = 'binary';
    }

    // Update last accessed timestamp
    await prisma.project_sandboxes.update({
      where: { sandbox_id: sandboxId },
      data: { last_accessed_at: new Date() },
    });

    return NextResponse.json({
      success: true,
      content: fileType === 'binary' ? null : content,
      fileType,
      language,
      size: fileDetails.size,
      path: filePath,
    });
  } catch (error) {
    console.error('Error reading file:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to read file' 
      },
      { status: 500 }
    );
  }
}

/**
 * Map file extension to Monaco language
 */
function getLanguageFromExtension(ext: string): string {
  const languageMap: Record<string, string> = {
    js: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    py: 'python',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    cs: 'csharp',
    go: 'go',
    rs: 'rust',
    rb: 'ruby',
    php: 'php',
    swift: 'swift',
    kt: 'kotlin',
    scala: 'scala',
    sh: 'shell',
    bash: 'shell',
    sql: 'sql',
    css: 'css',
    scss: 'scss',
    html: 'html',
    json: 'json',
    xml: 'xml',
    yaml: 'yaml',
    yml: 'yaml',
  };

  return languageMap[ext] || 'plaintext';
}

/**
 * Check if content is printable text
 */
function isPrintable(content: string): boolean {
  // Check if string contains only printable characters
  // eslint-disable-next-line no-control-regex
  const nonPrintableRegex = /[\x00-\x08\x0B-\x0C\x0E-\x1F]/;
  return !nonPrintableRegex.test(content);
}
