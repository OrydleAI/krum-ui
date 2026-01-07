"use client"

import React, { useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Play, ExternalLink, Globe, AlertCircle, Loader2 } from 'lucide-react';

interface PreviewTabProps {
  sandboxId?: string | null;
}

export function PreviewTab({ sandboxId }: PreviewTabProps) {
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

    if (!sandboxId) {
      setError('No sandbox connected to this project');
      return;
    }

    setIsLoading(true);
    setError('');
    setShowIframeFallback(false);

    try {
      // Call Next.js API route
      const response = await fetch(
        `/api/preview/url?sandbox_id=${sandboxId}&port=${portNum}`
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

  if (!sandboxId) {
    return (
      <div className="h-full flex items-center justify-center bg-card rounded-lg border border-border p-8">
        <div className="text-center space-y-3">
          <Globe className="h-16 w-16 mx-auto text-muted-foreground/30" />
          <h3 className="text-lg font-semibold text-foreground">
            No Sandbox Connected
          </h3>
          <p className="text-sm text-muted-foreground max-w-md">
            Create a Daytona sandbox for this project to preview running applications
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-card rounded-lg border border-border overflow-hidden">
      {/* Control Panel */}
      <div className="flex-shrink-0 border-b border-border">
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">Application Preview</h3>
          </div>
          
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
              className="flex-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              disabled={isLoading}
            />
            <Button
              onClick={handlePreview}
              disabled={isLoading || !port}
              className="flex items-center gap-1.5"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Preview
                </>
              )}
            </Button>
          </div>

          {/* Error Display */}
          {error && (
            <div className="flex items-start gap-2 p-3 border border-destructive/50 bg-destructive/10 text-destructive rounded-md">
              <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span className="text-sm">{error}</span>
            </div>
          )}

          {/* Helpful Tips */}
          {!previewUrl && !error && (
            <div className="text-xs text-muted-foreground space-y-1">
              <p>💡 <strong>Common ports:</strong></p>
              <ul className="ml-4 space-y-0.5">
                <li>• 3000 - React/Next.js</li>
                <li>• 8080 - Node.js/Express</li>
                <li>• 5000 - Flask/Python</li>
                <li>• 4200 - Angular</li>
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Preview Frame */}
      <div className="flex-1 min-h-0">
        {previewUrl ? (
          <div className="h-full flex flex-col bg-background">
            {/* Preview Header */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-muted/50 flex-shrink-0">
              <span className="text-xs font-medium text-foreground">
                Previewing Port {currentPort}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(previewUrl, '_blank')}
                className="h-7 px-2 flex items-center gap-1.5"
              >
                <ExternalLink className="h-3 w-3" />
                <span className="text-xs">New Tab</span>
              </Button>
            </div>

            {/* Iframe */}
            <div className="flex-1 relative min-h-0">
              <iframe
                ref={iframeRef}
                src={previewUrl}
                className="w-full h-full border-0"
                title={`Preview for port ${currentPort}`}
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads"
                onError={() => {
                  setError('Failed to load preview in iframe. Try opening in a new tab.');
                  setShowIframeFallback(true);
                }}
              />

              {/* Fallback for iframe issues */}
              {showIframeFallback && (
                <div className="absolute inset-0 flex items-center justify-center bg-background/95">
                  <div className="text-center space-y-3">
                    <AlertCircle className="h-10 w-10 mx-auto text-amber-500" />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-foreground">
                        Preview cannot be displayed in iframe
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Some applications block iframe embedding
                      </p>
                    </div>
                    <Button
                      onClick={() => window.open(previewUrl, '_blank')}
                      className="flex items-center gap-1.5"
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
          <div className="h-full flex items-center justify-center">
            <div className="text-center text-muted-foreground max-w-md space-y-3">
              <Globe className="h-16 w-16 mx-auto text-primary/20" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">
                  Application Preview
                </h3>
                <p className="text-sm text-muted-foreground">
                  Enter the port number where your application is running
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
