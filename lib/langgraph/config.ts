export function getConfig() {
  return {
    name: "Krum Agent",
    deploymentUrl: process.env.NEXT_PUBLIC_LANGGRAPH_DEPLOYMENT_URL || "http://127.0.0.1:20244",
    agentId: process.env.NEXT_PUBLIC_LANGGRAPH_AGENT_ID || "krum-agent",
  };
}

