import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUILD, MAP, MAP_SECTIONS, PAGE, insideCheck, sections } from './inside-check.js';

const roots: string[] = [];
afterEach(() => {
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

const map = (run: string, ui: string) =>
	`# Architecture\n\n## The run\n\n${run}\n\n## \`nightjar ui\`\n\n${ui}\n`;

// A repo whose main holds the page and what it is drawn from, with the branch `topic` checked out from it.
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-inside-check-'));
	roots.push(root);
	git(root, 'init', '-q', '-b', 'main');
	commit(root, { [MAP]: map('One.', 'A page.'), [BUILD]: '# One build\n', [PAGE]: 'the page\n' });
	git(root, 'checkout', '-q', '-b', 'topic');
	return root;
}

const RUN = { [MAP]: map('Two.', 'A page.') };

describe('insideCheck', () => {
	it('fails a branch that changes a section the page draws, and names it and both ways out', () => {
		const root = repo();
		commit(root, RUN);
		const { ok, message } = insideCheck(root, 'main', false);
		expect(ok).toBe(false);
		expect(message).toContain('docs/architecture.md, "The run"');
		expect(message).toContain('Change what it now says or draws wrongly');
		expect(message).toContain('`Inside: none, <why>`');
	});

	it('fails a branch that changes the Article on one build', () => {
		const root = repo();
		commit(root, { [BUILD]: '# One build\n\nMore.\n' });
		expect(insideCheck(root, 'main', false).ok).toBe(false);
	});

	it('passes a change to a section the page does not draw', () => {
		const root = repo();
		commit(root, { [MAP]: map('One.', 'Two pages.') });
		expect(insideCheck(root, 'main', false).ok).toBe(true);
	});

	it('passes a branch that changes the page too, committed or not', () => {
		const root = repo();
		commit(root, RUN);
		write(root, { [PAGE]: 'the page, changed\n' });
		expect(insideCheck(root, 'main', false).ok).toBe(true);
	});

	it('passes a branch whose commit message says why the page stays, on any line', () => {
		const root = repo();
		commit(root, RUN, 'Move it\n\nInside: none, a file was renamed\n\nFactory-Ticket: #1');
		const { ok, message } = insideCheck(root, 'main', false);
		expect(ok).toBe(true);
		expect(message).toContain('a file was renamed');
	});

	it.each(['Inside: none', 'Inside: none,'])('fails a line with no reason (%j)', (line) => {
		const root = repo();
		commit(root, RUN, `Move it\n\n${line}`);
		const { ok, message } = insideCheck(root, 'main', false);
		expect(ok).toBe(false);
		expect(message).toContain('needs a reason after "none,"');
	});

	it("says the fault and passes on a Ticket's work, whose Session cannot commit the reason", () => {
		const root = repo();
		write(root, RUN);
		const { ok, message } = insideCheck(root, 'main', true);
		expect(ok).toBe(true);
		expect(message).toContain('"The run"');
	});
});

describe('what the page is drawn from', () => {
	it('is there, so a renamed file or section does not end the check unseen', () => {
		expect([PAGE, BUILD, MAP].filter((f) => !existsSync(f))).toEqual([]);
		const there = sections(readFileSync(MAP, 'utf8'));
		expect(MAP_SECTIONS.filter((s) => !there.has(s))).toEqual([]);
	});
});
