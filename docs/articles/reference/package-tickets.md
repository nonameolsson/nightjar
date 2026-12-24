# `@nonameolsson/nightjar/tickets`

A client's check of a Feature's Tickets, the check `nightjar doctor FEATURE` runs. It is pure: it starts no process and reads no file. [Check Tickets from your own code](../client.md#check-a-features-tickets) is the quick start.

An item marked Unreleased is on `main` but not in the latest release yet.

## Functions

### `buildOrder`

All of a Feature's Tickets in Build order, open and closed, as nextTicket would reach them were each built in turn: the first in the Feature's order whose blockers are closed or placed before it. Those an open blocker outside the Feature, or a loop of blockers, holds back come last, in the Feature's order.

```ts
function buildOrder(tickets: readonly Ticket[]): Ticket[]
```

### `checkTickets`

The check `nightjar doctor FEATURE` runs and the Feature detail panel of `nightjar ui` shows: each open Ticket's own faults (its body, then what its Feature's Tickets say of it), and the Feature's. A lone issue is its own one Ticket, so it is checked as that. `blocking` is what the Blocking Features reader found of these Tickets, as `featureFaults` takes it.

```ts
function checkTickets(
	feature: Feature,
	tickets: readonly Ticket[],
	workflows: readonly string[],
	ref: (id: ItemId) => string,
	blocking: readonly BlockedTicket[] = []
): TicketChecks
```

### `loneTicket`

A Lone issue as its own one Ticket, ready by its Go: it carries the ready Signal whether or not the issue does, and keeps its other Signals. `open` is true unless the Tracker says the issue is closed.

```ts
function loneTicket(
	feature: Feature,
	signals: readonly Signal[],
	blockedBy: readonly Blocker[],
	open = true
): Ticket
```

### `rankOrder`

A Feature's children, given in their link order, by their backlog rank first and by that order where ranks tie; an item `rankOf` gives no rank (undefined) comes after every ranked one.

```ts
function rankOrder<T>(items: readonly T[], rankOf: (item: T) => number | undefined): T[]
```

### `signalsFrom`

The Signals among an item's marks (labels, tags) under the repo's Signal names, matched ignoring case, in the order of SIGNALS. Other marks are not Signals.

```ts
function signalsFrom(marks: readonly string[], names: SignalNames): Signal[]
```

### `tallyChecks`

How many of the checked Tickets hold, of how many; a Feature's own faults do not count here.

```ts
function tallyChecks(checks: TicketChecks): Tally
```

### `ticketSettings`

A Ticket's Model and Effort as the build reads them; a key is absent where the Ticket sets none, so the repo's default holds.

```ts
function ticketSettings(body: string): { model?: string; effort?: string }
```

## Types

### `BlockedTicket`

One open Ticket's wait on one open blocker outside its Feature.

```ts
interface BlockedTicket {
	// the Ticket that waits
	readonly ticket: Pick<Ticket, 'id' | 'title'>;
	// the open item it is blocked by
	readonly blocker: ItemId;
	// the blocker's Feature, the blocker itself when it is a Feature; null when it has none, or the Tracker cannot tell
	readonly feature: Pick<Feature, 'id' | 'title'> | null;
	// that Feature's open pull request; null when it has none (a merged one has no address to give)
	readonly pull: BlockingPull | null;
	// null when the Tracker has no `featureOf`, or the blocker could not be read: then only the blocker is named, as before
	readonly state: BlockingState | null;
}
```

### `Blocker`

An item a Ticket is blocked by, and whether it is still open.

```ts
interface Blocker {
	readonly id: ItemId;
	readonly open: boolean;
}
```

### `BlockingPull`

A Blocking Feature's open pull request: `reference` as a person writes it (`#520`), and its web address.

```ts
interface BlockingPull {
	readonly reference: string;
	readonly url: string;
}
```

### `BlockingState`

Where a Blocking Feature stands: `no-go`: no Go and no pull request, on its person's Shelf; `queued`: the Go, no pull request yet; `draft`: its pull request is open; `waiting`: it carries needs info or needs a person; `merged-open`: its pull request merged, and the blocking Ticket is still open; `no-feature`: the blocker has no Feature (a lone issue, or a Ticket with no parent).

```ts
type BlockingState = 'no-go' | 'queued' | 'draft' | 'waiting' | 'merged-open' | 'no-feature';
```

### `Feature`

A Feature (GLOSSARY.md): what Nightjar builds into one draft pull request, from its Tickets.

```ts
interface Feature {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// a lone issue: an issue with no sub-issues, built as a Feature of one Ticket, itself
	readonly lone?: true;
}
```

### `ItemId`

An item's id as its Tracker spells it (`42`, `PROJ-123`); Nightjar never reads meaning into it.

```ts
type ItemId = string;
```

### `Signal`

A Signal by its name in the code, whatever the repo calls it on its Tracker (GLOSSARY.md: Signal).

```ts
type Signal = (typeof SIGNALS)[number];
```

### `SignalNames`

The name each Signal goes by on the repo's Tracker: `DEFAULT_SIGNAL_NAMES`, or what `factory.json`'s `signals` renames.

```ts
type SignalNames = Readonly<Record<Signal, string>>;
```

### `Tally`

How many of the checked Tickets meet the Ticket contract (`meet`), of how many (`of`).

```ts
interface Tally {
	readonly meet: number;
	readonly of: number;
}
```

### `Ticket`

A Ticket (GLOSSARY.md): one piece of a Feature, which one Session builds.

```ts
interface Ticket {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	readonly open: boolean;
	readonly signals: readonly Signal[];
	// the Tickets that must be closed or built first
	readonly blockedBy: readonly Blocker[];
}
```

### `TicketChecks`

A Feature's Tickets against the Ticket contract (docs/ticket-contract.md).

```ts
interface TicketChecks {
	// the faults of each open Ticket, in the Tracker's order, by its id; none for one that holds. A closed Ticket is not checked.
	readonly tickets: ReadonlyMap<ItemId, readonly string[]>;
	// the faults of the Feature as a whole
	readonly feature: readonly string[];
}
```

Generated by `npm run reference` from the exports of `src/tickets.ts` and their doc comments. Do not edit.
