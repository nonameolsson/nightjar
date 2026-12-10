// The words of a wait on a Blocking Feature, by what `nightjar doctor FEATURE` says of each state, and today's words where the Tracker cannot tell.
import { describe, expect, it } from 'vitest';
import {
	blockingFault,
	blockingNextStep,
	blockingStateWords,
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
