# Changelog

What each release of Nightjar added, improved and fixed. Each entry is one Feature, newest first, under a heading of its date, its kind and its name. An entry with no `Version:` line is Unreleased: it is on `main` and no release holds it yet. How to write one is in `docs/agents/changelog.md`.

## 2026-12-28 — Fixed — No Tripwire on a file your base already has

Version: 0.10.11

A guarded file that is the same as on your base branch no longer holds a Feature for you.

It happened when the base changed the file after the branch was cut, and a Session copied that change. You were asked to keep or undo a change your base already had. [Tripwires](docs/articles/pull-request.md#what-trips-one) says what trips one.

## 2026-12-28 — Added — See how Nightjar works inside

Version: 0.10.11

Follow one Feature through the factory on the website, from the spec to the draft pull request.

You step through a build where everything passes, one where a test fails, one with a question and one that waits for your Claude plan. Under it, a map shows which part of Nightjar does what, and links each part to its code. Open it from the front page, or from [One build, start to finish](docs/articles/learn/one-build.md).

## 2026-12-27 — Added — The Claude account of a run

Version: 0.10.11

See which Claude account a run uses, and go on with another account when one reaches its limit.

The first line of a run, `nightjar doctor` and the header of `nightjar ui` name the account apart from your Tracker account, or say that a saved token's account is not known. A Pause on a Claude limit says whose limit it is and how to [go on with another account](docs/articles/unattended.md#go-on-with-another-account). Such a Pause no longer holds a run on a different known account, so you need not move any file by hand. `nightjar doctor` also lists the account of each profile, and warns when two profiles share one account and so one limit.

Feature: #1525. Decision: `docs/adr/0075-a-pause-belongs-to-the-account-that-reached-the-limit.md`.

## 2026-12-27 — Added — See whether a setup change helped

Version: 0.10.11

The Measures in `nightjar ui` now compare your Builds before and after a change to your setup, such as a new model.

Pick a period, then pick a change under **Since**, such as a new model, effort, Workflow, `CLAUDE.md` or Nightjar version. Both sides cover equal lengths of time, and the address holds your pick, so you can bookmark it. Sessions from an older Nightjar did not record their setup, so no change is found among them. [Measures](docs/articles/measures.md#see-whether-a-change-helped) says what counts as a change.

Feature: #970.

## 2026-12-27 — Improved — The Status note names its commit

Version: 0.10.11

A Feature's Status note now says which commit it was written for.

It also says that a newer commit on the pull request may have settled what it says. So you and your teammates can tell an old note from a current one. You see the line on a Waiting on you, Paused, Stopped or Pull request note.

Feature: #802. Decision: `docs/adr/0012-one-status-note-per-feature-edited-in-place.md`.

## 2026-12-27 — Fixed — Code-scanning alerts in a Pull-check fix

Version: 0.10.11

A Pull-check fix now mends a GitHub draft that a code scanner such as CodeQL turns red.

The review that reports an alert no longer counts as you engaging, so the fix and Publish go on. The Session gets each alert's file, line and message, and fixes it in the code. Dismissing or suppressing an alert stays your decision.

Feature: #329. Decision: `docs/adr/0004-nightjar-fixes-pull-checks-until-a-person-engages.md`.

## 2026-12-27 — Added — Warnings for a check that verifies little

Version: 0.10.11

`nightjar doctor` now warns you when your repo's guardrails check little or nothing.

You see a warning when your check can never fail, or when nothing runs a test, lint or typecheck command your repo has. You also see one when the Review has no standards file to read, or when the one you named is not on the base branch. Each line [names the fix](docs/articles/troubleshooting.md#doctor-warns-that-your-check-verifies-little).

Feature: #189.

## 2026-12-26 — Improved — The drawer counts only the steps you must do

Version: 0.10.11

See in a Feature's drawer only what you must do before the Go, and what Nightjar does after it.

Open issues that a Session can fix are no longer a step of yours, and neither is a merge conflict that a Conflict fix may take. Both are told under **Give the Go**, which is filled once nothing is left before it. A guarded file you kept no longer stands out more than the Go. See [what the drawer leaves to Nightjar](docs/articles/ui.md#what-the-drawer-leaves-to-nightjar).

## 2026-12-26 — Improved — A clearer factory page

Version: 0.10.11

The factory page now shows more clearly what needs you, why a build stopped and when the page is cut off.

On a phone, Pull request, Queue, Shelf and Merged are only a name and a count, so your list starts higher. Why a build stopped, such as a failed check's log, is open in full. Only a Feature in Your move has a box headed "Your move", on this page and in the drawer. If `nightjar ui` stops, the page says so and when it last heard from it. See [Try the factory](docs/articles/ui.md#try-the-factory).

Feature: #1519.

## 2026-12-26 — Improved — Fewer repeated checks

Version: 0.10.11

Nightjar now skips the check when no file changed since it last passed, and the Logbook shows how long each check took.

A commit other than Nightjar's own commit of the checked work still gets a [new check](docs/articles/red-check.md#when-nightjar-skips-the-check), and the terminal says when one is skipped. Your `setup` command now runs again only when a red check names no failing test. A failing test in a file the Feature changed is now always the Feature's to fix, even when it fails on the base branch too.

Feature: #1496. Decision: `docs/adr/0070-a-check-is-skipped-on-files-already-green-and-a-known-red-base-excuses-less.md`.

## 2026-12-26 — Added — Change Repo settings from the page

Version: 0.10.11

Change your repo's settings on the Settings page of `nightjar ui`, and save them as a draft pull request.

The page has fields for the commands Nightjar runs, the model, the effort, the limits and several on/off switches in `factory.json`. Your checkout is never touched, and a second save adds to the open pull request unless someone else pushed to it. After you merge it, pull and restart a running Nightjar. On your phone these settings are read-only. See [Change Repo settings](docs/articles/ui.md#change-repo-settings).

Feature: #1450. Decision: `docs/adr/0067-the-page-edits-settings-and-a-running-nightjar-picks-up-the-persons-own.md`.

## 2026-12-26 — Added — Upgrade what Nightjar copied into your repo

Version: 0.10.11

After you upgrade Nightjar, one command updates the skills and agent section an older release copied into your repo.

Run `nightjar upgrade`, or `nightjar upgrade --dry-run` to see the changes with nothing written. It rewrites only copies it can tell you never edited, and says how to update by hand an older one you edited. Skills copied before this release carry no record, so you update those by hand once. `nightjar doctor` now warns about each copied skill that is out of date. See [Upgrade Nightjar](docs/articles/upgrade.md).

Feature: #1199.

## 2026-12-26 — Improved — Format in the quick check

Version: 0.10.11

Put your formatter first in `quickCheck`, and badly formatted work no longer costs a fix round.

The files it rewrites are what the check runs on, and they go into the commit. `nightjar init` suggests your `format` script or target first when your repo can also check the format. Format the whole repo once before you turn this on, as [the Configure page](docs/articles/configure.md#quickcheck-a-fast-check-first) explains.

Feature: #445.

## 2026-12-25 — Added — Try the factory

Version: 0.10.11

Try the factory in `nightjar ui`: see every Feature as a window on one wall, and answer what waits on you in one place.

Press **Try the factory** at the foot of the sidebar, and **Today's page** to go back. The first Feature in Your move is open under the wall, where you pick Choices, keep or undo a guarded change and give the Go. After a Go, the next Feature that waits on you opens. It works on a phone too. See [Try the factory](docs/articles/ui.md#try-the-factory).

Feature: #1503. Decision: `docs/adr/0072-the-factory-is-a-second-structure-beside-the-first-until-it-replaces-it.md`.

## 2026-12-25 — Fixed — Two open pull requests with a Changelog entry

Version: 0.10.11

Two open pull requests on Nightjar that each add a Changelog entry no longer conflict.

Each entry is now a file in `changelog/`, which a release moves into `CHANGELOG.md`. If your open branch adds an entry to `CHANGELOG.md`, move it into a file of its own once. The changelog of your own repo stays as it is.

Feature: #1482. Decision: `docs/adr/0071-a-changelog-entry-is-a-file-of-its-own-until-its-release.md`.

## 2026-12-25 — Fixed — A merge conflict that is gone no longer asks for you

Version: 0.10.11

See in `nightjar ui` a merge conflict only while there is one for you to resolve.

Once your Code host says a pull request no longer conflicts, the page stops asking you to resolve it or to give the Go for it. Anything else the Feature asks of you stays. A draft that conflicts again after its last Conflict fix is now handed back saying just that, not that Nightjar could not resolve it. See [when a merge conflict is gone](docs/articles/ui.md#when-a-merge-conflict-is-gone).

Feature: #1481.

## 2026-12-25 — Improved — The Logbook page opens with a summary of the Feature

Version: 0.10.11

See how a Feature stands, your next move and what happened across every Build when you open its Logbook in `nightjar ui`.

The box on top says how the Feature stands and why, with one button for your next move. The **Summary** tab opens first, with cost and time, the problems left and solved, and a row for each Ticket, the Review and the pull request. What waits for your answer is under **To settle**, while the map, the entries and the Builds have tabs of their own. Ticket titles are recorded from now on, and `nightjar logbook` names them too. See [The Logbook](docs/articles/logbook.md).

Feature: #1475.

## 2026-12-25 — Fixed — A fix's draft says what its check passed on

Version: 0.10.11

See in the pull request body when a Pull-check fix or Conflict fix passed its check only on flaky or already failing tests.

Before, such a fix was pushed with no word about them, and the body could still say the Feature was complete. Now it lists them as a build does. Tests that also fail on your base branch mark the pull request not complete, so Nightjar leaves a draft as a draft. See [What a fix's check passed on](docs/articles/learn/talk-back.md#what-a-fixs-check-passed-on).

Feature: #1463.

## 2026-12-25 — Improved — Today says what to do first, and lets you take a Go back

Version: 0.10.10

Read what to do before why on every row of Today, and take back a Go you gave too soon.

**Take it back** stands on the line that replaces the row, and in the side panel, while the Feature waits in the Queue. What is held for safety comes first, the outlined button is the first step, and a row that needs no Go says what happens instead. A Pause is said once, a failed read is one short sentence you can open, and the header links to Done today. See [Today](docs/articles/ui.md#today).

## 2026-12-24 — Fixed — A Stop from the Fleet leaves the Feature with you

Version: 0.10.10

Press **Stop** in the Fleet, and the Feature waits for you, even when your Tracker refuses a change at first.

The run makes a refused change the next time it looks for work, and no Build takes the Feature until then. This holds for a Feature that builds in the repo you started the run in; for one in another repo, take `agent-working` off yourself. The Status note's Next step now says to remove `ready-for-human` and add the Go. A Stop during the Review no longer opens a draft.

Feature: #1457.

## 2026-12-24 — Fixed — Merging while a run is still going

Version: 0.10.10

Merge a Feature's pull request while a run still builds it, and the run opens no second draft and asks you nothing.

The run pushes nothing, posts no reply, and writes **Merged** on the Status note. Anything it committed stays on the Feature's local branch, and the note says so. If you close the Feature during a run, before it has a pull request, no draft opens either and the note says **Stopped**. If you close only the pull request, the run opens a new draft and sends no reply to the closed one.

Feature: #1356.

## 2026-12-24 — Improved — A Feature's side panel leads with your move

Version: 0.10.10

Open a Feature in `nightjar ui` and see every step it asks of you, numbered, with the buttons beside them and Give the Go last.

Keep, Undo and Give the Go work in the panel, and a merge conflict is a step of its own, with a link to where you settle it. Give the Go waits until you have answered the Review's questions. The panel also says when Nightjar is off, and names the Tickets that would not build. The arrows at the top, or **j** and **k**, take you through the list you came from without closing it. See [the views of nightjar ui](docs/articles/ui.md).

## 2026-12-24 — Fixed — What a Workflow's Step leaves for you

Version: 0.10.10

See in the draft pull request what each Step of a Workflow left for you to decide.

Before, a Step that finished with only such items left was listed as done, and the items were dropped. Now the draft lists them under the Step, and its Your move box counts them in one line. They do not hold the draft back.

Feature: #1456.

## 2026-12-24 — Fixed — Code blocks that show a fence in a Ticket

Version: 0.10.10

Show one kind of code fence inside another in a Feature or a Ticket, and Nightjar still finds the headings and criteria after it.

Before, a block in backticks that held a line of tildes, or the other way round, was read as if it never ended. Nightjar then said the Ticket had no acceptance criteria, or missed the Tickets below it. A schedule Source whose cron time is a word such as `toString` now gets the usual message about its five fields, in place of a crash.

Feature: #1456.

## 2026-12-24 — Added — Change your settings in nightjar ui

Version: 0.10.10

See your settings and the repo's in `nightjar ui`, change your own, and have a running `nightjar build --watch` pick them up.

Open **Settings** in the sidebar, change a field, read what will change and press **Save**, or press **Undo** to put the old values back. A new limit or pace counts with no restart, whether you save it on the page or edit `config.json` by hand, and it can end a Pause on your Daily limit or Usage reserve. Turning on `useOverage` ends a Pause on paid overage. `assignee`, `profile` and `app` still need a restart. On your phone you can change limits and pace, and nothing else.

Feature: #1410. Decision: `docs/adr/0067-the-page-edits-settings-and-a-running-nightjar-picks-up-the-persons-own.md`.

## 2026-12-24 — Added — The properties Workflow

Version: 0.10.10

Have a build find what must hold for every input your code can get, and try to break it with property tests.

Copy `properties` from the Workflows page of `nightjar ui`, and name it in a Feature. After the last Ticket, its Step tests each one against many made-up inputs, fixes what the Feature broke, and leaves the tests in the branch for your check to run. It never fixes an older fault. Your repo needs a property testing library of its own first; without one the Step changes nothing and names one that fits.

Feature: #1456.

## 2026-12-24 — Added — Dusk 2, a third look for nightjar ui

Version: 0.10.10

Give `nightjar ui` the docs site's type, spacing, headings, buttons and tables, not only its colours.

Press **Dusk 2** at the foot of the sidebar. It starts from Dusk, with larger text, more room and a big heading on every page, so less fits on a screen than in the other looks. It has a light and a dark version, and Quiet stays the default.

Decision: `docs/adr/0068-dusk-2-is-a-look-that-takes-the-sites-sizes-too.md`.

## 2026-12-24 — Improved — Give the Go from every view of nightjar ui

Version: 0.10.10

Press Give the Go on Today, the Board, the Table or in a Feature's drawer, and Nightjar takes it from there.

It asks for a second press, as on the Fleet, and no longer sends you to GitHub. When one machine problem stopped several Features, one button in Your move gives them all the Go. **j**, **k**, **o** and **g** work on these views too, the browser's Back closes the drawer, and **More** holds the views a narrow window has no room for. **Make this the Feature** on the Survey now asks before it makes anything. See [Give the Go from any view](docs/articles/ui.md#give-the-go-from-any-view).

## 2026-12-24 — Fixed — Empty space in the Review box, and counts that disagree

Version: 0.10.10

See a handed-back Review with no blank half page in it, and one your move count that adds up.

The header's your move now counts what is under Not building, and its mix says so. The advice in Your move wraps instead of being cut. A live update that arrives while the page loads is no longer lost, and a wrong address leads you back to the page.

## 2026-12-24 — Fixed — Your move and the top bar in narrow windows

Version: 0.10.10

Read what each row of Your move asks in any window, and press Today on a phone without opening More.

In a window under 1280px wide, a row's buttons now go under its words where the two do not fit side by side. Before, some rows lost their words. When a Go you give is refused, the reason shows on a line of its own under the row. The bar at the top now shows only the views it has room for, and More has the rest.

## 2026-12-24 — Improved — Today says why each Feature waits

Version: 0.10.10

See on each row of Your move why the build stopped, with a button for what to do first.

A row with something to fix leads with its pull request, or with See why, and Give the Go comes after. When several rows ask the same of you, it is said once above them. Only machine problems can be given the Go all at once. The header on Today says what is building now and takes you there. A Go you give shows its place in line, and a double-click no longer gives one.

## 2026-12-23 — Fixed — nightjar ui in narrow windows and high contrast

Version: 0.10.10

Read the Fleet in a small window and the Survey on a phone, with no title drawn over a mark and no card cut off.

A Fleet line stacks when there is no room for its columns, as it already did on a phone. In Windows' high contrast mode the icons, the state marks and the chosen button now show. On a running Session's page, a line you reach with Tab stops above the Follow bar, and Tab reaches code and tables that scroll sideways. Pages and live updates are compressed, so they load faster on your phone.

## 2026-12-23 — Added — Not building: why a Feature with the Go is not built

Version: 0.10.10

Run `nightjar doctor` or open Today in `nightjar ui`, and see why an item with the Go is not being built.

Both list each open item that carries the Go and that a run will not build under Not building, with the reason and the fix: it is assigned to nobody or to someone else, a run would skip it for its `**Repo:**` line, or a run would hand it back. A Go that a trusted person gives a Ticket now moves to its Feature by itself, with a comment that says so, and the Feature builds on that tick. A Feature that fails the Ticket contract comes back as soon as a run takes it, with each fault in its comment, before setup or any Session, so it costs nothing. A Tracker module without the new optional `carryingGo` and `goGivenBy` reads still loads, and `doctor` says what it cannot tell you.

Feature: #855.

## 2026-12-23 — Fixed — The drawer says the same move as Today

Version: 0.10.10

A Feature whose pull request has a conflict no longer tells you to merge it when you open its drawer.

The drawer now gives the move and the buttons its row in Your move gives: resolve the conflict, fix the red Pull checks or answer the request for changes, then give the Go. Before, it said to review the pull request and merge it, above the mark that said it could not merge.

## 2026-12-23 — Added — Dusk, a second look for nightjar ui

Version: 0.10.10

Give `nightjar ui` the colours, typefaces and nightjar of the docs site.

Press **Dusk** at the foot of the sidebar, and **Quiet** to go back. It has a light and a dark version, so it works with System, Light and Dark. Each browser keeps its own choice, and Quiet stays the default. In a wide, tall window the bird is awake while Nightjar builds and asleep while it does not.

Decision: `docs/adr/0063-nightjar-ui-has-a-second-look-dusk.md`.

## 2026-12-23 — Fixed — Commands in the docs that run as you copy them

Version: 0.10.10

Copy a command from the docs and it runs as it stands, and `nightjar --help` states what a Retro may really spend.

Some commands carried a comment or an optional part, which zsh on a Mac refused. The help text said a Retro may spend at most $3 and 10 minutes. Its cap is $5 and 15 minutes, as before. The Install page now says how to update and remove Nightjar, and gives the command for the sandbox's two packages on Linux. The docs' index opens on Install and Your first Feature, and each line says what its page holds.

## 2026-12-23 — Improved — A docs site that shows the way on

Version: 0.10.10

Read the docs on a phone with the text near the top, and let the Next button take you where the page says.

Tables and commands now fit a phone's width, or show a shadow where there is more to scroll to. Search understands more words, such as "upgrade" or "jira", in `nightjar ui`'s Handbook too. On the site it closes with a button on a phone, and points somewhere when nothing matches. A Learn page says how far along Learn it is, and a long reference page lists the entries of the section you are reading.

## 2026-12-23 — Fixed — A Session knows how long its answer may be

Version: 0.10.10

A Session is told the length limits of its answer before it writes it, so fewer builds are lost at the last step.

Before, a Session met a limit only when Claude Code refused its answer. After a few refusals it ended with `error_max_structured_output_retries`, and the Ticket was handed back with its work set aside. Every Session's prompt now ends with the limits.

## 2026-12-19 — Improved — A draft pull request that opens with what you do next

Version: 0.10.10

Open Nightjar's draft pull request and the first thing you read is Your move: one line for each thing the build left to you.

Under it, a short summary table gives what was built, the check, the Review and the cost, then Check these choices. The Review's history, its met criteria and the cost breakdown are folded away, and only the criteria not met stay in view. On Azure Repos the box and the folds become a plain quote and bold lines. The Status note and the comment Nightjar posts when it hands a Feature back are a headline and a link to the pull request. The first use of a term in each section links to its entry on the Words page, and the footer links to the page that explains the text.

Feature: #1335.

## 2026-12-19 — Fixed — nightjar ui no longer runs out of memory behind a stalled tab

Version: 0.10.9

Leave `nightjar ui` running for hours with a browser tab that has stopped reading, and it keeps a steady amount of memory.

Before, a background tab the browser froze, or a stalled connection, made the page's server keep every update it could not send, until it ran out of memory and crashed. Now it holds at most one update for such a tab. When the tab reads again, it gets the latest drawing at once. This covers the Board, a Feature's Logbook and a running Session's page. A Session's page still gets its last update and closes when the Session ends.

Feature: #1374.

## 2026-12-18 — Fixed — A Go on a merged branch that cannot catch up is handed back

Version: 0.10.10

A Go on a Feature whose pull request merged is now handed back, not built, when its branch cannot take the base in.

Nightjar starts no Session and spends nothing. It takes the Go off, puts `needs-info` on the Feature, and comments with the Cause Out of reach. The comment links the merged pull request and offers three next steps: close the Feature, write a new Feature for what is left, or delete the Feature's branch and worktree and give the Go again to build from the base. A branch that takes the base in cleanly builds as before, however far behind it is; so does one that took the base in on an earlier Go, was rebuilt from the base, or whose pull request was merged with a merge commit or into another branch, and a later Base merge clash goes to a Conflict fix. The Logbook records the catch-up result.

Feature: #1351.

## 2026-12-18 — Improved — Faster replies from the Feature page

Version: 0.10.9

Send your picks on a Feature's Open issues and they reach the pull request together, with each row showing it is on its way.

Before, Send posted one reply after another, each reading the Review's questions from the Code host again, so three picks took three times as long behind one line of words. Now the picks go out at once and share one read of the questions. Each row says Sending, its number ringed by a turning arc, and turns to Sent as its reply lands; the line beside the button counts how many are sent.

Decision: `docs/adr/0054-the-feature-page-posts-a-persons-pick-as-their-reply.md`.

## 2026-12-18 — Fixed — The Go takes a stray ready Signal off a Lone issue or a Feature

Version: 0.10.9

A Lone issue or a Feature no longer shows `ready-for-agent` beside `ready-for-human` or `needs-info`.

The ready Signal belongs to a Ticket, but triage often puts it on a Lone issue, where it stayed for good. Now the build takes it off the Lone issue or the Feature when it takes the Go. Tickets keep their own until they are built or handed back.

Feature: #1354.

## 2026-12-18 — Improved — Every move a hand-back asks of you

Version: 0.10.10

See every move a hand-back asks of you, and keep or undo a Tripwire's change from the page.

When a build leaves you more than one thing to do, such as a Review question and a Tripwire, `nightjar ui` lists them as numbered steps on the Feature's card and at the top of its page, with Give the Go last. The Go is held, and says why, until each question has a pick, on the page or the pull request, and each Tripwire has your call. On a Tripwire's step, press Keep this change to record your call and lift the Tripwire, or Undo it to have the next build put the file back.

The Feature's Status note on your Tracker lists the same steps, each with a link to act on it and a link to read it. Nightjar ticks each one as it learns you did it, and you get one comment for the whole hand-back.

Feature: #1342. Decision: `docs/adr/0066-the-page-is-where-a-person-acts-and-the-tracker-never-misleads.md`.

## 2026-12-18 — Improved — nightjar ui reads GitHub in a few calls

Version: 0.10.9

`nightjar ui` now reads GitHub in about the same few calls each minute, however many Features and pull requests it shows.

It reads the Status notes, the Features a run left, the Tickets of all your Features and the Features they wait on in a few GraphQL queries, not one call per Feature. After pushes, it reads the commits, reviews, comments and checks of every changed pull request in one query too. It reads who is signed in once. A custom Tracker can do the same with the optional `readMany` method.

## 2026-12-18 — Improved — One gh limit for the whole machine

Version: 0.10.9

Run `nightjar --watch` and `nightjar ui` side by side, and they share one limit on `gh` calls.

Before, each Nightjar process ran up to 3 `gh` calls at once, so two processes opened up to 6 connections. Now every Nightjar process on your machine waits for one of the same 3 slots, kept as files in `~/.nightjar/gh-slots/`. `NIGHTJAR_GH_LIMIT` still sets another limit: give each process the same value.

## 2026-12-18 — Improved — Gentler on a flaky network

Version: 0.10.9

Start Nightjar through a short network outage, and send GitHub fewer connections at once.

A run that can't reach GitHub as it starts says so and tries again for about 2 minutes, without telling you to sign `gh` in. Nightjar runs at most 3 `gh` calls at once; `NIGHTJAR_GH_LIMIT` sets another limit.

## 2026-12-17 — Added — A Learn section in the docs

Version: 0.10.9

A new Learn section of the docs teaches each idea Nightjar asks you to hold, one Article each, in the order you need them.

Open Learn in the docs sidebar, right after Get started. Read its Articles in order, from What Nightjar solves to Shape the build: Workflows. Each one teaches one idea. Words you'll meet now sits under Reference, and each word links to the Article that explains it.

Feature: #1298.

## 2026-12-17 — Improved — The Review on the Logbook map, round by round

Version: 0.10.9

See on a Feature's Logbook map which Review round is in flight, what each round asked for, and when the Feature comes back to you.

The Review is one part with a column for each round, Standards above Spec, each with a mark and a word. An issue only you can settle wears the amber diamond; one a Session can fix wears a grey loop. The fix between two rounds sits on the arrow, and the rounds still to run are dashed. A Review handed back turns amber, and its draft pull request says "opened: your move" with the issues Still open. Built Tickets fold into one stacked box, and a Workflow Step that goes round (one with an `until`) is drawn the same way, a column for each round with the items it left.

Feature: #1322.

## 2026-12-17 — Fixed — A check that fails on broken dependencies is no longer a failed Ticket

Version: 0.10.9

A check that fails on a worktree's broken dependencies no longer spends fix rounds, and a failed repair reaches you as a Machine problem.

When a run's first check is red, Nightjar runs your `setup` command again outside the sandbox, then the check again, before any fix round. A green check then counts the Ticket as built, and the Logbook says setup ran again. When setup fails on the rerun, the Feature stops with the Cause Machine problem, the end of setup's output, and a Next step that names the worktree and the command to repair it. A check that is still red goes to the fix rounds as before, and a repo with no `setup` gets no rerun.

Feature: #1320.

## 2026-12-16 — Fixed — A run merges the base into a branch behind it

Version: 0.10.9

A run now merges the base into a Feature's branch that is behind it, before the first Ticket.

Tickets are no longer built and checked on code the base has since replaced. The merge is one commit with a `Factory-Base` trailer, and it goes out with the run's next push. A merge that would conflict is undone, and the run builds on the branch as it was. The Logbook and `nightjar ui` say whether the merge was made or undone. No setting turns it off.

Feature: #408. Decision: `docs/adr/0034-a-build-run-merges-the-base-into-a-branch-behind-it.md`.

## 2026-12-16 — Improved — One word, one mark and one count in nightjar ui

Version: 0.10.9

See at a glance where a Feature is, and how Nightjar's last piece of work on it ended, in every view of `nightjar ui`.

A Fleet line says why its Feature stands where it does, or "Not on the Board" and why. Build states have line glyphs of their own, so a filled mark always means a Standing, and Merged is a check. Each card shows its last Build, and the Handbook maps each Build state to the Standings it can lead to.

The header's "your move" says what it is made of, and the Fleet's "need you" is now "to look at". The Table, Today and the Overview use one word for each Standing and outcome, and a Queue card shows its open draft's facts.

Feature: #821.

## 2026-12-16 — Fixed — A Ticket that fails the contract says why

Version: 0.10.9

A Ticket or Lone issue that fails the Ticket contract is handed back as Ticket to fix, with each fault named.

A Lone issue gets one comment, and its Status note lists the same faults. Its Next step is to edit its body, then remove `needs-info` and add the Go. A Feature with Tickets names each failing Ticket in its comment and says to fix the Ticket's body. Nightjar checks the contract before the Preflight, so a Feature whose Tickets all fail it costs no Session. Out of reach no longer names a Ticket that fails the contract.

Feature: #1316.

## 2026-12-16 — Fixed — A closed Feature leaves the Fleet

Version: 0.10.9

A Feature whose issue is closed on the Tracker no longer stays on the Fleet, so "to look at" counts only Features that want you.

When the latest Build of a closed Feature Failed, was Handed back or Stopped, its line goes, with its Give the Go and Take over buttons. Its Builds stay in Measures and its Logbook. A Feature still building or queued stays, so you can Stop it. Where the page cannot tell whether an issue is closed, the Feature stays listed.

Feature: #1247.

## 2026-12-16 — Added — The package's Reference and a client quick start

Version: 0.10.9

Read a run or check Tickets from your own code, with a quick start and a Reference entry for every export of the package.

Start with Read a run from your own code in the guide. Each entry point, `@nonameolsson/nightjar`, `@nonameolsson/nightjar/run` and `@nonameolsson/nightjar/tickets`, has a Reference page with each export's signature and what it does.

Decision: `docs/adr/0015-a-client-reads-run-state-through-the-exported-reader.md`.

## 2026-12-16 — Added — The Verifier

Version: 0.10.9

Have each acceptance criterion tested by a spec that a Session which never saw the build wrote and Nightjar runs itself.

Set `verifier.enabled` in `factory.json`, with `tests`. Nightjar runs each spec on the base commit and on the branch, then throws it away. Red on the base and green on the branch is met; green on both is not verified; red on the branch is not met. The draft's Review section names each spec and its result beside its criterion. A not met criterion keeps the Review at changes and goes to a Review round, and the draft still opens.

Feature: #462. Decision: `docs/adr/0058-the-verifier-proves-each-criterion-with-a-spec-nightjar-runs.md`.

## 2026-12-16 — Added — The Changelog

Version: 0.10.9

See what each release of Nightjar added, improved and fixed, on the docs site and in `nightjar ui`.

You open it from the Changelog link in the sidebar of `nightjar ui`. After you upgrade, that link is marked New until you open it, and the entries of the releases you have not seen are marked New there.

Feature: #1086. Decision: `docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`.
