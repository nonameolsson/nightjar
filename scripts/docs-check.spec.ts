import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { docsCheck, headings } from './docs-check.js';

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

const CLI = '# CLI commands\n\n## `nightjar build`\n\nBuilds.\n\n## `nightjar ui`\n\nShows.\n';

// A repo whose main holds the reference and an Article, with the branch `topic` checked out from it.
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-docs-check-'));
	roots.push(root);
	git(root, 'init', '-q', '-b', 'main');
	commit(root, {
		'docs/articles/reference/cli.md': CLI,
		'docs/articles/reference/released.json': '{}\n',
		'docs/articles/run.md': '# Run\n',
		'docs/ticket-contract.md': '# The Ticket contract\n',
		'src/cli.ts': 'export {};\n'
	});
	git(root, 'checkout', '-q', '-b', 'topic');
	return root;
}

// the reference gains `nightjar sweep` and loses `nightjar build`
const SWEEP = {
	'docs/articles/reference/cli.md':
		'# CLI commands\n\n## `nightjar ui`\n\nShows.\n\n## `nightjar sweep`\n\nSweeps.\n'
};

describe('docsCheck', () => {
	it('fails a branch that changes the reference and no Article', () => {
		const root = repo();
		commit(root, SWEEP);
		expect(docsCheck(root, 'main').ok).toBe(false);
	});

	it('names the changed reference file, the headings added and removed, and both ways to pay', () => {
		const root = repo();
		commit(root, SWEEP);
		const { message } = docsCheck(root, 'main');
		expect(message).toContain('docs/articles/reference/cli.md');
		expect(message).toContain('+ `nightjar sweep`');
		expect(message).toContain('- `nightjar build`');
		expect(message).not.toContain('`nightjar ui`');
		expect(message).toContain('docs/articles/ outside reference/');
		expect(message).toContain('docs/ticket-contract.md or docs/custom-adapters.md');
		expect(message).toContain('`Docs: none, <why>`');
	});

	it('passes a branch that also changes an Article', () => {
		const root = repo();
		commit(root, SWEEP);
		commit(root, { 'docs/articles/run.md': '# Run\n\nThen sweep.\n' });
		expect(docsCheck(root, 'main').ok).toBe(true);
	});

	it('counts the Ticket contract and the custom adapters page as Articles', () => {
		const contract = repo();
		commit(contract, { ...SWEEP, 'docs/ticket-contract.md': '# The Ticket contract\n\nMore.\n' });
		expect(docsCheck(contract, 'main').ok).toBe(true);
		const adapters = repo();
		commit(adapters, { ...SWEEP, 'docs/custom-adapters.md': '# Custom adapters\n' });
		expect(docsCheck(adapters, 'main').ok).toBe(true);
	});

	it('passes a branch with a Docs: none trailer that gives a reason', () => {
		const root = repo();
		commit(root, SWEEP, 'Add sweep\n\nDocs: none, the run Article already says it');
		commit(root, { 'src/cli.ts': 'export const a = 1;\n' }, 'Tidy');
		const verdict = docsCheck(root, 'main');
		expect(verdict.ok).toBe(true);
		expect(verdict.message).toContain('the run Article already says it');
	});

	it.each(['Docs: none', 'Docs: none,', 'Docs: none,   '])(
		'fails a trailer with no reason (%j), and says the reason is missing',
		(trailer) => {
			const root = repo();
			commit(root, SWEEP, `Add sweep\n\n${trailer}`);
			const verdict = docsCheck(root, 'main');
			expect(verdict.ok).toBe(false);
			expect(verdict.message).toContain('needs a reason after "none,"');
		}
	);

	it('reads a trailer only from the commits since the base', () => {
		const root = repo();
		git(root, 'checkout', '-q', 'main');
		commit(root, { 'src/cli.ts': 'export const b = 2;\n' }, 'Earlier\n\nDocs: none, an old reason');
		git(root, 'checkout', '-q', '-b', 'later');
		commit(root, SWEEP);
		expect(docsCheck(root, 'main').ok).toBe(false);
	});

	it('passes a branch that does not touch the reference', () => {
		const root = repo();
		commit(root, { 'src/cli.ts': 'export const a = 1;\n' });
		const verdict = docsCheck(root, 'main');
		expect(verdict.ok).toBe(true);
		expect(verdict.message).toContain('leaves the reference as it was');
	});

	it('owes nothing for released.json alone, which is not an Article', () => {
		const root = repo();
		commit(root, { 'docs/articles/reference/released.json': '{"keys":[]}\n' });
		expect(docsCheck(root, 'main').ok).toBe(true);
	});

	it('counts a change not yet committed, as a Session leaves it for the check', () => {
		const root = repo();
		write(root, SWEEP);
		expect(docsCheck(root, 'main').ok).toBe(false);
		write(root, { 'docs/articles/sweep.md': '# Sweep\n' });
		expect(docsCheck(root, 'main').ok).toBe(true);
	});

	it('passes, saying why, when there is no base to compare with', () => {
		const root = repo();
		commit(root, SWEEP);
		const verdict = docsCheck(root, 'origin/main');
		expect(verdict.ok).toBe(true);
		expect(verdict.message).toContain('no origin/main to compare with');
	});

	it('passes, saying why, on main itself', () => {
		const root = repo();
		git(root, 'checkout', '-q', 'main');
		const verdict = docsCheck(root, 'main');
		expect(verdict.ok).toBe(true);
		expect(verdict.message).toContain('HEAD is main itself');
	});

	it('names a reference file that is new or deleted, with all its headings', () => {
		const root = repo();
		git(root, 'rm', '-q', 'docs/articles/reference/cli.md');
		commit(root, { 'docs/articles/reference/signals.md': '# Signals\n\n## Reserved names\n' });
		const { ok, message } = docsCheck(root, 'main');
		expect(ok).toBe(false);
		expect(message).toContain('docs/articles/reference/signals.md');
		expect(message).toContain('+ Reserved names');
		expect(message).toContain('- `nightjar build`');
	});
});

describe('headings', () => {
	it('reads the headings, and none inside a code fence', () => {
		expect(
			headings('# Title\n\nText\n\n## `a` ##\n\n```bash\n# a comment\n```\n\n### b\n')
		).toEqual(['Title', '`a`', 'b']);
	});
});
