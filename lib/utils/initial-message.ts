export interface PendingInitialMessagePayload {
  projectId: number;
  threadId: string;
  message: string;
  messageHash: string;
  createdAt: number;
}

export function normalizeInitialMessage(message: string): string {
  return message.normalize("NFC").replace(/\r\n/g, "\n").trim();
}

export function hashInitialMessage(message: string): string {
  const normalized = normalizeInitialMessage(message);
  let hash = 2166136261;

  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function buildPendingInitialStorageKey(threadId: string): string {
  return `pendingInitial:${threadId}`;
}

export function buildInitialSentStorageKey(threadId: string, messageHash: string): string {
  return `initial-sent:${threadId}:${messageHash}`;
}

export function buildResumeRunStorageKey(threadId: string): string {
  return `resume:${threadId}`;
}

export function buildStoppedStorageKey(threadId: string): string {
  return `stopped:${threadId}`;
}
