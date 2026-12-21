import type { TurnCompleteReason } from 'claude-code'

import type { ActivityTask, RunAgent } from '../types'

// How long one that failed stays on the row.
const FAILED_SHOWN = 5 * 60_000

// A command can run over many lines; a row is one.
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

export const shownTasks = (tasks: readonly ActivityTask[], now: number) =>
  tasks.filter(t => t.failedAt === undefined || now - t.failedAt < FAILED_SHOWN)

type Started = { id: string; type: string; command?: string; description?: string; runId?: string }

export const startTask = (prev: ActivityTask[], { id, type, command, description, runId }: Started, now: number): ActivityTask[] => {
  const task: ActivityTask = { id, type, description: oneLine(description ?? '') || oneLine(command ?? '') || type, startTime: now }
  if (command !== undefined) task.command = oneLine(command)
  if (runId !== undefined) task.runId = runId
  // A resumed run keeps its id under a new task: two with one run would each draw all its agents.
  return [...prev.filter(t => t.id !== id && (runId === undefined || t.runId !== runId)), task]
}

// The notice is text written for the model, with no stated contract: one that reads otherwise changes nothing,
// and the list at the turn's end sets the row right.
const NOTICE = /^<task-notification>[\s\S]*?<task-id>([^<]+)<\/task-id>[\s\S]*?<status>([^<]+)<\/status>/

export const noticeTask = (prev: ActivityTask[], text: string, now: number): ActivityTask[] => {
  const [, id, status] = NOTICE.exec(text) ?? []
  // The engine queues one notice more than once; the first is when the task ended.
  if (!prev.some(t => t.id === id && t.failedAt === undefined)) return prev
  return status === 'failed' ? prev.map(t => (t.id === id ? { ...t, failedAt: now } : t)) : prev.filter(t => t.id !== id)
}

export const stopTask = (prev: ActivityTask[], id: string): ActivityTask[] =>
  prev.some(t => t.id === id) ? prev.filter(t => t.id !== id) : prev

type Listed = { id: string; type: string; description: string; command?: string }

// `listed` is the work the engine holds in flight when a main turn ends. A subagent is on the agents row.
export const reconcileTasks = (prev: ActivityTask[], listed: readonly Listed[], now: number): ActivityTask[] => {
  const inFlight = listed.filter(l => l.type !== 'subagent')
  return [
    ...prev.filter(t => (t.failedAt === undefined ? inFlight.some(l => l.id === t.id) : now - t.failedAt < FAILED_SHOWN)),
    ...inFlight
      .filter(l => !prev.some(t => t.id === l.id))
      .map(({ id, type, description, command }): ActivityTask => {
        const task: ActivityTask = { id, type, description: oneLine(description) || oneLine(command ?? '') || type }
        if (command !== undefined) task.command = oneLine(command)
        return task
      }),
  ]
}

export const startRunAgent = (prev: RunAgent[], id: string, runId: string, description: string, now: number): RunAgent[] => [
  ...prev,
  { id, runId, description: oneLine(description), startTime: now },
]

export const endRunAgent = (prev: RunAgent[], id: string, reason: TurnCompleteReason, now: number): RunAgent[] => {
  if (!prev.some(a => a.id === id)) return prev
  const outcome = reason === 'answer' ? 'done' : reason === 'aborted' ? 'stopped' : 'failed'
  return prev.map(a => (a.id === id ? { ...a, endedAt: now, outcome } : a))
}

// By time and not by id: a stopped agent that is run again keeps the id it had, and starts before the call answers.
export const dropLastTry = (prev: RunAgent[], runId: string | undefined, calledAt: number): RunAgent[] =>
  prev.filter(a => a.runId !== runId || a.startTime >= calledAt)

// A run's first agents start before its call answers, so one at work can be of a run with no task yet.
export const keepRuns = (prev: RunAgent[], tasks: readonly ActivityTask[]): RunAgent[] =>
  prev.filter(a => a.endedAt === undefined || tasks.some(t => t.runId === a.runId))
