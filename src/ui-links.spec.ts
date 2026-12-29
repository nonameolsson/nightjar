import { describe, expect, it } from 'vitest';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import {
	conflictFixes,
	endedInHtml,
	fileDiffHref,
	linksFor,
	namedId,
	NO_LINKS,
	ticketId,
	ticketIdHtml
} from './ui-links.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const inRepo = (config: unknown, origin: string | null = null) => {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-links-'));
	try {
		writeFileSync(join(root, 'factory.json'), JSON.stringify(config));
		return linksFor(root, origin);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
};

describe('the conflicts a Conflict fix takes', () => {
	const taken = (config: unknown) => {
		const root = mkdtempSync(join(tmpdir(), 'nightjar-links-'));
		try {
			writeFileSync(join(root, 'factory.json'), JSON.stringify(config));
			return conflictFixes(root, ['https://github.com/o/app/pull/7']);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	};
	const config = {
		tracker: { type: 'github', repo: 'o/app' },
		codeHost: { type: 'github', repo: 'o/app' },
		check: 'npm test',
		allowedCommands: ['npm test']
	};

	it('are the ones it may take, only where factory.json turns conflicts on', () => {
		const on = taken({ ...config, conflicts: { enabled: true } });
		expect(on('https://github.com/o/app/pull/7')).toBe(true);
		expect(on('https://github.com/o/app/pull/8')).toBe(false);
		for (const off of [config, { ...config, conflicts: { enabled: false } }, 'not a config'])
			expect(taken(off)('https://github.com/o/app/pull/7')).toBe(false);
	});
});

describe('page links', () => {
	it('names an id’s kind inside its link where asked, so the link is wide enough to press', () => {
		const links = inRepo({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		});
		expect(ticketIdHtml('1', '2', links, 'Ticket')).toMatch(
			/^<a class="ext" [^>]*>Ticket #1<\/a>$/
		);
		expect(ticketIdHtml('1', '2', NO_LINKS, 'Ticket')).toBe('Ticket #1');
	});

	it('points Tickets and pull requests at the GitHub repo factory.json names', () => {
		const links = inRepo({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		});
		expect(links.tracker).toBe('GitHub');
		expect(links.issue('12')).toBe('https://github.com/o/app/issues/12');
		expect(links.issues).toBe('https://github.com/o/app/issues');
		expect(links.assigned('ann')).toBe(
			'https://github.com/o/app/issues?q=is%3Aissue%20is%3Aopen%20assignee%3Aann'
		);
		expect(links.pulls).toBe('https://github.com/o/app/pulls');
		expect(links.commit('abc123')).toBe('https://github.com/o/app/commit/abc123');
	});

	it('points an issue of another repo of the owner, owner/name#N, at that repo', () => {
		const links = inRepo({
			tracker: { type: 'github', repo: 'o/app', reach: 'owner' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		});
		expect(links.issue('o/other#7')).toBe('https://github.com/o/other/issues/7');
		expect(links.issue('a/b/c#4')).toBeNull();
	});

	it('writes every id in one form where the run is for the owner: the repo’s short name and the number', () => {
		const links = inRepo({
			tracker: { type: 'github', repo: 'o/app', reach: 'owner' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		});
		expect(namedId('7', links)).toBe('app#7');
		expect(namedId('o/other#7', links)).toBe('other#7');
		// whatever the case of the owner; another owner's repo keeps its full name, as both may have an `app`
		expect(namedId('O/other#7', links)).toBe('other#7');
		expect(namedId('p/app#7', links)).toBe('p/app#7');
		// a Ticket beside its Feature says its number alone, unless it lives in another repo
		expect(ticketId('o/other#8', 'o/other#7', links)).toBe('#8');
		expect(ticketId('8', '7', links)).toBe('#8');
		expect(ticketId('8', 'o/other#7', links)).toBe('app#8');
		// a page of one repo names none
		expect(namedId('7', NO_LINKS)).toBe('#7');
	});

	it('reads the repo from the origin remote when factory.json leaves it out', () => {
		const links = inRepo(
			{
				tracker: { type: 'github' },
				codeHost: { type: 'github' },
				check: 'npm test',
				allowedCommands: ['npm test']
			},
			'git@github.com:o/app.git'
		);
		expect(links.issue('7')).toBe('https://github.com/o/app/issues/7');
	});

	it('points at Azure DevOps work items and pull requests', () => {
		const links = inRepo({
			tracker: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'My Proj',
				featureType: 'Feature'
			},
			codeHost: { type: 'azure-devops', organization: 'contoso', project: 'My Proj', repo: 'web' },
			check: 'npm test',
			allowedCommands: ['npm test']
		});
		expect(links.tracker).toBe('Azure DevOps');
		expect(links.issue('42')).toBe('https://dev.azure.com/contoso/My%20Proj/_workitems/edit/42');
		// Azure DevOps takes no assignee in a work item address, so the link is to all of its work items
		expect(links.assigned('ann')).toBe('https://dev.azure.com/contoso/My%20Proj/_workitems');
		expect(links.pulls).toBe('https://dev.azure.com/contoso/My%20Proj/_git/web/pullrequests');
		expect(links.commit('abc123')).toBe(
			'https://dev.azure.com/contoso/My%20Proj/_git/web/commit/abc123'
		);
	});

	it('links no id that is not a number, and nothing without a readable factory.json', () => {
		const links = inRepo({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		});
		expect(links.issue('../x')).toBeNull();
		expect(NO_LINKS.assigned('ann')).toBeNull();
		expect(NO_LINKS.commit('abc123')).toBeNull();
		expect(linksFor('/nonexistent-nightjar-root', null)).toEqual(NO_LINKS);
		expect(NO_LINKS.signals).toEqual(DEFAULT_SIGNAL_NAMES);
	});

	it('says nothing of giving the Go in place: only a page that holds a writer of the Tracker adds it', () => {
		expect(NO_LINKS.canGo).toBeUndefined();
		// nor does it take a call on a Tripwire
		expect(NO_LINKS.canCall).toBeUndefined();
		// nor take a Go back
		expect(NO_LINKS.canTakeBack).toBeUndefined();
		expect(linksFor('/nonexistent-nightjar-root', null).canGo).toBeUndefined();
	});

	it('names no start of a trail of its own: a Logbook’s starts at a view unless a page that is none adds one', () => {
		expect(NO_LINKS.back).toBeUndefined();
		expect(linksFor('/nonexistent-nightjar-root', null).back).toBeUndefined();
	});

	it('carries the Signal names the repo configured', () => {
		const links = inRepo({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test'],
			signals: { needsInfo: 'question' }
		});
		expect(links.signals.needsInfo).toBe('question');
		expect(links.signals.ready).toBe('ready-for-agent');
	});
});

describe('endedInHtml', () => {
	it('links where a Build ended to its Session at the Tool call, and keeps the view the link is in', () => {
		expect(
			String(
				endedInHtml(
					{ session: 's 1', step: 'fix', call: { kind: 'call', n: 214, class: 'check red' } },
					'fleet'
				)
			)
		).toBe(
			'<a class="endat" href="/sessions/s%201?from=fleet#call-214" title="Open Session s 1 at Tool call 214">Ended in a fix round, at Tool call 214 (check red)</a>'
		);
	});

	it('links the Session alone, saying why, where it names no Tool call', () => {
		expect(
			String(
				endedInHtml({ session: 's-2', step: 'build', call: { kind: 'none', why: 'transcript' } })
			)
		).toBe(
			'<a class="endat" href="/sessions/s-2" title="Open Session s-2">Ended in a build; its Transcript is not on this machine</a>'
		);
	});
});

describe('fileDiffHref', () => {
	it("links a file's change on a GitHub pull request by the SHA-256 of its path, and on Azure DevOps by the path", () => {
		expect(fileDiffHref('https://github.com/o/app/pull/9', 'package.json')).toBe(
			'https://github.com/o/app/pull/9/files#diff-7ae45ad102eab3b6d7e7896acd08c427a9b25b346470d7bc6507b6481575d519'
		);
		expect(fileDiffHref('https://dev.azure.com/o/p/_git/app/pullrequest/12', 'src/a b.ts')).toBe(
			'https://dev.azure.com/o/p/_git/app/pullrequest/12?_a=files&path=%2Fsrc%2Fa%20b.ts'
		);
	});

	it('falls back to the pull request where its address names no file, and to nothing for one that is no web page', () => {
		expect(fileDiffHref('https://example.test/pr/9/', 'a')).toBe('https://example.test/pr/9');
		expect(fileDiffHref('javascript:alert(1)', 'a')).toBe(null);
	});
});
