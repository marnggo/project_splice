import { z } from 'zod';

// One home for every shape: API bodies, share payloads and fixtures all validate against these.

export const ToolNameSchema = z.enum(['web_search', 'read_page', 'synthesize']);
export type ToolName = z.infer<typeof ToolNameSchema>;

export const ModeSchema = z.enum(['replay', 'live']);
export type Mode = z.infer<typeof ModeSchema>;

export const StepStatusSchema = z.enum([
  'streaming-plan',
  'queued',
  'running',
  'paused',
  'completed',
  'stale',
  'error',
]);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const UsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  searches: z.number().int().nonnegative().optional(), // live web searches (billed per search)
});
export type Usage = z.infer<typeof UsageSchema>;

export const ToolCallSchema = z.object({
  query: z.string().max(500),
  result: z.string().max(8000).nullable(),
});
export type ToolCall = z.infer<typeof ToolCallSchema>;

/** What the planner produces for each step. */
export const PlannedStepSchema = z.object({
  id: z.string().min(1).max(40),
  title: z.string().min(1).max(200),
  tool: ToolNameSchema,
  rationale: z.string().max(600),
});
export type PlannedStep = z.infer<typeof PlannedStepSchema>;

export const AgentStepSchema = PlannedStepSchema.extend({
  prompt: z.string().max(2000).nullable(),
  status: StepStatusSchema,
  phase: z.enum(['tool', 'output']).nullable(),
  toolCall: ToolCallSchema.nullable(),
  output: z.string().max(20000),
  usage: UsageSchema,
  elapsedMs: z.number().nonnegative(),
  attempt: z.number().int().nonnegative(),
  error: z.string().max(1000).nullable(),
});
export type AgentStep = z.infer<typeof AgentStepSchema>;

export const RunStatusSchema = z.enum(['idle', 'planning', 'running', 'paused', 'completed', 'error']);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const RunStateSchema = z.object({
  v: z.literal(1),
  mode: ModeSchema,
  fixtureId: z.string().max(40).nullable(),
  goal: z.string().max(500),
  status: RunStatusSchema,
  planComplete: z.boolean(),
  planUsage: UsageSchema,
  steps: z.array(AgentStepSchema).max(12),
  synthesis: AgentStepSchema,
  // transient: stripped from share payloads, defaulted on load
  epoch: z.number().int().nonnegative(),
  activeStartedAt: z.number().nullable(),
  selectedStepId: z.string().nullable(),
  editingStepId: z.string().nullable(),
});
export type RunState = z.infer<typeof RunStateSchema>;

type At = { at: number };

export type UserIntent =
  | ({ type: 'START'; mode: Mode; goal: string; fixtureId: string | null } & At)
  | ({ type: 'PAUSE' } & At)
  | ({ type: 'RESUME' } & At)
  | { type: 'SELECT'; stepId: string | null }
  | ({ type: 'EDIT_BEGIN'; stepId: string } & At)
  | { type: 'EDIT_CANCEL' }
  | ({ type: 'EDIT_COMMIT'; stepId: string; title: string; prompt: string | null } & At)
  | ({ type: 'STEP_DELETE'; stepId: string } & At)
  | { type: 'LOAD'; state: RunState };

type Fenced = { epoch: number };

export type DriverEvent =
  | ({ type: 'PLAN_STEP'; index: number; step: PlannedStep } & Fenced)
  | ({ type: 'PLAN_DONE'; usage: Usage } & Fenced & At)
  | ({ type: 'STEP_START'; stepId: string; fresh: boolean } & Fenced & At)
  | ({ type: 'TOOL_START'; stepId: string; query: string } & Fenced)
  | ({ type: 'TOOL_RESULT'; stepId: string; result: string } & Fenced)
  | ({ type: 'STEP_DELTA'; stepId: string; text: string } & Fenced)
  | ({ type: 'STEP_DONE'; stepId: string; usage: Usage } & Fenced & At)
  | ({ type: 'FAIL'; stepId: string | null; message: string } & Fenced & At);

export type ExecutionEvent = UserIntent | DriverEvent;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** What drivers hand to the runner; the runner stamps the epoch. */
export type Emit = (event: DistributiveOmit<DriverEvent, 'epoch'>) => void;

export const SYNTHESIS_ID = 'synthesis';

// ---- replay fixtures ----

export const FixtureStepSchema = PlannedStepSchema.extend({
  toolCall: z.object({ query: z.string(), result: z.string() }).nullable(),
  toolMs: z.number().int().min(0).max(5000),
  output: z.string().min(1),
  usage: UsageSchema,
});

export const ReplayFixtureSchema = z.object({
  id: z.string(),
  goal: z.string(),
  plan: z.object({ usage: UsageSchema, steps: z.array(FixtureStepSchema).min(1).max(8) }),
  synthesis: z.object({ output: z.string().min(1), usage: UsageSchema }),
});
export type ReplayFixture = z.infer<typeof ReplayFixtureSchema>;
