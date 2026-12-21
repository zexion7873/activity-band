# Security Policy

## Reporting a vulnerability

**Do not open a public issue.** This repository is what people install the mod
from, so a flaw described in public is one every install has until it updates.

Use [GitHub's private vulnerability reporting](https://github.com/zexion7873/activity-band/security/advisories/new).

This is a one-person project. You will get a first response within a few days,
not within hours. A fix ships as a new version on `main`; an install picks it
up with `claude plugin update`.

## Supported versions

Only the latest version on `main`. There are no maintenance branches.

## What this plugin does

Worth knowing before you decide whether something is in scope.

- It reads the arguments of two tool calls the desktop app makes for Claude:
  the task list (each step's text and status, or which steps to finish and
  which to start) and the turn's wrap-up, of which it uses only whether the
  call succeeded.
- It reads the session's agent list: each agent's id, type, description,
  latest progress summary, status, start time, parent agent, model, context
  window, cost estimate, token count with its recent readings, and the time
  of its last request.
- It hears each turn start, of which it uses only whether the turn is the main
  conversation's or a subagent's. It does not read the prompt.
- It reads the result of each Bash call: whether the command went to the
  background and, when it did, the task's id, the command and its description.
  It reads the result of each Workflow call: whether a run started in this
  session and, when it did, its task id, its run id, its description and its
  name. It does not read the script. It reads the id of a task that a TaskStop call stopped.
- It hears each agent of a workflow start and end, and reads its id, its label
  in the script, its run's id and whether it answered, was stopped or failed.
  It does not read the agent's prompt or its answer.
- It hears each record put on the session's message queue and reads only one
  the engine wrote, of which it uses a background task's notice: the task's id
  and whether it completed or failed. It keeps none of the text.
- As each main turn ends it reads the engine's list of background work still
  in flight: each one's id, kind, description and command.
- It keeps the task list, the agent list, the background tasks, the agents of
  their workflows, which workflows show every agent and whether the task list
  was left by an earlier turn in the session's state, in memory, and draws the
  lists as text above the prompt.
- On a press of an agent in its hover card, and only then, it asks the app to
  put that agent's transcript, or the main conversation, in the main view, as
  the app's own tasks list does. It reads which transcript is on screen, to
  mark that agent. It moves the view at no other time.
- It writes no file and nothing to the per-plugin store.
- It makes no network request and no model call, and runs no process.
- The calls, turn starts, queue records and turn ends it watches pass through
  with their arguments and results untouched.

### In scope

- The mod changing, delaying or blocking a tool call, an agent spawn, a turn
  start, a queue record or a turn's end it watches.
- Anything it read leaving the machine or being written to disk.
- A step text, agent description, progress summary, command or task
  description that makes the band draw something other than that text.

### Out of scope

- Misleading text in a step, a description or a progress summary. The mod
  shows what the model wrote, as written.
- The plan row going quiet because the desktop app changed its task-list tool.
  That is a compatibility bug: open a normal issue.
- A finished background task staying on the tasks row because the engine
  changed the wording of its notice. That too is a compatibility bug.
- Anything that needs an attacker who already controls the machine, the Claude
  Code session, or this repository.
