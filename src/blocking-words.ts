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

// What the blocker is, its Blocking Feature, that Feature's pull request or that it has none, the state and the Next step, after the blocker is named: `, a Ticket of Feature #471, which has no pull request yet (no Go yet). Next step: give #471 the Go.`. `pull` says the pull request as the place shows it: with its address, or as a link. `b.state` is known.
function waitTail(
	b: BlockedTicket & { readonly state: BlockingState },
	ref: Ref,
	pull: (p: BlockingPull) => string
): string {
	const said = `(${blockingStateWords(b, ref)}). Next step: ${blockingNextStep(b, ref)}.`;
	if (b.feature === null) return `, which is open ${said}`;
	const feature = `Feature ${ref(b.feature.id)}`;
	const what = b.feature.id === b.blocker ? `${feature} itself` : `a Ticket of ${feature}`;
	const its =
		b.pull !== null
			? `whose pull request is ${pull(b.pull)}`
			: b.state === 'merged-open'
				? 'whose pull request merged'
				: 'which has no pull request yet';
	return `, ${what}, ${its} ${said}`;
}

const known = (b: BlockedTicket): b is BlockedTicket & { readonly state: BlockingState } =>
	b.state !== null;

// The fault of the waiting Ticket, as `nightjar doctor FEATURE` and the drawer's tally show it: the blocker, its Blocking Feature, that Feature's pull request or that it has none, the state and the Next step. With no state known, only the blocker, as before the reader.
export function blockingFault(b: BlockedTicket, ref: Ref): string {
	const blocker = ref(b.blocker);
	if (!known(b)) {
		return `It is blocked by ${blocker}, which is open and not a Ticket of this Feature, so it waits until that Ticket closes, when its Feature's pull request merges; merge that, then give the Go again.`;
	}
	// a Ticket blocked by a Feature item waits on that Feature itself, which names it once
	const who = b.feature !== null && b.feature.id === b.blocker ? '' : blocker;
	const tail = waitTail(b, ref, (p) => `${p.reference} at ${p.url}`);
	return `It waits on ${who === '' ? tail.slice(2) : `${who}${tail}`}`;
}

// What a waiting line of the comment, the Status note and the draft pull request says after "blocked by #472" of a Ticket that waits outside its Feature: its Blocking Feature, that Feature's pull request (linked) or "no pull request yet", the state and the Next step. With no state known (`b` undefined, or a Tracker without `featureOf`), only that the blocker is outside, as before the reader.
export function blockingLine(b: BlockedTicket | undefined, ref: Ref): string {
	if (b === undefined || !known(b)) {
		return ", a Ticket outside this Feature: it closes when its Feature's pull request merges. Merge that, then give the Go again.";
	}
	return waitTail(b, ref, (p) => `[${p.reference}](${p.url})`);
}

// What the waits are on, each Blocking Feature once and each blocker with no Feature once, in the order first named: "Feature #471, which has no Go and no pull request yet", "2 other Features: #471 (draft open), #480 (no Go yet)". Null when nothing waits.
function waitedOn(blocked: readonly BlockedTicket[], ref: Ref): string | null {
	if (blocked.length === 0) return null;
	const features = new Map<ItemId, BlockedTicket>();
	const loose = new Map<ItemId, BlockedTicket>();
	for (const b of blocked) {
		if (b.feature !== null && b.state !== null) {
			if (!features.has(b.feature.id)) features.set(b.feature.id, b);
		} else if (!loose.has(b.blocker)) loose.set(b.blocker, b);
	}
	const [one] = [...features.entries()];
	const [lone] = [...loose.values()];
	if (features.size === 1 && loose.size === 0 && one !== undefined) {
		return `Feature ${ref(one[0])}, ${standsClause(one[1], ref)}`;
	}
	if (features.size === 0 && loose.size === 1 && lone !== undefined) {
		return lone.state === 'no-feature'
			? `${ref(lone.blocker)}, which has no Feature and must close first`
			: `${ref(lone.blocker)}, a Ticket outside this Feature`;
	}
	const featureParts = [...features.entries()].map(
		([id, b]) => `${ref(id)} (${blockingStateWords(b, ref)})`
	);
	const looseParts = [...loose.values()].map(
		(b) => `${ref(b.blocker)} (${b.state === 'no-feature' ? 'no Feature' : 'outside this Feature'})`
	);
	if (looseParts.length === 0) {
		return `${String(features.size)} other Features: ${featureParts.join(', ')}`;
	}
	if (featureParts.length === 0) return looseParts.join(', ');
	return [...featureParts.map((p) => `Feature ${p}`), ...looseParts].join(', ');
}

// Where one Blocking Feature stands, as a clause after its name.
function standsClause(b: BlockedTicket, ref: Ref): string {
	switch (b.state) {
		case 'no-go':
			return 'which has no Go and no pull request yet';
		case 'queued':
			return 'which is queued and has no pull request yet';
		case 'draft':
			return b.pull === null
				? 'whose draft pull request is open'
				: `whose draft pull request ${b.pull.reference} is open`;
		case 'waiting':
			return 'which waits on a person';
		case 'merged-open':
			return `whose pull request merged but left ${ref(b.blocker)} open`;
		case 'no-feature':
		case null:
			return blockingStateWords(b, ref);
	}
}

// The headline of a Feature that waits on Blocking Features, which names each with where it stands: "Waits on Feature #471, which has no Go and no pull request yet." or "Waits on 2 other Features: #471 (draft open), #480 (no Go yet).". Null when nothing waits.
export function blockingHeadline(blocked: readonly BlockedTicket[], ref: Ref): string | null {
	const on = waitedOn(blocked, ref);
	return on === null ? null : `Waits on ${on}.`;
}

// What a build that goes on says of where it will stop: the Tickets that wait, and what on. "The build stops at #9, which waits on Feature #471, whose draft pull request #520 is open.". Null when nothing waits.
export function blockingStop(blocked: readonly BlockedTicket[], ref: Ref): string | null {
	const on = waitedOn(blocked, ref);
	if (on === null) return null;
	const tickets = [...new Set(blocked.map((b) => b.ticket.id))].map(ref);
	const named =
		tickets.length === 1
			? (tickets[0] ?? '')
			: `${tickets.slice(0, -1).join(', ')} and ${tickets.at(-1) ?? ''}`;
	return `The build stops at ${named}, which ${tickets.length === 1 ? 'waits' : 'wait'} on ${on}.`;
}

// The Next step lines of a Feature handed back for its Blocking Features: each wait's own step, once, as a sentence.
export function blockingSteps(blocked: readonly BlockedTicket[], ref: Ref): string[] {
	const steps = blocked.map((b) => {
		const step = blockingNextStep(b, ref);
		return `${step.charAt(0).toUpperCase()}${step.slice(1)}.`;
	});
	return [...new Set(steps)];
}

// The ids the hand-back records as its Blocking Features, each once: each wait's Blocking Feature, or the blocker itself when it has none or the Tracker cannot tell.
export function blockingIds(blocked: readonly BlockedTicket[]): ItemId[] {
	return [...new Set(blocked.map((b) => b.feature?.id ?? b.blocker))];
}
