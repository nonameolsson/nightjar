# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
A developer running Nightjar on their own machine who has queued Features and walked away. They open `nightjar ui` to check on their own runs: what is building, which Ticket is stuck, which draft pull requests are ready. Mostly glancing, sometimes debugging a failed or blocked build.

## Product Purpose
Nightjar is a command-line tool that builds a repo's Features with nobody at the keyboard. It reads Tickets from a Tracker (GitHub Issues or Azure DevOps Boards), has a Coding agent (Claude Code) build each one, and opens one draft pull request per Feature on a Code host (GitHub or Azure Repos). The UI (Today, Board, Table, Overview, Fleet and Measures views, served by `nightjar ui`) lets the person see the state of that work without reading terminal logs. Success: the person understands the state of their Queue in seconds and knows what, if anything, needs them.

## Positioning
A software factory that runs unattended on the person's own machine and logins, one draft PR per Feature, driven by the Tracker's specs rather than a chat session.

## Operating Context
Local, single-person tool: runs on macOS, Linux or WSL2 with the person's own `gh`/`az`, `git` and `claude` sign-ins. The UI is a local web page for a repo whose `factory.json` is committed. Run state (Building, spend, the Transcripts) lives in `.factory/`. The page reads the Tracker itself for the Queue, Waiting on you and the Shelf (their Features that carry no Signal yet), so the person sees them while Nightjar is off (ADR 0009). A Feature there opens a detail panel with its spec and its Tickets in Build order, read from the Tracker when it opens, so the person can read what will be built without opening the Tracker. The person can give the Go there or on any view of the page, on their own second press (ADR 0021).

## Capabilities and Constraints
- Domain vocabulary is fixed by `GLOSSARY.md` (Feature, Ticket, Signal, Go, Queue, Workflow, Step, ...); UI copy uses these terms exactly.
- UI views today: Today (the landing), Board, Table, Overview, Fleet, Measures (`src/ui.ts`, `src/ui-fleet.ts`, `src/ui-measures-tab.ts`, `src/ui-command.ts`).
- Hosted/team-wide oversight of many people's Queues is not a goal confirmed here.

## Brand Commitments
- The page follows `DESIGN.md`: a quiet workspace in the register of Linear, Notion and Claude, one content panel on a warm neutral canvas, light or dark by a switch that defaults to the machine's scheme.
- The brand is a plain wordmark, "Nightjar", set in type. There is no icon, logo or banner artwork yet; add none without a person's decision.

## Evidence on Hand
Real run data comes from the tool itself; no testimonials, customers or benchmarks exist. Do not fabricate any.

## Product Principles
- The person is away: show state and what needs them first, not activity for its own sake.
- Speak the glossary: one term per concept, matching the CLI and the Tracker.
- Truthful status: never imply a Ticket or Feature is further along than the Signals show.
- Quiet by default, loud only when a human is needed.

## Accessibility & Inclusion
WCAG AA: sufficient contrast in both the light and the dark scheme, and full keyboard operation.
