# Preview Functionality - Next.js Implementation Guide

## Overview

This guide shows how to implement preview functionality using only Next.js. Users can enter a port number and view their running application in an iframe.

## Architecture

```
┌──────────────────────────────────────────────────────┐
│              Frontend Component                      │
│              (PreviewPanel.tsx)                      │
│                                                      │
│  • Manual port input field                          │
│  • Preview button                                    │
│  • Iframe display with fallback                     │
└──────────────────────────────────────────────────────┘
                      │
                      ▼
┌──────────────────────────────────────────────────────┐
│              Next.js API Route                       │
│              (/api/preview/url)                      │
│                                                      │
│  • Receives project_id and port                     │
│  • Calls Daytona SDK                                 │
│  • Extracts authentication token                    │
│  • Returns preview URL                               │
└──────────────────────────────────────────────────────┘
                      │
                      ▼
┌──────────────────────────────────────────────────────┐
│              Daytona SDK                             │
│  Gets preview link and extracts token                │
└──────────────────────────────────────────────────────┘
                      │
                      ▼
┌──────────────────────────────────────────────────────┐
│              Custom Proxy URL                        │
│  https://<sandbox-id>.preview.orydle.com/p/<port>   │
│  With token: ?token=<token>                          │
└──────────────────────────────────────────────────────┘
```

---

## Implementation

### 1. Next.js API Route

Create `app/api/preview/url/route.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server';

// Initialize Daytona client (you'll need to install daytona-sdk)
// import { AsyncDaytona } from 'daytona-sdk';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const projectId = searchParams.get('project_id');
    const port = searchParams.get('port');

    if (!projectId || !port) {
      return NextResponse.json(
        { error: 'Missing project_id or port' },
        { status: 400 }
      );
    }

    // Initialize Daytona client with your credentials
    const daytona = new AsyncDaytona({
      apiKey: process.env.DAYTONA_API_KEY,
      apiUrl: process.env.DAYTONA_API_URL || 'https://api.daytona.io/v1'
    });

    // Get sandbox for the project (you'll need your own logic here)
    // This is a simplified example - adapt to your sandbox management
    const sandboxId = await getSandboxIdForProject(projectId);
    const sandbox = await daytona.sandboxes.get(sandboxId);

    // Get preview link from Daytona
    const previewLink = await sandbox.get_preview_link(parseInt(port));

    // Extract token from the preview link
    let token = '';
    if (previewLink.token) {
      token = previewLink.token;
    } else if (previewLink.url.includes('?token=')) {
      token = previewLink.url.split('?token=')[1].split('&')[0];
    }

    // Generate custom proxy URL using your domain
    const proxyUrl = `https://${sandboxId}.preview.orydle.com/p/${port}/?token=${token}`;

    // Return the custom proxy URL
    return NextResponse.json({
      url: proxyUrl,
      raw_url: previewLink.url,  // Keep original Daytona URL for reference
      port: parseInt(port),
      project_id: projectId,
      sandbox_id: sandboxId,
      token: token
    });

  } catch (error) {
    console.error('Error generating preview URL:', error);
    return NextResponse.json(
      { error: 'Failed to generate preview URL' },
      { status: 500 }
    );
  }
}

// Helper function - implement based on your sandbox management strategy
async function getSandboxIdForProject(projectId: string): Promise<string> {
  // Your logic to map project ID to sandbox ID
  // Could use database, cache, or Daytona API
  throw new Error('Implement getSandboxIdForProject');
}
```

### 2. Environment Variables

Create `.env.local`:

```bash
DAYTONA_API_KEY=your_api_key_here
DAYTONA_API_URL=https://api.daytona.io/v1
```

### 3. PreviewPanel Component

Create `components/PreviewPanel.tsx`:

```typescript
"use client";

import React, { useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Play, ExternalLink, Globe, AlertCircle } from 'lucide-react';

interface PreviewPanelProps {
  projectId: string;
}

const PreviewPanel: React.FC<PreviewPanelProps> = ({ projectId }) => {
  const [port, setPort] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [currentPort, setCurrentPort] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [showIframeFallback, setShowIframeFallback] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const handlePreview = async () => {
    const portNum = parseInt(port);
    
    // Validate port
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      setError('Please enter a valid port number (1-65535)');
      return;
    }

    setIsLoading(true);
    setError('');
    setShowIframeFallback(false);

    try {
      // Call Next.js API route
      const response = await fetch(
        `/api/preview/url?project_id=${projectId}&port=${portNum}`
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to get preview URL');
      }

      const data = await response.json();
      
      // Set preview URL
      setPreviewUrl(data.url);
      setCurrentPort(portNum);

      // Reload iframe
      if (iframeRef.current) {
        iframeRef.current.src = data.url;
      }

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load preview';
      setError(errorMessage);
      console.error('Preview error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handlePreview();
    }
  };

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Control Panel */}
      <Card className="m-4 flex-shrink-0">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-4 w-4" />
            Application Preview
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Port Input */}
          <div className="flex gap-2">
            <Input
              type="number"
              placeholder="Enter port (e.g., 3000)"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              onKeyPress={handleKeyPress}
              min="1"
              max="65535"
              className="flex-1"
            />
            <Button
              onClick={handlePreview}
              disabled={isLoading || !port}
              className="flex items-center gap-1"
            >
              {isLoading ? (
                <>Loading...</>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  Preview
                </>
              )}
            </Button>
          </div>

          {/* Current Preview Info */}
          {previewUrl && (
            <div className="flex items-center justify-between p-2 bg-muted rounded-md">
              <span className="text-xs text-muted-foreground">
                Port {currentPort} • Click to open in new tab
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => window.open(previewUrl, '_blank')}
              >
                <ExternalLink className="h-3 w-3" />
              </Button>
            </div>
          )}

          {/* Error Display */}
          {error && (
            <div className="flex items-center gap-2 p-3 border border-red-200 bg-red-50 text-red-700 rounded-md">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm">{error}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Preview Frame */}
      <div className="flex-1 m-4 mt-0">
        {previewUrl ? (
          <div className="h-full border rounded-md overflow-hidden bg-white flex flex-col">
            {/* Preview Header */}
            <div className="flex items-center justify-between p-2 border-b bg-gray-50">
              <span className="text-sm text-gray-600">Port {currentPort} Preview</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(previewUrl, '_blank')}
                className="flex items-center gap-1"
              >
                <ExternalLink className="h-3 w-3" />
                Open in New Tab
              </Button>
            </div>

            {/* Iframe */}
            <div className="flex-1 relative">
              <iframe
                ref={iframeRef}
                src={previewUrl}
                className="w-full h-full border-0"
                title={`Preview for port ${currentPort}`}
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals"
                onError={() => {
                  setError('Failed to load preview in iframe. Try opening in a new tab.');
                  setShowIframeFallback(true);
                }}
              />

              {/* Fallback for iframe issues */}
              {showIframeFallback && (
                <div className="absolute inset-0 flex items-center justify-center bg-white bg-opacity-90">
                  <div className="text-center">
                    <AlertCircle className="h-8 w-8 mx-auto mb-2 text-amber-500" />
                    <p className="text-sm text-gray-600 mb-3">
                      Preview cannot be displayed in iframe
                    </p>
                    <Button
                      onClick={() => window.open(previewUrl, '_blank')}
                      className="flex items-center gap-1"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open in New Tab
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="h-full flex items-center justify-center border rounded-md bg-gradient-to-br from-gray-50 to-gray-100">
            <div className="text-center text-muted-foreground max-w-md">
              <Globe className="h-16 w-16 mx-auto mb-4 text-blue-500 opacity-20" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                Application Preview
              </h3>
              <p className="text-sm text-gray-600 mb-4">
                Enter the port number where your application is running
              </p>
              <p className="text-xs text-gray-400">
                💡 Tip: Common ports are 3000 (React/Next.js), 8080 (Node.js), 5000 (Flask)
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PreviewPanel;
```

### 4. Integrate into IDE

In your IDE component (e.g., `app/ide/page.tsx`):

```typescript
import PreviewPanel from '@/components/PreviewPanel';

export default function IDE() {
  const projectId = "your-project-id"; // Get from your app state

  return (
    <div className="h-screen">
      {/* Your other IDE components */}
      <PreviewPanel projectId={projectId} />
    </div>
  );
}
```

---

## Testing

### 1. Start Your Next.js App

```bash
npm run dev
```

### 2. Test the Preview

1. Navigate to your IDE page
2. Start a dev server in your sandbox (e.g., `npm run dev` on port 3000)
3. Enter the port number (3000) in the preview panel
4. Click "Preview"
5. Your application should load in the iframe

### 3. Test API Route Directly

```bash
curl "http://localhost:3000/api/preview/url?project_id=test-project&port=3000"
```
sandbox-id.preview.orydle.com/p/3000/?token=abc123",
  "raw_url": "https://
Expected response:
```json
{
  "url": "https://3000-sandbox-id.proxy.daytona.works/?token=abc123",
  "port": 3000,
  "project_id": "test-project",
  "sandbox_id": "sandbox-id",
  "token": "abc123"
}
```

---

## Common Issues

### 1. "Failed to generate preview URL"

**Solution:** 
- Verify `DAYTONA_API_KEY` is set in `.env.local`
- Check that `getSandboxIdForProject()` is implemented correctly
- Ensure the sandbox exists and is running

### 2. Iframe shows blank screen

**Solution:**
- Check browser console for CSP errors
- Use "Open in New Tab" button as fallback
- Some apps block iframe embedding (Auth0, certain frameworks)

### 3. Port validation errors

**Solution:**
- Ensure port is between 1-65535
- Verify the application is actually running on that port in the sandbox

---

## Summary

**What you get:**
- ✅ Simple manual port input
- ✅ Custom proxy URL: `https://<sandbox-id>.preview.orydle.com/p/<port>/?token=<token>`
- ✅ Iframe preview with fallback
- ✅ Authentication token handling

**Key files:**
- `app/api/preview/url/route.ts` - API route
- `components/PreviewPanel.tsx` - UI component
- `.env.local` - Environment configuration

**No FastAPI needed** - everything runs in Next.js!

---

## Custom Proxy URL Format

The implementation uses a custom proxy at `*.preview.orydle.com` instead of direct Daytona URLs:

```
Custom Proxy:  https://sandbox-abc123.preview.orydle.com/p/3000/?token=xyz
                      └── sandbox ID ──┘           └─ port ─┘   └─ token ─┘

Direct Daytona: https://3000-sandbox-abc123.proxy.daytona.works/?token=xyz
                       └─ port ─┘└── sandbox ID ──┘
```

**Why custom proxy?**
- Same-origin policy for better iframe embedding
- Your own domain branding
- Control over CORS and security policies

*Note: The custom proxy infrastructure (NGINX, DNS, SSL) is set up separately. This guide covers only the application code
*For custom proxy setup (optional), see your infrastructure documentation.*
