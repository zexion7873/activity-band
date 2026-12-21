export type PlanStatus = 'pending' | 'in_progress' | 'completed'

// startedAt: when the step became in progress; absent on any other.
export type PlanStep = { content: string; status: PlanStatus; startedAt?: number }

export type ActivityAgent = {
  id: string
  type: string
  description: string
  label: string
  status: string
  startTime: number
  // When the mod first found it failed or killed; set only on one it had seen at work.
  endedAt?: number
  // When a running agent's loop last sent a request, kept only while its token count stands still.
  quietSince?: number
  parentId?: string
  model?: string
  // The share of its model's context window its token count takes, in whole percent.
  contextPercent?: number
  costUsd?: number
}

export type ActivityTask = {
  id: string
  // The engine's word for the kind of background work: `shell`, `monitor`, `workflow`.
  type: string
  description: string
  command?: string
  // When its Bash or Workflow call sent it to the background; absent on one first found already running.
  startTime?: number
  // When its notice said it failed.
  failedAt?: number
  // A workflow's run, which its agents name; absent on one first found already running.
  runId?: string
}

// An agent of a workflow, which the engine's own list leaves out.
export type RunAgent = {
  id: string
  runId: string
  description: string
  startTime: number
  // Both set as its turn ends.
  endedAt?: number
  outcome?: 'done' | 'failed' | 'stopped'
}

declare module 'claude-code' {
  interface PluginState {
    'activity-band': {
      plan: Shaped<PlanStep[]>
      agents: Shaped<ActivityAgent[]>
      tasks: Shaped<ActivityTask[]>
      crew: Shaped<RunAgent[]>
      unfolded: string[]
      stale: boolean
    }
  }
}
