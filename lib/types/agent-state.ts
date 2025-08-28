/**
 * Agent state types following Deep Agents patterns
 * Files and todos are extracted from agent memory state via LangGraph stream updates
 */

export interface TodoItem {
  id: string;
  content: string;
  status: "pending" | "in_progress" | "completed";
  createdAt?: Date;
  updatedAt?: Date;
}

export interface FileItem {
  name: string;
  content: string;
  path?: string;
  language?: string;
}

export interface SubAgent {
  id: string;
  name: string;
  subAgentName: string;
  input: any;
  output?: any;
  status: "pending" | "active" | "completed" | "error";
}

export interface ToolCall {
  id: string;
  name: string;
  args: any;
  result?: string;
  status: "pending" | "completed" | "error";
}

/**
 * Agent state structure from LangGraph stream updates
 * Following Deep Agents pattern: nodeData contains files, todos, subAgents, etc.
 */
export interface AgentStateUpdate {
  [node: string]: {
    files?: Record<string, string>;
    todos?: TodoItem[];
    subAgents?: SubAgent[];
    toolCalls?: ToolCall[];
    messages?: any[];
    [key: string]: any;
  };
}
