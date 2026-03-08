// ── Types ──────────────────────────────────────────────────────────────────

export interface TraceEntry {
  step: number;
  agent: string;
  action: string;
  toolCalls: string[];
  inputHash: string;
  outputHash: string;
  inputPayload: unknown;
  outputPayload: unknown;
  durationMs: number;
  tokenCount: number;
  success: boolean;
  error: string | null;
  rationale: string | null;
  timestamp: string;
}

export interface AgentTrajectory {
  scenarioId: string;
  scenarioName: string;
  goldenHash: string;
  recordedAt: string;
  trajectory: TraceEntry[];
  finalStateHash: string;
  totalSteps: number;
  totalTokens: number;
  totalDurationMs: number;
}

export interface TrajectoryComparison {
  match: boolean;
  stepCountMatch: boolean;
  sequenceMatch: boolean;
  toolCallsMatch: boolean;
  deviations: TrajectoryDeviation[];
}

export interface TrajectoryDeviation {
  step: number;
  field: string;
  expected: unknown;
  actual: unknown;
  severity: "info" | "warning" | "critical";
}

// ── Helpers ────────────────────────────────────────────────────────────────

function hashPayload(payload: unknown): string {
  const { createHash } = require("node:crypto");
  const serialized = JSON.stringify(payload, null, 0);
  return createHash("sha256").update(serialized).digest("hex").slice(0, 16);
}

// ── AgentTracer ────────────────────────────────────────────────────────────

export class AgentTracer {
  private entries: TraceEntry[] = [];
  private stepCounter = 0;
  private startTime: number;
  private scenarioId: string;
  private scenarioName: string;

  constructor(scenarioId: string, scenarioName: string) {
    this.scenarioId = scenarioId;
    this.scenarioName = scenarioName;
    this.startTime = Date.now();
  }

  recordAction(params: {
    agent: string;
    action: string;
    toolCalls?: string[];
    input: unknown;
    output: unknown;
    durationMs: number;
    tokenCount?: number;
    success: boolean;
    error?: string | null;
    rationale?: string | null;
  }): TraceEntry {
    this.stepCounter++;
    const entry: TraceEntry = {
      step: this.stepCounter,
      agent: params.agent,
      action: params.action,
      toolCalls: params.toolCalls ?? [],
      inputHash: hashPayload(params.input),
      outputHash: hashPayload(params.output),
      inputPayload: params.input,
      outputPayload: params.output,
      durationMs: params.durationMs,
      tokenCount: params.tokenCount ?? 0,
      success: params.success,
      error: params.error ?? null,
      rationale: params.rationale ?? null,
      timestamp: new Date().toISOString(),
    };
    this.entries.push(entry);
    return entry;
  }

  getTrajectory(finalState?: unknown): AgentTrajectory {
    const totalDurationMs = Date.now() - this.startTime;
    const totalTokens = this.entries.reduce((sum, e) => sum + e.tokenCount, 0);
    const trajectoryForHash = this.entries.map((e) => ({
      agent: e.agent,
      action: e.action,
      toolCalls: e.toolCalls,
      inputHash: e.inputHash,
      outputHash: e.outputHash,
      success: e.success,
    }));

    return {
      scenarioId: this.scenarioId,
      scenarioName: this.scenarioName,
      goldenHash: hashPayload(trajectoryForHash),
      recordedAt: new Date().toISOString(),
      trajectory: [...this.entries],
      finalStateHash: finalState ? hashPayload(finalState) : hashPayload(null),
      totalSteps: this.entries.length,
      totalTokens,
      totalDurationMs,
    };
  }

  compareTrajectory(golden: AgentTrajectory, current: AgentTrajectory): TrajectoryComparison {
    const deviations: TrajectoryDeviation[] = [];

    const stepCountMatch = golden.totalSteps === current.totalSteps;
    if (!stepCountMatch) {
      deviations.push({
        step: 0,
        field: "totalSteps",
        expected: golden.totalSteps,
        actual: current.totalSteps,
        severity: "critical",
      });
    }

    const maxSteps = Math.max(golden.trajectory.length, current.trajectory.length);
    let sequenceMatch = true;
    let toolCallsMatch = true;

    for (let i = 0; i < maxSteps; i++) {
      const goldenStep = golden.trajectory[i];
      const currentStep = current.trajectory[i];

      if (!goldenStep) {
        deviations.push({
          step: i + 1,
          field: "extra_step",
          expected: null,
          actual: { agent: currentStep.agent, action: currentStep.action },
          severity: "warning",
        });
        sequenceMatch = false;
        continue;
      }

      if (!currentStep) {
        deviations.push({
          step: i + 1,
          field: "missing_step",
          expected: { agent: goldenStep.agent, action: goldenStep.action },
          actual: null,
          severity: "critical",
        });
        sequenceMatch = false;
        continue;
      }

      if (goldenStep.agent !== currentStep.agent) {
        deviations.push({
          step: i + 1,
          field: "agent",
          expected: goldenStep.agent,
          actual: currentStep.agent,
          severity: "critical",
        });
        sequenceMatch = false;
      }

      if (goldenStep.action !== currentStep.action) {
        deviations.push({
          step: i + 1,
          field: "action",
          expected: goldenStep.action,
          actual: currentStep.action,
          severity: "critical",
        });
        sequenceMatch = false;
      }

      const goldenTools = goldenStep.toolCalls.sort().join(",");
      const currentTools = currentStep.toolCalls.sort().join(",");
      if (goldenTools !== currentTools) {
        deviations.push({
          step: i + 1,
          field: "toolCalls",
          expected: goldenStep.toolCalls,
          actual: currentStep.toolCalls,
          severity: "warning",
        });
        toolCallsMatch = false;
      }

      if (goldenStep.inputHash !== currentStep.inputHash) {
        deviations.push({
          step: i + 1,
          field: "inputHash",
          expected: goldenStep.inputHash,
          actual: currentStep.inputHash,
          severity: "info",
        });
      }

      if (goldenStep.outputHash !== currentStep.outputHash) {
        deviations.push({
          step: i + 1,
          field: "outputHash",
          expected: goldenStep.outputHash,
          actual: currentStep.outputHash,
          severity: "warning",
        });
      }

      if (goldenStep.success !== currentStep.success) {
        deviations.push({
          step: i + 1,
          field: "success",
          expected: goldenStep.success,
          actual: currentStep.success,
          severity: "critical",
        });
      }

      const timingDrift = goldenStep.durationMs === 0
        ? 0
        : Math.abs(currentStep.durationMs - goldenStep.durationMs) / goldenStep.durationMs * 100;
      if (timingDrift > 50) {
        deviations.push({
          step: i + 1,
          field: "durationMs",
          expected: goldenStep.durationMs,
          actual: currentStep.durationMs,
          severity: timingDrift > 100 ? "warning" : "info",
        });
      }
    }

    const match = stepCountMatch && sequenceMatch && toolCallsMatch && deviations.filter((d) => d.severity === "critical").length === 0;

    return { match, stepCountMatch, sequenceMatch, toolCallsMatch, deviations };
  }

  reset(): void {
    this.entries = [];
    this.stepCounter = 0;
    this.startTime = Date.now();
  }

  getEntries(): ReadonlyArray<TraceEntry> {
    return [...this.entries];
  }

  getLastEntry(): TraceEntry | null {
    return this.entries.length > 0 ? this.entries[this.entries.length - 1] : null;
  }
}
