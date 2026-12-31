import { describe, expect, it } from 'vitest';
import type { HandBackStep } from './cause.js';
import type { OpenIssue } from './status-shape.js';
import { answerKey, picksAreEnough, stepsHolding, stepStands, tripKey } from './step-state.js';

// which step holds the Go, in the words a held Go says, is ui-feature.spec.ts's (`goWaitsFor`)
const question: OpenIssue = {
	text: 'Keep it?',
	fix: 'person',
	question: 'q1',
	choices: [{ letter: 'A', label: 'Yes', consequence: 'It stays.', recommended: true }]
};
const review: HandBackStep = { cause: 'review', issues: [0] };
const tripwire: HandBackStep = {
	cause: 'tripwire',
	tripwires: [
		{ file: 'package.json', content: 'a' },
		{ file: 'factory.json', content: 'b' }
	]
};
const calls = (made: Record<string, 'keep' | 'undo'>) => ({
	called: new Set(Object.keys(made)),
	calls: new Map(
		Object.entries(made).map(([file, call]) => [
			file,
			{ call, by: 'ann', at: '2026-01-01T10:00:00.000Z' }
		])
	)
});

describe('where a Hand-back step stands', () => {
	it('is done for a Review once each of the person’s issues has a pick', () => {
		expect(stepStands(review, [question], {})).toBe('todo');
		expect(stepStands(review, [question], { picked: null })).toBe('todo');
		expect(stepStands(review, [question], { picked: new Set(['q1']) })).toBe('done');
		// an issue with no Choices has no pick, and is done once the page posted the person's words on it
		const words: OpenIssue = { text: 'Say why', fix: 'person' };
		const both = (...picked: string[]) =>
			stepStands({ cause: 'review' }, [question, words], { picked: new Set(picked) });
		expect(both('q1')).toBe('todo');
		expect(both('q1', answerKey({ ...words, path: 'src/a.ts' }))).toBe('todo');
		expect(both('q1', answerKey(words))).toBe('done');
	});

	it('is done for a Tripwire once every file is kept, and asked for once one is to undo', () => {
		expect(stepStands(tripwire, [], calls({ 'package.json': 'keep' }))).toBe('todo');
		expect(
			stepStands(tripwire, [], calls({ 'package.json': 'keep', 'factory.json': 'keep' }))
		).toBe('done');
		expect(
			stepStands(tripwire, [], calls({ 'package.json': 'keep', 'factory.json': 'undo' }))
		).toBe('asked');
	});

	it('is to do for any other step, which only a build can settle', () => {
		expect(stepStands({ cause: 'note' }, [], {})).toBe('todo');
	});
});

describe('what a Tripwire is told apart by', () => {
	it('is its file and the content asked about, a deleted file from any content too', () => {
		const at = (file: string, content: string | null) => tripKey({ file, content });
		expect(at('package.json', 'a')).toBe(at('package.json', 'a'));
		const keys = [
			at('package.json', 'a'),
			at('package.json', 'b'),
			at('package.json', null),
			at('factory.json', 'a')
		];
		expect(new Set(keys).size).toBe(4);
	});
});

describe('the steps that hold the Go', () => {
	it('are those the person can settle here, but for a lone Tripwire', () => {
		expect(stepsHolding([review, tripwire, { cause: 'note' }], [question])).toEqual([
			review,
			tripwire
		]);
		expect(stepsHolding([tripwire], [])).toEqual([]);
		expect(stepsHolding([review, tripwire], [question], { picked: null, called: null })).toEqual(
			[]
		);
	});
});

describe('picks that move the Feature on with no Go', () => {
	it('are so under a watching run, with no Go on, a Choice on every issue and a Feedback round left', () => {
		const watching = { watching: true };
		expect(picksAreEnough([question], watching)).toBe(true);
		expect(picksAreEnough([question], {})).toBe(false);
		expect(picksAreEnough([question], { watching: true, on: true })).toBe(false);
		expect(picksAreEnough([question, { text: 'Say why', fix: 'person' }], watching)).toBe(false);
		expect(picksAreEnough([question], watching, { used: 4, limit: 5 })).toBe(true);
		expect(picksAreEnough([question], watching, { used: 5, limit: 5 })).toBe(false);
		expect(picksAreEnough([], watching)).toBe(false);
	});
});
