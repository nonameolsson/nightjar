# Architecture

The module map: which file to open, and the rules that cross files. Nearly every module opens with a comment that says what it does. Read that comment for the detail, and this page for how the modules fit. Small helpers are not listed.

Words are in [GLOSSARY.md](../GLOSSARY.md), and decisions in [docs/adr/](adr/).

**Keep it a map.** A new module gets one or two sentences here: what it owns, and a rule another file could break. How it works goes in its own comments, and why in an ADR.

## Rules that cross modules

- **The build loop knows no vendor.** `src/build.ts` calls only the `Tracker` (`src/tracker.ts`) and `CodeHost` (`src/code-host.ts`) interfaces, and speaks of Signals (`src/signals.ts`), never label names. ADR 0001, ADR 0002.
- **One door to each outside system.** Only `src/github/` calls `gh`, only `src/azure-devops/` calls Azure DevOps, and only `src/alertmanager.ts` calls Alertmanager. Lint rules hold the first and the last.
- **An optional Adapter method turns a feature on.** A Tracker or Code host without it still builds. Each one has a contract suite in `src/contract/`.
- **Every Session goes through `src/coding-agent.ts`.** It owns each kind's prompt, answer schema, tools, settings and model. Its settings come from `src/settings.ts`, which no Workflow or `factory.json` key can loosen. ADR 0005.
- **The repo's own commands run outside the sandbox.** `setup`, the check, a Proof run, the Verifier's specs and `serve` are run by Nightjar, not by a Session.
- **Only Nightjar commits, and only the Code host pushes.** `src/worktree.ts` makes the commits. A push that finds a person's commits stops, and never overwrites them. ADR 0010.
- **What a stranger can write is data.** Untrusted comments never reach a Session (`src/github/trust.ts`, `src/azure-devops/trust.ts`), and a Source's payload is escaped (`src/template.ts`).
- **Facts are recorded once and worked out on reading.** The Logbook, the ledger and the branch's trailers hold what happened. `src/builds.ts` and `src/standing.ts` are the one fold and the one rule that read them. ADR 0030.
- **Markup is typed apart from text.** Text reaches the page only through `escape` in `src/html.ts`. ADR 0032.

## A build, in order

`src/queue.ts` picks a Feature, and `buildFeature` in `src/build.ts` takes it from the Go to a draft pull request:

1. **Claim** (`src/claim.ts`). A Feature that cannot be built, fails the Ticket contract, or whose every open Ticket waits on another Feature is handed back before anything runs. ADR 0007.
2. **Worktree and `setup`** (`src/worktree.ts`). A branch behind its base takes the base in first. ADR 0034, ADR 0017. A merged branch that cannot take it in is handed back. ADR 0062.
3. **Preflight** (`src/preflight.ts`), when it is on and no Ticket is built.
4. **Each Ticket, in Build order** (`src/plan.ts`): its body held to `src/ticket-contract.ts`, a Session, Quick rounds, the check (`src/branch-check.ts`, `src/check.ts`, `src/gate.ts`) and its fix rounds (`src/fix-rounds.ts`), the Proof run (`src/proof.ts`), then one commit. Takes (`src/takes.ts`) repeat this and keep one. ADR 0027.
5. **The Workflow's Steps** (`src/workflow.ts`), after each Ticket or after them all, with `serve` up (`src/serve.ts`).
6. **Feedback round** (`src/feedback-round.ts`), when the open pull request has unanswered trusted feedback.
7. **Evidence** (`src/evidence.ts`, `src/capture.ts`), on a complete Feature. ADR 0025.
8. **Verifier** (`src/verifier.ts`, `src/verifier-session.ts`), then the **Review**, then Review rounds (`src/review-round.ts`) while an issue is the agent's to fix. The test files a round changed get a Proof run (`src/proof.ts`) before the next Review reads the branch, and that Review is scoped to the round (`scopesAfter` in `src/build.ts`). Nightjar decides the verdict: approve exactly when no issue holds it back. ADR 0058, ADR 0020, ADR 1376.
9. **Push and draft.** `pullBody` writes the body, and `src/tripwires.ts` may hold the Feature for a person. `src/guarded-lines.ts` owns the guarded patterns and tells which one an added line holds as code. It imports nothing, so a spec can load it in a worker. ADR 0049, ADR 0050.
10. **Let go.** `letGo` is the only code that takes the working Signal off a Feature, and it runs last. A write the Tracker refuses is owed (`src/owed.ts`). ADR 0024.

A stop leaves by one of three ways: a hand-back with a Cause (`src/cause.ts`), a Pause (`src/limit.ts`, ADR 0019), or a Retry after a passing fault (`src/passing-retry.ts`, ADR 0038).

## The run

- `src/cli.ts` starts `src/main.ts`, the command. `runNightjar(argv, host)` takes the machine from a `Host`, which specs inject. `src/args.ts` reads the arguments and holds the usage texts.
- `src/queue.ts` is `--once`, `--watch` and `nightjar <id>`. It fills the run's Slots, one piece of work in each, and a Feature in one Slot at most. ADR 0008.
- The revisit pass (ADR 0004) is the part of `src/queue.ts` that goes back to Nightjar's own drafts under `--watch`: Conflict fixes first (ADR 0011), then Pull-check fixes, then Publish (`src/publish.ts`, ADR 0006). In each repo one Conflict fix runs at a time, on the draft whose turn it is (`conflictTurns`, ADR 0079), which `nightjar doctor` lists by the same rule. Each of the three leaves a draft alone once a person engages. A pass that gives up writes a hidden mark in the body, which keeps it off that draft.
- `fixPullChecks` and `fixConflicts` in `src/build.ts` do that work, on one `revisitRound`. They are entries beside the build loop, not inside it.
- `src/go-move.ts` moves the Go a trusted person gave a Ticket to its Feature. ADR 0064. `src/not-building.ts` lists what carries the Go and will not be built, for `nightjar doctor` and Today alike.
- `src/merges.ts` ends a Feature's wait when its pull request merges. ADR 0048.
- `src/test-merges.ts` says which pull requests conflict with the base and which two clash, by git's test merges alone. It changes no ref, index or file of the repo, so it is safe under a build running there.
- `src/merge-order.ts` works out the Merge order from those test merges and the Code host's word, and whose turn it is for a Conflict fix. It reads no file and runs no git. `src/queue.ts` gives it the pull requests in line. ADR 0079.
- `src/handed-draft.ts` reads from a Feature's Logbook whether a Conflict fix may run on its draft while it is handed back, and what that hand-back asks. The fix leaves the hand-back as it was. Its `draftPlace` is the one rule for which drafts count, for the pass in `src/queue.ts` and for the page in `src/ui.ts`. ADR 1601.
- `src/run-lock.ts` keeps one building run per person on the machine. Commands that build nothing never take it. ADR 0022.
- `src/repos.ts` holds each repo a run builds in, with that repo's own `factory.json`. `src/repo-line.ts` reads which repo a Feature names, and `src/repo-record.ts` lists the repos for the Fleet. ADR 0022, ADR 0026.
- `src/ports.ts` reserves a block of ports for each piece of work, so two Slots never share one.
- `src/stop-request.ts` passes a Stop or a wake from the page to the run as a file, as a run opens no port. ADR 0021.
- `src/stale.ts` tells an idle `--watch` that a newer Nightjar is there.

## Sessions and money

- `src/session-runner.ts` runs one piece of work's Session, with another Try after a passing fault. Everything that starts a Session in a build goes through it.
- `src/session.ts` is one headless `claude -p`. A resumed Session reports its whole cost, so this module works out the run's own. It finds a Session in the folder of any login of the Login pool, and resumes one another login started by its transcript's path. `src/session-cap.ts` says what each kind may cost.
- `src/prompt.ts` holds the prompts and answer schemas. `src/answer-limits.ts` puts a schema's length limits into words, as Claude Code ends a Session whose answer stays too long.
- `src/spend.ts` holds a reservation for each running Session's cap, so two Slots never spend the same dollars. `src/ledger.ts` writes the ledger, and `src/ledger-repair.ts` mends one from an old version.
- `src/limit.ts` reads usage limits and words a Pause. `src/login-pause.ts` shares it between runs on one Claude account and holds the rule for whose Pause holds a run, `src/pause-account.ts` words whose limit it is and how to go on with another account, for this machine only, `src/cut.ts` lets the next build resume the Session it cut off, and `src/reserve.ts` keeps the person's share. ADR 0019, ADR 0075.
- `src/pool-session.ts` runs each Session of a run on a Login pool. It picks the first login no Pause holds, stores the Pause of one that reaches a limit, and goes on with the same Session on the next. One that fails to authenticate it skips for the rest of the run, which ends once all have. Once none is free it lets one spend paid overage, where `useOverage` is on, and else the run pauses. `src/login-moves.ts` tells when a Session starts on another login than the work's last, and why, for the terminal and the Logbook. ADR 0076.
- `src/fault.ts` names where a fault stopped a build. `src/rate-limit.ts`, `src/secret-refused.ts` and `src/passing-fault.ts` are the errors an Adapter throws for the build to tell apart.
- `plugin/nightjar-session/` holds Nightjar's own Helpers. Working Sessions load it, then the repo's `plugins`. The reading ones, such as the Review and the Preflight, load none. ADR 0018.

## The check and the base

- `src/check.ts` runs the check and the quick check, and saves their whole output. `src/gate.ts` cuts a red one into the fix round's report, and tells whether two reds are the same failure.
- `src/branch-check.ts` is the one place that runs the check on a Feature's branch, writes its Logbook entry, and skips it on files already green. It also tells the Review's Spec axis of a check that passed on the commit it reads. The Base run, the Proof run, `nightjar init` and `nightjar doctor` do not go through it. ADR 0070.
- `src/fix-rounds.ts` is the loop on a red check: Quick rounds, a second run for a flake, the fix rounds, and the judgement by the Base run. A Base failure excuses no test in a file the branch changed. The build and the revisit passes call it. ADR 0029, ADR 0070.
- `src/base-run.ts` runs the check on a base commit once per run, so a test that fails there too is not the Feature's fault. `src/base-turns.ts` queues the use of the one base worktree, and `src/base-report.ts` keeps a Feature that says the base is red. ADR 0029.
- `src/turns.ts` holds the run's Turns: how many checks run at once, and the line the rest wait in. A run makes one, and all its repos share it. The check, the Base run, the Proof run and the Verifier's specs take a Turn for each command, and `quickCheck` and `setup` take none. Work in the base worktree gets that worktree first and asks for a Turn after, so the two queues cannot block each other. ADR 0069.
- `src/check-wait.ts` words what a build waits for before such a command. The status file holds the wait on the Slot's build, where every view reads it, and a build that waits is never Stuck. It also adds up how long each build waited, which a fix's minutes leave out and each check's Logbook entry says.
- `src/base-rules.ts` reads the Review's rules from the base branch, never from the branch under review.
- `src/touched-tests.ts` flags an edited test no Ticket named. It changes no Signal.

## What a person reads on the Tracker and the pull request

- `src/status-note.ts` words the one Status note, edited in place, and reads it back. ADR 0012, ADR 0073.
- `src/handed-tickets.ts` says why each Ticket a run left waits on the person, from this run or from the Logbook of one that ended without an outcome, so the Feature's one comment can name it.
- `src/exploration-fold.ts` folds the long part of an Exploration's write-up, and unfolds it for a Tracker that can't fold text.
- `src/hand-back.ts` lays out a Hand-back comment from its parts, and words the stops that use it: such as a Tripwire, a Review, a red check, a failed setup, a fault, a Stranded Feature, a hand-back of several steps and a Go handed back while a step is open. The page, the terminal and the Status note say its Next step. `src/hand-back.spec.ts` holds each stop to the wording rules. ADR 0073.
- `src/step-ticks.ts` writes the note's step list and ticks it, for the build, `--watch` and the page, and says which steps still hold a Go, which `src/build.ts` then hands back. `src/step-words.ts` names each step, on the page and in the note. ADR 0066.
- `src/next-step.ts` holds the words around a hand-back: the line that closes a Status note which asks nothing, such as a paused or merged one, and an Exploration's steps. It also rewords a recorded Next step for the page, where "here" and "above" point at nothing. `src/blocking-words.ts` words a wait on another Feature.
- `src/pull-opening.ts` writes the Your move box and the summary, after the line from `src/ended-line.ts`. The body records the build, and never says the Feature's present state. ADR 0049.
- `src/review-section.ts`, `src/conflicts-section.ts`, `src/pull-checks-section.ts` and `src/check-sections.ts` are its sections. The last lists flaky tests and Base failures, which a revisit pass's fix adds to. `src/references-block.ts` holds the Ticket references.
- `src/review-threads.ts` posts the Review with its Choices, and reads a person's pick back. ADR 0020.
- `src/footer.ts` ends every comment. It is how Nightjar tells its own words from a person's, so nothing may post without it.

## Adapters

- `src/adapters.ts` builds the pair `factory.json` names. `src/adapter-module.ts` loads a repo's own module, and refuses one that falls short.
- `src/github/`: `tracker.ts` and `code-host.ts`, over `api.ts`. `app-token.ts` gets a Nightjar App's tokens (ADR 0051), `many.ts` reads many items in one query, and `conditional.ts` and `kept.ts` save calls while nothing changed.
- `src/azure-devops/`: `tracker.ts` and `code-host.ts`, over `api.ts`. `index.ts` shares one sign-in between them.
- `src/contract/` is the suite every Adapter must pass, one file per optional ability. It is exported for people who write their own ([custom-adapters.md](custom-adapters.md)).

## Making and checking Features

- `src/create.ts` is `nightjar create`. `src/feature-file.ts` reads the file, and `src/ticket-contract.ts` holds each Ticket to [the contract](ticket-contract.md), for a file and for the Tracker alike.
- `src/doctor-feature.ts` checks a Feature on the Tracker. `src/feature-faults.ts` finds what is wrong across its Tickets.
- `src/intake.ts` is `nightjar intake`: webhooks, schedules (`src/cron.ts`), bot pull requests and Alertmanager polls. It makes Features and never builds. `src/template.ts` fills a Source's template, and marks the Feature so the next event finds it. ADR 0003, ADR 0028.
- `src/base-line.ts` reads a Feature's `**Base:**` line.
- `src/sweep.ts` makes one Feature per repo under a Sweep. A Sweep itself is never built. ADR 0023.

## The other commands

- `src/init.ts` sets a repo up. `src/agent-file.ts` writes the Nightjar section of its agent file, and `src/first-feature.ts` the tour's Feature.
- `src/skill-copies.ts` copies the plugin's skills into a repo's `.claude/skills`. `src/stamp.ts` is the release and hash that each copy, and the agent section, records.
- `src/upgrade-command.ts` is `nightjar upgrade`: it brings untouched copies up to the running release.
- `src/doctor.ts` runs the checks that `src/checks.ts` lists, in order. A build runs the same ones and stops at the first that fails. `src/sandbox.ts` tells whether the machine can sandbox. `src/guardrails.ts` reads what the repo's check runs, so `doctor` can warn when it verifies little.
- `src/account.ts` reads which Claude account a login is, and `src/profiles.ts` asks each profile on the machine for its own, for `doctor`, the start of a run and a Pause on the login's limit. It asks only a folder Claude was started with, as asking writes files there. `src/login-pool.ts` asks each login of the person's Login pool, tells which are one account, and picks the first that is signed in for the checks before a run.
- `src/explore.ts` is an Exploration. It works in a worktree thrown away afterwards, and pushes nothing. ADR 0033.
- `src/retro.ts` and `src/survey.ts` are one reading Session each, and propose a Feature file through `src/plan-file.ts`. `src/survey-measures.ts` measures the repo from git alone.
- `src/preflight-command.ts` runs the Preflight alone.
- `src/case-file.ts` gathers what is known of one Feature, for `src/diagnose-command.ts`. `src/logbook-command.ts` prints the Logbook with no call to any host.
- `src/mcp.ts` holds the tools `src/mcp-command.ts` serves. They do no more than the page can. ADR 0035.
- `src/app-command.ts` is `nightjar app`, on 127.0.0.1 alone.
- `src/repair-ledger-command.ts` mends the ledger, and refuses while a run is going.

## Config

- `src/config.ts` is `factory.json`. `schema/factory.schema.json` is generated from it. `src/config-edit.ts` changes a `factory.json`'s text one key at a time and leaves the rest as written, or gives the schema's faults. `src/repo-settings.ts` saves such a change as a draft pull request, or as one more commit on the open one, from a throwaway worktree, so the person's checkout is never touched. Each commit of a save names its own tree in a `Factory-Settings` trailer. A commit on the branch without it, or with another tree, is someone else's, and the page then saves nothing there. The pull requests the checkout still waits for are in `.settings-pulls.json`, beside its worktrees. A merged one waits until the checkout holds its values and the run going there, if any, started with them (`factoryAtStart` in status.json). ADR 0067.
- `src/person-config.ts` is the person's own `config.json`. A key that spends or limits a person's money belongs there, where no repo can set it, and so does what the person's machine can carry (`parallel`, `parallelChecks`). `src/live-settings.ts` is those settings as a `--watch` run holds them: it rereads the file, takes up the limits and the pace, and keeps the last good values while the file does not load. ADR 0067.
- `src/workflow-templates.ts` reads the shipped Workflows from `templates/workflows/`.

## Where things are kept

| Where | What | Written by |
| --- | --- | --- |
| `.factory/logbook/<id>.jsonl` | each decision between Sessions | `src/logbook.ts` |
| `.factory/runs.jsonl` | the ledger: a line per Session, with its cost | `src/ledger.ts` |
| `.factory/logs/` | each Session's Transcript | `src/session.ts` |
| `.factory/status.json` | what the run does now | `src/status.ts`, in the shape of `src/status-shape.ts` |
| `.factory/check/`, `.factory/notes/` in the worktree | check output, and what Steps pass on | never committed |
| `Factory-*` trailers on the branch | which Tickets, Steps, rounds and feedback are done | `src/worktree.ts` |
| Side branches, such as `<branch>-attempt-review` | work that was thrown away | `src/worktree.ts` |
| Hidden marks in the pull request body | whether it may be published, and which pass gave up | `src/publish.ts` and the revisit pass |
| `~/.nightjar/` | worktrees, clones, the run lock and the list of repos | the run |

The branch is the record of what is built, not the Tracker: a Ticket stays open until its pull request merges.

## Reading it back

- `src/status-reader.ts` is the one reader of `.factory/` for every live view. `src/factory-watch.ts` is the one watch on it.
- `src/builds.ts` folds a Feature's Logbook and ledger lines into its Builds. The fold reads no file, and nothing it works out is written back. ADR 0030.
- `src/feature-summary.ts` works out the summary of a whole Feature from those Builds: its figures, and a row for each part with its problems, left and solved. From the run's status it adds the part a build in flight works in and the parts still to come. It reads no file and draws nothing. `src/feature-status.ts` is its first part: how the Feature stands, why, and the person's next move. `src/step-state.ts` says which Hand-back steps are still open and hold the Go.
- `src/standing.ts` is the one rule for where a Feature stands. `src/stranded.ts` tells a build whose run died. ADR 0024.
- `src/logbook-reader.ts` joins the Logbook with its Sessions, and `src/logbook-text.ts` puts an entry into words.
- `src/passages.ts` reads a Transcript as Passages. `src/failures.ts` classes each failed Tool call.
- `src/measures.ts` and `src/measures-window.ts` count how well it all works. `src/fingerprint.ts` says what setup a Session ran under, for its ledger line, and `src/measures-changes.ts` finds each change to it. `src/build-cost.ts` and `src/build-stages.ts` do it for one build, and `src/live-cost.ts` estimates a Session still running.
- `src/conflict-work.ts` folds a pull request's Builds into its Conflict work, the one fold the views and `/run` read. It reads no file.
- `src/run.ts` and `src/tickets.ts` are the package's `/run` and `/tickets`, for a client on the machine. They load no Adapter. ADR 0015, ADR 0016.
- `src/live.ts` and `src/live-view.ts` draw the terminal. `plugin/nightjar-status/` shows the run in Claude Code, and loads no package, as it runs where none is installed.

## `nightjar ui`

- `src/ui.ts` is the server and the views, on 127.0.0.1. It draws on the server, and pushes each change as an event. `src/ui-command.ts` starts it.
- **Reads:** `.factory/`, the Tracker (`src/ui-tracker.ts`, ADR 0009) and the Code host (`src/ui-pulls.ts`, ADR 0014), with the picks that free a held Go (ADR 0066). A failed read keeps the last answer and says how old it is. After each read of the Code host that went well, `src/ui-pulls.ts` has git test-merge the open pull requests (`src/test-merges.ts`), for the Home repo and each other repo the Fleet reads, and keeps the answer in the same `.factory/pulls.json`. Fewer than two need none. A fault of git's takes the earlier test merges' place, with its reason and time, and leaves the rest of the read as it is.
- **Writes:** only the Fleet's actions (`src/ui-fleet-actions.ts`, ADR 0021), a reply to an Open issue (`src/ui-reply.ts`, ADR 0054), a Survey's Feature (`src/ui-survey-make.ts`, ADR 0044), a Keep or Undo on a Tripwire, written to the Logbook (`src/ui-tripwire.ts`, ADR 0066), the person's own `config.json` (`src/ui-settings.ts` over `savePersonConfig` in `src/person-config.ts`, ADR 0067), and a draft pull request that changes `factory.json` (`src/ui-repo-settings.ts` over `src/repo-settings.ts`, ADR 0067). A reply or a Keep or Undo also ticks its step in the Status note (`src/step-ticks.ts`). Each refuses a request from another site.
- **Views:** `src/ui-views.ts` is the one list of them. The larger ones have a module each: `src/ui-fleet.ts`, `src/ui-measures-tab.ts`, `src/ui-survey.ts`, `src/ui-workflows.ts`, `src/ui-handbook.ts`, `src/ui-changelog.ts` and `src/ui-settings.ts`, whose Repo settings are `src/ui-repo-settings.ts`. `src/ui-settings-parts.ts` holds the page's two tabs and what their forms share.
- **The Merge order** over the Board's Pull request cards, and each pull request's place in the drawer, are `src/ui-merge-order.ts`. `src/ui.ts` gives it the cards in line and what `.factory/pulls.json` holds, at each drawing, and `src/merge-order.ts` works the order out. The same module says which conflicts Nightjar resolves, handed-back drafts included, and what each waits for. Its styles are `src/styles/merge-order.css`.
- **The factory** (`/factory`, ADR 0072) is a second structure beside those views. `src/ui-factory.ts` draws the page: the wall, the list and the open Feature, whose parts `src/ui.ts` draws with the drawer's own functions (`openedFeature`). `src/ui-wall.ts` is its pure model: the wall's groups and windows, the list and the search, the place an address opens, which Feature opens after a settled one, and the one rule for what is in Your move, which Today reads too. `src/ui-reads.ts` holds the words both pages say of a read. `src/browser/factory.ts` is its script, `src/browser/factory-acts.ts` takes the presses on its buttons, and `src/styles/factory.css` is its styles. A hand-back's steps are settled in the open Feature: the Open issues are the Logbook page's own checklist (`yoursHtml`), and `src/guarded-change.ts` reads the change a Tripwire stopped on from the repo's own git. It adds no write: it posts through the Fleet's actions, `src/browser/reply.ts` and `src/browser/tripwire.ts`.
- **A Feature's drawer** is `src/ui-drawer.ts` (whose move it is, its steps, its Open issues and its stage, from the card) over `src/ui-feature.ts` (the spec and Tickets, from the Tracker). `src/browser/feature.ts` opens it and steps it through a list.
- **A Feature's Logbook page** is `src/ui-logbook-map.ts` and the `src/ui-logbook-*.ts` files. `src/ui-logbook-tabs.ts` draws its tabs, and `src/browser/tabs.ts` opens the one the address names. `src/ui-logbook-status.ts` draws the status box over them, and `src/ui-logbook-summary.ts` the Summary tab. `src/ui-logbook-map.ts` also draws what is in the To settle tab. `src/ui-map.ts` is the drawing it shares with the Workflows page.
- **A Session's page** is `src/ui-transcript.ts` and the `src/ui-session-*.ts` files, over the `src/session-*.ts` readers.
- **Logs:** `src/ui-log.ts` draws every raw log the page shows (a long reason, a gate report, a running Session's last lines) and marks the lines that look like errors.
- **In the browser:** `src/browser/` is the page's scripts. `src/browser-script.ts` puts them in the page, and `src/browser/morph.ts` swaps in new content so focus and scroll stay. `src/browser/phone.ts` is what a phone adds: a swipe that puts a sheet away, tabs that keep their place and the run header's details (ADR 0080, `src/styles/app.css`). `src/browser/go.ts` is Give the Go on Today, the Board, the Table and the drawer, `src/browser/rows.ts` their keys. `src/browser/fleet-post.ts` posts an action for all of them, the Fleet and the factory.
- **When it draws:** a drawing holds the server, so `src/ui-redraw.ts` draws the live pages only when what they read changed, and rests after each drawing. `src/ledger.ts` and `src/logbook.ts` keep each file as they last parsed it. The figures of the Measures are drawn only for a page that has their tab open (`/events?view=measures`).
- **What it sends:** `src/ui-streams.ts` sends a live page its updates, and `src/ui-gzip.ts` packs pages and updates for a browser that takes gzip.
- **Styles:** `src/styles/`, joined into one stylesheet by `src/ui-style.ts`. Every page links to it at an address named for what it holds, so the browser keeps it (`src/stylesheet.ts`). See [DESIGN.md](../DESIGN.md) and ADR 0052.
- **The Dusk looks:** `src/styles/dusk.css` holds Dusk, and Dusk 2 too; `src/styles/dusk2.css` adds Dusk 2's sizes, spacing and shapes. `src/ui-look.ts` serves their typefaces and bird under `/look/`. See ADR 0063 and ADR 0068.

## The docs

- `src/handbook/` reads the Articles as data, for the docs site and the page's Handbook alike. ADR 0041, ADR 0045, ADR 0078.
- `src/changelog.ts` is the one reader of the Changelog: `CHANGELOG.md`, and the entry files in `changelog/` that no release holds yet. ADR 0057, ADR 0071.
- `scripts/site/` builds the site and generates the Reference. The checks on the docs are in `scripts/`.

## Specs

- Specs sit beside their code as `*.spec.ts`, over the fakes in `src/fakes/`.
- `src/fakes/machine.ts` is a whole machine of stand-ins, with one `claude` that several specs share. `src/cli.run.spec.ts` runs the real command on it, end to end.
- `src/github/fake-github.ts` and `src/azure-devops/fake-azure-devops.ts` are the hosts in memory. The Azure one throws on a call it does not know, and on one that sets a work item's state beyond closing it.
