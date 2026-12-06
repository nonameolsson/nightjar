import { describe, expect, it } from 'vitest';
import { referencesIn } from './references.js';

describe('referencesIn', () => {
	it('finds each issue a text refers to, once, in the order they first appear', () => {
		expect(referencesIn('See #12, then #7. Not #12 again; #30.', 'o/app')).toEqual([
			'12',
			'7',
			'30'
		]);
	});

	it("reads this repo's own spelling, qualified or as a link, and no other repo's", () => {
		const text = [
			'o/app#4',
			'https://github.com/o/app/issues/5#issuecomment-99',
			'https://github.com/o/app/pull/6',
			'O/App#8',
			'other/repo#9',
			'https://github.com/other/repo/issues/10'
		].join(' and ');
		expect(referencesIn(text, 'o/app')).toEqual(['4', '5', '6', '8']);
	});

	it('leaves out what only looks like a reference', () => {
		expect(referencesIn('abc#12 &#39; #0 #012 # 5 #x1 a/b/#3', 'o/app')).toEqual([]);
	});

	it('reads one that ends a sentence or sits in markdown', () => {
		expect(referencesIn('(#3) **#4**, `#5`.\n- #6\n#7', 'o/app')).toEqual([
			'3',
			'4',
			'5',
			'6',
			'7'
		]);
	});

	it('takes a repo name literally, so its dot is no wildcard', () => {
		expect(referencesIn('https://github.com/oxapp/issues/1 o/a.p#2', 'o/a.p')).toEqual(['2']);
	});

	it('finds nothing in a text with no reference', () => {
		expect(referencesIn('', 'o/app')).toEqual([]);
		expect(referencesIn('Nothing to see.', 'o/app')).toEqual([]);
	});
});
