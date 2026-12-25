import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allEntries, readChangelogSources } from '../src/changelog.js';
import { TICKET_CHECK } from '../src/ticket-check.js';
import { changelogCheck, excuses } from './changelog-check.js';

const roots: string[] = [];
// a spec runs as the check does, whatever check ran it: not on a Ticket's work unless it says so
beforeEach(() => {
	vi.stubEnv(TICKET_CHECK, '');
});
afterEach(() => {
	vi.unstubAllEnvs();
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const git = (root: string, ...args: string[]) =>
	execFileSync(
		'git',
		[
			'-c',
			'user.name=Spec',
			'-c',
			'user.email=spec@example.com',
			'-c',
			'commit.gpgsign=false',
			...args
		],
		{ cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
	);

function write(root: string, files: Readonly<Record<string, string>>) {
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
}

function commit(root: string, files: Readonly<Record<string, string>>, message = 'Change it') {
	write(root, files);
	git(root, 'add', '-A');
	git(root, 'commit', '-q', '-m', message);
}

const INTRO = '# Changelog\n\nWhat each release added.\n\n';

// one well-formed entry; a version makes it a shipped one
function entry(name: string, date: string, version?: string, sentence = 'It works.') {
	const stamp = version === undefined ? '' : `Version: ${version}\n\n`;
	return `## ${date} — Added — ${name}\n\n${stamp}You see ${name}.\n\n${sentence}\n`;
}

const SHIPPED = entry('The sweep', '2026-12-01', '0.10.0');
const UNRELEASED = entry('The mop', '2026-12-05');
const changelog = (...entries: string[]) => INTRO + entries.join('\n');

// A repo whose main holds an Article and a Changelog with a shipped and an Unreleased entry, with the branch `topic` checked out from it.
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-changelog-check-'));
	roots.push(root);
	git(root, 'init', '-q', '-b', 'main');
	commit(root, {
		'CHANGELOG.md': changelog(UNRELEASED, SHIPPED),
		'docs/articles/run.md': '# Run\n',
		'docs/articles/reference/cli.md': '# CLI commands\n',
		'src/cli.ts': 'export {};\n'
	});
	git(root, 'checkout', '-q', '-b', 'topic');
	return root;
}

const RUN = { 'docs/articles/run.md': '# Run\n\nThen sweep.\n' };
const BROOM = { 'changelog/7.md': entry('The broom', '2026-12-10') };

describe('changelogCheck', () => {
	it('fails a branch that changes an Article and not CHANGELOG.md, naming the Article', () => {
		const root = repo();
		commit(root, RUN);
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('docs/articles/run.md');
		expect(message).toContain('`Changelog: none, <why>`');
	});

	describe('on a Ticket in a Nightjar build', () => {
		it('passes a branch that changes an Article and no entry yet, as the changelog Step writes it later', () => {
			const root = repo();
			commit(root, RUN);
			const verdict = changelogCheck(root, 'main', true);
			expect(verdict.ok).toBe(true);
			expect(verdict.message).toContain('changelog Step');
		});

		it('reads the mark from the environment by default', () => {
			const root = repo();
			commit(root, RUN);
			expect(changelogCheck(root, 'main').ok).toBe(false);
			vi.stubEnv(TICKET_CHECK, '1');
			expect(changelogCheck(root, 'main').ok).toBe(true);
		});

		it('still fails an entry that adds a Version: line', () => {
			const root = repo();
			commit(root, {
				...RUN,
				'CHANGELOG.md': changelog(entry('The dust', '2026-12-06', '0.11.0'), UNRELEASED, SHIPPED)
			});
			const { ok, message } = changelogCheck(root, 'main', true);
			expect(ok).toBe(false);
			expect(message).toContain('only the release workflow writes');
		});

		it('still fails an entry that shipped at the base and is edited', () => {
			const root = repo();
			commit(root, {
				'CHANGELOG.md': changelog(UNRELEASED, entry('The sweep', '2026-12-01', '0.10.0', 'Edited.'))
			});
			const { ok, message } = changelogCheck(root, 'main', true);
			expect(ok).toBe(false);
			expect(message).toContain('shipped in 0.10.0');
		});

		it('does not hold a CHANGELOG.md out of form any looser', () => {
			const root = repo();
			commit(root, { ...RUN, 'CHANGELOG.md': 'not a changelog\n\n## nonsense\n' });
			expect(changelogCheck(root, 'main', true).ok).toBe(false);
		});
	});

	it('names a changed reference Article too', () => {
		const root = repo();
		commit(root, { 'docs/articles/reference/cli.md': '# CLI commands\n\n## `nightjar mop`\n' });
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('docs/articles/reference/cli.md');
	});

	it.each(['docs/ticket-contract.md', 'docs/custom-adapters.md'])(
		'counts %s as an Article',
		(path) => {
			const root = repo();
			commit(root, { [path]: '# A page\n' });
			expect(changelogCheck(root, 'main').ok).toBe(false);
		}
	);

	it('passes when a commit says Changelog: none with a reason', () => {
		const root = repo();
		commit(root, RUN, 'Fix a typo\n\nChangelog: none, typo');
		commit(root, { 'src/cli.ts': 'export const a = 1;\n' }, 'Tidy');
		const verdict = changelogCheck(root, 'main');
		expect(verdict.ok).toBe(true);
		expect(verdict.message).toContain('Changelog: none, typo');
	});

	it('accepts the excuse on any line of a commit message, not only as a trailer', () => {
		const root = repo();
		commit(root, RUN, 'Fix a typo\n\nChangelog: none, typo\n\nMore about the fix.');
		expect(changelogCheck(root, 'main').ok).toBe(true);
	});

	it.each(['Changelog: none', 'Changelog: none,', 'Changelog: none,   '])(
		'fails %j, with no reason, and says the reason is missing',
		(line) => {
			const root = repo();
			commit(root, RUN, `Fix a typo\n\n${line}`);
			const verdict = changelogCheck(root, 'main');
			expect(verdict.ok).toBe(false);
			expect(verdict.message).toContain('needs a reason after "none,"');
		}
	);

	it('reads an excuse only from the commits since the base', () => {
		const root = repo();
		git(root, 'checkout', '-q', 'main');
		commit(root, { 'src/cli.ts': 'export const b = 2;\n' }, 'Earlier\n\nChangelog: none, old');
		git(root, 'checkout', '-q', '-b', 'later');
		commit(root, RUN);
		expect(changelogCheck(root, 'main').ok).toBe(false);
	});

	it('passes a branch that changes an Article and adds an entry file', () => {
		const root = repo();
		commit(root, { ...RUN, ...BROOM });
		expect(changelogCheck(root, 'main').ok).toBe(true);
	});

	it('fails an entry added directly to CHANGELOG.md, saying where it goes', () => {
		const root = repo();
		commit(root, {
			...RUN,
			'CHANGELOG.md': changelog(entry('The broom', '2026-12-10'), UNRELEASED, SHIPPED)
		});
		for (const ticket of [false, true]) {
			const { ok, message } = changelogCheck(root, 'main', ticket);
			expect(ok).toBe(false);
			expect(message).toContain('CHANGELOG.md:5: the branch adds 2026-12-10-the-broom');
			expect(message).toContain('a file of its own in changelog/');
		}
	});

	it('passes a branch that moves an entry from CHANGELOG.md into a file', () => {
		const root = repo();
		commit(root, {
			'CHANGELOG.md': changelog(SHIPPED),
			'changelog/7.md': UNRELEASED
		});
		expect(changelogCheck(root, 'main').ok).toBe(true);
	});

	it('fails an entry file with a Version: line, on a Ticket too', () => {
		const root = repo();
		commit(root, { 'changelog/7.md': entry('The broom', '2026-12-10', '0.11.0') });
		const { ok, message } = changelogCheck(root, 'main', true);
		expect(ok).toBe(false);
		expect(message).toContain('changelog/7.md:1: 2026-12-10-the-broom has a Version: line');
	});

	it('names an entry file out of form with its line, and blames no entry of CHANGELOG.md', () => {
		const root = repo();
		commit(root, { 'changelog/7.md': '## Not an entry\n\nText.\n' });
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain("changelog/7.md:1: an entry's heading is");
		expect(message).not.toContain('CHANGELOG.md');
	});

	it('fails an entry file that holds more than its one entry', () => {
		const root = repo();
		commit(root, {
			'changelog/7.md': `${entry('The broom', '2026-12-10')}\n${entry('The pan', '2026-12-10')}`
		});
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('changelog/7.md:7: an entry file holds one entry');
	});

	it('fails an entry file with the anchor of an entry of CHANGELOG.md', () => {
		const root = repo();
		commit(root, { 'changelog/7.md': UNRELEASED });
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('a second entry with the anchor 2026-12-05-the-mop');
	});

	it('does not count a deleted entry file as an entry', () => {
		const root = repo();
		git(root, 'checkout', '-q', 'main');
		commit(root, BROOM);
		git(root, 'checkout', '-q', '-b', 'later');
		git(root, 'rm', '-q', 'changelog/7.md');
		commit(root, RUN);
		expect(changelogCheck(root, 'main').ok).toBe(false);
	});

	it('lets two branches that each add an entry merge with no conflict, each passing the check', () => {
		const root = repo();
		git(root, 'checkout', '-q', 'main');
		for (const [branch, file, name] of [
			['one', 'changelog/7.md', 'The broom'],
			['two', 'changelog/8.md', 'The pan']
		] as const) {
			git(root, 'checkout', '-q', '-b', branch, 'main');
			commit(root, { [file]: entry(name, '2026-12-10') });
			expect(changelogCheck(root, 'main').ok).toBe(true);
		}
		git(root, 'checkout', '-q', 'main');
		git(root, 'merge', '-q', '--no-ff', '-m', 'Merge one', 'one');
		// a conflict makes git exit 1, which throws here
		git(root, 'merge', '-q', '--no-ff', '-m', 'Merge two', 'two');
		expect(allEntries(readChangelogSources(root)).map((e) => e.name)).toEqual([
			'The pan',
			'The broom',
			'The mop',
			'The sweep'
		]);
	});

	it('counts a change not yet committed, as a Session leaves it for the check', () => {
		const root = repo();
		write(root, RUN);
		expect(changelogCheck(root, 'main').ok).toBe(false);
		write(root, BROOM);
		expect(changelogCheck(root, 'main').ok).toBe(true);
	});

	it('counts no release of main as the branch’s own while a merge of main is not yet committed', () => {
		const root = repo();
		commit(root, { 'src/cli.ts': 'export const a = 1;\n' });
		git(root, 'checkout', '-q', 'main');
		commit(
			root,
			{ 'CHANGELOG.md': changelog(entry('The mop', '2026-12-05', '0.11.0'), SHIPPED) },
			'Release'
		);
		git(root, 'checkout', '-q', 'topic');
		git(root, 'merge', '-q', '--no-commit', '--no-ff', 'main');
		expect(changelogCheck(root, 'main')).toMatchObject({ ok: true });
		// what the branch itself does wrong still fails mid-merge
		write(root, { 'CHANGELOG.md': changelog(SHIPPED) });
		expect(changelogCheck(root, 'main').message).toContain('removes 2026-12-05-the-mop');
	});

	it('passes a branch that changes only src/ files', () => {
		const root = repo();
		commit(root, { 'src/cli.ts': 'export const a = 1;\n' });
		expect(changelogCheck(root, 'main').ok).toBe(true);
	});

	it('fails a branch that adds an entry with a Version: line', () => {
		const root = repo();
		commit(root, {
			'CHANGELOG.md': changelog(entry('The broom', '2026-12-10', '0.11.0'), UNRELEASED, SHIPPED)
		});
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('2026-12-10-the-broom');
		expect(message).toContain('Version: line');
	});

	it('fails a branch that stamps an Unreleased entry', () => {
		const root = repo();
		commit(root, {
			'CHANGELOG.md': changelog(entry('The mop', '2026-12-05', '0.11.0'), SHIPPED)
		});
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('2026-12-05-the-mop');
	});

	it('fails a branch that edits an entry that had a Version: line', () => {
		const root = repo();
		commit(root, {
			'CHANGELOG.md': changelog(
				UNRELEASED,
				entry('The sweep', '2026-12-01', '0.10.0', 'It works well.')
			)
		});
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('changes 2026-12-01-the-sweep');
		expect(message).toContain('shipped in 0.10.0');
	});

	it('fails a branch that removes an entry that had a Version: line', () => {
		const root = repo();
		commit(root, { 'CHANGELOG.md': changelog(UNRELEASED) });
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('removes 2026-12-01-the-sweep');
	});

	it('fails a branch that takes the Version: line off a shipped entry', () => {
		const root = repo();
		commit(root, { 'CHANGELOG.md': changelog(UNRELEASED, entry('The sweep', '2026-12-01')) });
		expect(changelogCheck(root, 'main').ok).toBe(false);
	});

	it('passes a branch that adds a well-formed entry file with no Version: line', () => {
		const root = repo();
		commit(root, BROOM);
		const verdict = changelogCheck(root, 'main');
		expect(verdict.ok).toBe(true);
	});

	it('passes a branch that edits an Unreleased entry', () => {
		const root = repo();
		commit(root, {
			'CHANGELOG.md': changelog(entry('The mop', '2026-12-05', undefined, 'It mops.'), SHIPPED)
		});
		expect(changelogCheck(root, 'main').ok).toBe(true);
	});

	it('names a CHANGELOG.md that does not read, with its line', () => {
		const root = repo();
		commit(root, { 'CHANGELOG.md': `${INTRO}## Not an entry\n\nText.\n` });
		const { ok, message } = changelogCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('CHANGELOG.md:5');
	});

	it('passes, saying why, when there is no base to compare with', () => {
		const root = repo();
		commit(root, RUN);
		const verdict = changelogCheck(root, 'origin/main');
		expect(verdict.ok).toBe(true);
		expect(verdict.message).toContain('no origin/main to compare with');
	});

	it('passes, saying why, on main itself', () => {
		const root = repo();
		git(root, 'checkout', '-q', 'main');
		const verdict = changelogCheck(root, 'main');
		expect(verdict.ok).toBe(true);
		expect(verdict.message).toContain('HEAD is main itself');
	});
});

describe('excuses', () => {
	it('wants a reason after the comma', () => {
		expect(excuses('Changelog: none, typo')).toBe(true);
		expect(excuses('changelog: none ,   a typo')).toBe(true);
		expect(excuses('Changelog: none')).toBe(false);
		expect(excuses('Changelog: none,')).toBe(false);
		expect(excuses('Docs: none, typo')).toBe(false);
	});
});
