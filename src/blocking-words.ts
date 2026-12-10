// What a wait on a Blocking Feature is (GLOSSARY.md), as src/blocking-features.ts reads it, and the one place its words are: the state in plain words, the Next step that fits it, and the fault `nightjar doctor FEATURE` and the drawer's tally show. Nothing else words them. It loads no Adapter, as @nonameolsson/nightjar/tickets exports the check that uses it.
import type { Feature, ItemId, Ticket } from './tracker.js';

// Where a Blocking Feature stands:
// `no-go`: no Go and no pull request, on its person's Shelf;
// `queued`: the Go, no pull request yet;
// `draft`: its pull request is open;
// `waiting`: it carries needs info or needs a person;
// `merged-open`: its pull request merged, and the blocking Ticket is still open;
// `no-feature`: the blocker has no Feature (a lone issue, or a Ticket with no parent).
export type BlockingState = 'no-go' | 'queued' | 'draft' | 'waiting' | 'merged-open' | 'no-feature';

// A Blocking Feature's open pull request: `reference` as a person writes it (`#520`), and its web address.
export interface BlockingPull {
	readonly reference: string;
	readonly url: string;
}

// One open Ticket's wait on one open blocker outside its Feature.
export interface BlockedTicket {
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

// `ref` spells an item's id as the Tracker does.
type Ref = (id: ItemId) => string;

// The state in plain words, as the drawer shows it beside the Blocking Feature; empty when it is not known.
export function blockingStateWords(b: BlockedTicket, ref: Ref): string {
	switch (b.state) {
		case 'no-go':
			return 'no Go yet';
		case 'queued':
			return 'queued';
		case 'draft':
			return 'draft open';
		case 'waiting':
			return 'waits on a person';
		case 'merged-open':
			return `merged but ${ref(b.blocker)} still open`;
		case 'no-feature':
			return `${ref(b.blocker)} has no Feature`;
		case null:
			return '';
	}
}

// The Next step that fits the state: what a person does so the waiting Ticket can be built.
export function blockingNextStep(b: BlockedTicket, ref: Ref): string {
	const feature = b.feature === null ? 'its Feature' : ref(b.feature.id);
	switch (b.state) {
		case 'no-go':
			return `give ${feature} the Go`;
		case 'queued':
			return 'wait for it, then give the Go again';
		case 'draft':
			return `merge ${b.pull?.reference ?? 'its pull request'}, then give the Go again`;
		case 'waiting':
			return `see to ${feature}, which waits on a person`;
		case 'merged-open':
		case 'no-feature':
			return `close ${ref(b.blocker)}, then give the Go again`;
		case null:
			return "merge its Feature's pull request, then give the Go again";
	}
}

// The fault of the waiting Ticket, as `nightjar doctor FEATURE` and the drawer's tally show it: the blocker, its Blocking Feature, that Feature's pull request or that it has none, the state and the Next step. With no state known, only the blocker, as before the reader.
export function blockingFault(b: BlockedTicket, ref: Ref): string {
	const blocker = ref(b.blocker);
	if (b.state === null) {
		return `It is blocked by ${blocker}, which is open and not a Ticket of this Feature, so it waits until that Ticket closes, when its Feature's pull request merges; merge that, then give the Go again.`;
	}
	const said = `(${blockingStateWords(b, ref)}). Next step: ${blockingNextStep(b, ref)}.`;
	if (b.feature === null) return `It waits on ${blocker}, which is open ${said}`;
	const feature = `Feature ${ref(b.feature.id)}`;
	const who =
		b.feature.id === b.blocker ? `${feature} itself` : `${blocker}, a Ticket of ${feature}`;
	const pull =
		b.pull !== null
			? `whose pull request is ${b.pull.reference} at ${b.pull.url}`
			: b.state === 'merged-open'
				? 'whose pull request merged'
				: 'which has no pull request yet';
	return `It waits on ${who}, ${pull} ${said}`;
}
