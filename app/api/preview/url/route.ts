import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import { sandboxApi, FastAPIError } from '@/lib/api/fastapi-client';

/**
 * GET /api/preview/url
 * Get preview URL for a sandbox port
 * 
 * BFF layer - forwards to FastAPI backend
 */
export async function GET(request: NextRequest) {
  try {
    // Authenticate user
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const sandboxId = searchParams.get('sandbox_id');
    const port = searchParams.get('port');

    if (!sandboxId || !port) {
      return NextResponse.json(
        { error: 'Missing sandbox_id or port' },
        { status: 400 }
      );
    }

    // Validate port
    const portNum = parseInt(port);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      return NextResponse.json(
        { error: 'Invalid port number. Must be between 1-65535' },
        { status: 400 }
      );
    }

    // Lookup sandbox to get project_id
    const sandbox = await sandboxApi.lookupBySandboxId(sandboxId);

    // Get preview link from FastAPI
    const previewLink = await sandboxApi.getPreviewLink(sandbox.project_id, portNum);

    // Extract token from the URL if not provided directly
    let token = previewLink.token || '';
    if (!token && previewLink.url.includes('?token=')) {
      token = previewLink.url.split('?token=')[1].split('&')[0];
    }

    // Generate custom proxy URL using orydle.com domain
    const proxyUrl = `https://${portNum}-${sandboxId}.preview.orydle.com/?token=${token}`;

    // Return the custom proxy URL
    return NextResponse.json({
      url: proxyUrl,
      raw_url: previewLink.url,  // Keep original Daytona URL for reference
      port: portNum,
      sandbox_id: sandboxId,
      token: token
    });

  } catch (error) {
    console.error('Error generating preview URL:', error);
    
    if (error instanceof FastAPIError) {
      return NextResponse.json(
        { 
          error: error.detail || error.message,
        },
        { status: error.status }
      );
    }

    return NextResponse.json(
      { 
        error: 'Failed to generate preview URL',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
