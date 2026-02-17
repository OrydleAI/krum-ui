const FALSE_VALUES = new Set(["0", "false", "off", "no"]);

function parseEnableFlag(rawValue: string | undefined): boolean {
  if (rawValue === undefined) {
    return true;
  }

  const normalizedValue = rawValue.trim().toLowerCase();
  return !FALSE_VALUES.has(normalizedValue);
}

/**
 * Global runtime toggle for LangGraph + sandbox-dependent behavior.
 *
 * Default is enabled when env is missing.
 */
export const isAgentRuntimeEnabled = parseEnableFlag(
  process.env.NEXT_PUBLIC_ENABLE_AGENT_RUNTIME
);

