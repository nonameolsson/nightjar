import { describe, expect, it } from 'vitest';
import { namesRepo, repoLine, repoOf, skipWhy } from './repo-line.js';

describe('the **Repo:** line', () => {
	it('reads back the repo it writes', () => {
		expect(repoOf(`A Feature.\n\n${repoLine('contoso/Fabrikam/app')}\n`)).toEqual({
			repo: 'contoso/Fabrikam/app'
		});
	});

	it('takes the line in any case, with or without the bold or backticks', () => {
		for (const line of ['**Repo:** o/app', 'repo: o/app', '**REPO:**   o/app  ', 'Repo: `o/app`']) {
			expect(repoOf(line), line).toEqual({ repo: 'o/app' });
		}
	});

	it('is null when the body has no such line, and never reads the Sweep’s **Repos:** line', () => {
		expect(repoOf('A Feature for no repo.\n\nA report on the repo: none.')).toBeNull();
		expect(repoOf('**Repos:** o/a, o/b')).toBeNull();
	});

	it('is a fault when the line names no repo or something that is no repo name', () => {
		expect(repoOf('**Repo:**')).toEqual({ fault: 'its `**Repo:**` line names no repo' });
		for (const bad of ['a b', 'a/b/c/d', 'a//b', '/a', 'a/']) {
			expect(repoOf(`**Repo:** ${bad}`), bad).toHaveProperty('fault');
		}
	});
});

describe('which repo a name is', () => {
	it('is the whole name or its last parts, whatever the case', () => {
		expect(namesRepo('contoso/Fabrikam/app', 'contoso/fabrikam/App')).toBe(true);
		expect(namesRepo('fabrikam/app', 'contoso/fabrikam/app')).toBe(true);
		expect(namesRepo('app', 'contoso/fabrikam/app')).toBe(true);
		expect(namesRepo('o/app', 'o/app')).toBe(true);
	});

	it('is not another repo, nor a name that ends part-way through a part', () => {
		expect(namesRepo('other', 'contoso/fabrikam/app')).toBe(false);
		expect(namesRepo('pp', 'contoso/fabrikam/app')).toBe(false);
		expect(namesRepo('o/other', 'o/app')).toBe(false);
		expect(namesRepo('x/contoso/fabrikam/app', 'contoso/fabrikam/app')).toBe(false);
	});
});

describe('when a run skips a Feature', () => {
	const own = 'o/app';

	it('does not for a body with no line, a line naming the run’s repo, or a line naming no repo', () => {
		expect(skipWhy('No line.', own)).toBeNull();
		expect(skipWhy('**Repo:** o/app', own)).toBeNull();
		// the build hands this one back with the fault
		expect(skipWhy('**Repo:**', own)).toBeNull();
	});

	it('does for a line naming another repo, with a reason that names both', () => {
		expect(skipWhy('**Repo:** o/other', own)).toBe(
			'its `**Repo:**` line names `o/other`, and this run builds in `o/app`'
		);
	});

	it('never skips when the run does not know its repo’s name', () => {
		expect(skipWhy('**Repo:** o/other', null)).toBeNull();
	});
});
