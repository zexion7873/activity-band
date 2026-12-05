import type { AgentInfo, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { applyPlan } from '../hooks/plan'
import { agentFacts, agentTail, agentsRow, cells, elapsed, nested, planRow, stepLine, taskName, taskTail, tasksRow } from '../hooks/rows'
import type { Span } from '../hooks/rows'
import { noticeTask } from '../hooks/tasks'
import type { ActivityAgent, ActivityTask, PlanStep } from '../types'

const NOW = Date.parse('2026-11-25T12:00:00Z')

const BAND = {
  plugin: 'activity-band',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 3,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 3 },
    view: {},
  },
} as const

const PLAN: PlanStep[] = [
  { content: 'read the code', status: 'completed' },
  { content: 'write the fix', status: 'in_progress' },
  { content: 'run the tests', status: 'pending' },
]

const UPDATE_PLAN = 'mcp__ccd_turn__update_plan'
const WRAP_UP = 'mcp__ccd_turn__wrap_up'

// An app tool is in no tool table the types know, and with a session's MCP tools laid beside them
// the typed call's union is too deep for tsc to instantiate (TS2589).
function call($: Engine, tool: string, input: Record<string, unknown>) {
  return ($.tool.call as unknown as (input: Record<string, unknown>) => Promise<unknown>)({ tool, ...input })
}

const SPAWN = {
  tool_use_id: 't1',
  prompt: 'Map the hooks.',
  description: 'map the hooks',
  subagentType: 'Explore',
  provider: { plugin: 'core', tier: 'core' },
  parentModel: 'm',
  background: true,
  fork: false,
} as const

const agent = (id: string, description: string, status: string, minutesAgo: number, label = description) =>
  ({
    id,
    type: 'Explore',
    description,
    status,
    label,
    startTime: NOW - minutesAgo * 60_000,
    tokenCount: 0,
    tokenSamples: [0],
  }) as unknown as AgentInfo

const engine = (on: On) => {
  on('tool.call', () => ({ result: {} }))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
}

const text = (row: readonly Span[]) => row.map(([t]) => t).join('')

const working = (type: string, description: string, status: string, minutesAgo: number): ActivityAgent => ({
  id: `${type}:${description}`,
  type,
  description,
  label: description,
  status,
  startTime: NOW - minutesAgo * 60_000,
})

const LONG_PLAN: PlanStep[] = Array.from({ length: 30 }, (_, i) => ({
  content: `step number ${i + 1} with a longer description`,
  status: i < 12 ? 'completed' : i === 12 ? 'in_progress' : 'pending',
}))

const TWO_AGENTS = [
  working('general-purpose', 'review the diff', 'waiting', 5),
  working('Explore', 'map the hooks', 'running', 3),
]
const LONG_TYPE = [working('some-plugin:very-long-agent-type-name', 'do the thing', 'running', 1)]

test('plan row shows its marks and the step in progress, and follows an advance', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, { items: PLAN })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('|')
    expect(texts).toContain('plan   ▰▱▱ ▶ write the fix → run the tests')
    await ui.unmount()
  }

  await call($, UPDATE_PLAN, { advance: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('|')
  expect(texts).toContain('plan   ▰▰▱ ▶ run the tests')
  await ui.unmount()
})

test('desktop card lists every step with its mark', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, { items: PLAN })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^▰ read the code$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^▶ write the fix$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^▱ run the tests$/ })).toBeDefined()
  await ui.unmount()
})

test('plan row leaves when the turn wraps up', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, { items: PLAN })
  await call($, WRAP_UP, { recap: 'done' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text' })).toBeUndefined()
  await ui.unmount()
})

test('a refused plan call changes nothing', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ deny: 'no' }))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await call($, UPDATE_PLAN, { items: PLAN })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text' })).toBeUndefined()
  await ui.unmount()
})

test('band draws nothing with no plan and no agent at work', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text' })).toBeUndefined()
    await ui.unmount()
  }
})

test('band keeps what the plugins beneath it drew', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  on('ui.render', ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    return Box({ children: Text({ children: 'beneath' }) })
  })
  await call($, UPDATE_PLAN, { items: PLAN })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^beneath$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /plan   ▰▱▱ ▶/ })).toBeDefined()
    await ui.unmount()
  }
})

test('agents row counts the agents at work and leaves out a finished one', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({
    value: [agent('a1', 'map the hooks', 'running', 3), agent('a0', 'old job', 'completed', 10)],
  }))
  await $.agent.spawn(SPAWN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('|')
    expect(texts).toContain('agents 1')
    expect(texts).toContain('Explore: map the hooks 3m')
    expect(texts).not.toContain('old job')
    await ui.unmount()
  }
})

test('agents row leaves within a tick when an agent stops with no event', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  engine(on)
  let listed = [agent('a1', 'map the hooks', 'running', 0)]
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: listed }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /agents 1/ })).toBeDefined()

  listed = [agent('a1', 'map the hooks', 'completed', 0)]
  await clock.advance(30_000)
  expect(await ui.find({ type: 'Text' })).toBeUndefined()
  await ui.unmount()
})

test('agents row keeps an agent that failed or was stopped for five minutes, under its outcome', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  engine(on)
  const old = agent('a0', 'old job', 'failed', 10)
  let listed = [agent('a1', 'map the hooks', 'running', 3), agent('a2', 'read the tests', 'running', 2), old]
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: listed }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.agent.spawn(SPAWN)

  const texts = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const found = await ui.findAll({ type: 'Text' })
    await ui.unmount()
    return found
  }
  const row = async () => (await texts()).find(t => t.props.wrap !== undefined)?.text
  // One that had failed before the mod saw it at work is not news.
  expect(await row()).toBe('agents 2 Explore: map the hooks 3m · Explore: read the tests 2m')

  listed = [agent('a1', 'map the hooks', 'failed', 3), agent('a2', 'read the tests', 'killed', 2), old]
  await clock.advance(30_000)
  const ENDED = 'agents 2 Explore: map the hooks failed 3m · Explore: read the tests stopped 2m'
  expect(await row()).toBe(ENDED)
  const style = async (text: string) => {
    const props = (await texts()).find(t => t.text === text)?.props
    return [props?.color, props?.dimColor]
  }
  expect(await style(' failed 3m')).toEqual(['error', undefined])
  expect(await style(' stopped 2m')).toEqual([undefined, true])

  // Four and a half minutes after they were seen ended: still there, and the minutes are how long each ran.
  await clock.advance(270_000)
  expect(await row()).toBe(ENDED)
  await clock.advance(30_000)
  expect(await row()).toBeUndefined()
})

test("a subagent's plan call is not the session's plan", async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, { items: PLAN, agentId: 'a1' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text' })).toBeUndefined()
  await ui.unmount()
})

test('terminal draws each row as one line cut at the edge', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: [agent('a1', 'map the hooks', 'running', 3)] }))
  await call($, UPDATE_PLAN, { items: PLAN })
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const lines = (await ui.findAll({ type: 'Text' })).filter(t => t.props.wrap !== undefined)
  expect(lines.map(t => [t.props.wrap, t.text])).toEqual([
    ['truncate-end', 'plan   ▰▱▱ ▶ write the fix → run the tests'],
    ['truncate-end', 'agents 1 Explore: map the hooks 3m'],
  ])
  await ui.unmount()
})

test('plan row goes dim and shows a pause mark when no turn is running', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, { items: PLAN })

  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: false }, surface: 'terminal' })
  const texts = await ui.findAll({ type: 'Text' })
  expect(texts.filter(t => t.props.wrap !== undefined).map(t => t.text)).toEqual(['plan   ▰▱▱ ‖ write the fix'])
  const spans = texts.filter(t => t.props.wrap === undefined)
  expect(spans.every(t => t.props.dimColor === true && t.props.color === undefined)).toBe(true)
  await ui.unmount()

  const card = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: false }, surface: 'desktop' })
  expect(await card.find({ type: 'Text', text: /^‖ write the fix$/ })).toBeDefined()
  await card.unmount()
})

test('plan row colors a finished step and the step in progress', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, { items: PLAN })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /^▰$/ }))?.props.color).toBe('success')
    expect((await ui.find({ type: 'Text', text: /^ ▶ $/ }))?.props.color).toBe('claude')
    await ui.unmount()
  }
})

test('plan row cuts a wide-character step by cells and drops the next step when narrow', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, {
    items: [
      { content: '讀程式碼', status: 'completed' },
      { content: '把殭屍列修好並補上測試', status: 'in_progress' },
      { content: '跑測試', status: 'pending' },
    ],
  })

  const row = async (bodyColumns: number) => {
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'terminal' })
    const text = (await ui.findAll({ type: 'Text' })).find(t => t.props.wrap !== undefined)?.text
    await ui.unmount()
    return text
  }
  // 11 cells of head, 19 left: nine two-cell characters and the ellipsis.
  expect(await row(30)).toBe('plan   ▰▱▱ ▶ 把殭屍列修好並補…')
  expect(await row(100)).toBe('plan   ▰▱▱ ▶ 把殭屍列修好並補上測試 → 跑測試')
})

test('agents row names a waiting agent dim, in the order listed', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({
    value: [agent('a1', 'map the hooks', 'running', 3), agent('a2', 'review the diff', 'waiting', 5)],
  }))
  await $.agent.spawn(SPAWN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const texts = await ui.findAll({ type: 'Text' })
    expect(texts.map(t => t.text)).toContain(
      'agents 2 Explore: map the hooks 3m · Explore: review the diff waiting 5m',
    )
    const status = texts.find(t => t.text === ' waiting 5m')?.props
    expect([status?.dimColor, status?.color]).toEqual([true, undefined])
    await ui.unmount()
  }
})

test('agents row shows as many agents as the width holds', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({
    value: [
      agent('a1', 'map the hooks', 'running', 3),
      agent('a2', 'read the tests', 'running', 1),
      agent('a3', 'check the docs', 'running', 2),
    ],
  }))
  await $.agent.spawn(SPAWN)

  const row = async (bodyColumns: number) => {
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'terminal' })
    const text = (await ui.findAll({ type: 'Text' })).find(t => t.props.wrap !== undefined)?.text
    await ui.unmount()
    return text
  }
  expect(await row(40)).toBe('agents 3 Explore: map the hooks 3m +2')
  expect(await row(100)).toBe(
    'agents 3 Explore: map the hooks 3m · Explore: read the tests 1m · Explore: check the docs 2m',
  )
})

test('desktop agents card names a failed agent in the error color', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  engine(on)
  let listed = [agent('a1', 'map the hooks', 'running', 3)]
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: listed }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.agent.spawn(SPAWN)
  listed = [agent('a1', 'map the hooks', 'failed', 3)]
  await clock.advance(30_000)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // The row's own says ` failed 3m`, after a space.
  expect((await ui.find({ type: 'Text', text: /^failed 3m$/ }))?.props.color).toBe('error')
  await ui.unmount()
})

test("desktop agents card adds an agent's progress line when it has one", async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({
    value: [
      agent('a1', 'map the hooks', 'running', 3, 'Reading register.tsx\nthen the tests'),
      agent('a2', 'review the diff', 'running', 5),
    ],
  }))
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const progress = (await ui.findAll({ type: 'Button' })).filter(b => b.key?.endsWith(':progress'))
  // a2's label is its description, which is no progress line.
  expect(progress.map(b => [b.key, b.text, b.props.dimColor])).toEqual([['view:a1:progress', 'Reading register.tsx', true]])
  // A progress line is dim; the description on the row and in the card's head line is not.
  const repeated = (await ui.findAll({ type: 'Text' })).filter(t => t.text === 'review the diff' && t.props.dimColor === true)
  expect(repeated).toEqual([])
  await ui.unmount()
})

test('desktop agents card draws only the description at full strength', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: [agent('a1', 'map the hooks', 'running', 3)] }))
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = await ui.findAll({ type: 'Text' })
  // One on the row and one in the card.
  expect(texts.filter(t => t.text === 'map the hooks' && t.props.dimColor === undefined).length).toBe(2)
  expect(texts.find(t => t.text === '3m')?.props.dimColor).toBe(true)
  expect(texts.some(t => t.text === 'running')).toBe(false)
  // Its facts line, which with nothing else known is the type alone.
  const facts = await ui.find({ type: 'Button', text: /^Explore$/ })
  expect([facts?.key, facts?.props.dimColor]).toEqual(['view:a1:facts', true])
  await ui.unmount()
})

test('done and start mark steps by their 1-based number', () => {
  expect(applyPlan(PLAN, { done: [2], start: 3 }, NOW).map(s => s.status)).toEqual(['completed', 'completed', 'in_progress'])
})

test('a malformed step list leaves the plan as it was', () => {
  expect(applyPlan(PLAN, { items: [{ content: 'no status' }] }, NOW)).toEqual(PLAN)
})

test('plan row stays paused through a later turn that leaves the plan alone', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  const row = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const line = (await ui.findAll({ type: 'Text' })).find(t => t.props.wrap !== undefined)?.text
    await ui.unmount()
    return line
  }

  await $.turn.start({ text: 'fix the bug', turnId: 't1' })
  await call($, UPDATE_PLAN, { items: PLAN })
  expect(await row()).toBe('plan   ▰▱▱ ▶ write the fix → run the tests')

  await $.turn.start({ text: 'something else', turnId: 't2' })
  expect(await row()).toBe('plan   ▰▱▱ ‖ write the fix')

  await $.turn.start({ text: 'map the hooks', turnId: 't3', agentId: 'a1' })
  await call($, UPDATE_PLAN, { advance: true })
  expect(await row()).toBe('plan   ▰▰▱ ▶ run the tests')

  await $.turn.start({ text: 'read the tests', turnId: 't4', agentId: 'a1' })
  expect(await row()).toBe('plan   ▰▰▱ ▶ run the tests')
})

test('a step is stamped when it becomes in progress, and keeps its stamp while it stays so', () => {
  const LATER = NOW + 60_000
  const first = applyPlan([], { items: PLAN }, NOW)
  expect(first).toEqual([
    { content: 'read the code', status: 'completed' },
    { content: 'write the fix', status: 'in_progress', startedAt: NOW },
    { content: 'run the tests', status: 'pending' },
  ])
  // The whole list sent again leaves a step still in progress with the time it began.
  expect(applyPlan(first, { items: PLAN }, LATER)).toEqual(first)
  expect(applyPlan(first, { advance: true }, LATER)).toEqual([
    { content: 'read the code', status: 'completed' },
    { content: 'write the fix', status: 'completed' },
    { content: 'run the tests', status: 'in_progress', startedAt: LATER },
  ])
  expect(applyPlan(first, { done: [2], start: 3 }, LATER)[2]).toEqual({
    content: 'run the tests',
    status: 'in_progress',
    startedAt: LATER,
  })
  expect(applyPlan(first, { start: 2 }, LATER)[1]).toEqual({ content: 'write the fix', status: 'in_progress', startedAt: NOW })
})

test('plan row says how long the step in progress has run, from a minute on and while a turn runs', () => {
  const since = (minutes: number) => applyPlan([], { items: PLAN }, NOW - minutes * 60_000)
  expect(text(planRow(since(0.5), true, 100, NOW))).toBe('plan   ▰▱▱ ▶ write the fix → run the tests')
  expect(text(planRow(since(4), true, 100, NOW))).toBe('plan   ▰▱▱ ▶ write the fix 4m → run the tests')
  expect(planRow(since(4), true, 100, NOW).find(([t]) => t === ' 4m')?.[1]).toEqual({ dimColor: true })
  expect(text(planRow(since(4), false, 100, NOW))).toBe('plan   ▰▱▱ ‖ write the fix')
  // 11 cells of head and 3 of minutes leave 6: the step's text gives way, the minutes do not.
  expect(text(planRow(since(4), true, 20, NOW))).toBe('plan   ▰▱▱ ▶ wri… 4m')
})

test('plan row counts a step from the plan call that started it', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  engine(on)
  await call($, UPDATE_PLAN, { items: PLAN })
  await clock.advance(4 * 60_000)

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.findAll({ type: 'Text' })).find(t => t.props.wrap !== undefined)?.text).toBe(
    'plan   ▰▱▱ ▶ write the fix 4m → run the tests',
  )
  await ui.unmount()
})

test('plan row keeps its marks where the count would be no narrower than they are', () => {
  const plan = (length: number): PlanStep[] =>
    Array.from({ length }, (_, i) => ({ content: 'write the fix', status: i === 0 ? 'completed' : i === 1 ? 'in_progress' : 'pending' }))
  const at = (length: number, cols: number) => text(planRow(plan(length), true, cols, NOW))
  // A count is eight cells here: wider than five marks, as wide as eight, narrower than nine.
  // Only the nine give way, and only past a quarter of the row.
  expect({ '5 at 20': at(5, 20), '5 at 19': at(5, 19), '8 at 31': at(8, 31), '9 at 35': at(9, 35), '9 at 36': at(9, 36) }).toEqual({
    '5 at 20': 'plan   ▰▱▱▱▱ ▶ writ…',
    '5 at 19': 'plan   ▰▱▱▱▱ ▶ wri…',
    '8 at 31': 'plan   ▰▱▱▱▱▱▱▱ ▶ write the fix',
    '9 at 35': 'plan   1/9 done ▶ write the fix',
    '9 at 36': 'plan   ▰▱▱▱▱▱▱▱▱ ▶ write the fix',
  })
})

test('plan row gives its marks up for a count before the step in progress loses its room', () => {
  expect(text(planRow(LONG_PLAN, true, 100, NOW))).toBe(
    'plan   12/30 done ▶ step number 13 with a longer description → step number 14 with a longer descrip…',
  )
  expect(text(planRow(LONG_PLAN, true, 40, NOW))).toBe('plan   12/30 done ▶ step number 13 with…')
})

test('plan row gives every step in progress the accent mark', () => {
  const steps: PlanStep[] = [
    { content: 'a', status: 'in_progress' },
    { content: 'b', status: 'in_progress' },
    { content: 'c', status: 'pending' },
  ]
  const marks = planRow(steps, true, 100, NOW).filter(([t]) => t === '▱')
  expect(marks.map(([, style]) => style?.color)).toEqual(['claude', 'claude', undefined])
})

test('the filled and the hollow mark are drawn in the mono face, on the row and in the card', () => {
  const steps: PlanStep[] = [
    { content: 'a', status: 'completed' },
    { content: 'b', status: 'in_progress' },
    { content: 'c', status: 'pending' },
  ]
  const inMono = (spans: Span[]) => spans.filter(([, style]) => style?.mono === true).map(([t]) => t)
  for (const isWorking of [true, false]) {
    expect(inMono(planRow(steps, isWorking, 100, NOW))).toEqual(['plan   ', '▰', '▱', '▱'])
    expect(steps.flatMap(s => inMono(stepLine(s, isWorking)))).toEqual(['▰', '▱'])
  }
})

test('the filled and the hollow mark are drawn at the title size, and nothing else on the row is sized', () => {
  const steps: PlanStep[] = [
    { content: 'a', status: 'completed' },
    { content: 'b', status: 'in_progress' },
    { content: 'c', status: 'pending' },
  ]
  const sized = (spans: Span[]) => spans.filter(([, style]) => style?.size !== undefined).map(([t, style]) => `${t} ${style?.size}`)
  expect(sized(planRow(steps, true, 100, NOW))).toEqual(['▰ title', '▱ title', '▱ title'])
  expect(steps.flatMap(s => sized(stepLine(s, true)))).toEqual(['▰ title', '▱ title'])
})

test('plan row shows the pause mark with no step in progress and no turn running', () => {
  const steps: PlanStep[] = [
    { content: 'a', status: 'completed' },
    { content: 'b', status: 'completed' },
    { content: 'c', status: 'pending' },
    { content: 'd', status: 'pending' },
  ]
  expect(text(planRow(steps, false, 100, NOW))).toBe('plan   ▰▰▱▱ ‖')
  expect(text(planRow(steps, true, 100, NOW))).toBe('plan   ▰▰▱▱')
})

test('agents row shows every agent whose description has room, and hands spare cells to a longer one', () => {
  const three = ['map hooks', 'map tests', 'map tools'].map(d => working('Explore', d, 'running', 1))
  expect(text(agentsRow(three, NOW, 80))).toBe(
    'agents 3 Explore: map hooks 1m · Explore: map tests 1m · Explore: map tools 1m',
  )
  const uneven = ['lint', 'rewrite the allocation loop'].map(d => working('Explore', d, 'running', 1))
  expect(text(agentsRow(uneven, NOW, 60))).toBe('agents 2 Explore: lint 1m · Explore: rewrite the allocat… 1m')
})

test('agents row draws the type and the separator dim, and the description at full strength', () => {
  expect(agentsRow(TWO_AGENTS, NOW, 100).map(([t, style]) => [t, style?.dimColor === true])).toEqual([
    ['agents ', true],
    ['2 ', true],
    ['general-purpose: ', true],
    ['review the diff', false],
    [' waiting 5m', true],
    [' · Explore: ', true],
    ['map the hooks', false],
    [' 3m', true],
  ])
  // A type left out leaves no span of its own behind.
  expect(agentsRow(TWO_AGENTS, NOW, 40).map(([t, style]) => [t, style?.dimColor === true])).toEqual([
    ['agents ', true],
    ['2 ', true],
    ['review the diff', false],
    [' waiting 5m', true],
    [' +1', true],
  ])
})

test('agents row gives up the type before the description', () => {
  expect(text(agentsRow(TWO_AGENTS, NOW, 60))).toBe('agents 2 general-purpose: review the diff waiting 5m +1')
  expect(text(agentsRow(TWO_AGENTS, NOW, 45))).toBe('agents 2 general…: review the… waiting 5m +1')
  expect(text(agentsRow(TWO_AGENTS, NOW, 40))).toBe('agents 2 review the diff waiting 5m +1')
  expect(text(agentsRow(LONG_TYPE, NOW, 40))).toBe('agents 1 some-plugin:v…: do the thing 1m')
})

test('agents row says quiet once a running agent has sent no request for two minutes', () => {
  const quietFor = (minutes: number): ActivityAgent => ({
    ...working('Explore', 'map the hooks', 'running', 12),
    quietSince: NOW - minutes * 60_000,
  })
  expect(text(agentsRow([quietFor(1.5)], NOW, 100))).toBe('agents 1 Explore: map the hooks 12m')
  expect(text(agentsRow([quietFor(2)], NOW, 100))).toBe('agents 1 Explore: map the hooks quiet 2m')
  expect(agentTail(quietFor(1.5), NOW)[0]).toBe('12m')
  expect(agentTail(quietFor(4), NOW)[0]).toBe('12m · quiet 4m')
})

test('agents card says a status only for an agent that is not running, and a failure in the error color', () => {
  const tail = (status: string) => agentTail(working('Explore', 'map the hooks', status, 5), NOW)
  expect(tail('running')).toEqual(['5m', { dimColor: true, tabular: true }])
  expect(tail('waiting')).toEqual(['waiting 5m', { dimColor: true, tabular: true }])
  expect(tail('killed')).toEqual(['stopped 5m', { dimColor: true, tabular: true }])
  expect(tail('failed')).toEqual(['failed 5m', { color: 'error', tabular: true }])
})

test('only a running agent whose token count stands still is quiet since its last request', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  const sent = { lastRequest: { at: NOW - 3 * 60_000, model: 'm' } }
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({
    value: [
      { ...agent('a1', 'map the hooks', 'running', 12), ...sent, tokenCount: 500, tokenSamples: [500, 500, 500] },
      { ...agent('a2', 'read the tests', 'running', 5), ...sent, tokenCount: 500, tokenSamples: [400, 450, 500] },
      { ...agent('a3', 'check the docs', 'running', 1), tokenCount: 0, tokenSamples: [0, 0] },
      { ...agent('a4', 'review the diff', 'waiting', 5), ...sent, tokenCount: 500, tokenSamples: [500, 500] },
    ] as AgentInfo[],
  }))
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 200 }, surface: 'terminal' })
  expect((await ui.findAll({ type: 'Text' })).find(t => t.props.wrap !== undefined)?.text).toBe(
    'agents 4 Explore: map the hooks quiet 3m · Explore: read the tests 5m · Explore: check the docs 1m · Explore: review the diff waiting 5m',
  )
  await ui.unmount()
})

test('agents card gives type, context use, model and an estimated cost, each only when known', () => {
  const a = working('Explore', 'map the hooks', 'running', 3)
  expect(agentFacts(a)).toBe('Explore')
  expect(agentFacts({ ...a, type: '' })).toBe('')
  expect(agentFacts({ ...a, model: 'claude-haiku-5-5' })).toBe('haiku-5-5 · Explore')
  // The type is last: the card cuts the line's end.
  expect(agentFacts({ ...a, contextPercent: 43, model: 'claude-haiku-5-5', costUsd: 0.1234 })).toBe(
    'ctx 43% · haiku-5-5 · est. $0.12 · Explore',
  )
  // Only a leading `claude-` is dropped.
  expect(agentFacts({ ...a, model: 'us.anthropic.claude-haiku-5-5' })).toBe('us.anthropic.claude-haiku-5-5 · Explore')
})

test('agents card lists each agent under the one that spawned it', () => {
  const a = (id: string, parentId?: string): ActivityAgent => ({ ...working('Explore', id, 'running', 1), id, parentId })
  const list = [a('a1'), a('a2'), a('a3', 'a1'), a('a4', 'a3'), a('a5', 'not listed')]
  expect(nested(list).map(([agent, depth]) => [agent.id, depth])).toEqual([
    ['a1', 0],
    ['a3', 1],
    ['a4', 2],
    ['a2', 0],
    ['a5', 0],
  ])
})

test("desktop agents card draws an agent's facts under it, and a spawned agent indented", async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({
    value: [
      {
        ...agent('a1', 'map the hooks', 'running', 3),
        model: 'claude-haiku-5-5',
        contextWindowSize: 200_000,
        tokenCount: 86_000,
        tokenSamples: [80_000, 86_000],
        cost: { usd: 0.1234 },
      },
      { ...agent('a2', 'read the tests', 'running', 1), parentId: 'a1' },
    ] as AgentInfo[],
  }))
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // A Button, as the description is: a Text cannot be set to start under a Button's label.
  const facts = await ui.find({ type: 'Button', text: /^ctx 43% · haiku-5-5 · est\. \$0\.12 · Explore$/ })
  expect(facts?.props.dimColor).toBe(true)
  const indents = (await ui.findAll({ type: 'Box' })).map(b => b.props.paddingLeft).filter(n => n !== undefined)
  expect(indents).toEqual([0, 2])
  // The description's Button stands in a Box that can give way to the minutes beside it.
  expect((await ui.findAll({ type: 'Box' })).filter(b => b.props.minWidth === 0).length).toBe(2)
  await ui.unmount()
})

test('desktop agents card opens an agent on a press, and says why when the view refuses', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  const asked: unknown[] = []
  const toasts: string[] = []
  let answer: { deny?: string } = {}
  on('ui.view', (_, e) => {
    asked.push(e.agentId)
    return { value: answer }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: [agent('a1', 'map the hooks', 'running', 3)] }))
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await $.ui.press({ plugin: 'activity-band', key: 'view:a1' })
  expect(asked).toEqual(['a1'])
  expect(toasts).toEqual([])

  // A press on the line under the description opens the same agent.
  await $.ui.press({ plugin: 'activity-band', key: 'view:a1:facts' })
  expect(asked).toEqual(['a1', 'a1'])

  answer = { deny: 'the view moved meanwhile' }
  await $.ui.press({ plugin: 'activity-band', key: 'view:a1' })
  expect(toasts).toEqual(['the view moved meanwhile'])
  await ui.unmount()
})

test('the agent on screen is marked, and its card offers the way back to the main conversation', async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  const asked: unknown[] = []
  on('ui.view', (_, e) => {
    asked.push(e.agentId ?? 'main')
    return { value: {} }
  })
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({
    value: [agent('a1', 'map the hooks', 'running', 3), agent('a2', 'read the tests', 'running', 1)],
  }))
  await $.agent.spawn(SPAWN)
  const viewing = { ...BAND, props: { ...BAND.props, view: { agentId: 'a2' } } }

  const ui = await $.ui.mount({ ...viewing, surface: 'desktop' })
  const texts = await ui.findAll({ type: 'Text' })
  // Once on the row and once in the card.
  expect(texts.filter(t => t.text === 'read the tests').map(t => t.props.weight)).toEqual(['semibold', 'semibold'])
  expect(texts.filter(t => t.text === 'map the hooks').map(t => t.props.weight)).toEqual([undefined, undefined])
  expect((await ui.findAll({ type: 'Button' })).map(b => b.key)).toEqual([
    'view:main',
    'view:a1',
    'view:a1:facts',
    'view:a2',
    'view:a2:facts',
  ])
  await $.ui.press({ plugin: 'activity-band', key: 'view:main' })
  expect(asked).toEqual(['main'])
  await ui.unmount()

  const main = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await main.findAll({ type: 'Button' })).map(b => b.key)).toEqual(['view:a1', 'view:a1:facts', 'view:a2', 'view:a2:facts'])
  await main.unmount()

  // The terminal row stays one line of text: the mark, and no button.
  const terminal = await $.ui.mount({ ...viewing, surface: 'terminal' })
  expect(await terminal.findAll({ type: 'Button' })).toEqual([])
  const row = (await terminal.findAll({ type: 'Text' })).filter(t => t.props.wrap !== undefined)
  expect(row.map(t => t.text)).toEqual(['agents 2 Explore: map the hooks 3m · Explore: read the tests 1m'])
  expect((await terminal.find({ type: 'Text', text: /^read the tests$/ }))?.props.weight).toBe('semibold')
  await terminal.unmount()
})

test('a run of an hour or more is written in hours', () => {
  const ago = (minutes: number) => elapsed(NOW, NOW - minutes * 60_000)
  expect([0.5, 59, 60, 61, 180, 200, 1500].map(ago)).toEqual(['<1m', '59m', '1h', '1h1m', '3h', '3h20m', '25h'])
  expect(text(agentsRow([working('Explore', 'map the hooks', 'running', 200)], NOW, 100))).toBe(
    'agents 1 Explore: map the hooks 3h20m',
  )
})

test('no row is wider than the width it was given', () => {
  const widths = Array.from({ length: 120 }, (_, i) => i + 1)
  const over = (row: (cols: number) => Span[]) => widths.filter(cols => cells(text(row(cols))) > cols)
  expect(over(cols => planRow(LONG_PLAN, true, cols, NOW))).toEqual([])
  expect(over(cols => planRow(PLAN, false, cols, NOW))).toEqual([])
  expect(over(cols => planRow(applyPlan([], { items: PLAN }, NOW - 200 * 60_000), true, cols, NOW))).toEqual([])
  expect(over(cols => agentsRow(TWO_AGENTS, NOW, cols))).toEqual([])
  expect(over(cols => agentsRow(LONG_TYPE, NOW, cols))).toEqual([])
  expect(over(cols => tasksRow(TWO_TASKS, NOW, cols))).toEqual([])
})

const WATCH = { command: 'gh run watch 7 --exit-status', description: 'watch the run on main', run_in_background: true }

// The engine answers a command sent to the background with the id of its task, and any other call with none.
const shells = (on: On, answer: Record<string, unknown> = {}) => {
  on('tool.call', (_, e) => {
    const sent = e as unknown as { tool: string; command?: string; run_in_background?: boolean }
    const result = sent.tool === 'Bash' && sent.run_in_background === true ? { backgroundTaskId: `b:${sent.command}` } : {}
    return { result, ...answer } as never
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
}

// A terminal row is the one Text that is cut at the edge.
const rows = async ($: Engine, surface: 'terminal' | 'desktop' = 'terminal') => {
  const ui = await $.ui.mount({ ...BAND, surface })
  const found = (await ui.findAll({ type: 'Text' })).filter(t => t.props.wrap !== undefined).map(t => t.text)
  await ui.unmount()
  return found
}

// The notice as the engine queued it for a background shell on 2.1.331.
const notice = (id: string, status: string) =>
  [
    '<task-notification>',
    `<task-id>${id}</task-id>`,
    '<tool-use-id>toolu_01DjMX9xeS2JGNPxgsCoYxkC</tool-use-id>',
    `<output-file>/private/tmp/tasks/${id}.output</output-file>`,
    `<status>${status}</status>`,
    `<summary>Background command "watch the run on main" ${status}</summary>`,
    '</task-notification>',
  ].join('\n')

const queue = ($: Engine, text: string, kind: 'engine' | 'composer' = 'engine') =>
  $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text }] },
    door: 'queue',
    origin: { kind },
    uuid: 'u1',
  })

const WATCH_ID = 'b:gh run watch 7 --exit-status'

const TWO_TASKS: ActivityTask[] = [
  { id: 'b1', type: 'shell', description: 'watch the run on main', command: 'gh run watch 7 --exit-status', startTime: NOW - 180_000 },
  { id: 'm1', type: 'monitor', description: 'tail the server log', failedAt: NOW - 60_000 },
]

test('tasks row lists a command sent to the background, under the agents row, and none that ran in the foreground', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', { command: 'npm test', description: 'run the tests' })
  expect(await rows($)).toEqual([])

  await call($, UPDATE_PLAN, { items: PLAN })
  await call($, 'Bash', WATCH)
  for (const surface of ['terminal', 'desktop'] as const) {
    expect(await rows($, surface)).toEqual(['plan   ▰▱▱ ▶ write the fix → run the tests', 'tasks  1 watch the run on main <1m'])
  }

  await clock.advance(180_000)
  expect((await rows($))[1]).toBe('tasks  1 watch the run on main 3m')
})

test('a background command with no description is listed by its command, on one line', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', { command: 'npm test \\\n  --watch', run_in_background: true })
  expect(await rows($)).toEqual(['tasks  1 npm test \\ --watch <1m'])
})

test('a background command that was refused is no task', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ deny: 'no' }))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await call($, 'Bash', WATCH)
  expect(await rows($)).toEqual([])
})

test('a background command that errored is no task', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on, { isError: true })
  await call($, 'Bash', WATCH)
  expect(await rows($)).toEqual([])
})

test("a subagent's background command is on the tasks row too", async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', { ...WATCH, agentId: 'a1' })
  expect(await rows($)).toEqual(['tasks  1 watch the run on main <1m'])
})

test('a task leaves when its notice says it completed', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', WATCH)
  await queue($, notice(WATCH_ID, 'completed'))
  expect(await rows($)).toEqual([])
})

test('a task whose notice says it failed stays five minutes under that word, in the error color', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  shells(on)
  on('classic.Stop', () => ({}))
  await call($, 'Bash', WATCH)
  await clock.advance(120_000)
  await queue($, notice(WATCH_ID, 'failed'))
  // The turn's end no longer lists it; the failure is still news.
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] })

  const FAILED = ['tasks  1 watch the run on main failed 2m']
  expect(await rows($)).toEqual(FAILED)
  // The same notice queued again is not a second failure: the minutes stand at how long it ran.
  await clock.advance(60_000)
  await queue($, notice(WATCH_ID, 'failed'))
  expect(await rows($)).toEqual(FAILED)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^ failed 2m$/ }))?.props.color).toBe('error')
  await ui.unmount()

  await clock.advance(210_000)
  expect(await rows($)).toEqual(FAILED)
  await clock.advance(30_000)
  expect(await rows($)).toEqual([])
})

test('a notice that reads otherwise, or that the engine did not write, changes nothing', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', WATCH)
  await queue($, `the task ${WATCH_ID} completed`)
  await queue($, notice(WATCH_ID, 'completed'), 'composer')
  await queue($, notice('b:another', 'completed'))
  expect(await rows($)).toEqual(['tasks  1 watch the run on main <1m'])

  const prev: ActivityTask[] = [TWO_TASKS[0]!]
  expect(noticeTask(prev, `see ${notice('b1', 'completed')}`, NOW)).toBe(prev)
  expect(noticeTask(prev, notice('b1', 'completed'), NOW)).toEqual([])
})

test('a task leaves when TaskStop stops it, and stays when another is stopped', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', WATCH)
  await call($, 'TaskStop', { task_id: 'a1' })
  expect(await rows($)).toEqual(['tasks  1 watch the run on main <1m'])
  await call($, 'TaskStop', { task_id: WATCH_ID })
  expect(await rows($)).toEqual([])
})

test("a main turn's end drops a task no longer in flight and adds one the mod never saw start, but no subagent", async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  on('classic.Stop', () => ({}))
  await call($, 'Bash', WATCH)
  await call($, 'Bash', { command: 'npm run dev', description: 'serve the app', run_in_background: true })

  await $.classic.Stop({ stop_hook_active: false })
  expect(await rows($)).toEqual(['tasks  2 watch the run on main <1m · serve the app <1m'])

  await $.classic.Stop({
    stop_hook_active: false,
    background_tasks: [
      { id: 'b:npm run dev', type: 'shell', status: 'running', description: 'serve the app', command: 'npm run dev' },
      { id: 'm1', type: 'monitor', status: 'running', description: 'tail the server log' },
      { id: 'a1', type: 'subagent', status: 'running', description: 'map the hooks', agent_type: 'Explore' },
    ],
  })
  expect(await rows($)).toEqual(['tasks  2 serve the app <1m · monitor: tail the server log'])
})

test('tasks row names only work that is not a shell, dim, and leaves the description at full strength', () => {
  const row = tasksRow(TWO_TASKS, NOW, 100)
  expect(text(row)).toBe('tasks  2 monitor: tail the server log failed · watch the run on main 3m')
  const style = (part: string) => row.find(([t]) => t === part)?.[1]
  expect(style('monitor: ')).toEqual({ dimColor: true })
  expect(style('watch the run on main')).toBeUndefined()
  expect(style(' 3m')).toEqual({ dimColor: true })
  expect(style(' failed')).toEqual({ color: 'error' })
})

test('a failed task or agent stands first on its row, where a narrow row cannot fold it into the rest', () => {
  const tasks: ActivityTask[] = [
    { id: 'b1', type: 'shell', description: 'serve the app', startTime: NOW - 720_000 },
    { id: 'b2', type: 'shell', description: 'watch the run', startTime: NOW - 180_000 },
    { id: 'b3', type: 'shell', description: 'run the tests', startTime: NOW - 120_000, failedAt: NOW - 60_000 },
  ]
  expect(text(tasksRow(tasks, NOW, 100))).toBe('tasks  3 run the tests failed 1m · serve the app 12m · watch the run 3m')
  expect(text(tasksRow(tasks, NOW, 56))).toBe('tasks  3 run the tests failed 1m · serve the app 12m +1')

  const agents = [
    working('Explore', 'map the hooks', 'running', 3),
    working('Explore', 'read the tests', 'killed', 2),
    working('Explore', 'review the diff', 'failed', 1),
  ]
  expect(text(agentsRow(agents, NOW, 120))).toBe(
    'agents 3 Explore: review the diff failed 1m · Explore: map the hooks 3m · Explore: read the tests stopped 2m',
  )
})

test('the three labels are one width, dim, in the mono face', () => {
  const labels = [planRow(PLAN, true, 100, NOW)[0], agentsRow(TWO_AGENTS, NOW, 100)[0], tasksRow(TWO_TASKS, NOW, 100)[0]]
  expect(labels).toEqual([
    ['plan   ', { dimColor: true, mono: true }],
    ['agents ', { dimColor: true, mono: true }],
    ['tasks  ', { dimColor: true, mono: true }],
  ])
})

test('tasks card says that a task failed and its minutes, and nothing for a running one whose start is not known', () => {
  const watch: ActivityTask = { id: 'b1', type: 'shell', description: 'watch the run on main', startTime: NOW - 180_000 }
  const log: ActivityTask = { id: 'm1', type: 'monitor', description: 'tail the server log', failedAt: NOW - 60_000 }
  expect(taskName(watch)).toEqual([['watch the run on main']])
  expect(taskTail(watch, NOW)).toEqual(['3m', { dimColor: true, tabular: true }])
  expect(taskName(log)).toEqual([['monitor: ', { dimColor: true }], ['tail the server log']])
  expect(taskTail(log, NOW)).toEqual(['failed', { color: 'error', tabular: true }])
  expect(taskTail({ ...log, startTime: NOW - 180_000 }, NOW)).toEqual(['failed 2m', { color: 'error', tabular: true }])
  expect(taskTail({ id: 'b9', type: 'shell', description: 'serve the app' }, NOW)).toBeUndefined()
})

test('desktop tasks card gives each task its minutes and, under it, its command in the mono face', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', WATCH)
  await call($, 'Bash', { command: 'npm run dev', run_in_background: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(texts).toContain('watch the run on main')
  // The row's own says ` <1m`, after a space.
  expect(texts.filter(t => t === '<1m').length).toBe(2)
  expect(texts.some(t => t.startsWith('running'))).toBe(false)
  const command = await ui.find({ type: 'Text', text: /^gh run watch 7 --exit-status$/ })
  expect([command?.props.dimColor, command?.props.mono]).toEqual([true, true])
  // One listed by its command does not say it twice: the command's own line is the dim one.
  expect((await ui.findAll({ type: 'Text', text: /^npm run dev$/ })).filter(t => t.props.dimColor === true)).toEqual([])
  await ui.unmount()
})
