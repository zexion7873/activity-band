import { atom, read, update } from 'claude-code'
import type { AgentInfo, Hook, Register, TextProps } from 'claude-code'

import type { ActivityAgent, ActivityTask, PlanStep, RunAgent } from '../types'
import { applyPlan, finishPlan } from './plan'
import { agentFacts, agentTail, agentsRow, clip, crewLines, described, nested, planRow, stepLine, taskName, taskTail, tasksRow } from './rows'
import type { Span } from './rows'
import { dropLastTry, endRunAgent, keepRuns, noticeTask, reconcileTasks, shownTasks, startRunAgent, startTask, stopTask } from './tasks'

// Change a tag with its type, PlanStep, ActivityAgent, ActivityTask or RunAgent: a reload then reads the stored list as empty, not as items missing a field.
const plan = atom({ plugin: 'activity-band', key: 'plan' } as const, [] as PlanStep[], { shape: 'plan-2' })
const agents = atom({ plugin: 'activity-band', key: 'agents' } as const, [] as ActivityAgent[], { shape: 'agents-3' })
const tasks = atom({ plugin: 'activity-band', key: 'tasks' } as const, [] as ActivityTask[], { shape: 'tasks-2' })
// The agents of the workflows on the tasks row, and any other still at work or ended since a main turn last did.
const crew = atom({ plugin: 'activity-band', key: 'crew' } as const, [] as RunAgent[], { shape: 'crew-1' })
// The runs whose card shows every agent.
const unfolded = atom({ plugin: 'activity-band', key: 'unfolded' } as const, [] as string[])
// True from a main turn's start until that turn writes the plan: steps an earlier turn left are not this turn's work.
const stale = atom({ plugin: 'activity-band', key: 'stale' } as const, false)

const CARD_COLS = 100
// The engine lists a finished agent until it drops its task; only these are still at work.
const ACTIVE: readonly string[] = ['pending', 'running', 'waiting', 'idle']

const ENDED: readonly string[] = ['failed', 'killed']
// How long one that failed or was stopped stays on the row.
const ENDED_SHOWN = 5 * 60_000

const track = (prev: readonly ActivityAgent[], list: readonly AgentInfo[], now: number): ActivityAgent[] =>
  list.flatMap((info): ActivityAgent[] => {
    const { id, type, description, label, status, startTime, tokenCount, tokenSamples, lastRequest } = info
    const { parentId, model, contextWindowSize, cost } = info
    const a: ActivityAgent = { id, type, description, label, status, startTime }
    if (parentId !== undefined) a.parentId = parentId
    if (model !== undefined) a.model = model
    if (contextWindowSize !== undefined) a.contextPercent = Math.round((tokenCount / contextWindowSize) * 100)
    if (cost !== undefined) a.costUsd = cost.usd
    // A long answer still streaming moves the count, so a count that stands still is what makes an old request quiet.
    const isStill = status === 'running' && lastRequest !== undefined && tokenSamples.every(n => n === tokenCount)
    if (ACTIVE.includes(status)) return [isStill ? { ...a, quietSince: lastRequest.at } : a]
    // The engine goes on listing one that failed; only one this mod saw at work ended on its watch.
    const was = prev.find(p => p.id === id)
    if (!ENDED.includes(status) || was === undefined) return []
    const endedAt = was.endedAt ?? now
    return now - endedAt < ENDED_SHOWN ? [{ ...a, endedAt }] : []
  })

// A band that fails to record must not fail the tool call or spawn it watches.
const quiet = () => {}

const refresh = ($: Parameters<Hook<'agent.spawn'>>[0]) =>
  Promise.all([$.agent.list(), $.clock.now()])
    .then(([list, now]) => update($, agents, prev => track(prev, list, now)))
    .catch(quiet)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // An agent can stop with no event this plugin hears, and the elapsed minutes are read while drawing.
    $.clock.every(30_000, () => refresh($))
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined) await update($, stale, () => true).catch(quiet)
    return r
  })

  on('tool.call', { tool: 'mcp__ccd_turn__update_plan' }, async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined && r.deny === undefined && r.isError !== true) {
      await $.clock
        .now()
        .then(now => update($, plan, prev => applyPlan(prev, e, now)))
        .then(() => update($, stale, () => false))
        .catch(quiet)
    }
    return r
  })

  // The app checks the whole list off when the turn wraps up.
  on('tool.call', { tool: 'mcp__ccd_turn__wrap_up' }, async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined && r.deny === undefined && r.isError !== true) {
      await update($, plan, finishPlan).catch(quiet)
    }
    return r
  })

  // Only a command sent to the background answers with a task id. A subagent's is recorded too: it can outlive
  // the subagent, and the list at the turn's end names it with nothing to say whose it was.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const r = await next(e)
    const id = r.deny === undefined && r.isError !== true ? r.result?.backgroundTaskId : undefined
    if (id !== undefined) {
      await $.clock
        .now()
        .then(now => update($, tasks, prev => startTask(prev, { id, type: 'shell', command: e.command, description: e.description }, now)))
        .catch(quiet)
    }
    return r
  })

  // A workflow runs in the background from its call; the turn's end would list it with nothing to count its minutes from.
  on('tool.call', { tool: 'Workflow' }, async ($, e, next) => {
    const calledAt = await $.clock.now()
    const r = await next(e)
    const launched = r.deny === undefined && r.isError !== true && r.result?.status === 'async_launched' ? r.result : undefined
    if (launched !== undefined) {
      await $.clock
        .now()
        .then(now =>
          update($, tasks, prev =>
            startTask(
              prev,
              { id: launched.taskId, type: 'workflow', description: launched.summary?.trim() || launched.workflowName, runId: launched.runId },
              now,
            ),
          ),
        )
        .then(() => update($, crew, prev => dropLastTry(prev, launched.runId, calledAt)))
        .catch(quiet)
    }
    return r
  })

  // A stop sends no notice; the call that asked for it is the one sign.
  on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
    const r = await next(e)
    const id = e.task_id
    if (r.deny === undefined && r.isError !== true && id !== undefined) {
      await update($, tasks, prev => stopTask(prev, id)).catch(quiet)
    }
    return r
  })

  // The engine queues a background task's notice the moment the task ends, before the turn's end drops it from the list.
  on('session.append', { door: 'queue' }, async ($, e, next) => {
    if (e.origin.kind === 'engine') {
      const text = e.message.content.map(block => (block.type === 'text' ? block.text : '')).join('')
      await $.clock
        .now()
        .then(now => update($, tasks, prev => noticeTask(prev, text, now)))
        .catch(quiet)
    }
    return next(e)
  })

  // The one list of background work the engine hands a mod: what is still in flight as a main turn ends.
  on('classic.Stop', async ($, e, next) => {
    const r = await next(e)
    const listed = e.background_tasks
    if (listed !== undefined) {
      await $.clock
        .now()
        .then(now => update($, tasks, prev => reconcileTasks(prev, listed, now)))
        .then(() => read($, tasks))
        .then(kept => update($, crew, prev => keepRuns(prev, kept)))
        .catch(quiet)
    }
    return r
  })

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    const runId = e.workflow?.runId
    const id = r.agentId
    if (runId === undefined) await refresh($)
    // The engine's list names no agent of a workflow, so this and its turn's end are all there is of it.
    else if (id !== undefined) {
      await $.clock
        .now()
        .then(now => update($, crew, prev => startRunAgent(prev, id, runId, e.description, now)))
        .catch(quiet)
    }
    return r
  })

  // A subagent's own turn.complete already finds it listed as completed.
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    const id = e.agentId
    if (id !== undefined) {
      await $.clock
        .now()
        .then(now => update($, crew, prev => endRunAgent(prev, id, e.reason, now)))
        .catch(quiet)
    }
    await refresh($)
    return r
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (e.props.hasSurvey) return below

    const steps = await read($, plan)
    const working = await read($, agents)
    const listed = await read($, tasks)
    const hasPlan = steps.some(s => s.status !== 'completed')
    if (!hasPlan && working.length === 0 && listed.length === 0) return below

    const now = await $.clock.now()
    const jobs = shownTasks(listed, now)
    if (!hasPlan && working.length === 0 && jobs.length === 0) return below
    // A turn that stopped short of its wrap-up leaves steps undone: the row stays, drawn as paused until a turn takes them up.
    const { bodyColumns } = e.props
    const viewed = e.props.view.agentId
    const runs = await read($, crew)
    const open = await read($, unfolded)
    const fold = (runId: string) => update($, unfolded, prev => (prev.includes(runId) ? prev.filter(id => id !== runId) : [...prev, runId]))
    const isLive = e.props.isWorking && !(await read($, stale))
    const { Box, Button, Text } = $.ui.resolve(e)
    // The view moves only on the person's own press, and answers why when it does not move.
    const show = (agentId?: string) =>
      $.ui.view(agentId === undefined ? {} : { agentId }).then(shown => {
        if (shown.deny !== undefined) $.ui.toast(shown.deny)
      })

    const one = ([text, style = {}]: Span, key?: string) => (
      <Text key={key} {...style}>
        {text}
      </Text>
    )
    // One Text a row, cut at the edge: sibling Texts wrap into columns once the line overflows.
    const line =(spans: Span[], props: TextProps & { key?: string }) => (
      <Text {...props}>{spans.map((span, i) => one(span, `${i}`))}</Text>
    )
    const planLine = hasPlan && line(planRow(steps, isLive, bodyColumns, now), { wrap: 'truncate-end' })
    const agentsLine = working.length > 0 && line(agentsRow(working, now, bodyColumns, viewed), { wrap: 'truncate-end' })
    const tasksLine = jobs.length > 0 && line(tasksRow(jobs, now, bodyColumns), { wrap: 'truncate-end' })

    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          {below}
          {planLine}
          {agentsLine}
          {tasksLine}
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {below}
        {/* The app stands a card one xs gap above its row. With less between rows, the way into a card crosses the row above and opens that one's. */}
        <Box flexDirection="column" rowGap="xs">
          {hasPlan && (
            <Box key="plan" flexDirection="row" alignItems="center">
              {planLine}
              {/* The desktop pops an absolute hover reveal above its keyed Box as a bordered card, whatever the offsets. */}
              <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }} flexDirection="column">
                {steps.map((s, i) => line(stepLine(s, isLive), { key: `${i}` }))}
              </Box>
            </Box>
          )}
          {working.length > 0 && (
            <Box key="agents" flexDirection="row" alignItems="center">
              {agentsLine}
              <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }} flexDirection="column" rowGap="xs">
                {viewed !== undefined && (
                  <Button key="view:main" plain dimColor onPress={() => show()}>
                    ← main conversation
                  </Button>
                )}
                {nested(working).map(([a, depth]) => {
                  const summary = a.label.trim().replace(/\n[\s\S]*/, '')
                  const facts = agentFacts(a)
                  return (
                    <Box key={a.id} flexDirection="column" paddingLeft={depth * 2}>
                      {/* The desktop cuts a Button's label to one line at the card's edge, so the status and minutes stand beside it. */}
                      <Box flexDirection="row" justifyContent="space-between" columnGap="sm">
                        {/* A desktop Button does not shrink: straight in the row it takes the whole of it and pushes the minutes off the card. */}
                        <Box minWidth={0}>
                          <Button key={`view:${a.id}`} plain onPress={() => show(a.id)}>
                            {one(described(a.description, a.id === viewed))}
                          </Button>
                        </Box>
                        <Box flexShrink={0}>{one(agentTail(a, now))}</Box>
                      </Box>
                      {/* Buttons too: the desktop sets a plain Button's label in by more than any padding step, so only another starts under it. */}
                      {facts !== '' && (
                        <Button key={`view:${a.id}:facts`} plain dimColor onPress={() => show(a.id)}>
                          {facts}
                        </Button>
                      )}
                      {summary !== '' && summary !== a.description && (
                        <Button key={`view:${a.id}:progress`} plain dimColor onPress={() => show(a.id)}>
                          {clip(summary, CARD_COLS)}
                        </Button>
                      )}
                    </Box>
                  )
                })}
              </Box>
            </Box>
          )}
          {jobs.length > 0 && (
            <Box key="tasks" flexDirection="row" alignItems="center">
              {tasksLine}
              <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }} flexDirection="column" rowGap="xs">
                {jobs.map(t => {
                  const tail = taskTail(t, now)
                  const { runId } = t
                  const isUnfolded = runId !== undefined && open.includes(runId)
                  const { lines, more } = crewLines(runId === undefined ? [] : runs.filter(a => a.runId === runId), isUnfolded, now)
                  return (
                    <Box key={t.id} flexDirection="column">
                      <Box flexDirection="row" justifyContent="space-between" columnGap="sm">
                        {line(taskName(t), {})}
                        {tail !== undefined && <Box flexShrink={0}>{one(tail)}</Box>}
                      </Box>
                      {t.command !== undefined && t.command !== t.description && (
                        <Text dimColor mono>
                          {clip(t.command, CARD_COLS)}
                        </Text>
                      )}
                      {/* The name gives way at the card's edge; the minutes after it do not. */}
                      {lines.map(([name, ran]) => (
                        <Box flexDirection="row" columnGap="xs">
                          {line(name, { wrap: 'truncate-end' })}
                          <Box flexShrink={0}>{one(ran)}</Box>
                        </Box>
                      ))}
                      {runId !== undefined && more > 0 && (
                        <Button key={`fold:${runId}`} plain dimColor onPress={() => fold(runId)}>
                          {isUnfolded ? 'show less' : `+${more} more`}
                        </Button>
                      )}
                    </Box>
                  )
                })}
              </Box>
            </Box>
          )}
        </Box>
      </Box>
    )
  })
}
