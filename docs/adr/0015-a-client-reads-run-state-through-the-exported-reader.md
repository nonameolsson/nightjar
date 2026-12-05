# A client reads a repo's run state through the exported reader

An outside client on the same machine wants to show a repo's builds beside `nightjar ui` (#396). It reads Features, Tickets and Signals from the Tracker itself and gives the Go there (docs/adr/0003, docs/adr/0009), so it asks Nightjar only for the run state, which lives nowhere but `.factory/`: whether a run is alive, each Slot's Session and its tail, spend, and completed builds. Nightjar now exports the reader the page already uses, `readFactory`, as a package subpath of its own, `@nonameolsson/nightjar/run`, an entry point that loads no Adapter. It holds a narrower public view projected from `FactoryView`, the reader, and `watchRun(root, onChange)`, the page's `.factory/` watcher lifted out of `src/ui.ts` and used by the page too. Reading works with nothing running, a client learns of a change within about a second, and the page and a client cannot drift, because one reader serves both. Nightjar knows nothing about any client.

The public view holds:

- **Whether the run is alive**: `never` with no `status.json`, `stopped` when its pid is dead, else the run's own state with its pause, and when it last wrote.
- **The Slots**: how many the run holds (`slots`, which the run writes to `status.json` from `parallel`; null in an older file), and one entry per busy Slot, oldest first, with its Feature, Ticket, kind of Session, its round and retry, when that Session started, its tail and its Feature's cost so far. A Slot has no number or identity of its own: an entry is known by its Feature, which is never in two Slots, and the idle Slots are the ones left over. The kind is a public name of its own (`setup`, `preflight`, `build`, `quickRound`, `fixRound`, `stepRound`, `review`, `reviewRound`, `pullCheckFix`, `conflictFix`, `feedbackRound`), mapped from the build loop's step, so the loop's own names never become a contract.
- **Spend**: today's against `dailyUsd`, the Tickets built today, and the median Ticket build time.
- **The completed builds**, with their outcome, cost and Tickets: those among the last ten events `status.json` keeps, as the page shows them.
- **The run's Tracker account**: the name and id of the person the run is signed in to the Tracker as, which the run writes to `status.json` when it starts and which stays there after it stops, so a client can check that the run builds for the person it shows before it gives the Go. It is unknown in an older file, never a fault, and its id is null where a repo's own Adapter gives only a name, so a client then compares by name; an Adapter that predates it keeps working. It is not the Claude login the Sessions use. `nightjar ui` shows it too.
- **The Pause and the warning before a limit** (docs/adr/0019): a paused run's `pause` holds its words (`why`), when the run tries again (`until`), and the Pause as data, each null where the run did not say: its `limit` (`daily`, `usage`, `reserve`, `overage`), `window` (`fiveHour`, `weekly`), `fill` in percent, `reset` (the limit's own, an ISO time) and `work` (the Feature, the Ticket in flight and whether its work was kept); a Pause on the reserve adds `reserve` in percent, and one on overage whose paid overage is itself used up adds `overageUsedUp: true`. `warnings` holds the latest warning reading of each usage window with the time it was read. `pauseWords` and `warningWords` are exported beside them, so a client says them in Nightjar's words, and `runBanners` gives a view's Pause and standing warnings as the banners `nightjar ui` shows at the top of Today; the warning that the run spends past its plan carries `overage: true`, so a client heads it apart from a window nearly full. The fields were added, so `format` stays 1.
- **The repo's configuration**, resolved with defaults through `loadConfig` at read time: the Signal names, the Tracker kind, `featureType`, the Tracker's organization and project, and the names of its Workflows. A fault reads as a fault, never a throw.

It leaves out the Queue, the Shelf and the Logbook, which a client reads from the Tracker or does not need. Every call takes a repo root and holds no shared state, so a client reads several repos by calling once per root.

`watchRun` calls `onChange` with the fresh public view once at the start and then whenever the view changes, compared by value: a change under `.factory/` brings it within about 50 ms, and a look every two seconds catches what no file says, a run whose process died, and a `.factory/` that appears later. It returns a handle that closes it.

`status.json` carries one integer `format`, which covers everything under `.factory/` the reader reads. It rises only on a breaking change, never when a field is added. A file without it is format 1, and the first Nightjar that writes it writes 1. The reader reads every format it knows, and an unknown one reads as unsupported format N, never a throw or a misread, because the `nightjar` that writes `.factory/` and the package a client imports can differ. So a read gives either the view or unsupported format N, and the configuration either its values or its fault; `watchRun` hands over the same. An unsupported read still carries the configuration, which comes from `factory.json` whatever the format, and the Tracker account, so a client can still check the Tracker and the person before it lists: `format` and the account's key keep their place and shape in every format.

`format` covers the files; the shapes `/run` exports follow the package's version. While it is 0.x, a change that breaks them is a minor release, named in its notes.

## Considered Options

- **A local JSON API.** Rejected: it answers only while a server runs, and the run state is most wanted when nothing does.
- **`nightjar status --json`.** Rejected: a process per read, and no way to learn of a change without polling.
- **A published schema for `.factory/` alone.** Rejected: every client would rebuild the reader's work (the pid check, the ledger, the Session tails).
- **Export `FactoryView` as it is.** Rejected: it carries the page's own needs (the week, stages, the oldest build's fields kept for older files), and exporting it would freeze them as a contract.
- **A watcher that only says something changed, or hands over the events.** Rejected: every client would read again and compare, as the page already does once for all.
- **Completed builds from each Feature's Logbook, which keeps a week.** Not now: the page reads `recent`, and one reader for both comes first. Reading further back is an added field, not a new format.

## Consequences

- A spec reads frozen `.factory/` fixtures of each supported format through the public view, so a change that breaks a client fails `npm run check`.
- On a busy day the completed builds reach back only as far as the last ten events.
- Stopping a run or a Slot from a client is left to a later decision. A read-only library rules none out: a `nightjar stop` command or a local endpoint can sit beside it.
