import { describe, expect, it } from 'vitest';
import { readHandbook } from './handbook.js';

// The Learn group of the shipped Handbook: its Articles in the order a reader needs them (#1298), each one Article's slug.
const LEARN_SO_FAR = [
	'features-and-tickets',
	'signals-and-the-go',
	'one-build',
	'the-cause',
	'watching',
	'spending-and-waiting',
	'talk-back',
	'the-review'
];

describe('the Handbook’s Learn group', () => {
	it('lists the Learn Articles in reading order, The Review after Talk back on the draft', () => {
		const learn = readHandbook().groups.find((g) => g.name === 'Learn');
		const slugs = (learn?.items ?? []).map((i) => i.slug);
		expect(slugs.filter((s) => LEARN_SO_FAR.includes(s))).toEqual(LEARN_SO_FAR);
		expect(learn?.items.find((i) => i.slug === 'talk-back')?.title).toBe('Talk back on the draft');
		expect(learn?.items.find((i) => i.slug === 'the-review')?.title).toBe('The Review');
	});
});
