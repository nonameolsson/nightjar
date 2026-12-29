// What the Session page's header says of where the Session sits: the fields and links that come from a place, each left out where the place has none.
import { describe, expect, it } from 'vitest';
import type { SessionWhere } from './session-where.js';
import {
	linksHtml,
	sessionLogbookLink as logbookLink,
	whereFields,
	whereHtml
} from './ui-session-head.js';
import { NO_LINKS, type Links } from './ui-links.js';

const nothing: SessionWhere = {
	feature: '261',
	repo: null,
	home: true,
	base: null,
	branch: null,
	build: null,
	building: false,
	attempt: null,
	model: null,
	effort: null,
	commit: null,
	pullUrl: null,
	running: null,
	review: false
};

const links: Links = {
	...NO_LINKS,
	commit: (sha) => `https://example.test/commit/${sha}`,
	compare: (branch, base) => `https://example.test/compare/${base ?? ''}...${branch}`
};

describe('the Logbook link of a Session', () => {
	it('is the Feature’s Logbook, at the Build the Session belongs to where one is known', () => {
		expect(logbookLink('261', null)).toBe('/features/261');
		expect(logbookLink('261', nothing)).toBe('/features/261');
		expect(logbookLink('261', { ...nothing, build: 4 })).toBe('/features/261#build-4');
	});

	it('names the repo for a Session of another repo the run builds in, and not for the Home repo', () => {
		expect(logbookLink('261', { ...nothing, home: false, repo: 'o/other', build: 2 })).toBe(
			'/features/261?repo=o%2Fother#build-2'
		);
		expect(logbookLink('261', { ...nothing, home: true, repo: 'o/app', build: 2 })).toBe(
			'/features/261#build-2'
		);
		// another repo that is not named has only the Home repo's Logbook to go to
		expect(logbookLink('261', { ...nothing, home: false, repo: null })).toBe('/features/261');
	});
});

describe('where a Session sits, as the header says it', () => {
	it('says nothing where the place has nothing', () => {
		expect(whereHtml(nothing, links)).toBe('');
	});

	it('says the effort the ledger line names, Claude Code’s default by name, and leaves it out for an older line', () => {
		const field = (effort: SessionWhere['effort']) =>
			/<dt>Effort<\/dt><dd>(.*?)<\/dd>/.exec(whereHtml({ ...nothing, effort }, links))?.[1];
		expect(field({ value: 'high' })).toBe('<code>high</code>');
		expect(field({ value: 'default' })).toBe("Claude Code's default");
		expect(field({ value: null })).toBeUndefined();
		expect(field(null)).toBeUndefined();
	});

	it('names the login of the Login pool the Session runs on, and leaves it out with none', () => {
		expect(whereHtml({ ...nothing, login: '<home>' }, links)).toContain(
			'<dt>Login</dt><dd><code>&#60;home&#62;</code></dd>'
		);
		expect(whereHtml({ ...nothing, login: null, repo: 'o/app' }, links)).not.toContain('Login');
	});

	it('says each field it has, in words, as text and never as markup', () => {
		const html = whereHtml(
			{
				...nothing,
				repo: 'o/<app>',
				base: 'main',
				branch: 'factory/261-logbook',
				build: 4,
				attempt: 3,
				model: 'claude-sonnet-5-5'
			},
			links
		);
		expect(html).toContain('<dt>Repo</dt><dd><code>o/&#60;app&#62;</code></dd>');
		expect(html).toContain('<dt>Base</dt><dd><code>main</code></dd>');
		expect(html).toContain('<dt>Branch</dt><dd><code>factory/261-logbook</code></dd>');
		expect(html).toContain('<dt>Build</dt><dd>4th Build</dd>');
		expect(html).toContain('<dt>Try</dt><dd>3rd try</dd>');
		expect(html).toContain('<dt>Model</dt><dd><code>claude-sonnet-5-5</code></dd>');
		expect(html).not.toContain('<a ');
	});

	it('says a Build in flight is building', () => {
		expect(whereHtml({ ...nothing, build: 2, building: true }, links)).toContain(
			'<dt>Build</dt><dd>2nd Build (building)</dd>'
		);
	});

	it('links the commit by its first seven characters, and the draft pull request', () => {
		const html = whereHtml(
			{ ...nothing, commit: '0123456789abcdef', pullUrl: 'https://example.test/pull/9' },
			links
		);
		expect(html).toContain('href="https://example.test/commit/0123456789abcdef"');
		expect(html).toContain('Open the commit <code>0123456</code>');
		expect(html).toContain('href="https://example.test/pull/9"');
		expect(html).toContain('>Open the draft pull request</a>');
		// every link opens in a tab that cannot reach back
		expect(html.match(/target="_blank" rel="noreferrer noopener"/g)).toHaveLength(2);
	});

	it('puts the draft’s facts, worst first, after its link, with the marks every view draws', () => {
		const draft = { ...nothing, pullUrl: 'https://example.test/pull/9' };
		const shown = whereHtml({ ...draft, pullFacts: ['conflict', 'green'] }, links);
		expect(shown).toMatch(
			/>Open the draft pull request<\/a><span class="pfs"><span class="pf cf">[^]*conflict<\/span> <span class="pf chk green">[^]*Pull checks green<\/span><\/span>/
		);
		// none read, or none that has a mark: the link alone
		expect(whereHtml(draft, links)).not.toContain('class="pfs"');
		expect(whereHtml({ ...draft, pullFacts: [] }, links)).not.toContain('class="pfs"');
	});

	it('links the branch’s compare view only while the Build runs', () => {
		const place = { ...nothing, branch: 'factory/261-logbook', base: 'main', build: 1 };
		const building = whereHtml({ ...place, building: true }, links);
		expect(building).toContain('href="https://example.test/compare/main...factory/261-logbook"');
		expect(building).toContain('Compare the Feature&#39;s branch');
		expect(whereHtml({ ...place, building: false }, links)).not.toContain('/compare/');
	});

	it('leaves out a link whose address the page does not know, or that is no web address', () => {
		const place = {
			...nothing,
			commit: '0123456789abcdef',
			pullUrl: 'javascript:alert(1)',
			branch: 'b',
			building: true
		};
		// no Code host page: no commit link and no compare view
		expect(whereHtml(place, NO_LINKS)).not.toContain('<a ');
		const unsafe: Links = { ...links, commit: () => 'javascript:alert(2)', compare: () => null };
		expect(whereHtml(place, unsafe)).not.toContain('<a ');
		expect(whereHtml(place, unsafe)).not.toContain('javascript:');
	});
});

describe('where a Session sits, field by field', () => {
	it('names each field it has, in the header’s order, for a page that says the ones two tries share once', () => {
		const fields = whereFields({ ...nothing, repo: 'o/app', branch: 'factory/261', attempt: 2 });
		expect(fields.map(([name]) => name)).toEqual(['Repo', 'Branch', 'Try']);
		expect(fields[2]?.[1]).toBe('<div><dt>Try</dt><dd>2nd try</dd></div>');
		expect(whereFields(nothing)).toEqual([]);
	});

	it('leaves the draft pull request out of the links when asked, as two tries link it once', () => {
		const where = {
			...nothing,
			commit: '0123456789abcdef',
			pullUrl: 'https://example.test/pull/9'
		};
		expect(linksHtml(where, links)).toContain('Open the draft pull request');
		const without = linksHtml(where, links, false);
		expect(without).not.toContain('Open the draft pull request');
		expect(without).toContain('Open the commit');
	});
});
