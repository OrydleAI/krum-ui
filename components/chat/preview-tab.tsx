"use client"

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Play, ExternalLink, Globe, AlertCircle, Loader2, RefreshCw, X } from 'lucide-react';

interface PreviewTabProps {
  sandboxId?: string | null;
  detectedPort?: number | null;
}

export function PreviewTab({ sandboxId, detectedPort }: PreviewTabProps) {
  const [port, setPort] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [currentPort, setCurrentPort] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [showIframeFallback, setShowIframeFallback] = useState(false);
  const [isChangingPort, setIsChangingPort] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const autoPreviewedPortRef = useRef<number | null>(null);

  const loadPreview = useCallback(async (portNum: number) => {
    if (!sandboxId) return;
    setIsLoading(true);
    setError('');
    setShowIframeFallback(false);
    try {
      const response = await fetch(`/api/preview/url?sandbox_id=${encodeURIComponent(sandboxId)}&port=${portNum}`);
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to get preview URL');
      }
      const data = await response.json();
      setPreviewUrl(data.url);
      setCurrentPort(portNum);
      setIsChangingPort(false);
      if (iframeRef.current) {
        iframeRef.current.src = data.url;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load preview');
    } finally {
      setIsLoading(false);
    }
  }, [sandboxId]);

  const handlePreview = useCallback(async () => {
    const portNum = parseInt(port);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      setError('Please enter a valid port number (1–65535)');
      return;
    }
    await loadPreview(portNum);
  }, [port, loadPreview]);

  // Auto-trigger preview when the agent reports a port
  useEffect(() => {
    if (
      detectedPort &&
      sandboxId &&
      detectedPort !== autoPreviewedPortRef.current
    ) {
      autoPreviewedPortRef.current = detectedPort;
      setPort(String(detectedPort));
      loadPreview(detectedPort);
    }
  }, [detectedPort, sandboxId, loadPreview]);

  const handleReload = useCallback(() => {
    if (iframeRef.current && previewUrl) {
      iframeRef.current.src = iframeRef.current.src;
    }
  }, [previewUrl]);

  const handleOpenNewTab = useCallback(() => {
    window.open(previewUrl, '_blank');
  }, [previewUrl]);

  if (!sandboxId) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="text-center space-y-3">
          <Globe className="h-12 w-12 mx-auto text-muted-foreground/20" />
          <p className="text-sm text-muted-foreground">No sandbox connected to this project</p>
        </div>
      </div>
    );
  }

  const hasPreview = !!previewUrl;

  return (
    <div className="h-full flex flex-col bg-background overflow-hidden">

      {/* ── Control bar ─────────────────────────────────────────────── */}
      {hasPreview && !isChangingPort ? (
        /* Slim active-preview bar */
        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border bg-panel shrink-0">
          <span className="flex-1 text-xs font-mono text-muted-foreground">
            Previewing port: {currentPort}
          </span>
          <button
            onClick={handleReload}
            className="shrink-0 p-1 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors"
            title="Reload preview"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          <button
            onClick={handleOpenNewTab}
            className="shrink-0 p-1 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors"
            title="Open in new tab"
          >
            <ExternalLink className="w-3 h-3" />
          </button>
          <button
            onClick={() => setIsChangingPort(true)}
            className="shrink-0 px-2 py-0.5 rounded text-[10px] font-mono text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
            title="Change port"
          >
            change
          </button>
        </div>
      ) : (
        /* Port entry form */
        <div className="px-3 py-2 border-b border-border bg-panel shrink-0">
          {isChangingPort && (
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground font-mono">Change port</span>
              <button
                onClick={() => setIsChangingPort(false)}
                className="p-0.5 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input
              type="number"
              placeholder="Port (e.g. 3000)"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handlePreview()}
              min="1"
              max="65535"
              disabled={isLoading}
              className="flex-1 bg-background border border-border rounded px-2 py-1.5 text-xs font-mono text-foreground placeholder:text-muted-foreground outline-none focus:border-primary transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <Button
              onClick={handlePreview}
              disabled={isLoading || !port}
              size="sm"
              className="h-8 px-3 text-xs"
            >
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <><Play className="h-3 w-3 mr-1" />Preview</>
              )}
            </Button>
          </div>

          {error && (
            <div className="flex items-start gap-1.5 mt-2 text-xs text-destructive">
              <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}

      {/* ── Preview area ─────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 relative">
        {hasPreview ? (
          <>
            <iframe
              ref={iframeRef}
              src={previewUrl}
              className="w-full h-full border-0"
              title={`Preview :${currentPort}`}
              sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads"
              onError={() => {
                setError('Failed to load preview in iframe.');
                setShowIframeFallback(true);
              }}
            />
            {showIframeFallback && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/95">
                <div className="text-center space-y-3">
                  <AlertCircle className="h-10 w-10 mx-auto text-amber-500" />
                  <p className="text-sm font-medium">Cannot display in iframe</p>
                  <p className="text-xs text-muted-foreground">This app blocks iframe embedding</p>
                  <Button onClick={handleOpenNewTab} size="sm" className="flex items-center gap-1.5">
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in New Tab
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="h-full flex items-center justify-center">
            <div className="text-center space-y-3">
              <Globe className="h-12 w-12 mx-auto text-primary/20" />
              <p className="text-sm text-muted-foreground">Enter a port to preview your app</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
