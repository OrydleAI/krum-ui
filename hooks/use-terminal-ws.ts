/**
 * Hook for managing a single terminal session's WebSocket connection.
 *
 * Handles connect/reconnect, message routing, and cleanup.
 */

'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useTerminalStore } from '@/lib/stores/terminal-store';

// Build the WebSocket URL from NEXT_PUBLIC_API_URL (same backend as REST).
// Converts http(s) → ws(s) and appends the terminal WS path.
function getWsUrl(projectId: number, sessionId: string, userId: string): string {
  if (typeof window === 'undefined') return '';

  // Prefer explicit WS URL, then derive from API URL
  const apiUrl =
    process.env.NEXT_PUBLIC_FASTAPI_WS_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:8000';

  const wsBase = apiUrl
    .replace(/^https:/, 'wss:')
    .replace(/^http:/, 'ws:');

  return `${wsBase}/api/v1/terminals/${projectId}/${sessionId}/ws?user_id=${encodeURIComponent(userId)}`;
}

interface OutputMessage {
  data: string;
  stream: string;
}

interface ExitMessage {
  exitCode: number;
  cwd: string;
  durationMs?: number;
}

interface UseTerminalWsOptions {
  projectId: number;
  sessionId: string;
  /** Callback when command output arrives */
  onOutput: (msg: OutputMessage) => void;
  /** Callback when a command exits */
  onExit?: (msg: ExitMessage) => void;
  /** Callback on status change (connected, closed) */
  onStatus?: (status: string, data?: string, shell?: string, resourceLimits?: Record<string, string>) => void;
  /** Callback on error */
  onError?: (message: string) => void;
  /** Callback when a command is blocked by the security filter */
  onFilterBlocked?: (message: string, cwd: string) => void;
  /** Callback on session-level error (crash, disconnect) */
  onSessionError?: (message: string, retryable: boolean) => void;
}

const MAX_RECONNECT_ATTEMPTS = 5;

export function useTerminalWs({
  projectId,
  sessionId,
  onOutput,
  onExit,
  onStatus,
  onError,
  onFilterBlocked,
  onSessionError,
}: UseTerminalWsOptions) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const setWs = useTerminalStore((s) => s.setWs);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasConnectedRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);

  const connect = useCallback(() => {
    if (!userId) return;

    // Prevent duplicate connections
    if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;

    const ws = new WebSocket(getWsUrl(projectId, sessionId, userId));
    wsRef.current = ws;
    setWs(sessionId, ws);

    ws.onopen = () => {
      // Clear any pending reconnect
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      hasConnectedRef.current = true;
      reconnectAttemptsRef.current = 0;
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
          case 'terminal.output':
          case 'output':
            onOutput({
              data: msg.data ?? '',
              stream: msg.stream ?? 'stdout',
            });
            break;
          case 'terminal.exit':
            onExit?.({
              exitCode: msg.exitCode ?? 0,
              cwd: msg.cwd ?? '',
              durationMs: msg.durationMs,
            });
            break;
          case 'status':
            onStatus?.(msg.status, msg.data, msg.shell, msg.resource_limits);
            break;
          case 'error':
            onError?.(msg.data ?? 'Unknown error');
            break;
          case 'filter.blocked':
            onFilterBlocked?.(msg.data ?? 'Command blocked', msg.cwd ?? '');
            break;
          case 'session.error':
            onSessionError?.(msg.data ?? 'Session error', msg.retryable ?? false);
            break;
          case 'pong':
            // Keep-alive response — no action needed
            break;
        }
      } catch {
        // Non-JSON message — write raw
        onOutput({ data: event.data, stream: 'stdout' });
      }
    };

    ws.onclose = (event) => {
      setWs(sessionId, null);
      // Auto-reconnect unless closed intentionally (code 1000) or auth failure
      if (event.code !== 1000 && event.code < 4000) {
        reconnectAttemptsRef.current++;
        if (reconnectAttemptsRef.current <= MAX_RECONNECT_ATTEMPTS) {
          reconnectTimer.current = setTimeout(connect, 2000);
        } else {
          onError?.('Unable to connect to terminal. Please check the backend is running.');
        }
      }
    };

    ws.onerror = () => {
      // Only show error to user if we previously had a working connection
      // (transient errors during initial connect / reconnect are silently retried)
      if (hasConnectedRef.current) {
        onError?.('WebSocket connection lost. Reconnecting...');
      }
    };
  }, [userId, projectId, sessionId, onOutput, onExit, onStatus, onError, onFilterBlocked, onSessionError, setWs]);

  // Send a command through the WebSocket
  const sendInput = useCallback(
    (command: string) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data: command }));
      }
    },
    [],
  );

  // Send resize event
  const sendResize = useCallback(
    (cols: number, rows: number) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    },
    [],
  );

  // Connect on mount, disconnect on unmount
  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        wsRef.current.close(1000, 'Component unmounted');
        wsRef.current = null;
        setWs(sessionId, null);
      }
    };
  }, [connect, sessionId, setWs]);

  return { sendInput, sendResize, reconnect: connect };
}
