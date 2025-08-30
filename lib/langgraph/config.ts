/**
 * LangGraph SDK Configuration
 * Environment variables and configuration management for LangGraph integration
 */

export const langGraphConfig = {
  // API Configuration  
  apiUrl: process.env.NEXT_PUBLIC_LANGGRAPH_DEPLOYMENT_URL || 'http://localhost:2024',
  // No API key required for Deep Agents pattern
  
  // Agent Configuration
  defaultAgentId: process.env.NEXT_PUBLIC_LANGGRAPH_AGENT_ID || 'agent',
  
  // Agent role mappings for Krum AI
  agentRoles: {
    analyst: 'agent',
    pm: 'agent', 
    'ux-expert': 'agent',
    architect: 'agent'
  } as const,
  
  // Stream configuration
  streamConfig: {
    mode: 'messages' as const,
    streamMode: 'messages' as const
  },
  
  // Thread configuration
  threadConfig: {
    configurable: {}
  }
} as const;

export type AgentRole = keyof typeof langGraphConfig.agentRoles;

/**
 * Validate required environment variables
 */
export function validateConfig() {
  const required = ['NEXT_PUBLIC_LANGGRAPH_DEPLOYMENT_URL'];
  const missing = required.filter(key => !process.env[key]);
  
  if (missing.length > 0) {
    console.warn(`Missing LangGraph environment variables: ${missing.join(', ')}`);
  }
  
  return missing.length === 0;
}
