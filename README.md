<div align="center">

# 🧭 activity-band

[![CI: check](https://github.com/zexion7873/activity-band/actions/workflows/check.yml/badge.svg)](https://github.com/zexion7873/activity-band/actions/workflows/check.yml)

<img src="docs/band.svg" width="672" title="Drawn by the mod's own row builders from sample steps and agents, not a screenshot." alt="The band's two rows, drawn by the mod's own row builders from sample steps and agents rather than a screenshot. The plan row: five slanted marks, two filled green for finished steps, one hollow in the accent color for the step in progress and two hollow grey for pending ones, then a play mark and 'write the fix' in bold with a dimmed '4m', then an arrow and the next step, 'run the tests', dimmed. The agents row: 'agents 2', then a dimmed 'general-purpose:' before 'review the diff' with a dimmed 'waiting 5m', then a dimmed 'Explore:' before 'map the hooks' with a dimmed '3m'.">

**Shows the plan step in progress and the subagents still running, above the
Claude Code prompt, so you need not open a panel to see where a turn is.**

[![License: MIT](https://img.shields.io/github/license/zexion7873/activity-band?style=flat)](LICENSE)
[![Surface: desktop](https://img.shields.io/badge/surface-desktop-lightgrey?style=flat)](#-limits)
[![Network: none](https://img.shields.io/badge/network-none-brightgreen?style=flat)](#-what-it-reads-and-writes)

No model calls. No network requests. No files written. No rewriting what the
model reads.

</div>

---

## 🚀 Install

### 🤖 Hand it to your agent

Paste this and walk away:

```text
Fetch and follow https://raw.githubusercontent.com/zexion7873/activity-band/main/llms-install.md
```

It installs from the CLI and checks the install. Recipe in
[llms-install.md](llms-install.md).

### 🧑 Or type it yourself

From inside a Claude Code terminal session:

```text
/plugin install activity-band --marketplace zexion7873/activity-band
```

From a shell:

```bash
claude plugin install activity-band --marketplace zexion7873/activity-band
```

In the desktop app, where `/plugin` does not run: click + next to the prompt
box, then Plugins, Add marketplace with `zexion7873/activity-band`, then Add
plugin.

> [!IMPORTANT]
> **Requirements:** a Claude Code build with function-hook plugins (mods). CI
> validates and tests against Claude Code 2.1.330; older builds are unmeasured.

---

## 📊 What it shows

The desktop app keeps a turn's task list under Claude's latest message and its
subagents and background tasks in a side panel. Scroll up, or close the panel,
and all of it is out of sight. activity-band puts the facts you look for on
rows above the prompt:

```text
plan   ▰▰▱▱▱ ▶ write the fix 4m → run the tests
agents 2 general-purpose: review the diff waiting 5m · Explore: map the hooks 3m
tasks  2 watch the run on main 2m · monitor: tail the server log
```

|   | Row | What is on it | When it leaves |
|:-:|-----|---------------|----------------|
| 📋 | **`plan`** | One mark for each step, the step in progress, and the next step when the row has room for it. Desktop app only. | The turn wraps up, or no step is left. |
| 🤖 | **`agents`** | How many subagents are still at work, then each as `type: description` with the minutes since it started. | No agent is left on it. |
| ⏳ | **`tasks`** | How much other background work is still in flight, then each task by its description. | Nothing is left on it. |

With no plan, no agent at work and no background task the mod draws nothing.
The three labels are one width, so every row starts in the same column. What a
row has no room for is folded into `+N` at its end.

### 📋 The plan row

| On the row | Meaning |
|------------|---------|
| `▰` `▱` | A finished step, and one not finished yet. |
| `▶ write the fix 4m` | The step in progress, and how long it has been so, from a minute on. |
| `→ run the tests` | The next step. |
| `‖`, the row dimmed | A turn stopped before its wrap-up. The row stays that way through later turns until one of them updates the plan. |
| `12/30 done` | A count in place of the marks, when they would not fit in a quarter of the row. A plan of eight steps or fewer keeps its marks, which are no wider than its count. |

### 🤖 The agents row

The description is the one part at full strength; the type and the minutes are
dim beside it. On a row too narrow for both, the type is cut and then left out
before the description is.

| After the description | Meaning |
|-----------------------|---------|
| `3m`, `3h20m` | Running, and for how long. |
| `quiet 4m` | Running, with no request sent for two minutes or more: how long since the last one. |
| `waiting 5m` | Not running: its status, then the minutes since it started. |
| `failed 3m` | Failed after 3 minutes. In the error color, first on the row so a narrow one cannot fold it into `+N`, and kept for five minutes. |
| `stopped 3m` | Stopped after 3 minutes. Kept for five minutes. |

One that failed or was stopped is counted while it stays.

### ⏳ The tasks row

| Task | On the row |
|------|------------|
| A command Claude sent to the background | From the moment it went, by its description (its command when it has none), with the minutes since. |
| A workflow Claude started | From the moment it started, by its description (its name when it has none), with its kind before it and the minutes since: `workflow: review the diff 4m`. |
| Any other kind, such as a monitor | From the end of the turn that started it, with its kind before it and no minutes: `monitor: tail the server log`. |
| One that finished or was stopped | Leaves at once. |
| One that failed | Stays for five minutes as `failed 3m`, in the error color and first on the row, the minutes being how long it ran. |

### 🔎 Cards on hover

In the desktop app, hover a row for a card with its detail:

- **`plan`**: every step with its mark, `▰` done, `▶` in progress, `▱` pending.
- **`agents`**: every working agent by its description, with its minutes beside
  it (after its status when it is not running), each one indented under the
  agent that spawned it. Under that, when known, how much of its context window
  it has used, its model and what it has cost so far, then its type
  (`ctx 43% · haiku-5-5 · est. $0.12 · Explore`), and the first line of its
  latest progress summary. The cost is Claude Code's own estimate at list
  prices, not a bill.
- **`tasks`**: every task with its minutes beside it and its command under it.
  Under a workflow, its agents: `▶` at work, `✓` done, `✗` failed (in the error
  color) or stopped, each with its minutes. Six show, a failed one first, then
  the running ones; press `+4 more` for the rest and `show less` to fold them
  again.

**Open an agent from its card.** Press any line of an agent and the app shows
its transcript, as picking it in the tasks list does, so your next prompt goes
to that agent. While an agent's transcript is on screen its description is
bold, on the row too, and the card starts with `← main conversation` to go
back. If the app declines to switch, its reason appears as a toast.

### 🎯 Use cases

- **Follow a long turn while you read back.** Scroll up through the transcript
  and the step in progress stays above the prompt, with how long it has taken.
- **Catch a failure you were not watching.** An agent or a background command
  that fails stays on its row in the error color for five minutes.
- **See what is still running before you move on.** A background command
  outlives the turn that started it, and so does its place on the `tasks` row.

---

## 🔧 What it reads and writes

```mermaid
flowchart LR
    Plan["📋 plan<br/>update_plan, wrap_up<br/>turn.start"]
    Agents["🤖 agents<br/>agent.spawn, turn.complete<br/>every 30 s"]
    Tasks["⏳ tasks<br/>Bash, Workflow, TaskStop<br/>session.append, classic.Stop<br/>agent.spawn, turn.complete"]
    State[("session state<br/>in memory")]
    Render["ui.render · AbovePrompt"]
    Desk["🖥️ desktop<br/>rows and hover cards"]
    Term["⌨️ terminal<br/>rows, no plan"]

    Plan --> State
    Agents --> State
    Tasks --> State
    State --> Render
    Render --> Desk
    Render --> Term
```

Every hook but the one that draws hands its event on, and its result back,
unchanged. What each one does with what it sees:

| Hook | Reads | Changes |
| --- | --- | --- |
| `session.start` | nothing | starts a 30 second timer that re-reads the agent list |
| `turn.start` | only whether the turn is the main conversation's or a subagent's | marks the kept plan as left by an earlier turn, which draws it paused; the turn starts as it would |
| `tool.call` (the desktop app's `update_plan`) | the call's arguments, after it ran: each step's text and status, or which steps to finish and which to start; and the clock, to note when a step became in progress | the plan kept in the session's state, and clears that mark; the call and its result pass through untouched |
| `tool.call` (the desktop app's `wrap_up`) | only whether the call succeeded | marks every step done, which empties the plan row |
| `tool.call` (`Bash`) | the call's result, after it ran: whether the command went to the background and, when it did, its task id, the command and its description; and the clock | adds the task to the list kept in the session's state; the call's result is untouched |
| `tool.call` (`Workflow`) | the call's result, after it ran: whether a run started in this session and, when it did, its task id, its run id, its description and its name; and the clock | adds the workflow to the task list, in place of the last try's task and agents when it resumes a run; the call's result is untouched |
| `tool.call` (`TaskStop`) | the id of the task the call stopped, after it ran | drops that task from the list |
| `session.append` (records on the message queue) | only a record the engine wrote, and of it only a background task's notice: the task's id and whether it completed or failed; and the clock | drops that task from the list, or marks it failed; the record is stored as it would be |
| `classic.Stop` | the engine's list of background work still in flight as a main turn ends: each one's id, kind, description and command; and the clock | sets the task list right by it; the turn ends as it would |
| `agent.spawn`, `turn.complete` (a workflow's agent) | the agent's id, its label in the script and the run it belongs to; as it ends, only whether it answered, was stopped or failed; and the clock | the list of workflow agents kept in the session's state, which a main turn's end clears of those that have ended and whose run is off the tasks row |
| `agent.spawn`, `turn.complete`, the timer | the session's agent list: each agent's id, type, description, latest progress summary, status, start time, parent agent, model, context window, cost estimate, token count with its recent readings, and the time of its last request | the list of working agents kept in the session's state |
| `ui.render` (`AbovePrompt`) | that state, the clock, the band's width, which surface it is drawn on, whether a turn is running, whether a survey holds the band and which transcript is on screen | draws the rows, with whatever another mod drew on this mod's row kept above them |
| a press on an agent, or on `← main conversation`, in the agents card | nothing | asks the app to put that agent's transcript, or the main conversation, in the main view; shows the app's reason as a toast when it declines |
| a press on `+4 more` or `show less` in the tasks card | nothing | which workflows show every agent, kept in the session's state |

Everything it keeps lives in the session's state, in memory. Nothing is written
to disk or to the per-plugin store, and nothing outlives the session.

---

## 🚧 Limits

### The plan row

- **The plan row is the desktop app's.** It follows the task-list tool the
  desktop app gives Claude. A terminal session has no such tool, so it shows
  the other rows alone. That tool's name and arguments are the app's own, not a
  documented interface: if the app changes them the plan row goes quiet, and
  nothing else breaks.
- **The plan row lasts one turn.** The app checks the whole list off when a
  turn wraps up, and the row leaves with it. After `/clear` or `/resume` it
  stays empty until the next plan update.

### The agents row

- **A workflow's agents are not on this row.** The engine does not list them.
  They are in the tasks card, under their workflow, on the desktop only.
- **`quiet` is a measurement, not a verdict.** It means the agent's loop has
  sent no request for that long while its token count stood still. A long
  build or test run reads `quiet` and is healthy, and one that hung reads the
  same. Whether the token count moves while one long answer streams has not
  been measured; if it does not, such an answer reads `quiet` too.
- **`waiting` is the engine's word.** It marks an agent held on background
  work of its own, on a plan's approval, or on another agent. It does not
  always mean the agent is waiting for you.

### The tasks row

- **A task's end is read from a notice written for Claude.** When a
  background task completes or fails the engine queues a notice for the
  model, and the mod reads the task's id and outcome from its text. That text
  is no documented interface: if its wording changes, a finished task stays on
  the row until the turn in progress ends, and a failed one leaves without
  its five minutes. Nothing else breaks.
- **Only a command and a workflow are on the tasks row from their start.**
  The mod learns of a monitor from the list the engine gives as a turn ends,
  so one that starts and ends inside a single turn is never shown, and one
  that is shown has no minutes. A workflow sent to the cloud is not listed
  from its call.
- **A workflow's agents are the ones that have started.** Nothing tells the mod
  how many a run will start, or its phases. An agent whose answer a resumed run
  takes from the last try does not start again, so it is not listed. The engine
  does not announce the retry of an agent that stalled, so one can read
  `stopped` while its retry works. A press does not open one: the app opens
  only the agents the engine lists.
- **A monitor has not been run.** The tasks row was measured and watched with
  commands and subagents, and with workflows that completed, failed and were
  stopped measured. A monitor reaches the row only through the list a turn's
  end carries, by the engine's types.

### Every row

- **Minutes move on the timer.** A count such as `3m` is redrawn every 30
  seconds, on a spawn, and when a turn ends.
- **A question box hides the band.** While one of the desktop app's question
  boxes waits for an answer, no band is on screen, this one included. The band
  also steps aside whenever the engine says a survey holds its place.
- **Width is counted in terminal cells.** A CJK character counts as two. In the
  desktop app, whose font is proportional, the count is an estimate.
- **Watched mostly in the desktop app.** In a real terminal only the tasks row
  has been watched, with a workflow on it; the agents row there is covered by
  the tests. A workflow has not been watched on the desktop's row, nor its
  agents in the card.

---

## 🩺 Troubleshooting

| Symptom | Check |
|---|---|
| No rows at all | With no plan, no agent at work and no background task there is nothing to draw. Otherwise `claude plugin list` should show `activity-band@activity-band` as enabled. A session picks up plugins only when it starts, so open a new one after installing or updating. |
| No `plan` row | A terminal session has none, see [Limits](#-limits). In the desktop app it appears once a turn starts a task list. |
| The rows are gone for a moment | The band is off screen while a question box waits for an answer, and steps aside for a survey. |
| An agent reads `quiet` for a long time | A long build or test run reads the same as a hang. On the desktop, press the agent in its card and look. |
| A new version changed nothing | An installed copy does not follow `main` by itself: see [Update](#-update-and-uninstall). |
| A row looks wrong | [Open a bug](https://github.com/zexion7873/activity-band/issues/new?template=bug.yml) with what it drew and where you ran it. |

---

## 🧹 Update and uninstall

Update, for sessions started afterwards:

```bash
claude plugin marketplace update activity-band
claude plugin update activity-band@activity-band
```

Uninstall:

```bash
claude plugin uninstall activity-band@activity-band
```

The mod writes nothing to disk of its own, so there is nothing else to clean up.

---

## 🧪 Develop

```bash
claude plugin validate --strict plugin
claude plugin test plugin
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the dev loop and the traps worth
knowing first; [AGENTS.md](AGENTS.md) has the rest.

---

## 📄 License and disclaimer

[MIT](LICENSE). Unofficial community project. Not affiliated with, endorsed by,
or sponsored by Anthropic.
