/**
 * LangGraph Authentication Provider
 * Simple authentication provider for LangGraph SDK integration
 */

'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { getLangGraphClient, initializeLangGraphClient } from '@/lib/langgraph/client';
import type { LangGraphClient } from '@/lib/langgraph/client';

interface LangGraphAuthContextType {
  client: LangGraphClient | null;
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  reconnect: () => Promise<void>;
}

const LangGraphAuthContext = createContext<LangGraphAuthContextType | undefined>(undefined);

interface LangGraphAuthProviderProps {
  children: React.ReactNode;
}

export function LangGraphAuthProvider({ children }: LangGraphAuthProviderProps) {
  const [client, setClient] = useState<LangGraphClient | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setIsConnecting(true);
    setError(null);

    try {
      const langGraphClient = await initializeLangGraphClient();
      setClient(langGraphClient);
      setIsConnected(true);
      console.log('LangGraph client connected successfully');
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to connect to LangGraph';
      setError(errorMessage);
      setIsConnected(false);
      console.error('LangGraph connection failed:', err);
    } finally {
      setIsConnecting(false);
    }
  };

  const reconnect = async () => {
    if (isConnecting) return;
    await connect();
  };

  useEffect(() => {
    connect();
  }, []);

  const value: LangGraphAuthContextType = {
    client,
    isConnected,
    isConnecting,
    error,
    reconnect,
  };

  return (
    <LangGraphAuthContext.Provider value={value}>
      {children}
    </LangGraphAuthContext.Provider>
  );
}

/**
 * Hook to use LangGraph authentication context
 */
export function useLangGraphAuth(): LangGraphAuthContextType {
  const context = useContext(LangGraphAuthContext);
  if (context === undefined) {
    throw new Error('useLangGraphAuth must be used within a LangGraphAuthProvider');
  }
  return context;
}

/**
 * Hook to get LangGraph client directly
 */
export function useLangGraphClient(): LangGraphClient | null {
  const { client } = useLangGraphAuth();
  return client;
}
