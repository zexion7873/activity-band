import type { TextProps } from 'claude-code'

import type { ActivityAgent, ActivityTask, PlanStep, RunAgent } from '../types'

// The cells a description or a next step needs before it is worth a place on the row.
const MIN_TEXT = 12
// A type cut shorter than this names nothing, so it is left out instead.
const MIN_TYPE = 4
export const SEP = ' · '
const MARK = { completed: '▰', in_progress: '▶', pending: '▱' } as const
// Under a proportional face ▰ and ▱ are borrowed from two fonts and differ in size; under the mono face, from one.
// That one draws them small beside the text, so they take the title size; the terminal has one size.
const marked = (style: TextProps): TextProps => ({ ...style, mono: true, size: 'title' })
const PAUSE = '‖'
const DIM: TextProps = { dimColor: true }
// The labels share a width in the mono face, so every row starts in one column under a proportional face too.
const LABEL = 7
const named = (name: string): Span => [name.padEnd(LABEL), { dimColor: true, mono: true }]
// A failure is the one news on a row, so it stands where no `+N` can hold it.
const failedFirst = <T>(list: readonly T[], hasFailed: (item: T) => boolean): T[] => [
  ...list.filter(hasFailed),
  ...list.filter(item => !hasFailed(item)),
]

export type Span = [text: string, style?: TextProps]

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}]/u
const width = (ch: string) => (WIDE.test(ch) ? 2 : 1)
export const cells = (s: string) => [...s].reduce((n, ch) => n + width(ch), 0)

// Cuts to `max` cells with the ellipsis counted: a CJK character takes two, so cutting by length overflows the row.
export const clip = (s: string, max: number) => {
  if (cells(s) <= max) return s
  let out = ''
  let n = 0
  for (const ch of s) {
    if (n + width(ch) > max - 1) break
    out += ch
    n += width(ch)
  }
  return `${out.trimEnd()}…`
}

// The layouts below give way in order of worth; this holds a row to `cols` where even the least of it is too wide.
const fit = (row: Span[], cols: number): Span[] => {
  const out: Span[] = []
  let left = cols
  for (const span of row) {
    if (left < 1) break
    const cut = clip(span[0], left)
    if (cut !== span[0]) {
      out.push([cut, span[1]])
      break
    }
    out.push(span)
    left -= cells(cut)
  }
  return out
}

export const elapsed = (now: number, startTime: number) => {
  const minutes = Math.floor((now - startTime) / 60_000)
  if (minutes < 1) return '<1m'
  if (minutes < 60) return `${minutes}m`
  return `${Math.floor(minutes / 60)}h${minutes % 60 === 0 ? '' : `${minutes % 60}m`}`
}

// `killed` is the engine's word for an agent that was stopped.
const word = (a: ActivityAgent) => (a.status === 'killed' ? 'stopped' : a.status)

// One that ended shows how long it ran, which stands still while it stays on the row.
const time = (a: ActivityAgent, now: number) => elapsed(a.endedAt ?? now, a.startTime)

// The word says what was measured, no request for this long; a long tool call is quiet and healthy.
const QUIET_AFTER = 2 * 60_000
const quiet = (a: ActivityAgent, now: number) =>
  a.quietSince !== undefined && now - a.quietSince >= QUIET_AFTER ? `quiet ${elapsed(now, a.quietSince)}` : undefined

const tail = (a: ActivityAgent, now: number) =>
  a.status === 'running' ? (quiet(a, now) ?? time(a, now)) : `${word(a)} ${time(a, now)}`

// A stop is most often the person's own; only a failure is news in a color.
const statusStyle = (a: ActivityAgent): TextProps => (a.status === 'failed' ? { color: 'error' } : DIM)

// The agent whose transcript is on screen is told from the rest by weight: a glyph for it would be one more font to borrow.
export const described = (description: string, isViewed: boolean): Span => (isViewed ? [description, { weight: 'semibold' }] : [description])

// Beside an agent's description in the card: its status when it is not running, how long it has run, and how long it has been quiet.
export const agentTail = (a: ActivityAgent, now: number): Span => {
  const still = quiet(a, now)
  const said = a.status === 'running' ? '' : `${word(a)} `
  return [`${said}${time(a, now)}${still === undefined ? '' : `${SEP}${still}`}`, { ...statusStyle(a), tabular: true }]
}

export const planRow = (steps: readonly PlanStep[], isWorking: boolean, cols: number, now: number): Span[] => {
  const tone = (color: string): TextProps => (isWorking ? { color } : DIM)
  const current = steps.find(s => s.status === 'in_progress')
  const done = steps.filter(s => s.status === 'completed').length
  const tally = `${done}/${steps.length} done`
  // Marks past a quarter of the row take the room of the step in progress, and the count already says what they say.
  // A count no narrower than the marks would give the step nothing, so a short plan keeps them.
  const marks =
    steps.length * 4 > cols && tally.length < steps.length
      ? []
      : steps.map((s): Span =>
          s.status === 'completed'
            ? [MARK.completed, marked(tone('success'))]
            : [MARK.pending, marked(s.status === 'in_progress' ? tone('claude') : DIM)],
        )
  // Beside the marks a count reads as the number of the step after it, so it is written only in their place.
  const count = marks.length > 0 ? '' : tally
  const row: Span[] = [named('plan'), ...marks]
  if (count !== '') row.push([count, { dimColor: true, tabular: true }])
  if (current === undefined) {
    // Between two steps a stopped plan differs from a live one by brightness alone without it.
    if (!isWorking && done < steps.length) row.push([` ${PAUSE}`, DIM])
    return fit(row, cols)
  }

  // A paused step is not running, and under a minute the time says nothing a new step does not.
  const since = isWorking ? current.startedAt : undefined
  const ran = since !== undefined && now - since >= 60_000 ? ` ${elapsed(now, since)}` : ''
  const room = cols - LABEL - marks.length - count.length - 3 - ran.length
  const label = clip(current.content, room)
  row.push([` ${isWorking ? MARK.in_progress : PAUSE} `, tone('claude')], [label, isWorking ? { weight: 'semibold' } : DIM])
  if (ran !== '') row.push([ran, DIM])

  const next = steps.slice(steps.indexOf(current) + 1).find(s => s.status === 'pending')
  const nextRoom = room - cells(label) - 3
  if (isWorking && next !== undefined && nextRoom >= MIN_TEXT) row.push([` → ${clip(next.content, nextRoom)}`, DIM])
  return fit(row, cols)
}

export const stepLine = (s: PlanStep, isWorking: boolean): Span[] => {
  if (s.status === 'in_progress') {
    return isWorking
      ? [[MARK.in_progress, { color: 'claude' }], [` ${s.content}`, { weight: 'semibold' }]]
      : [[`${PAUSE} ${s.content}`, DIM]]
  }
  const tone: TextProps = isWorking && s.status === 'completed' ? { color: 'success' } : DIM
  return [[MARK[s.status], marked(tone)], [` ${s.content}`, DIM]]
}

// The engine calls its cost an estimate and asks a mod that shows it to say so.
// The desktop card cuts this line at about fifty characters: `ctx`, a model without its `claude-`, and the type last, where the cut falls.
export const agentFacts = (a: ActivityAgent) =>
  [
    a.contextPercent === undefined ? '' : `ctx ${a.contextPercent}%`,
    (a.model ?? '').replace(/^claude-/, ''),
    a.costUsd === undefined ? '' : `est. $${a.costUsd.toFixed(2)}`,
    a.type,
  ]
    .filter(fact => fact !== '')
    .join(SEP)

// Each agent under the one that spawned it; one whose parent is not listed stands at the top.
export const nested = (list: readonly ActivityAgent[]): [agent: ActivityAgent, depth: number][] => {
  const listed = new Set(list.map(a => a.id))
  const under = (parent: string | undefined, depth: number): [ActivityAgent, number][] =>
    list
      .filter(a => (a.parentId !== undefined && listed.has(a.parentId) ? a.parentId : undefined) === parent)
      .flatMap((a): [ActivityAgent, number][] => [[a, depth], ...under(a.id, depth + 1)])
  return under(undefined, 0)
}

// `type` is empty for one that names no type; `tail` carries its leading space, or is empty.
type Entry = { type: string; description: string; tail: string; tailStyle: TextProps; isViewed: boolean }

const listRow = (name: string, list: readonly Entry[], cols: number): Span[] => {
  const count = `${list.length} `
  const typed = (a: Entry) => (a.type === '' ? '' : `${a.type}: `)
  const need = (a: Entry) => Math.min(cells(a.description), MIN_TEXT)
  const more = (shown: number) => (shown < list.length ? ` +${list.length - shown}` : '')
  // What is left once each entry shown has its type, its tail and the least its description needs.
  const spare = (shown: number) =>
    list
      .slice(0, shown)
      .reduce(
        (left, a) => left - cells(typed(a)) - need(a) - cells(a.tail),
        cols - LABEL - count.length - more(shown).length - SEP.length * (shown - 1),
      )

  let shown = list.length
  while (shown > 1 && spare(shown) < 0) shown -= 1
  let extra = spare(shown)

  const row: Span[] = [named(name), [count, { dimColor: true, tabular: true }]]
  list.slice(0, shown).forEach((a, i) => {
    // Short of room, which only the last entry left can be, the type is cut and then dropped before the description.
    const typeRoom = cells(a.type) + extra
    const type = typeRoom >= cells(a.type) ? a.type : typeRoom >= MIN_TYPE ? clip(a.type, typeRoom) : ''
    const prefix = type === '' ? '' : `${type}: `
    const room = extra + cells(typed(a)) + need(a) - cells(prefix)
    const description = clip(a.description, room)
    extra = room - cells(description)
    // The description says which entry this is; its type and what parts two entries are dim beside it.
    const lead = `${i > 0 ? SEP : ''}${prefix}`
    if (lead !== '') row.push([lead, DIM])
    row.push(described(description, a.isViewed))
    if (a.tail !== '') row.push([a.tail, a.tailStyle])
  })
  if (shown < list.length) row.push([more(shown), DIM])
  return fit(row, cols)
}

export const agentsRow = (list: readonly ActivityAgent[], now: number, cols: number, viewed?: string): Span[] =>
  listRow(
    'agents',
    failedFirst(list, a => a.status === 'failed').map(a => ({
      type: a.type,
      description: a.description,
      tail: ` ${tail(a, now)}`,
      tailStyle: statusStyle(a),
      isViewed: a.id === viewed,
    })),
    cols,
  )

// A shell is what the row mostly lists, so only another kind of work is named.
const taskType = (t: ActivityTask) => (t.type === 'shell' ? '' : t.type)

// One that failed shows how long it ran; one found already running has no start to count from.
const taskTime = (t: ActivityTask, now: number) => (t.startTime === undefined ? '' : ` ${elapsed(t.failedAt ?? now, t.startTime)}`)

const taskStyle = (t: ActivityTask): TextProps => (t.failedAt === undefined ? DIM : { color: 'error' })

// What follows a task's description: that it failed, and its minutes when its start is known.
const taskEnd = (t: ActivityTask, now: number) => `${t.failedAt === undefined ? '' : ' failed'}${taskTime(t, now)}`

export const taskName = (t: ActivityTask): Span[] =>
  taskType(t) === '' ? [[t.description]] : [[`${taskType(t)}: `, DIM], [t.description]]

// Beside a task's description in the card; none for a running task whose start is not known.
export const taskTail = (t: ActivityTask, now: number): Span | undefined => {
  const end = taskEnd(t, now).trimStart()
  return end === '' ? undefined : [end, { ...taskStyle(t), tabular: true }]
}

// The card grows with every line, and a run can start hundreds of agents.
const CREW_SHOWN = 6
const CREW_ORDER = ['failed', 'running', 'stopped', 'done'] as const
const CREW_MARK: Record<(typeof CREW_ORDER)[number], Span> = {
  failed: ['✗', { color: 'error', mono: true }],
  running: [MARK.in_progress, { color: 'claude', mono: true }],
  stopped: ['✗', { dimColor: true, mono: true }],
  done: ['✓', { color: 'success', mono: true }],
}

// A workflow's agents in the card: the name and the minutes of each line, and how many have none while it is folded.
export const crewLines = (crew: readonly RunAgent[], isUnfolded: boolean, now: number): { lines: [name: Span[], tail: Span][]; more: number } => {
  const state = (a: RunAgent) => a.outcome ?? 'running'
  const sorted = CREW_ORDER.flatMap(s => crew.filter(a => state(a) === s))
  const lines = (isUnfolded ? sorted : sorted.slice(0, CREW_SHOWN)).map((a): [Span[], Span] => {
    const s = state(a)
    const said = s === 'failed' || s === 'stopped' ? `${s} ` : ''
    return [
      [CREW_MARK[s], [` ${a.description}`, s === 'done' || s === 'stopped' ? DIM : {}]],
      [`${said}${elapsed(a.endedAt ?? now, a.startTime)}`, { ...(s === 'failed' ? { color: 'error' } : DIM), tabular: true }],
    ]
  })
  return { lines, more: Math.max(0, sorted.length - CREW_SHOWN) }
}

export const tasksRow = (list: readonly ActivityTask[], now: number, cols: number): Span[] =>
  listRow(
    'tasks',
    failedFirst(list, t => t.failedAt !== undefined).map(t => ({
      type: taskType(t),
      description: t.description,
      tail: taskEnd(t, now),
      tailStyle: taskStyle(t),
      isViewed: false,
    })),
    cols,
  )
