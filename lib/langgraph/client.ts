import { Client } from '@langchain/langgraph-sdk';
import { getConfig } from './config';

export function createClient(accessToken: string) {
  const config = getConfig();
  return new Client({
    apiUrl: config?.deploymentUrl || "",
    apiKey: accessToken,
    defaultHeaders: {
      "x-auth-scheme": "langsmith",
    },
  });
}