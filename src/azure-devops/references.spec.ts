import { describe, expect, it } from 'vitest';
import { referencesIn } from './references.js';

describe('referencesIn', () => {
	it('finds each work item a text refers to, once, in the order they first appear', () => {
		expect(referencesIn('See #12, then AB#7. Not #12 again; ab#30.', 'contoso')).toEqual([
			'12',
			'7',
			'30'
		]);
	});

	it("reads a link of this organization's own, and no other organization's", () => {
		const text = [
			'https://dev.azure.com/contoso/Fabrikam/_workitems/edit/5',
			'https://dev.azure.com/Contoso/Fabrikam%20Fiber/_workitems/edit/6?fullScreen=true',
			'https://dev.azure.com/other/Fabrikam/_workitems/edit/7',
			'https://dev.azure.com/contoso/Fabrikam/_git/repo/pullrequest/8'
		].join(' and ');
		expect(referencesIn(text, 'contoso')).toEqual(['5', '6']);
	});

	it('leaves out what only looks like a reference', () => {
		expect(referencesIn('abc#12 &#39; #0 #012 # 5 #x1 a/b/#3', 'contoso')).toEqual([]);
	});

	it('reads one that ends a sentence or sits in markdown', () => {
		expect(referencesIn('(#3) **AB#4**, `#5`.\n- #6\n#7', 'contoso')).toEqual([
			'3',
			'4',
			'5',
			'6',
			'7'
		]);
	});

	it('takes an organization name literally, so its dot is no wildcard', () => {
		expect(
			referencesIn(
				'https://dev.azure.com/oxapp/P/_workitems/edit/1 https://dev.azure.com/o.app/P/_workitems/edit/2',
				'o.app'
			)
		).toEqual(['2']);
	});

	it('finds nothing in a text with no reference', () => {
		expect(referencesIn('', 'contoso')).toEqual([]);
		expect(referencesIn('Nothing to see.', 'contoso')).toEqual([]);
	});
});
