import { describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import type { Decision, LogbookEntry } from './logbook.js';
import { statusNoteText } from './status-note.js';
import type { HandBackStep, OpenIssue } from './status-shape.js';
import { answerKey } from './step-state.js';
import { handedSteps, noteStepsOf, openStepsOf, settledSteps, tickSteps } from './step-ticks.js';

const PULL = 'https://github.com/o/app/pull/9';
const OPEN: readonly OpenIssue[] = [
	{
		axis: 'spec',
		text: 'Keep or delete it?',
		path: 'README.md',
		fix: 'person',
		question: 'q1',
		replyUrl: `${PULL}#issuecomment-1`,
		decision: 1
	},
	{ axis: 'spec', text: 'Or this?', path: 'README.md', fix: 'person', question: 'q2' }
];
const STEPS: readonly HandBackStep[] = [
	{ cause: 'review', issues: [0, 1] },
	{
		cause: 'tripwire',
		tripwires: [
			{ file: 'package.json', content: 'a' },
			{ file: 'factory.json', content: 'b' }
		]
	}
];

const AT = '2026-12-18T00:00:00Z';
const entry = (decision: Decision): LogbookEntry => ({ at: AT, feature: '1', ...decision });
const HANDED = entry({
	kind: 'handed',
	to: 'human',
	why: 'w',
	steps: [...STEPS],
	open: [...OPEN]
});
const BUILT_AGAIN = entry({
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/1',
	base: 'main',
	workflow: null
});
const call = (file: string) =>
	entry({ kind: 'tripwireCall', file, content: 'a', call: 'undo', by: 'ann' });

// a Feature whose Status note lists the two steps
async function noted() {
	const tracker = new FakeTracker();
	tracker.add({ id: '1', title: 'One' });
	await tracker.statusNote(
		'1',
		statusNoteText({
			state: 'waiting',
			sentence: 'Its Review left 2 issues.',
			steps: noteStepsOf(STEPS, { feature: '1', pull: PULL, open: OPEN }),
			tickets: [],
			pull: { url: PULL },
			next: null,
			earlier: [],
			logbook: { feature: '1', session: null }
		})
	);
	const tick = (entries: readonly LogbookEntry[], picked: readonly string[] = []) =>
		tickSteps({
			tracker,
			feature: '1',
			entries,
			picked: () => Promise.resolve(new Set(picked))
		});
	const boxes = () => (tracker.note('1') ?? '').match(/[☐☑]/g);
	return { tracker, tick, boxes };
}

describe("a hand-back's steps as its Status note lists them", () => {
	it('links each step to the page and to where the Tracker shows it', () => {
		const [review, tripwire] = noteStepsOf(STEPS, { feature: '1', pull: PULL, open: OPEN });
		expect(review?.act).toBe('http://127.0.0.1:4545/features/1');
		expect(review?.read).toEqual([{ text: 'Decision 1', url: `${PULL}#issuecomment-1` }]);
		expect(tripwire?.read.map((l) => l.text)).toEqual([
			'Change to `package.json`',
			'Change to `factory.json`'
		]);
		expect(tripwire?.read[0]?.url).toMatch(`${PULL}/files#diff-`);
	});

	it('keeps the line the Hand-back comment has for each step, in the same order', () => {
		const at = { feature: '1', pull: PULL, open: OPEN };
		const said = ['Answer the questions.', 'Keep or undo the changes.'];
		expect(noteStepsOf(STEPS, { ...at, said }).map((s) => s.said)).toEqual(said);
		expect(noteStepsOf(STEPS, at).some((s) => 'said' in s)).toBe(false);
	});

	it('says what each waiting step still asks: the questions with no pick, the files with no call, name or change', async () => {
		const handed = handedSteps([HANDED, call('package.json')]);
		if (handed === null) throw new Error('no hand-back');
		const asks = (over: { picked?: string[]; named?: string; since?: string[] } = {}) =>
			openStepsOf(STEPS, handed, {
				picked: () => Promise.resolve(new Set(over.picked)),
				named: (file) => file === over.named,
				branch: () =>
					Promise.resolve({
						changed: [{ file: 'factory.json', content: 'b' }],
						since: new Set(over.since)
					})
			});
		expect(await asks()).toEqual([
			{ cause: 'review', questions: 2 },
			{ cause: 'tripwire', files: ['factory.json'] }
		]);
		expect(await asks({ picked: ['q1'], named: 'factory.json' })).toEqual([
			{ cause: 'review', questions: 1 },
			{ cause: 'tripwire', files: [] }
		]);
		expect((await asks({ since: ['README.md'] }))[0]).toEqual({ cause: 'review', questions: 0 });
	});

	it('links the pull request where there is nothing nearer', () => {
		const [check] = noteStepsOf([{ cause: 'check' }], { feature: '1', pull: PULL });
		expect(check?.read).toEqual([{ text: 'Read it on the pull request', url: PULL }]);
	});

	it('ticks a Review once every issue has a pick, and a Tripwire once every file has a call', async () => {
		const { tick, boxes } = await noted();
		expect(await tick([HANDED, call('package.json')], ['q1'])).toBe(false);
		expect(boxes()).toEqual(['☐', '☐']);

		expect(await tick([HANDED, call('package.json')], ['q1', 'q2'])).toBe(true);
		expect(boxes()).toEqual(['☑', '☐']);

		expect(await tick([HANDED, call('package.json'), call('factory.json')])).toBe(true);
		expect(boxes()).toEqual(['☑', '☑']);
	});

	it('ticks a Review whose issue with no Choices has its answer in words', async () => {
		const { tick, boxes } = await noted();
		const words: OpenIssue = { text: 'Say why.', fix: 'person' };
		const handed = entry({
			kind: 'handed',
			to: 'human',
			why: 'w',
			steps: [...STEPS],
			open: [...OPEN.slice(0, 1), words]
		});
		expect(await tick([handed], ['q1'])).toBe(false);
		expect(await tick([handed], ['q1', answerKey(words)])).toBe(true);
		expect(boxes()).toEqual(['☑', '☐']);
	});

	it('neither holds the Go for a Review nor calls it done while an issue with no Choices is left', async () => {
		const settled = (open: readonly OpenIssue[], picked: readonly string[]) => {
			const handed = handedSteps([
				entry({ kind: 'handed', to: 'human', why: 'w', steps: [...STEPS], open: [...open] })
			]);
			if (handed === null) throw new Error('no steps');
			return settledSteps(handed, {
				picked: () => Promise.resolve(new Set(picked)),
				named: () => true,
				branch: () => Promise.resolve({ changed: [], since: new Set<string>() })
			});
		};
		const [first, second] = OPEN;
		if (first === undefined || second === undefined) throw new Error('no issues');
		const { question: _none, ...plain } = second;

		// the Tripwire is done, as a Ticket names its files
		expect(await settled([first, plain], ['q1'])).toEqual({
			waiting: [],
			done: new Set(['tripwire'])
		});
		expect((await settled([first, plain], [])).waiting).toEqual([STEPS[0]]);
		expect((await settled(OPEN, ['q1', 'q2'])).done).toEqual(new Set(['review', 'tripwire']));
	});

	it('loses no tick when two are made at once', async () => {
		const { tick, boxes } = await noted();
		await Promise.all([
			tick([HANDED], ['q1', 'q2']),
			tick([HANDED, call('package.json'), call('factory.json')])
		]);
		expect(boxes()).toEqual(['☑', '☑']);
	});

	it('counts no call made before the build that handed the Feature back', async () => {
		const { tick } = await noted();
		const before = [call('package.json'), call('factory.json')];
		expect(await tick([...before, BUILT_AGAIN, HANDED])).toBe(false);
	});

	it('writes nothing where no note is its own, as writing would post a new comment', async () => {
		const tracker = new FakeTracker();
		tracker.add({ id: '1', title: 'One' });
		const wrote = await tickSteps({
			tracker,
			feature: '1',
			entries: [HANDED],
			picked: () => Promise.resolve(new Set(['q1', 'q2']))
		});
		expect(wrote).toBe(false);
		expect(tracker.note('1')).toBeUndefined();
	});
});
