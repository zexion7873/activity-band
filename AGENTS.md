# Working on activity-band

A Claude Code mod: a plugin of function hooks, one module
(`plugin/hooks/register.tsx`) plus the three plain modules it imports: the
plan reducer (`plugin/hooks/plan.ts`), the task reducers
(`plugin/hooks/tasks.ts`) and the row builders (`plugin/hooks/rows.ts`). No package manager, no dependencies. `README.md`
covers what it does for a user; this file covers the traps.

## `plugin/` is what ships

The repo root is the marketplace; `plugin/` is the plugin
(`source: "./plugin"`). Docs and CI live outside it so they stay out of an
install and out of the plugin directory's review.

## What the band must keep doing

Each is pinned by a test in `plugin/tests/band.test.ts`, except where a line
says otherwise.

- **Render what is beneath.** The `AbovePrompt` hook awaits `next(e)` and
  returns it above its own rows; dropping it erases whatever another mod drew
  on this row. The test pins that the answer is kept and drawn first. No test
  for what dropping it erases: in the harness another hook's drawing is a
  part of its own and stays either way.
- **Draw nothing with no plan, no agent at work and no background task.** An
  empty `plan 0/0` reads as a broken mod. A task whose five minutes as
  `failed` have run out is no task.
- **Record only a call that went through.** A plan call that was refused, or
  that errored, changes nothing, an update and a wrap-up alike. A background
  command or a workflow that was refused, or that errored, is no task.
- **Never fail what it watches.** The `tool.call`, `agent.spawn`, `turn.start`,
  `turn.complete`, `session.append` and `classic.Stop` hooks return the result
  of `next(e)` whatever happens to their own recording, and the timer's read fails nothing either: each write
  ends in `.catch`. No test: in the harness a failing `agent.list` fails
  neither a spawn nor the end of a turn, with or without the catch.
- **Ignore a subagent's plan calls.** A call with an `agentId` is not the plan
  the user sees.
- **Empty the plan row at wrap-up.** The app checks the whole list off there,
  and sends no plan update saying so.
- **Filter the agent list by status.** The engine keeps a finished agent
  listed, and a subagent's own `turn.complete` already finds it `completed`.
- **Say when an agent failed or was stopped, for five minutes.** One the mod
  saw at work and then finds `failed` or `killed` stays on the row under its
  outcome (`failed` in the error color, `stopped` dim), its minutes standing
  still at how long it ran. One already ended when the mod first lists it is
  left out: the engine goes on listing it, and after a reload it is not news.
- **Keep the timer.** An agent can stop with no event this mod hears, and the
  elapsed minutes are computed while drawing, so `session.start` arms
  `$.clock.every(30_000, …)`.
- **Write a run of an hour or more in hours.** `3h20m`, `3h` on the hour,
  `<1m` under a minute: an agent's time, a task's and a step's alike.
- **Keep each terminal row to one line.** Each row is one `Text` with
  `wrap="truncate-end"`; sibling Texts wrap into columns once the line
  overflows.
- **Stand the desktop rows an `xs` gap apart.** The app opens a card one `xs`
  gap above its keyed Box and opens a second card over the first. Rows with
  less between them put that strip on the row above, whose card then covers
  the one the pointer was on its way to. The gap is on a Box around the rows
  alone, so what another mod drew beneath is not moved. The terminal has no
  card and no gap. The tests pin the gap, not the hovering: that was run with
  a real pointer on a page carrying the app's own card script (19.39161.7),
  where rows without it lost the card and rows with it kept it. Rows with it
  have kept the card in the desktop app too: the tasks row under the agents
  row in 0.6.1 as installed, and under the plan row only as a preview.
- **Keep the buttons in the card.** A `Button` cannot sit inside the one
  `Text` a terminal row is, so the agents that open on a press are the card's
  head lines, on the desktop; the row marks the agent on screen by weight and
  stays text. The terminal has no card, so no way to open an agent from the
  band there.
- **Move the view only from a press, and say why when it does not move.**
  `$.ui.view` answers `{ deny }` with the reason (the call was not the
  person's own input, no agent holds the id, the view moved meanwhile) and
  does not throw; the reason goes to a toast.
- **Step aside for a survey.** `e.props.hasSurvey` returns `below` untouched.
- **Draw a plan as paused when no turn is running.** A turn that stops before
  its wrap-up leaves steps undone; with `e.props.isWorking` false the row is
  dim and `‖` stands where `▶` would claim work nobody is doing. The mark is
  drawn with no step in progress too, so a stopped plan between two steps does
  not differ from a live one by brightness alone.
- **Keep a plan paused until the running turn writes it.** A main-loop
  `turn.start` marks the stored plan stale and an `update_plan` that goes
  through clears the mark; without it an interrupted turn's step is drawn as
  the work of whatever turn comes next. A subagent's `turn.start` marks
  nothing.
- **Time a step from the plan call that made it in progress.** A step keeps
  that time while it stays in progress, through a whole list sent again (the
  step is matched by its text). The row shows it from a minute on and not on
  a paused row, where nothing is running.
- **Fill one mark for each finished step, no more.** Every step in progress is
  a hollow mark in the accent color, so the filled marks are the count of
  finished steps and the row agrees with its card. A filled mark is in the
  success color while a turn runs, on the row and in the card.
- **Write the count only in the marks' place.** Beside the marks, `2/5 ▶ write
  the fix` reads as "step 2 of 5", so a row with marks has no count, and one
  without them says `12/30 done`.
- **Let the marks give way before the step in progress.** A plan whose marks
  would take more than a quarter of the row is drawn with its count alone: the
  two say the same thing, and the step's text is what the row is for. Only
  where the count is the narrower of the two: `1/5 done` takes more of the row
  than five marks, so a plan of eight steps or fewer keeps its marks at any
  width.
- **Draw the filled and the hollow mark in the mono face, at the title
  size.** The app's own font has neither `▰` nor `▱`; under a proportional
  face macOS borrows them from two fonts and the hollow one draws half again
  as large, under a monospaced one both come from one font. So each carries
  `mono`. That font draws them 0.29 em tall, small beside the text, so each
  also carries `size: 'title'`, the largest step. `heading` is no middle
  value: the desktop app's stylesheet puts it one pixel above the default
  (15px to 14px) and `title` at 22px, with a taller line. Both props hold on
  the row and in the card, and the terminal ignores both. The tests pin the
  props; the glyphs were measured with CoreText on macOS, on no other system,
  and the pixel sizes were read from the app's bundle, not traced through its
  renderer.
- **Count width in cells, not characters.** A CJK character takes two; a cut
  by `length` overflows `e.props.bodyColumns`.
- **Hand back no row wider than its width.** Each builder ends in `fit`, so
  the count holds at any width, not only where the layout had room to give way.
- **Hide an agent only when its description has no room.** An agent stays on
  the row while its description gets the smaller of its own width and
  `MIN_TEXT`, and cells a short description leaves go to a longer one.
- **Give up an agent's type before its description.** On a row too narrow for
  both, the type is cut, then left out; it tells the reader less than the
  description does, and a plugin's type can be any length.
- **Leave an agent's description the one thing at full strength.** Its type,
  its status and minutes, and the separator between two agents are dim, on
  the row and in the card. On the row `general-purpose` says the least and
  comes first; in the card it is the last word of the facts line.
- **Keep an agent's minutes out of its button.** The desktop app's stylesheet
  caps a hover card at 360px, cuts a `Button`'s label to one line at the
  card's edge and lets no `Button` shrink: straight in a row Box it takes the
  whole row and pushes what stands beside it off the card. So the head button
  holds the description alone and stands in a Box that can give way
  (`minWidth={0}`), and the status and minutes stand beside it in a Box that
  cannot. None of the three rules is a documented interface; all were read
  from the app's bundle. The tests pin the two Boxes and their props, not the
  layout they are for.
- **Make every line of an agent in the card a plain `Button`.** The desktop
  sets a plain `Button`'s label 10px in from its edge, which no sum of
  padding steps equals (measured on a screenshot; the stylesheet accounts
  for 6px of it), so a `Text` under one cannot start where its label does,
  and a second `Button` does. A press on any line opens the agent.
- **Call a running agent quiet only by what was measured.** `quiet 4m` takes
  the place of its minutes once its last request is two minutes old and every
  recent token reading equals the count; the card shows both. A long tool
  call is quiet and healthy, so the word is dim and claims no fault. Whether
  the count moves while one answer streams is unmeasured.
- **Say an agent's status in a word.** One that is not running shows the word
  before its minutes, dim like the minutes, on the row and in the card; a
  running one shows its minutes alone. `waiting` gets no color and no
  place at the front: it is held on the agent's own background work, another
  agent or a plan's approval, and nothing on `AgentInfo` tells one from
  another (2.1.330), so a color would call for the person in cases that need
  nobody.
- **Label an agent's cost an estimate, and keep its facts in the card.** The
  engine asks a mod that shows `cost.usd` to say it is an estimate. Its
  context use, model, cost and type are one dim line under the agent in the
  card, each of the first three left out when the engine has none; the row
  carries none of those three.
- **Keep an agent's facts to one card line, its type last.** About fifty
  characters fit, so context use is written `ctx` and a model loses a leading
  `claude-`. The line is a `Button`'s label, which the app cuts at the card's
  edge, and the type is the one fact the row also gives.
- **Say what an agent is doing under its facts in the card.** The first line
  of its `label`, dim; none when the label is its description, which the head
  line already says.
- **Indent a spawned agent under its parent in the card.** One whose parent
  is not listed stands at the top; the row keeps the list's order, but for
  one that failed.
- **Stand a failed agent or task first on its row.** A row short of room
  folds its last entries into `+N`, and a failure is the one news on a row.
  The others keep their order; a stopped agent is not moved.
- **Give the three labels one width, dim, in the mono face.** Seven cells
  each. The app's own font is proportional, so labels padded in it would not
  end in one column; in the mono face each character is one width, and the
  terminal, which ignores `mono`, is aligned by its cells already.
- **Change a shape tag with its type: the agents tag with `ActivityAgent`,
  the plan tag with `PlanStep`, the tasks tag with `ActivityTask`, the crew
  tag with `RunAgent`.** State outlives a reload, and a list stored under the
  old type would be drawn with fields missing. No test.
- **List a background command from the call that sent it there.** Only a
  command sent to the background answers its `Bash` call with a task id; that
  id, the command and its description are the task. A subagent's is listed
  too: it can outlive the subagent, and the list at a turn's end names it with
  nothing to say whose it was, so leaving it out at its start would only make
  it appear later.
- **List a workflow from the call that started it.** A `Workflow` call that
  started a run in this session answers with the run's task id, and its
  summary (its name when it has none, or a blank one) is the task. Left to the
  turn's end, it would appear late, with no minutes, and not at all when it
  ended inside the turn. One sent to the cloud is not listed from its call.
- **List a workflow's agents under it in the card, and on no row.** Put
  together from each one's `agent.spawn`, whose `e.workflow.runId` is the run
  the `Workflow` call answered with, and its own `turn.complete`, whose
  `reason` is how it ended. The row stays one line for one workflow. A spawn
  that names a workflow does not read the agent list, which never holds it.
- **Show six of them until a press.** The failed first, then the running, the
  stopped and the done, each in the order it started. `+N more` is a `Button`
  that unfolds that run alone, and `show less` folds it. The card opens upward
  and the desktop app scrolls one that does not fit the window, so an unfolded
  list needs no cap (read from the app's bundle).
- **Key no Box for one of these agents.** The desktop app numbers the keyed
  Boxes to find an open card again after a redraw, and an agent starting would
  shift the count under the pointer. The test pins that none is keyed, not the
  app's count.
- **Let go of a run's agents once the run is off the row, but for one at
  work.** Done as a main turn ends; until then an ended agent stays in the
  card. A run's first agents start before its call answers, and a subagent in
  the background can be starting one as the main turn ends, so an agent at work
  whose run is not on the row is not yet a leftover.
- **Let a resumed run take its last try's place.** It keeps its run id under a
  new task id, and a failed task is still on the row: two tasks with one run
  would each list all its agents, and their two buttons would share a key. So
  the call that goes through drops the older task, and the run's agents that
  started before the call. By time, not by id: an agent that was stopped is run
  again under the id it had. A resume that was refused, as one is while the run
  is still at work, changes nothing.
- **Write one of these agents as a mark, a name and minutes, in `Text`.** The
  mark says how it ended, so only `failed` and `stopped` are said in a word,
  and one that is done or stopped is dim, its name too. No line is a `Button`:
  a press could open nothing. The rules above on an agent's description, its
  status word and its buttons are for the agents the engine lists.
- **List a task by its description, on one line.** One with none is listed by
  its command, and a command over several lines is joined into one.
- **Drop a task the moment its notice says it completed.** The notice is
  queued when the task ends, inside a running tool call too.
- **Keep a task that failed for five minutes, and no other that ended.** It
  stays under `failed` in the error color, its minutes standing still at how
  long it ran. The engine queues one notice more than once, and only the
  first is when the task ended. One that finished or was stopped leaves at
  once, whoever stopped it.
- **Read a notice only when the engine wrote it and it reads as one.** A
  person's queued prompt that quotes a notice, a notice for a task not on the
  row, and text that does not start as a notice all change nothing.
- **Drop a task that TaskStop stopped.** A stop sends no notice. A call that
  names anything else changes nothing.
- **Set the tasks right as each main turn ends.** `classic.Stop` carries the
  background work still in flight: a task not in it leaves, one the mod never
  saw start joins with no start time, and so no minutes. A failed task is in
  no such list and keeps its five minutes through it: the notice arrives
  before the turn's end, and the end must not undo it. A turn's end that
  carries no list changes nothing.
- **Leave a subagent off the tasks row.** The same list names each background
  subagent, as `subagent`; it is on the agents row.
- **Name a task's kind only when it is not a shell.** `monitor: tail the log`
  beside a bare description for a command, the kind dim like an agent's type.
  The description is at full strength, as an agent's is.
- **Say of a task itself in the card only what the row says.** Its minutes
  stand beside its description, after `failed` when it failed; a running task
  gets no word. Its command is under it in the mono face.

Both hover cards are pinned by tests and have been watched in the desktop app,
with the colors, the paused row, a plan held paused through a later turn, the
cut at a narrow width, a plan drawn without its marks and an agent drawn
without its type. So have a row with marks and no count, the minutes after
the step in progress, the dim type, a dim `waiting`, a stopped agent kept on
the row, the card's facts line and its indent for a spawned agent, and the
card's buttons: how a `plain` `Button` draws there, the card staying open
while the pointer moves onto one, a press that opens an agent, the bold mark
on the agent on screen and `← main conversation`, every line of an agent as a
button in one column, a long description giving way to the minutes beside it,
and `▰` and `▱` in the mono
face at the title size, one size as each other.
Other states have been watched there only as a preview: a scratch mod that
draws this mod's own rows and cards from sample data, which shows the drawing
and nothing of the events that lead to it. They are `12/30 done`, a short plan
keeping its marks where a longer one gives them up, a run written in hours, a
failed agent on the row and standing first, `quiet`, a monitor and a workflow
on the tasks row, the toast on a refusal, and the facts line cut at its type.
In a real terminal (2.1.337) only the tasks row has been watched, with a
workflow on it: listed with `<1m` while the turn that started it ran, `1m`
after that turn had ended, gone once the run completed, and nothing on the
agents row throughout.
The tasks row and its card have been watched in the desktop app as well: a
command listed by its description with its minutes, one that failed kept in
the error color, one that finished and one stopped with `TaskStop` leaving, a
background subagent on the agents row alone, a command with no description
listed by its command, the card with each command under its task in the mono
face and each task's minutes at the card's right edge, the row
staying once the turn had ended, `+N` at a narrow width, a task leaving the
moment it was stopped from the app's own panel, the three labels at one width
in the mono face, and a failed task standing first on its row, at a narrow
width too.
A headless session of 2.1.331 carrying the checkout wrote the expected list at
each step: a command starting, one completing inside a foreground call, one
failing and keeping its mark through the turn's end, one stopped, a background
subagent left out, and a subagent's own command listed from its start to its
notice.
A headless session of 2.1.353 carrying the checkout listed a workflow of two
agents from its call with its start time, kept it through the turn's end and
dropped it at its notice. Two more followed a workflow's agents, one through a
stop and a resume, one through a failure and a resume: each agent kept with its
outcome, the last try's task and agents gone once the resume was answered, and
nothing left after the run.
A workflow of nine agents, one of them failing, has been watched in the
desktop app: on the tasks row with its minutes after the turn that started it
had ended, its agents in the card, and a press on `+N more` that unfolded all
nine. A card too tall for the window and a stopped or resumed run's card have
not been.

## The plan source is not a documented interface

The plan row hooks two tools the desktop app registers:
`mcp__ccd_turn__update_plan` and `mcp__ccd_turn__wrap_up`. A mod's `tool.call`
hook hears them with the tool's arguments spread on `e` (measured on 2.1.330).
`update_plan` takes `items` (the whole list, replacing the last), or
`advance: true` (finish the step in progress, start the next pending one), or
`done` and `start` (step numbers, counted from 1). `applyPlan` in `plan.ts` is
that reading, and a list that does not fit it leaves the plan as it was.

No terminal session has these tools, so the plan row cannot be exercised from
one: the tests call the hook with the arguments directly, and a look at the
real row needs the desktop app.

## Where the tasks come from, and the one source with no documented interface

Nothing gives a mod a list of background work it can read at will:
`$.agent.list()` names agents alone, and none of a workflow's. The tasks row
is put together from what was measured in headless sessions of 2.1.331, the
workflow in others of 2.1.353:

- A `Bash` call that sent its command to the background answers with
  `backgroundTaskId`, a subagent's call included.
- When a background task completes or fails the engine appends a record
  through the `queue` door of `session.append`, with origin `engine`: a
  `<task-notification>` block naming `<task-id>` and `<status>`. It is raised
  the moment the task ends, and more than once for one task. `noticeTask` in
  `tasks.ts` reads the two fields; the block is text written for the model
  and has no stated contract, so one that reads otherwise changes nothing.
  A shell's notice comes this way while the subagent that owns it still runs,
  and the same door carries a subagent's own notice, under the agent's id.
- A `Workflow` call that started a run in this session answers with `status:
  'async_launched'`, `taskId`, `workflowName` (the script's `meta.name`) and
  `summary` (its `meta.description`). The turn's end and the notice name the
  run by that same id; the notice reads as a shell's does. By the types, a run
  sent to the cloud answers `remote_launched`. `agent.spawn` fires for each of
  the run's agents (`e.workflow` names the run), yet `$.agent.list()` lists
  none of them, while they run or after.
- Each of a workflow's agents that was measured raised `turn.start` and
  `turn.complete` under the id its spawn answered with. The end's `reason` was
  `answer` for one that answered in text or through a schema, `error` for one
  whose model does not exist, and `aborted` for each still running when
  `TaskStop` stopped the run. `classic.SubagentStop` came only for those that
  answered. A run completes with a failed agent in it: the script gets `null`.
- A run resumed with `resumeFromRunId`, after a stop or a failure, answers with
  the same run id and a new task id. An agent that was stopped is spawned again
  under the id it had, one that failed under a new one; one whose answer it
  takes from the last try raises no event.
- A workflow whose script throws at once has its failure notice queued before
  its call answers. The notice is queued again after it, which is what marks
  the task failed.
- A task stopped with `TaskStop` gets no notice; the call's `task_id` is all.
- `classic.Stop` carries `background_tasks` as a main turn ends, typed and
  documented: every task in flight with its `type` (`shell`, `subagent`,
  `workflow`, and by the types `monitor`), description and, for a shell,
  command, for a workflow its `name`. A shell that outlived the subagent that
  started it is in it.

`prompt.submit` with origin `task-notification` carries the same notice, but
only when it is delivered, which for a task that ended as a turn was closing
is after that turn's `classic.Stop`: read from there, a failure would arrive
after the list had already dropped the task.

Not measured: a monitor from start to end; a workflow sent to the cloud
(whether the turn's end lists it is not known); a command moved to the
background with ctrl+b; and two kinds of a workflow's agent. By the types, a
stalled agent's retry raises no spawn of its own, so its card line can say
`stopped` while the retry works, and a remote agent has no loop here, so its
line would say it is at work until its run leaves the row. In the desktop app
the row these events draw was watched; the events
themselves were logged only headless. So a task stopped from the app's own
panel was seen to leave the row at once, and which of the events above carried
that stop is not known.

## `plan.ts`, `tasks.ts` and `rows.ts` stay plain

None may import a `claude-code` value; a type import is erased and is fine.
The reducers are tested as plain functions. The plan reducer's input is
model-written JSON it has to check for itself, and `noticeTask`'s is text it
has to check for itself. Each takes the time as an argument, read from
`$.clock.now()` in the hook, and never reads a clock itself. Every generator under `tools/` imports `rows.ts`
under plain node, and that import is what makes the images the mod's own
drawing rather than a copy of it.

## Changes reach a session by two different paths

- **The checkout:** `claude --plugin-dir plugin` for one session, or the
  `plugin` directory's path in `CLAUDE_CODE_PLUGIN_DIRS` for every session,
  loads it as `activity-band@inline`. A mod loaded this way hot-reloads when
  the turn that changed a module ends, not while it runs.
- **The installed copy:** `activity-band@activity-band` from the marketplace
  is keyed by the `plugin.json` version. Edits reach it only after a version
  lands on `main` and the user runs `claude plugin marketplace update
  activity-band` and `claude plugin update activity-band@activity-band`.

## Commands

```bash
claude plugin validate .                 # the marketplace manifest only; it does not descend into plugin/
claude plugin validate --strict plugin   # the plugin and every engine call it makes; warnings fail
claude plugin test plugin                # plugin/**/*.test.ts in the engine's harness
(cd plugin && tsc -p .)                  # only after the mod has loaded once from this checkout
node tools/make-hero.mts                 # README hero; NO ARG OVERWRITES docs/band.svg
node tools/make-social-card.mts | rsvg-convert -o docs/social-card.png       # social preview
node tools/make-icon.mts | rsvg-convert -o plugin/.claude-plugin/icon.png    # marketplace icon
```

`tools/` sits outside `plugin/` on purpose: it runs under node, not the
engine, and stays out of an install.

`plugin/.claude-plugin/types/` is written by the engine when the mod loads and
is gitignored; `plugin/tsconfig.json` extends it, so `tsc` has nothing to
extend on a fresh clone.

Two traps in the checks:

- A Claude Code older than the CI pin can fail `--strict` on a type the mod
  uses: 2.1.325's `AgentInfo` has no `startTime`, while 2.1.330's types and
  runtime both do.
- In a session with many MCP connectors, the engine lays their tools into the
  types and the typed `$.tool.call` union becomes too deep for `tsc` (TS2589)
  where a test calls an app tool. The test's `call()` helper casts for that
  reason; do not unwrap it.

## The hero

`docs/band.svg` is generated, and byte-reproducible: `tools/draw.mts` lays out
the spans `planRow()` and `agentsRow()` return as SVG, with no font or
rasteriser involved. CI regenerates it and `cmp`s the committed file, so a
change to a row's text, marks or styles without rerunning
`node tools/make-hero.mts` reds the build. The README's `width=` must match the
SVG's own `width`; nothing checks that.

Two things in the drawing are not the mod's: the colors, which are literals in
`tools/draw.mts` standing in for theme keys only a live surface resolves (a key
with no literal throws), and the three marks, drawn as shapes because a
reader's font may have no glyph for them.

## The social card and the icon

`docs/social-card.png` is the repo's social preview, drawn by
`tools/make-social-card.mts` from the same rows plus `plugin.json`'s
description, then rasterised by `rsvg-convert`. Two triggers stale it: a row
moving and the description changing. The script throws if the description
stops reading `<tagline>: <accent>`. GitHub takes the social preview only
through Settings → General → Social preview, so a regenerated PNG is not live
until someone uploads it there.

`plugin/.claude-plugin/icon.png` is the marketplace listing icon, drawn by
`tools/make-icon.mts` from the plan row's marks. It is the one image inside
`plugin/`, because the validator looks for it there. The marketplace takes the
icon only from the first save or submission in the developer portal, so
regenerating it after that changes the file and not the listing.

## CI and releases

`.github/workflows/check.yml` installs Claude Code at a pinned version from
npm, then validates the marketplace and the plugin (strict), runs the tests
and compares the committed hero with a fresh one, on every PR and push to
`main`. The pin is the version the README's
install section and `llms-install.md` name; bump all three together.

The version line in `plugin/.claude-plugin/plugin.json` landing on `main` is
the publish; a tag or a GitHub release publishes nothing. After a release
merges, tag its merge commit with an annotated `vX.Y.Z` (`git tag -a vX.Y.Z
<merge> -m "activity-band X.Y.Z"`), push the tag, then
`gh release create vX.Y.Z --verify-tag --title vX.Y.Z --notes-file <notes>`:
the notes say what changed for someone who has the mod installed, plus a
compare link to the previous tag. Every release since 0.1.0 has both.
