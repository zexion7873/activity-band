import type { AgentInfo, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { applyPlan } from '../hooks/plan'
import { agentFacts, agentTail, agentsRow, cells, crewLines, elapsed, nested, planRow, stepLine, taskName, taskTail, tasksRow } from '../hooks/rows'
import type { Span } from '../hooks/rows'
import { noticeTask } from '../hooks/tasks'
import type { ActivityAgent, ActivityTask, PlanStep, RunAgent } from '../types'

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

// What `find` hands back as an element's children: the tree as drawn, each a string or an element with children of its own.
type Drawn = string | { type: string; props?: Record<string, unknown>; children?: Drawn[] }
const inside = (el: Drawn | { children: unknown[] } | undefined): Drawn[] =>
  typeof el === 'object' ? ((el.children ?? []) as Drawn[]) : []
const tag = (node: Drawn | undefined) => (typeof node === 'object' ? node.type : typeof node)
const prop = (node: Drawn | undefined, name: string) => (typeof node === 'object' ? node.props?.[name] : undefined)
// A Button of a label alone has no children.
const said = (node: Drawn | undefined): string =>
  typeof node !== 'object' ? (node ?? '') : inside(node).length > 0 ? inside(node).map(said).join('') : String(prop(node, 'label') ?? '')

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

const WIDE_FIX = '把殭屍列修好並補上測試'
const WIDE_PLAN: PlanStep[] = [
  { content: '讀程式碼', status: 'completed' },
  { content: WIDE_FIX, status: 'in_progress', startedAt: NOW - 200 * 60_000 },
  { content: '跑測試', status: 'pending' },
]
const WIDE_AGENTS = [working('一般用途', WIDE_FIX, 'waiting', 5), working('Explore', '讀程式碼', 'running', 3)]
const WIDE_TASKS: ActivityTask[] = [
  { id: 'b1', type: 'shell', description: '跑測試', startTime: NOW - 180_000 },
  { id: 'b2', type: 'shell', description: WIDE_FIX, startTime: NOW - 60_000 },
]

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

test('a plan call that errored, or a wrap-up that was refused, changes nothing', async ($, on) => {
  mock.clock(on, { now: NOW })
  let answer: Record<string, unknown> = { result: {} }
  on('tool.call', () => answer as never)
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await call($, UPDATE_PLAN, { items: PLAN })
  expect(await rows($)).toEqual(['plan   ▰▱▱ ▶ write the fix → run the tests'])

  // An advance that errored finished no step, and a wrap-up that errored checked none off.
  answer = { result: {}, isError: true }
  await call($, UPDATE_PLAN, { advance: true })
  expect(await rows($)).toEqual(['plan   ▰▱▱ ▶ write the fix → run the tests'])
  await call($, WRAP_UP, { recap: 'done' })
  expect(await rows($)).toEqual(['plan   ▰▱▱ ▶ write the fix → run the tests'])

  answer = { deny: 'no' }
  await call($, WRAP_UP, { recap: 'done' })
  expect(await rows($)).toEqual(['plan   ▰▱▱ ▶ write the fix → run the tests'])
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

test('band is drawn with what another hook drew at its site', async ($, on) => {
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

test('band draws what is beneath first, above its own rows', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  await call($, UPDATE_PLAN, { items: PLAN })

  // With no render hook of the test's own the tree is the band's Box: what `next(e)` answered, then the plan row.
  const drawn: Record<string, unknown> = {}
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    drawn[surface] = [await ui.keepsBeneath(), inside(await ui.find({ type: 'Box' })).map(tag)]
    await ui.unmount()
  }
  expect(drawn).toEqual({ terminal: [true, ['engine', 'Text']], desktop: [true, ['engine', 'Box']] })
})

test('desktop rows stand apart by the gap under a card, and the terminal rows do not', async ($, on) => {
  mock.clock(on, { now: NOW })
  // No render hook of the test's own, as in the test above: one would draw a Box of its own beneath.
  on('tool.call', (_, e) => ({ result: (e as { tool: string }).tool === 'Bash' ? { backgroundTaskId: WATCH_ID } : {} }) as never)
  await call($, UPDATE_PLAN, { items: PLAN })
  await call($, 'Bash', WATCH)

  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const [beneath, rows, ...rest] = inside(await desktop.find({ type: 'Box' }))
  // The app stands a card one `xs` gap above its row: with less between two rows, the way up crosses the row above and opens its card.
  expect([tag(beneath), prop(rows, 'rowGap'), rest]).toEqual(['engine', 'xs', []])
  // A gap on the outer Box would move what another mod drew beneath.
  expect([(await desktop.find({ type: 'Box' }))?.props.rowGap, prop(rows, 'flexDirection')]).toEqual([undefined, 'column'])
  expect(inside(rows).map(said).map(row => row.slice(0, 7))).toEqual(['plan   ', 'tasks  '])
  await desktop.unmount()

  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await terminal.findAll({ type: 'Box' })).filter(box => box.props.rowGap !== undefined)).toEqual([])
  await terminal.unmount()
})

test('band steps aside for a survey: none of its rows, and what is beneath as it was', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('tool.call', () => ({ result: {} }))
  await call($, UPDATE_PLAN, { items: PLAN })

  // The same plan with and without a survey on screen: the flag alone takes the row away.
  const drawn: Record<string, unknown> = {}
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const hasSurvey of [false, true]) {
      const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey }, surface })
      const band = (await ui.findAll({ type: 'Text' })).filter(t => t.text.startsWith('plan'))
      drawn[`${surface}, survey ${hasSurvey}`] = [await ui.keepsBeneath(), band.length > 0]
      await ui.unmount()
    }
  }
  expect(drawn).toEqual({
    'terminal, survey false': [true, true],
    'terminal, survey true': [true, false],
    'desktop, survey false': [true, true],
    'desktop, survey true': [true, false],
  })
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

test("agents row leaves at a subagent's own turn.complete, which already finds it completed", async ($, on) => {
  mock.clock(on, { now: NOW })
  engine(on)
  let listed = [agent('a1', 'map the hooks', 'running', 3)]
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: listed }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  await $.agent.spawn(SPAWN)
  expect(await rows($)).toEqual(['agents 1 Explore: map the hooks 3m'])

  // No session was started, so no timer runs: the turn's end is all that reads the list again.
  listed = [agent('a1', 'map the hooks', 'completed', 3)]
  await $.turn.complete({ answer: 'mapped', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a1', reason: 'answer' })
  expect(await rows($)).toEqual([])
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
  shells(on)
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

  // Twenty columns hold none of the three whole: each is still one Text, its own text cut to the width.
  await call($, 'Bash', WATCH)
  const narrow = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns: 20 }, surface: 'terminal' })
  const cut = (await narrow.findAll({ type: 'Text' })).filter(t => t.props.wrap !== undefined)
  expect(cut.map(t => [t.props.wrap, t.text])).toEqual([
    ['truncate-end', 'plan   ▰▱▱ ▶ write…'],
    ['truncate-end', 'agents 1 map the… 3m'],
    ['truncate-end', 'tasks  1 watch… <1m'],
  ])
  await narrow.unmount()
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
  // The first `▰` found above is the row's; the card's is in the same color.
  expect(stepLine(PLAN[0]!, true)[0]).toEqual(['▰', { color: 'success', mono: true, size: 'title' }])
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
  // 13 cells of head leave 17: eight two-cell characters and the ellipsis.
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
  // Each agent takes 24 cells, its type, twelve of description and its minutes: with label, count, separators
  // and `+1` two come to 63, and three to 87. One column short of either, the last is folded away.
  const at: (string | undefined)[] = []
  for (const cols of [62, 63, 86, 87]) at.push(await row(cols))
  expect(at).toEqual([
    'agents 3 Explore: map the hooks 3m +2',
    'agents 3 Explore: map the hoo… 3m · Explore: read the te… 1m +1',
    'agents 3 Explore: map the hooks 3m · Explore: read the tests 1m +1',
    'agents 3 Explore: map the hoo… 3m · Explore: read the te… 1m · Explore: check the d… 2m',
  ])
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
  // Under the head line's row every line of an agent is a Button, and each of its Buttons is plain.
  expect(inside(await ui.find({ type: 'Box', key: 'a1' })).map(tag)).toEqual(['Box', 'Button', 'Button'])
  expect((await ui.findAll({ type: 'Button' })).map(b => [b.key, b.props.plain])).toEqual([
    ['view:a1', true],
    ['view:a1:facts', true],
    ['view:a1:progress', true],
    ['view:a2', true],
    ['view:a2:facts', true],
  ])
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
  // A step is the one it was by its text, not by its place: one moved down the list keeps its time,
  // and another in the place it had starts its own.
  const moved: PlanStep[] = [PLAN[0]!, { content: 'check the types', status: 'completed' }, PLAN[1]!, PLAN[2]!]
  const replaced: PlanStep[] = [PLAN[0]!, { content: 'rewrite the loop', status: 'in_progress' }, PLAN[2]!]
  expect([applyPlan(first, { items: moved }, LATER)[2], applyPlan(first, { items: replaced }, LATER)[1]]).toEqual([
    { content: 'write the fix', status: 'in_progress', startedAt: NOW },
    { content: 'rewrite the loop', status: 'in_progress', startedAt: LATER },
  ])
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
  // Twelve marks are a quarter of 48 columns and stay, with no count beside them; of 47 they are more, and the count stands in their place.
  const twelve: PlanStep[] = Array.from({ length: 12 }, (_, i) => ({
    content: 'write the fix',
    status: i < 11 ? 'completed' : 'in_progress',
  }))
  expect([48, 47].map(cols => text(planRow(twelve, true, cols, NOW)))).toEqual([
    'plan   ▰▰▰▰▰▰▰▰▰▰▰▱ ▶ write the fix',
    'plan   11/12 done ▶ write the fix',
  ])
})

test('plan row gives every step in progress the accent mark', () => {
  const steps: PlanStep[] = [
    { content: 'a', status: 'in_progress' },
    { content: 'b', status: 'in_progress' },
    { content: 'c', status: 'pending' },
  ]
  const marks = planRow(steps, true, 100, NOW).filter(([t]) => t === '▱')
  expect(marks.map(([, style]) => style?.color)).toEqual(['claude', 'claude', undefined])
  // One step finished beside the two in progress: one filled mark on the row, and one in the card.
  const mixed: PlanStep[] = [{ content: 'z', status: 'completed' }, ...steps]
  const filled = (spans: Span[]) => spans.filter(([t]) => t === '▰').length
  expect([filled(planRow(mixed, true, 100, NOW)), filled(mixed.flatMap(s => stepLine(s, true)))]).toEqual([1, 1])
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
  // A short description needs its own four cells and a long one twelve: at 52 columns both have exactly that,
  // in either order, and one column short the last agent is folded away.
  const reversed = [...uneven].reverse()
  expect([52, 51].map(cols => [text(agentsRow(uneven, NOW, cols)), text(agentsRow(reversed, NOW, cols))])).toEqual([
    ['agents 2 Explore: lint 1m · Explore: rewrite the… 1m', 'agents 2 Explore: rewrite the… 1m · Explore: lint 1m'],
    ['agents 2 Explore: lint 1m +1', 'agents 2 Explore: rewrite the allocation loop 1m +1'],
  ])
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
  // The word claims no fault: dim on the row and in the card, as the minutes it stands for are.
  expect([agentsRow([quietFor(2)], NOW, 100).find(([t]) => t === ' quiet 2m')?.[1], agentTail(quietFor(4), NOW)[1]]).toEqual([
    { dimColor: true },
    { dimColor: true, tabular: true },
  ])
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
  // The row carries none of the three: with all of them known it reads as it does with none.
  expect(text(agentsRow([{ ...a, contextPercent: 43, model: 'claude-haiku-5-5', costUsd: 0.1234 }], NOW, 100))).toBe(
    'agents 1 Explore: map the hooks 3m',
  )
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
  // The row keeps the order listed, but for one that failed, which the card leaves under its parent.
  const failed = list.map(agent => (agent.id === 'a3' ? { ...agent, status: 'failed' } : agent))
  expect([text(agentsRow(list, NOW, 120)), text(agentsRow(failed, NOW, 120))]).toEqual([
    'agents 5 Explore: a1 1m · Explore: a2 1m · Explore: a3 1m · Explore: a4 1m · Explore: a5 1m',
    'agents 5 Explore: a3 failed 1m · Explore: a1 1m · Explore: a2 1m · Explore: a4 1m · Explore: a5 1m',
  ])
  expect(nested(failed).map(([agent, depth]) => [agent.id, depth])).toEqual([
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
  // The head line is a row of two: that Box, holding the Button and in it the description alone,
  // then the minutes outside the Button, in a Box that cannot shrink. The facts are the line under the row.
  const [head, under] = inside(await ui.find({ type: 'Box', key: 'a1' }))
  const [name, minutes] = inside(head)
  expect([prop(head, 'flexDirection'), inside(head).length]).toEqual(['row', 2])
  expect([prop(name, 'minWidth'), inside(name).map(node => [tag(node), prop(node, 'key'), said(node)])]).toEqual([
    0,
    [['Button', 'view:a1', 'map the hooks']],
  ])
  expect([prop(minutes, 'flexShrink'), inside(minutes).map(node => [tag(node), said(node)])]).toEqual([0, [['Text', '3m']]])
  expect([tag(under), prop(under, 'key')]).toEqual(['Button', 'view:a1:facts'])
  await ui.unmount()

  // Context use, model and cost stay in the card: the row has none of them.
  expect(await rows($, 'desktop')).toEqual(['agents 2 Explore: map the hooks 3m · Explore: read the tests 1m'])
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
  on('agent.list', () => ({ value: [agent('a1', 'map the hooks', 'running', 3, 'Reading register.tsx')] }))
  await $.agent.spawn(SPAWN)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await $.ui.press({ plugin: 'activity-band', key: 'view:a1' })
  expect(asked).toEqual(['a1'])
  expect(toasts).toEqual([])

  // A press on the line under the description opens the same agent.
  await $.ui.press({ plugin: 'activity-band', key: 'view:a1:facts' })
  expect(asked).toEqual(['a1', 'a1'])
  // And so does one on its progress line.
  await $.ui.press({ plugin: 'activity-band', key: 'view:a1:progress' })
  expect(asked).toEqual(['a1', 'a1', 'a1'])

  answer = { deny: 'the view moved meanwhile' }
  await $.ui.press({ plugin: 'activity-band', key: 'view:a1' })
  expect(toasts).toEqual(['the view moved meanwhile'])
  await ui.unmount()
})

test('nothing the mod hears but a press moves the view', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  shells(on)
  const asked: unknown[] = []
  on('ui.view', (_, e) => {
    asked.push(e.agentId ?? 'main')
    return { value: {} }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('classic.Stop', () => ({}))
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: [agent('a1', 'map the hooks', 'running', 3)] }))

  // Every event the mod hooks, each once, with an agent on screen the whole time.
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'map the hooks', turnId: 't1' })
  await call($, UPDATE_PLAN, { items: PLAN })
  await $.agent.spawn(SPAWN)
  await call($, 'Bash', WATCH)
  await call($, 'TaskStop', { task_id: 'b:another' })
  await queue($, notice(WATCH_ID, 'failed'))
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, view: { agentId: 'a1' } }, surface: 'desktop' })
  await clock.advance(30_000)
  await $.turn.complete({ answer: 'mapped', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] })
  await call($, WRAP_UP, { recap: 'done' })
  expect(asked).toEqual([])

  await $.ui.press({ plugin: 'activity-band', key: 'view:main' })
  expect(asked).toEqual(['main'])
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
  // A step's time and a task's are written the same way.
  expect([
    text(planRow(applyPlan([], { items: PLAN }, NOW - 200 * 60_000), true, 100, NOW)),
    text(tasksRow([{ id: 'b1', type: 'shell', description: 'watch the run on main', startTime: NOW - 200 * 60_000 }], NOW, 100)),
  ]).toEqual(['plan   ▰▱▱ ▶ write the fix 3h20m → run the tests', 'tasks  1 watch the run on main 3h20m'])
})

test('a wide character counts two cells, and any other one', () => {
  expect(['abc', '把殭屍列', 'かな', '한글', 'ＡＢ', '🚀', '▰▱▶‖…·→'].map(cells)).toEqual([3, 8, 4, 4, 4, 2, 7])
})

test('agents and tasks rows count a wide-character description in cells', () => {
  // 21 cells of label, count, type and minutes leave 19 of 40: nine two-cell characters and the ellipsis.
  expect(text(agentsRow([working('Explore', WIDE_FIX, 'running', 3)], NOW, 40))).toBe(
    'agents 1 Explore: 把殭屍列修好並補上… 3m',
  )
  // Three two-cell characters need six cells and the long one twelve. At 40 columns four are spare and go to
  // the long one; at 36 none is, and its twelve hold five characters and the ellipsis; at 35 it is folded away.
  expect([40, 36, 35].map(cols => text(tasksRow(WIDE_TASKS, NOW, cols)))).toEqual([
    'tasks  2 跑測試 3m · 把殭屍列修好並… 1m',
    'tasks  2 跑測試 3m · 把殭屍列修… 1m',
    'tasks  2 跑測試 3m +1',
  ])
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
  // Wide characters too, one row with a wide type. `cells` is the code's own count, pinned by literals in its own test.
  expect(over(cols => planRow(WIDE_PLAN, true, cols, NOW))).toEqual([])
  expect(over(cols => agentsRow(WIDE_AGENTS, NOW, cols))).toEqual([])
  expect(over(cols => tasksRow(WIDE_TASKS, NOW, cols))).toEqual([])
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
  let listed: AgentInfo[] = []
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: listed }))
  await call($, 'Bash', { command: 'npm test', description: 'run the tests' })
  expect(await rows($)).toEqual([])

  await call($, UPDATE_PLAN, { items: PLAN })
  await call($, 'Bash', WATCH)
  for (const surface of ['terminal', 'desktop'] as const) {
    expect(await rows($, surface)).toEqual(['plan   ▰▱▱ ▶ write the fix → run the tests', 'tasks  1 watch the run on main <1m'])
  }

  await clock.advance(180_000)
  expect((await rows($))[1]).toBe('tasks  1 watch the run on main 3m')

  // An agent at work takes the row between the two: the tasks row is the one under the agents row.
  listed = [agent('a1', 'map the hooks', 'running', 0)]
  await $.agent.spawn(SPAWN)
  expect({ terminal: await rows($, 'terminal'), desktop: await rows($, 'desktop') }).toEqual({
    terminal: ['plan   ▰▱▱ ▶ write the fix 3m → run the tests', 'agents 1 Explore: map the hooks 3m', 'tasks  1 watch the run on main 3m'],
    desktop: ['plan   ▰▱▱ ▶ write the fix 3m → run the tests', 'agents 1 Explore: map the hooks 3m', 'tasks  1 watch the run on main 3m'],
  })
})

test('a background command with no description is listed by its command, on one line', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  await call($, 'Bash', { command: 'npm test \\\n  --watch', run_in_background: true })
  expect(await rows($)).toEqual(['tasks  1 npm test \\ --watch <1m'])
  // In the card too: it is what the task is listed by, so it is not said again under it.
  expect(await under($, 'b:npm test \\\n  --watch')).toEqual([])
  await call($, 'Bash', { command: 'npm run dev \\\n  --open', description: 'serve the app', run_in_background: true })
  expect(await under($, 'b:npm run dev \\\n  --open')).toEqual(['npm run dev \\ --open'])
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

test('a task leaves at its notice while another tool call is still running', async ($, on) => {
  mock.clock(on, { now: NOW })
  let begin = () => {}
  let finish = () => {}
  const begun = new Promise<void>(resolve => (begin = resolve))
  const held = new Promise<void>(resolve => (finish = resolve))
  // A foreground command here says when it has reached the engine, and answers only when the test lets it.
  on('tool.call', async (_, e) => {
    const sent = e as unknown as { command?: string; run_in_background?: boolean }
    if (sent.run_in_background === true) return { result: { backgroundTaskId: `b:${sent.command}` } } as never
    begin()
    await held
    return { result: {} } as never
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await call($, 'Bash', WATCH)
  expect(await rows($)).toEqual(['tasks  1 watch the run on main <1m'])

  const running = call($, 'Bash', { command: 'npm test', description: 'run the tests' })
  await begun
  await queue($, notice(WATCH_ID, 'completed'))
  expect(await rows($)).toEqual([])
  finish()
  await running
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

test('a task whose notice says it ended in any way but failed leaves at once', async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  // Only `completed` and `failed` were measured from the engine; any other word is an end that is no news.
  const left: Record<string, string[]> = {}
  for (const status of ['killed', 'stopped']) {
    await call($, 'Bash', WATCH)
    await queue($, notice(WATCH_ID, status))
    left[status] = await rows($)
  }
  expect(left).toEqual({ killed: [], stopped: [] })

  const prev: ActivityTask[] = [TWO_TASKS[0]!]
  expect(noticeTask(prev, notice('b1', 'killed'), NOW)).toEqual([])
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

test("a background subagent a turn's end names is on the agents row, and stays off the tasks row", async ($, on) => {
  mock.clock(on, { now: NOW })
  shells(on)
  on('classic.Stop', () => ({}))
  on('agent.spawn', () => ({ agentId: 'a1', model: 'm' }))
  on('agent.list', () => ({ value: [agent('a1', 'map the hooks', 'running', 3)] }))
  await $.agent.spawn(SPAWN)
  await call($, 'Bash', WATCH)

  await $.classic.Stop({
    stop_hook_active: false,
    background_tasks: [
      { id: WATCH_ID, type: 'shell', status: 'running', description: 'watch the run on main', command: 'gh run watch 7 --exit-status' },
      { id: 'a1', type: 'subagent', status: 'running', description: 'map the hooks', agent_type: 'Explore' },
    ],
  })
  expect(await rows($)).toEqual(['agents 1 Explore: map the hooks 3m', 'tasks  1 watch the run on main <1m'])
})

// The Workflow call's answer as a headless 2.1.353 session measured it; the turn's end and the notice name the run by the same taskId.
const LAUNCHED = {
  status: 'async_launched',
  taskId: 'wis80ie1y',
  taskType: 'local_workflow',
  workflowName: 'two-agent-ok',
  runId: 'wf_a18b4ccc-dab',
  summary: 'Run two haiku agents in parallel, each replying ok',
}

const workflows = (on: On, answer: Record<string, unknown> = { result: LAUNCHED }) => {
  on('tool.call', (_, e) => ((e as unknown as { tool: string }).tool === 'Workflow' ? answer : { result: {} }) as never)
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
}

test('a workflow is on the tasks row from its call, with its minutes, until its notice says it completed', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  workflows(on)
  on('classic.Stop', () => ({}))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect(await rows($)).toEqual(['tasks  1 workflow: Run two haiku agents in parallel, each replying ok <1m'])

  // The turn's end lists the run it already holds: no second entry, and the minutes still count from the call.
  await clock.advance(180_000)
  await $.classic.Stop({
    stop_hook_active: false,
    background_tasks: [
      { id: 'wis80ie1y', type: 'workflow', status: 'running', description: 'Run two haiku agents in parallel, each replying ok', name: 'two-agent-ok' },
    ],
  })
  expect(await rows($)).toEqual(['tasks  1 workflow: Run two haiku agents in parallel, each replying ok 3m'])

  await queue($, notice('wis80ie1y', 'completed'))
  expect(await rows($)).toEqual([])
})

test('a workflow with no summary, or an empty one, is listed by its name', async ($, on) => {
  mock.clock(on, { now: NOW })
  let summary: string | undefined
  on('tool.call', () => ({ result: { ...LAUNCHED, summary } }) as never)
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  const seen: string[][] = []
  for (const given of [undefined, '']) {
    summary = given
    await call($, 'Workflow', { script: 'export const meta = {}' })
    seen.push(await rows($))
  }
  expect(seen).toEqual([['tasks  1 workflow: two-agent-ok <1m'], ['tasks  1 workflow: two-agent-ok <1m']])
})

test('a workflow whose summary is only blank space is listed by its name', async ($, on) => {
  mock.clock(on, { now: NOW })
  let summary = ''
  on('tool.call', () => ({ result: { ...LAUNCHED, summary } }) as never)
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  const seen: string[][] = []
  for (const given of ['   ', '\n\t']) {
    summary = given
    await call($, 'Workflow', { script: 'export const meta = {}' })
    seen.push(await rows($))
  }
  expect(seen).toEqual([['tasks  1 workflow: two-agent-ok <1m'], ['tasks  1 workflow: two-agent-ok <1m']])
})

test('a workflow leaves when TaskStop stops it', async ($, on) => {
  mock.clock(on, { now: NOW })
  workflows(on)
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect(await rows($)).toEqual(['tasks  1 workflow: Run two haiku agents in parallel, each replying ok <1m'])
  await call($, 'TaskStop', { task_id: 'wis80ie1y' })
  expect(await rows($)).toEqual([])
})

test('a workflow summary that spans lines is listed on one', async ($, on) => {
  mock.clock(on, { now: NOW })
  workflows(on, { result: { ...LAUNCHED, summary: 'review\n  the diff' } })
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect(await rows($)).toEqual(['tasks  1 workflow: review the diff <1m'])
})

test('a TaskStop that was refused or that errored leaves the task on the row', async ($, on) => {
  mock.clock(on, { now: NOW })
  let stop: Record<string, unknown> = {}
  on('tool.call', (_, e) => {
    const sent = e as unknown as { tool: string; command?: string }
    return (sent.tool === 'TaskStop' ? stop : { result: { backgroundTaskId: `b:${sent.command}` } }) as never
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await call($, 'Bash', WATCH)
  const seen: string[][] = []
  for (const answer of [{ deny: 'no' }, { result: {}, isError: true }]) {
    stop = answer
    await call($, 'TaskStop', { task_id: WATCH_ID })
    seen.push(await rows($))
  }
  expect(seen).toEqual([['tasks  1 watch the run on main <1m'], ['tasks  1 watch the run on main <1m']])
})

test('a workflow call that was refused, errored or went to the cloud is no task', async ($, on) => {
  mock.clock(on, { now: NOW })
  const answers: Record<string, Record<string, unknown>> = {
    refused: { deny: 'no' },
    errored: { result: LAUNCHED, isError: true },
    remote: { result: { status: 'remote_launched', taskId: 'r1', taskType: 'remote_agent', sessionUrl: 'https://claude.ai/code/x' } },
  }
  let answer: Record<string, unknown> = {}
  on('tool.call', (_, e) => ((e as unknown as { tool: string }).tool === 'Workflow' ? answer : { result: {} }) as never)
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  const seen: Record<string, string[]> = {}
  for (const [name, given] of Object.entries(answers)) {
    answer = given
    await call($, 'Workflow', { script: 'export const meta = {}' })
    seen[name] = await rows($)
  }
  expect(seen).toEqual({ refused: [], errored: [], remote: [] })
})

test("a subagent's workflow is on the tasks row too", async ($, on) => {
  mock.clock(on, { now: NOW })
  workflows(on)
  await call($, 'Workflow', { script: 'export const meta = {}', agentId: 'a1' })
  expect(await rows($)).toEqual(['tasks  1 workflow: Run two haiku agents in parallel, each replying ok <1m'])
})

test('a workflow whose call waited three minutes to start counts from its start', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('tool.call', async () => {
    await clock.advance(180_000)
    return { result: LAUNCHED } as never
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect(await rows($)).toEqual(['tasks  1 workflow: Run two haiku agents in parallel, each replying ok <1m'])
  await clock.advance(60_000)
  expect(await rows($)).toEqual(['tasks  1 workflow: Run two haiku agents in parallel, each replying ok 1m'])
})

// A workflow agent's spawn as a headless 2.1.353 session raised it; the engine answers with the id its turn's end carries.
const crewSpawn = (description: string, agentIndex: number, runId = LAUNCHED.runId) =>
  ({
    ...SPAWN,
    tool_use_id: 'toolu_015111Q7RMSS3feeQg2PGTcD',
    description,
    subagentType: 'workflow-subagent',
    background: false,
    workflow: { runId, agentIndex },
  }) as const

const ended = (agentId: string, reason: 'answer' | 'aborted' | 'error') =>
  ({ answer: '', durationMs: 1, isAborted: reason === 'aborted', turnId: `t:${agentId}`, agentId, reason }) as const

// What the tasks card says under a task: every line but the task's own.
const under = async ($: Engine, id: string) => {
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const found = inside(await ui.find({ type: 'Box', key: id })).map(said).slice(1)
  await ui.unmount()
  return found
}

const crews = (on: On) => {
  workflows(on)
  on('agent.spawn', (_, e) => ({ agentId: `a:${e.description}`, model: 'm' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('classic.Stop', () => ({}))
}

const RUNNING = { id: 'wis80ie1y', type: 'workflow', status: 'running', description: LAUNCHED.summary, name: 'two-agent-ok' }

test("a workflow's agents are in its card, each with its minutes and how it ended, and on no row", async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  crews(on)
  let asked = 0
  on('agent.list', () => {
    asked += 1
    return { value: [] }
  })
  // The engine raises a run's first agents before its call answers.
  await $.agent.spawn(crewSpawn('review:code', 1))
  await $.agent.spawn(crewSpawn('bad-model', 2))
  await $.agent.spawn(crewSpawn('of another run', 1, 'wf_other'))
  expect(asked).toBe(0)
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await clock.advance(120_000)
  await $.turn.complete(ended('a:bad-model', 'error'))
  await $.agent.spawn(crewSpawn('verify', 3))
  expect(await under($, 'wis80ie1y')).toEqual(['✗ bad-modelfailed 2m', '▶ review:code2m', '▶ verify<1m'])

  // An ended agent's minutes stand still, and the turn's end keeps the agents of a run it still lists.
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [RUNNING] })
  await $.turn.complete(ended('a:review:code', 'answer'))
  await clock.advance(60_000)
  await $.turn.complete(ended('a:verify', 'aborted'))
  expect(await under($, 'wis80ie1y')).toEqual(['✗ bad-modelfailed 2m', '✗ verifystopped 1m', '✓ review:code2m'])
  for (const surface of ['terminal', 'desktop'] as const) {
    expect(await rows($, surface).then(all => all.filter(row => /^(agents|tasks) /.test(row)))).toEqual([
      'tasks  1 workflow: Run two haiku agents in parallel, each replying ok 3m',
    ])
  }
})

test("a workflow's call and its agents' spawns answer what the engine answered", async ($, on) => {
  mock.clock(on, { now: NOW })
  crews(on)
  expect(await $.agent.spawn(crewSpawn('review:code', 1))).toEqual({ agentId: 'a:review:code', model: 'm' })
  expect(await call($, 'Workflow', { script: 'export const meta = {}' })).toEqual({ result: LAUNCHED })
})

test("a workflow's agent is one line in the card, its name cut before its minutes, in no keyed Box", async ($, on) => {
  mock.clock(on, { now: NOW })
  crews(on)
  await $.agent.spawn(crewSpawn('review\n  the code', 1))
  await call($, 'Workflow', { script: 'export const meta = {}' })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const [, line, ...rest] = inside(await ui.find({ type: 'Box', key: 'wis80ie1y' }))
  expect([tag(line), prop(line, 'flexDirection'), prop(line, 'columnGap'), rest]).toEqual(['Box', 'row', 'xs', []])
  expect(inside(line).map(node => [tag(node), prop(node, 'wrap'), prop(node, 'flexShrink'), said(node)])).toEqual([
    ['Text', 'truncate-end', undefined, '▶ review the code'],
    ['Box', undefined, 0, '<1m'],
  ])
  // The app finds an open card again by counting the keyed Boxes: one more for an agent would shift the count.
  expect((await ui.findAll({ type: 'Box' })).map(b => b.props.key).filter(key => key !== undefined)).toEqual(['tasks', 'wis80ie1y'])
  await ui.unmount()
})

test("a workflow's agent whose spawn was refused is not in the card", async ($, on) => {
  mock.clock(on, { now: NOW })
  workflows(on)
  on('agent.spawn', () => ({ deny: 'no' }))
  await $.agent.spawn(crewSpawn('review:code', 1))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect(await under($, 'wis80ie1y')).toEqual([])
})

test("a workflow's agent whose model refused has failed", async ($, on) => {
  mock.clock(on, { now: NOW })
  crews(on)
  await $.agent.spawn(crewSpawn('review:code', 1))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await $.turn.complete({ ...ended('a:review:code', 'error'), reason: 'refusal', refusal: { category: null, explanation: null } })
  expect(await under($, 'wis80ie1y')).toEqual(['✗ review:codefailed <1m'])
})

test("a failed workflow keeps its agents in the card through the turn's end", async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  crews(on)
  await $.agent.spawn(crewSpawn('bad-model', 1))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await clock.advance(120_000)
  await $.turn.complete(ended('a:bad-model', 'error'))
  await queue($, notice('wis80ie1y', 'failed'))
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] })
  expect(await under($, 'wis80ie1y')).toEqual(['✗ bad-modelfailed 2m'])
})

test('a workflow that starts leaves the agents of another in the card', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const answers = [LAUNCHED, { ...LAUNCHED, taskId: 'w2', runId: 'wf_other' }]
  on('tool.call', () => ({ result: answers.shift() }) as never)
  on('agent.spawn', (_, e) => ({ agentId: `a:${e.description}`, model: 'm' }))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await $.agent.spawn(crewSpawn('review:code', 1))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await clock.advance(60_000)
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect([await under($, 'wis80ie1y'), await under($, 'w2')]).toEqual([['▶ review:code1m'], []])
})

test("a turn's end lets go of the agents of a run that is off the row", async ($, on) => {
  mock.clock(on, { now: NOW })
  crews(on)
  await $.agent.spawn(crewSpawn('review:code', 1))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await $.turn.complete(ended('a:review:code', 'answer'))
  await queue($, notice('wis80ie1y', 'completed'))
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] })
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect(await under($, 'wis80ie1y')).toEqual([])
})

test("a turn's end that drops one run of two lets go of that run's agents alone", async ($, on) => {
  mock.clock(on, { now: NOW })
  const other = { ...LAUNCHED, taskId: 'w2', runId: 'wf_other' }
  const answers = [LAUNCHED, other, LAUNCHED]
  on('tool.call', () => ({ result: answers.shift() }) as never)
  on('agent.spawn', (_, e) => ({ agentId: `a:${e.description}`, model: 'm' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('classic.Stop', () => ({}))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  await $.agent.spawn(crewSpawn('review:code', 1))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await $.agent.spawn(crewSpawn('verify', 1, 'wf_other'))
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await $.turn.complete(ended('a:review:code', 'answer'))
  await $.turn.complete(ended('a:verify', 'answer'))

  // No notice came for the first run: the turn's end is what takes it off the row.
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [{ ...RUNNING, id: 'w2' }] })
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect([await under($, 'wis80ie1y'), await under($, 'w2')]).toEqual([[], ['✓ verify<1m']])
})

// A resumed run keeps its id and gets a new task; an agent it runs again can keep the id it had.
test("a resumed run takes its failed task's place, with none of the last try's agents", async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('agent.spawn', (_, e) => ({ agentId: `a:${e.description}`, model: 'm' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  let begin = () => {}
  let answer = (_: string) => {}
  on('tool.call', async () => {
    const held = new Promise<string>(resolve => (answer = resolve))
    begin()
    return { result: { ...LAUNCHED, taskId: await held } } as never
  })
  // A run's first agents start after its call has reached the engine and before the engine answers it.
  const run = async (taskId: string, input: Record<string, unknown>, first: string) => {
    const begun = new Promise<void>(resolve => (begin = resolve))
    const calling = call($, 'Workflow', { script: 'export const meta = {}', ...input })
    await begun
    await $.agent.spawn(crewSpawn(first, 1))
    await clock.advance(1)
    answer(taskId)
    await calling
  }
  await run('w1', {}, 'again')
  await $.agent.spawn(crewSpawn('only the first time', 2))
  await clock.advance(60_000)
  await $.turn.complete(ended('a:again', 'error'))
  await queue($, notice('w1', 'failed'))
  expect(await under($, 'w1')).toEqual(['✗ againfailed 1m', '▶ only the first time1m'])
  await run('w2', { resumeFromRunId: LAUNCHED.runId }, 'again')
  expect(await under($, 'w2')).toEqual(['▶ again<1m'])
  expect(await rows($, 'terminal').then(all => all.filter(row => row.startsWith('tasks')))).toEqual([
    'tasks  1 workflow: Run two haiku agents in parallel, each replying ok <1m',
  ])
})

test('a resume that was refused or errored leaves the card as it was', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('agent.spawn', (_, e) => ({ agentId: `a:${e.description}`, model: 'm' }))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  const answers = [{ result: LAUNCHED }, { deny: 'still running' }, { result: 'still running', isError: true }]
  on('tool.call', () => answers.shift() as never)
  await call($, 'Workflow', { script: 'export const meta = {}' })
  await $.agent.spawn(crewSpawn('at work', 1))
  await clock.advance(60_000)
  for (let i = 0; i < 2; i += 1) {
    await call($, 'Workflow', { script: 'export const meta = {}', resumeFromRunId: LAUNCHED.runId })
    expect(await under($, 'wis80ie1y')).toEqual(['▶ at work1m'])
  }
})

// A subagent in the background can be starting a run as the main turn ends.
test("a turn's end keeps an agent at work whose run has no task yet", async ($, on) => {
  mock.clock(on, { now: NOW })
  crews(on)
  await $.agent.spawn(crewSpawn('review:code', 1))
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] })
  await call($, 'Workflow', { script: 'export const meta = {}' })
  expect(await under($, 'wis80ie1y')).toEqual(['▶ review:code<1m'])
})

test('the card gives a workflow six agents at most: the failed, then the running, then the ended', () => {
  const one = (description: string, outcome?: RunAgent['outcome']): RunAgent => ({
    id: description,
    runId: 'r',
    description,
    startTime: NOW - 300_000,
    ...(outcome === undefined ? {} : { endedAt: NOW - 60_000, outcome }),
  })
  const crew = [one('a', 'done'), one('b', 'stopped'), one('c'), one('d', 'failed'), one('e', 'done'), one('f'), one('g', 'done'), one('h', 'done')]
  const { lines, more } = crewLines(crew, false, NOW)
  expect(lines.map(([name, tail]) => `${text(name)} ${tail[0]}`)).toEqual([
    '✗ d failed 4m',
    '▶ c 5m',
    '▶ f 5m',
    '✗ b stopped 4m',
    '✓ a 4m',
    '✓ e 4m',
  ])
  expect(more).toBe(2)
  expect(lines.map(([, tail]) => tail[1]?.color)).toEqual(['error', undefined, undefined, undefined, undefined, undefined])
  expect(lines.map(([name]) => [name[0]?.[1]?.color, name[1]?.[1]?.dimColor])).toEqual([
    ['error', undefined],
    ['claude', undefined],
    ['claude', undefined],
    [undefined, true],
    ['success', true],
    ['success', true],
  ])
  expect(lines.map(([name]) => name[0]?.[1])).toEqual([
    { color: 'error', mono: true },
    { color: 'claude', mono: true },
    { color: 'claude', mono: true },
    { dimColor: true, mono: true },
    { color: 'success', mono: true },
    { color: 'success', mono: true },
  ])
  const dim = { dimColor: true, tabular: true }
  expect(lines.map(([, tail]) => tail[1])).toEqual([{ color: 'error', tabular: true }, dim, dim, dim, dim, dim])
})

test('the card folds the seventh agent of a workflow, and draws no count for six', async ($, on) => {
  mock.clock(on, { now: NOW })
  crews(on)
  await call($, 'Workflow', { script: 'export const meta = {}' })
  for (let i = 1; i <= 6; i += 1) await $.agent.spawn(crewSpawn(`audit:${i}`, i))
  const six = ['▶ audit:1<1m', '▶ audit:2<1m', '▶ audit:3<1m', '▶ audit:4<1m', '▶ audit:5<1m', '▶ audit:6<1m']
  expect(await under($, 'wis80ie1y')).toEqual(six)
  await $.agent.spawn(crewSpawn('audit:7', 7))
  expect(await under($, 'wis80ie1y')).toEqual([...six, '+1 more'])
})

test("a press on the card's count shows every agent of that workflow alone, and another folds them again", async ($, on) => {
  mock.clock(on, { now: NOW })
  on('agent.spawn', (_, e) => ({ agentId: `${e.workflow?.runId}:${e.description}`, model: 'm' }))
  on('ui.render', ($, e) => $.ui.resolve(e).Box({}))
  const answers = [LAUNCHED, { ...LAUNCHED, taskId: 'w2', runId: 'wf_other' }]
  on('tool.call', () => ({ result: answers.shift() }) as never)
  for (const runId of [LAUNCHED.runId, 'wf_other']) {
    for (let i = 1; i <= 8; i += 1) await $.agent.spawn(crewSpawn(`audit:${i}`, i, runId))
    await call($, 'Workflow', { script: 'export const meta = {}' })
  }
  const ends = async (id: string) => {
    const found = await under($, id)
    return [found.length, ...found.slice(-2)]
  }
  const folded = [7, '▶ audit:6<1m', '+2 more']
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // A press on an agent could open nothing, so the count is the one Button in the card.
  expect((await ui.findAll({ type: 'Button' })).map(b => b.text)).toEqual(['+2 more', '+2 more'])
  expect((await ui.findAll({ type: 'Button' })).map(b => [b.props.plain, b.props.dimColor])).toEqual([[true, true], [true, true]])
  expect([await ends('wis80ie1y'), await ends('w2')]).toEqual([folded, folded])
  await $.ui.press({ plugin: 'activity-band', key: `fold:${LAUNCHED.runId}` })
  expect([await ends('wis80ie1y'), await ends('w2')]).toEqual([[9, '▶ audit:8<1m', 'show less'], folded])
  await $.ui.press({ plugin: 'activity-band', key: `fold:${LAUNCHED.runId}` })
  expect([await ends('wis80ie1y'), await ends('w2')]).toEqual([folded, folded])
  // With both unfolded, a press on one leaves the other as it is.
  const shown = [9, '▶ audit:8<1m', 'show less']
  await $.ui.press({ plugin: 'activity-band', key: `fold:${LAUNCHED.runId}` })
  await $.ui.press({ plugin: 'activity-band', key: 'fold:wf_other' })
  expect([await ends('wis80ie1y'), await ends('w2')]).toEqual([shown, shown])
  await $.ui.press({ plugin: 'activity-band', key: `fold:${LAUNCHED.runId}` })
  expect([await ends('wis80ie1y'), await ends('w2')]).toEqual([folded, shown])
  await ui.unmount()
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
  // In a task's Box its own line comes first, the description and its minutes, and the command is the line under it.
  expect(inside(await ui.find({ type: 'Box', key: WATCH_ID })).map(node => [tag(node), said(node)])).toEqual([
    ['Box', 'watch the run on main<1m'],
    ['Text', 'gh run watch 7 --exit-status'],
  ])
  await ui.unmount()
})
