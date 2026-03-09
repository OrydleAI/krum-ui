import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';

/**
 * GET /api/sandbox/[sandboxId]/files/read
 * Read file content from sandbox (read-only)
 * Query params:
 *   - path: Required file path to read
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
    const { searchParams } = new URL(request.url);
    const filePath = searchParams.get('path');

    if (!filePath) {
      return NextResponse.json(
        { success: false, error: 'File path is required' },
        { status: 400 }
      );
    }

    // Lookup sandbox to get project_id
    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);

    // Read file from FastAPI
    const fileResponse = await sandboxApi.readFile(sandbox.project_id, filePath);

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
    else if (!isPrintable(fileResponse.content)) {
      fileType = 'binary';
    }

    return NextResponse.json({
      success: true,
      content: fileType === 'binary' ? null : fileResponse.content,
      fileType,
      language,
      path: fileResponse.path,
    });
  } catch (error) {
    console.error('Error reading file:', error);
    
    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { success: false, error: error.detail || error.message },
        { status: error.status }
      );
    }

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
