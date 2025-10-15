/**
 * Daytona SDK Client Configuration
 * Manages Daytona sandbox lifecycle and operations
 */

import { Daytona, type DaytonaConfig } from '@daytonaio/sdk';
import type { Sandbox } from '@daytonaio/sdk';

let daytonaClient: Daytona | null = null;

/**
 * Get or create singleton Daytona client instance
 */
export function getDaytonaClient(): Daytona {
  if (!daytonaClient) {
    const config: DaytonaConfig = {
      apiKey: process.env.DAYTONA_API_KEY,
      apiUrl: process.env.DAYTONA_API_URL || 'https://app.daytona.io/api',
      target: process.env.DAYTONA_TARGET || 'us',
    };

    if (!config.apiKey) {
      throw new Error('DAYTONA_API_KEY environment variable is required');
    }

    daytonaClient = new Daytona(config);
  }

  return daytonaClient;
}

/**
 * Create a new sandbox for a project
 */
export async function createSandbox(projectId: number): Promise<Sandbox> {
  const daytona = getDaytonaClient();

  const sandbox = await daytona.create(
    {
      snapshot: process.env.DAYTONA_DEFAULT_SNAPSHOT || undefined,
      labels: {
        projectId: projectId.toString(),
        createdBy: 'krum-ai',
      },
      autoStopInterval: 60, // 60 minutes of inactivity
      autoArchiveInterval: 7 * 24 * 60, // 7 days
      public: true,
    },
    { timeout: 90 } // 90 second timeout for creation
  );

  return sandbox;
}

/**
 * Get sandbox by ID
 */
export async function getSandbox(sandboxId: string): Promise<Sandbox> {
  const daytona = getDaytonaClient();
  return await daytona.get(sandboxId);
}

/**
 * Delete a sandbox
 */
export async function deleteSandbox(sandboxId: string): Promise<void> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  await daytona.delete(sandbox, 60); // 60 second timeout
}

/**
 * Start a stopped sandbox
 */
export async function startSandbox(sandboxId: string): Promise<void> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  await daytona.start(sandbox, 60); // 60 second timeout
}

/**
 * Stop a running sandbox
 */
export async function stopSandbox(sandboxId: string): Promise<void> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  await sandbox.stop(60); // 60 second timeout
}

/**
 * Get sandbox working directory
 */
export async function getSandboxWorkDir(sandboxId: string): Promise<string> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  return await sandbox.getWorkDir();
}

/**
 * Read file content from sandbox
 */
export async function readSandboxFile(
  sandboxId: string,
  filePath: string
): Promise<string> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);

  const buffer = await sandbox.fs.downloadFile(filePath);
  return buffer.toString('utf-8');
}

/**
 * List files in sandbox directory
 */
export async function listSandboxFiles(
  sandboxId: string,
  path: string
): Promise<
  Array<{
    name: string;
    size: number;
    mode: string;
    modTime: string;
    isDir: boolean;
  }>
> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);

  return await sandbox.fs.listFiles(path);
}

/**
 * Get detailed file information
 */
export async function getSandboxFileDetails(
  sandboxId: string,
  filePath: string
) {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);

  return await sandbox.fs.getFileDetails(filePath);
}

/**
 * Refresh sandbox data from API
 */
export async function refreshSandboxData(sandboxId: string): Promise<Sandbox> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  await sandbox.refreshData();
  return sandbox;
}
