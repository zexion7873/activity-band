<div align="center">

# 🧭 activity-band

[![CI: check](https://github.com/zexion7873/activity-band/actions/workflows/check.yml/badge.svg)](https://github.com/zexion7873/activity-band/actions/workflows/check.yml)

<img src="docs/band.svg" width="672" title="Drawn by the mod's own row builders from sample steps and agents, not a screenshot." alt="The band's two rows, drawn by the mod's own row builders from sample steps and agents rather than a screenshot. The plan row: five slanted marks, two filled green for finished steps, one hollow in the accent color for the step in progress and two hollow grey for pending ones, then a play mark and 'write the fix' in bold with a dimmed '4m', then an arrow and the next step, 'run the tests', dimmed. The agents row: 'agents 2', then a dimmed 'general-purpose:' before 'review the diff' with a dimmed 'waiting 5m', then a dimmed 'Explore:' before 'map the hooks' with a dimmed '3m'.">

**Shows the plan step in progress and the subagents still running, above the
Claude Code prompt, so you need not open a panel to see where a turn is.**

[![License: MIT](https://img.shields.io/github/license/zexion7873/activity-band?style=flat)](LICENSE)
[![Surface: desktop](https://img.shields.io/badge/surface-desktop-lightgrey?style=flat)](#limits)
[![Network: none](https://img.shields.io/badge/network-none-brightgreen?style=flat)](#what-it-reads-and-writes)

No model calls. No network requests. No files written. No rewriting what the
model reads.

</div>

---

The desktop app keeps a turn's task list under Claude's latest message and its
subagents and background tasks in a side panel. Scroll up, or close the panel,
and all of it is out of sight. activity-band puts the facts you look for on
rows above the prompt:

```
plan   ▰▰▱▱▱ ▶ write the fix 4m → run the tests
agents 2 general-purpose: review the diff waiting 5m · Explore: map the hooks 3m
tasks  2 watch the run on main 2m · monitor: tail the server log
```

- **The plan row:** one mark for each step (`▰` done, `▱` not yet), the step
  in progress with how long it has been so (from a minute on), and the next
  step when the row has room for it. A plan too
  long for its marks to fit in a quarter of the row shows a count in their
  place, as `12/30 done`; a plan of eight steps or fewer keeps its marks,
  which are no wider than its count. It is drawn while a plan has a step
  left, and leaves when the turn wraps up. A turn that stops before its
  wrap-up leaves the row dimmed, with `‖` in place of `▶`, and it stays that
  way through later turns until one of them updates the plan.
- **The agents row:** how many subagents are still at work, then as many of
  them as the row has room for, as `type: description` with the minutes since
  each started (`3h20m` from an hour on), then `+N` for the rest. The
  description is the one part at full strength; the type and the minutes are
  dim beside it. On a row too narrow for both, the type is cut and then left
  out before the description is. One that is not running shows its status
  before the minutes. A running one that has sent no request for two minutes
  shows `quiet 4m` in place of its minutes: how long since the last one. One that failed or was stopped stays for five minutes
  as `failed 3m` (in the error color) or `stopped 3m`, the minutes being how
  long it ran, and is counted while it stays. One that failed stands first on
  the row, so a narrow row cannot fold it into `+N`. The row leaves when no
  agent is left on it.
- **The tasks row:** how much background work other than subagents is still
  in flight, then as much of it as the row has room for, then `+N` for the
  rest. A command Claude sent to the background is there from the moment it
  went, by its description (its command when it has none) with the minutes
  since. Any other kind, a monitor or a workflow, is there from the end of the
  turn that started it, with its kind before it and no minutes, as `monitor:
  tail the server log`. One that finished or was stopped leaves at once. One
  that failed stays for five minutes as `failed 3m`, in the error color, the
  minutes being how long it ran, and stands first on the row while it stays.
  The row leaves when nothing is left on it.
- **A card on hover** (desktop app): every step with its mark (`▰` done, `▶` in
  progress, `▱` pending) over the plan row; every working agent over the
  agents row, by its description with its minutes beside it (after its
  status when it is not running), each one indented under the agent that
  spawned it; every task over the tasks row, with its minutes beside it and
  its command under it.
  Under an agent: when known, how much of its context window it has used, its
  model and what it has cost so far, then its type (`ctx 43% · haiku-5-5 ·
  est. $0.12 · Explore`), and under that the first line of its latest
  progress summary. The cost is Claude Code's own estimate at list prices,
  not a bill.
- **Open an agent from the card** (desktop app): press any line of an agent
  in the agents card and the app shows its transcript, as picking it in the
  tasks list does, so your next prompt goes to that agent. While an agent's
  transcript is on screen its description is bold, on the row too, and the
  card starts with `← main conversation` to go back. If the app declines to
  switch, its reason appears as a toast.

The three labels are one width, so every row starts in the same column.

With no plan, no agent at work and no background task the mod draws nothing.

## Install

Needs a Claude Code build with function-hook plugins; tested against 2.1.330.

### Hand it to your agent

Paste this and walk away:

```text
Fetch and follow https://raw.githubusercontent.com/zexion7873/activity-band/main/llms-install.md
```

It installs from the CLI and checks the install. The recipe is in
[llms-install.md](llms-install.md).

### Or type it yourself

At the prompt of a terminal session:

```
/plugin install activity-band --marketplace zexion7873/activity-band
```

From a shell:

```bash
claude plugin install activity-band --marketplace zexion7873/activity-band
```

In the desktop app, where `/plugin` does not run: click + next to the prompt
box, then Plugins, Add marketplace with `zexion7873/activity-band`, then Add
plugin.

## What it reads and writes

| Hook | Reads | Changes |
| --- | --- | --- |
| `session.start` | nothing | starts a 30 second timer that re-reads the agent list |
| `turn.start` | only whether the turn is the main conversation's or a subagent's | marks the kept plan as left by an earlier turn, which draws it paused; the turn starts as it would |
| `tool.call` (the desktop app's `update_plan`) | the call's arguments, after it ran: each step's text and status, or which steps to finish and which to start; and the clock, to note when a step became in progress | the plan kept in the session's state, and clears that mark; the call and its result pass through untouched |
| `tool.call` (the desktop app's `wrap_up`) | only whether the call succeeded | marks every step done, which empties the plan row |
| `tool.call` (`Bash`) | the call's result, after it ran: whether the command went to the background and, when it did, its task id, the command and its description; and the clock | adds the task to the list kept in the session's state; the call's result is untouched |
| `tool.call` (`TaskStop`) | the id of the task the call stopped, after it ran | drops that task from the list |
| `session.append` (records on the message queue) | only a record the engine wrote, and of it only a background task's notice: the task's id and whether it completed or failed; and the clock | drops that task from the list, or marks it failed; the record is stored as it would be |
| `classic.Stop` | the engine's list of background work still in flight as a main turn ends: each one's id, kind, description and command; and the clock | sets the task list right by it; the turn ends as it would |
| `agent.spawn`, `turn.complete`, the timer | the session's agent list: each agent's id, type, description, latest progress summary, status, start time, parent agent, model, context window, cost estimate, token count with its recent readings, and the time of its last request | the list of working agents kept in the session's state |
| `ui.render` (`AbovePrompt`) | that state, the clock, the band's width, which surface it is drawn on, whether a turn is running, whether a survey holds the band and which transcript is on screen | draws the rows, with whatever another mod drew on this mod's row kept above them |
| a press on an agent, or on `← main conversation`, in the agents card | nothing | asks the app to put that agent's transcript, or the main conversation, in the main view; shows the app's reason as a toast when it declines |

All four values live in the session's state, in memory. Nothing is written
to disk or to the per-plugin store, and nothing outlives the session.

## Limits

- **The plan row is the desktop app's.** It follows the task-list tool the
  desktop app gives Claude. A terminal session has no such tool, so it shows
  the other rows alone. That tool's name and arguments are the app's own, not a
  documented interface: if the app changes them the plan row goes quiet, and
  nothing else breaks.
- **The plan row lasts one turn.** The app checks the whole list off when a
  turn wraps up, and the row leaves with it. After `/clear` or `/resume` it
  stays empty until the next plan update.
- **A workflow's agents are not shown.** The engine does not list them.
- **A task's end is read from a notice written for Claude.** When a
  background task completes or fails the engine queues a notice for the
  model, and the mod reads the task's id and outcome from its text. That text
  is no documented interface: if its wording changes, a finished task stays on
  the row until the turn in progress ends, and a failed one leaves without
  its five minutes. Nothing else breaks.
- **Only a command is on the tasks row from its start.** The mod learns of a
  monitor or a workflow from the list the engine gives as a turn ends, so one
  that starts and ends inside a single turn is never shown, and one that is
  shown has no minutes.
- **A monitor and a workflow have not been run.** The tasks row was measured
  and watched with commands and subagents. The two other kinds reach it only
  through the list a turn's end carries, by the engine's types.
- **Minutes move on the timer.** A count such as `3m` is redrawn every 30
  seconds, on a spawn, and when a turn ends.
- **A question box hides the band.** While one of the desktop app's question
  boxes waits for an answer, no band is on screen, this one included. The band
  also steps aside whenever the engine says a survey holds its place.
- **`quiet` is a measurement, not a verdict.** It means the agent's loop has
  sent no request for that long while its token count stood still. A long
  build or test run reads `quiet` and is healthy, and one that hung reads the
  same. Whether the token count moves while one long answer streams has not
  been measured; if it does not, such an answer reads `quiet` too.
- **`waiting` is the engine's word.** It marks an agent held on background
  work of its own, on a plan's approval, or on another agent. It does not
  always mean the agent is waiting for you.
- **Width is counted in terminal cells.** A CJK character counts as two. In the
  desktop app, whose font is proportional, the count is an estimate.
- **Watched in the desktop app only.** In the terminal the rows are covered by
  the tests and have not been watched in a real session.

## License

MIT
