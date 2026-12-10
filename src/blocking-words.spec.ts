// The words of a wait on a Blocking Feature, by what `nightjar doctor FEATURE` says of each state, and today's words where the Tracker cannot tell.
import { describe, expect, it } from 'vitest';
import {
	blockingFault,
	blockingHeadline,
	blockingIds,
	blockingLine,
	blockingNextStep,
	blockingStateWords,
	blockingSteps,
	blockingStop,
	type BlockedTicket
} from './blocking-words.js';
import { checkFeatureTickets } from './doctor-feature.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';

const ref = (id: string) => `#${id}`;

const WAITS: BlockedTicket = {
	ticket: { id: '511', title: 'Ours' },
	blocker: '472',
	feature: { id: '471', title: 'Theirs' },
	pull: null,
	state: 'no-go'
};

const PULL = { reference: '#520', url: 'https://code.example/pull/520' };

describe('blockingFault', () => {
	it('names the Blocking Feature, its pull request or that it has none, the state and its Next step', () => {
		const said = (over: Partial<BlockedTicket>) => blockingFault({ ...WAITS, ...over }, ref);
		expect(said({})).toBe(
			'It waits on #472, a Ticket of Feature #471, which has no pull request yet (no Go yet). Next step: give #471 the Go.'
		);
		expect(said({ state: 'queued' })).toBe(
			'It waits on #472, a Ticket of Feature #471, which has no pull request yet (queued). Next step: wait for it, then give the Go again.'
		);
		expect(said({ state: 'draft', pull: PULL })).toBe(
			'It waits on #472, a Ticket of Feature #471, whose pull request is #520 at https://code.example/pull/520 (draft open). Next step: merge #520, then give the Go again.'
		);
		expect(said({ state: 'waiting', pull: PULL })).toBe(
			'It waits on #472, a Ticket of Feature #471, whose pull request is #520 at https://code.example/pull/520 (waits on a person). Next step: see to #471, which waits on a person.'
		);
		expect(said({ state: 'merged-open' })).toBe(
			'It waits on #472, a Ticket of Feature #471, whose pull request merged (merged but #472 still open). Next step: close #472, then give the Go again.'
		);
		expect(said({ feature: null, state: 'no-feature' })).toBe(
			'It waits on #472, which is open (#472 has no Feature). Next step: close #472, then give the Go again.'
		);
	});

	it('says a Ticket blocked by a Feature item waits on that Feature itself', () => {
		expect(blockingFault({ ...WAITS, blocker: '471', state: 'draft', pull: PULL }, ref)).toBe(
			'It waits on Feature #471 itself, whose pull request is #520 at https://code.example/pull/520 (draft open). Next step: merge #520, then give the Go again.'
		);
	});

	it("keeps today's words, naming only the blocker, when no state is known", () => {
		expect(blockingFault({ ...WAITS, feature: null, state: null }, ref)).toBe(
			"It is blocked by #472, which is open and not a Ticket of this Feature, so it waits until that Ticket closes, when its Feature's pull request merges; merge that, then give the Go again."
		);
	});
});

describe('the state and its Next step, in their words', () => {
	it('gives each state the words the drawer shows and the Next step that fits', () => {
		const states = [
			['no-go', 'no Go yet', 'give #471 the Go'],
			['queued', 'queued', 'wait for it, then give the Go again'],
			['draft', 'draft open', 'merge #520, then give the Go again'],
			['waiting', 'waits on a person', 'see to #471, which waits on a person'],
			['merged-open', 'merged but #472 still open', 'close #472, then give the Go again'],
			['no-feature', '#472 has no Feature', 'close #472, then give the Go again']
		] as const;
		for (const [state, words, next] of states) {
			const b: BlockedTicket = { ...WAITS, state, pull: PULL };
			expect([blockingStateWords(b, ref), blockingNextStep(b, ref)]).toEqual([words, next]);
		}
	});
});

describe('blockingLine', () => {
	it('names the Blocking Feature, links its pull request, and gives the state and Next step', () => {
		expect(blockingLine({ ...WAITS, state: 'draft', pull: PULL }, ref)).toBe(
			', a Ticket of Feature #471, whose pull request is [#520](https://code.example/pull/520) (draft open). Next step: merge #520, then give the Go again.'
		);
		expect(blockingLine(WAITS, ref)).toBe(
			', a Ticket of Feature #471, which has no pull request yet (no Go yet). Next step: give #471 the Go.'
		);
		expect(blockingLine({ ...WAITS, feature: null, state: 'no-feature' }, ref)).toBe(
			', which is open (#472 has no Feature). Next step: close #472, then give the Go again.'
		);
	});

	it("keeps today's words when no state is known", () => {
		const today =
			", a Ticket outside this Feature: it closes when its Feature's pull request merges. Merge that, then give the Go again.";
		expect(blockingLine(undefined, ref)).toBe(today);
		expect(blockingLine({ ...WAITS, feature: null, state: null }, ref)).toBe(today);
	});
});

describe('blockingHeadline', () => {
	const other: BlockedTicket = {
		ticket: { id: '512', title: 'Ours too' },
		blocker: '481',
		feature: { id: '480', title: 'Another' },
		pull: null,
		state: 'no-go'
	};

	it('names one Blocking Feature and where it stands, in each state', () => {
		const said = (over: Partial<BlockedTicket>) => blockingHeadline([{ ...WAITS, ...over }], ref);
		expect(said({})).toBe('Waits on Feature #471, which has no Go and no pull request yet.');
		expect(said({ state: 'queued' })).toBe(
			'Waits on Feature #471, which is queued and has no pull request yet.'
		);
		expect(said({ state: 'draft', pull: PULL })).toBe(
			'Waits on Feature #471, whose draft pull request #520 is open.'
		);
		expect(said({ state: 'waiting' })).toBe('Waits on Feature #471, which waits on a person.');
		expect(said({ state: 'merged-open' })).toBe(
			'Waits on Feature #471, whose pull request merged but left #472 open.'
		);
		expect(said({ feature: null, state: 'no-feature' })).toBe(
			'Waits on #472, which has no Feature and must close first.'
		);
		expect(said({ feature: null, state: null })).toBe(
			'Waits on #472, a Ticket outside this Feature.'
		);
	});

	it('names each of several Blocking Features once, with its state', () => {
		const draft: BlockedTicket = { ...WAITS, state: 'draft', pull: PULL };
		expect(blockingHeadline([draft, { ...draft, ticket: other.ticket }, other], ref)).toBe(
			'Waits on 2 other Features: #471 (draft open), #480 (no Go yet).'
		);
		expect(blockingHeadline([draft, { ...other, feature: null, state: 'no-feature' }], ref)).toBe(
			'Waits on Feature #471 (draft open), #481 (no Feature).'
		);
	});

	it('says nothing when nothing waits', () => {
		expect(blockingHeadline([], ref)).toBeNull();
		expect(blockingStop([], ref)).toBeNull();
	});
});

describe('blockingStop', () => {
	it('names the Tickets the build stops at, and what they wait on', () => {
		expect(blockingStop([WAITS], ref)).toBe(
			'The build stops at #511, which waits on Feature #471, which has no Go and no pull request yet.'
		);
		expect(blockingStop([WAITS, { ...WAITS, ticket: { id: '513', title: 'Third' } }], ref)).toBe(
			'The build stops at #511 and #513, which wait on Feature #471, which has no Go and no pull request yet.'
		);
	});
});

describe('blockingSteps and blockingIds', () => {
	it('gives each wait its Next step once, as a sentence, and each Blocking Feature its id once', () => {
		const draft: BlockedTicket = {
			...WAITS,
			ticket: { id: '512', title: 'Ours too' },
			feature: { id: '480', title: 'Another' },
			state: 'draft',
			pull: PULL
		};
		const lone: BlockedTicket = { ...WAITS, blocker: '490', feature: null, state: 'no-feature' };
		expect(blockingSteps([WAITS, WAITS, draft, lone], ref)).toEqual([
			'Give #471 the Go.',
			'Merge #520, then give the Go again.',
			'Close #490, then give the Go again.'
		]);
		expect(blockingIds([WAITS, WAITS, draft, lone])).toEqual(['471', '480', '490']);
	});
});

describe('checkFeatureTickets on a Tracker without featureOf', () => {
	it("says today's words, naming only the blocker", async () => {
		const tracker = new FakeTracker('ann')
			.add({ id: '11', title: 'Theirs' })
			.add({ id: '10', title: 'Other', signals: ['go'], children: ['11'] })
			.add({ id: '2', title: 'Ours', signals: ['ready'], blockedBy: ['11'] })
			.add({ id: '1', title: 'Our Feature', children: ['2'] });
		Reflect.deleteProperty(tracker, 'featureOf');
		const lines: string[] = [];
		await checkFeatureTickets(tracker, '1', [], (line) => lines.push(line), new FakeCodeHost());
		expect(lines).toEqual([
			"#2: It is blocked by #11, which is open and not a Ticket of this Feature, so it waits until that Ticket closes, when its Feature's pull request merges; merge that, then give the Go again."
		]);
	});
});
