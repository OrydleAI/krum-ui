import { NextRequest, NextResponse } from 'next/server';
import { getSandbox } from '@/lib/daytona/client';

export async function GET(request: NextRequest) {
  try {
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

    // Get sandbox from Daytona
    const sandbox = await getSandbox(sandboxId);

    // Get preview link from Daytona
    const previewLink = await sandbox.getPreviewLink(portNum);

    // Extract token from the preview link
    let token = '';
    if (previewLink.token) {
      token = previewLink.token;
    } else if (previewLink.url.includes('?token=')) {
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
    return NextResponse.json(
      { 
        error: 'Failed to generate preview URL',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
