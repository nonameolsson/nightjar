// The Review's rules, read from the base branch: over real git for what `git show` does, and over a fake reader for what is left out.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { gitShow, loadReviewRules, reviewRuleFiles, type BaseReader } from './base-rules.js';
import { ConfigError } from './config.js';

vi.setConfig({ testTimeout: 30_000 });

describe('the files the Review reads its rules from', () => {
	it('are the standards file, CLAUDE.md, AGENTS.md and the rules file factory.json names, which the Tripwire check guards', () => {
		expect(reviewRuleFiles()).toEqual(['CODING_STANDARDS.md', 'CLAUDE.md', 'AGENTS.md']);
		expect(reviewRuleFiles({ standards: 'docs/standards.md', rules: 'docs/rules.md' })).toEqual([
			'docs/standards.md',
			'CLAUDE.md',
			'AGENTS.md',
			'docs/rules.md'
		]);
	});
});

const baseWith =
	(files: Readonly<Record<string, string>>): BaseReader =>
	(_folder, _ref, path) =>
		Promise.resolve(files[path] ?? null);

describe('loadReviewRules', () => {
	it('puts the standards file, CLAUDE.md, AGENTS.md and the rules file in, each under its file name', async () => {
		const read = baseWith({
			'CODING_STANDARDS.md': 'Standards.\n',
			'CLAUDE.md': 'Claude.',
			'AGENTS.md': 'Agents.',
			'docs/rules.md': 'Rules.'
		});
		expect(await loadReviewRules(read, '/w', 'origin/main', { rules: 'docs/rules.md' })).toBe(
			'## CODING_STANDARDS.md\n\nStandards.\n\n## CLAUDE.md\n\nClaude.\n\n## AGENTS.md\n\nAgents.\n\n## docs/rules.md\n\nRules.'
		);
	});

	it('defaults the standards to CODING_STANDARDS.md when the base branch has it, and to none when it does not', async () => {
		expect(await loadReviewRules(baseWith({ 'CODING_STANDARDS.md': 'S.' }), '/w', 'b')).toBe(
			'## CODING_STANDARDS.md\n\nS.'
		);
		expect(await loadReviewRules(baseWith({ 'CLAUDE.md': 'C.' }), '/w', 'b')).toBe(
			'## CLAUDE.md\n\nC.'
		);
	});

	it('takes review.standards in place of the default file', async () => {
		const read = baseWith({ 'CODING_STANDARDS.md': 'Default.', 'docs/s.md': 'Named.' });
		expect(await loadReviewRules(read, '/w', 'b', { standards: 'docs/s.md' })).toBe(
			'## docs/s.md\n\nNamed.'
		);
	});

	it('leaves out a file the base branch lacks, with no error, and is null when none is there', async () => {
		expect(await loadReviewRules(baseWith({}), '/w', 'b', { rules: 'docs/rules.md' })).toBeNull();
	});

	it('is a ConfigError naming the file when review.standards is set but the base branch lacks it', async () => {
		const fault = await loadReviewRules(baseWith({}), '/w', 'origin/main', {
			standards: 'docs/s.md'
		}).catch((got: unknown) => got);
		if (!(fault instanceof ConfigError)) throw fault;
		expect(fault.message).toBe(
			'factory.json: review.standards: cannot read docs/s.md on origin/main'
		);
	});
});

describe('gitShow', () => {
	let repo: string;
	let env: Record<string, string | undefined>;
	const sh = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: 'pipe' }).trim();
	const write = (file: string, text: string) => {
		mkdirSync(dirname(join(repo, file)), { recursive: true });
		writeFileSync(join(repo, file), text);
	};

	beforeAll(() => {
		repo = mkdtempSync(join(tmpdir(), 'nightjar-base-rules-'));
		env = {
			...process.env,
			GIT_CONFIG_GLOBAL: '/dev/null',
			GIT_CONFIG_NOSYSTEM: '1',
			GIT_AUTHOR_NAME: 'Test',
			GIT_AUTHOR_EMAIL: 'test@example.com',
			GIT_COMMITTER_NAME: 'Test',
			GIT_COMMITTER_EMAIL: 'test@example.com'
		};
		sh('init', '-q', '-b', 'main');
		write('CLAUDE.md', 'Base rules.\n');
		write('docs/standards.md', 'Base standards.\n');
		sh('add', '.');
		sh('commit', '-q', '-m', 'base');
		// the Feature rewrites CLAUDE.md and adds a file the base lacks
		sh('switch', '-q', '-c', 'feature');
		write('CLAUDE.md', 'Weakened rules.\n');
		write('AGENTS.md', 'New on the branch.\n');
		sh('add', '.');
		sh('commit', '-q', '-m', 'feature');
	});
	afterAll(() => {
		rmSync(repo, { recursive: true, force: true });
	});

	it("reads the base branch's file, though the working tree holds the Feature's rewrite", async () => {
		const rules = await loadReviewRules(gitShow(env), repo, 'main', {
			standards: 'docs/standards.md'
		});
		expect(rules).toBe('## docs/standards.md\n\nBase standards.\n\n## CLAUDE.md\n\nBase rules.');
	});

	it('leaves out a file only the Feature branch has, and the standards file it names that the base lacks is an error', async () => {
		expect(await loadReviewRules(gitShow(env), repo, 'main')).not.toContain('New on the branch.');
		await expect(
			loadReviewRules(gitShow(env), repo, 'main', { standards: 'AGENTS.md' })
		).rejects.toThrow('factory.json: review.standards: cannot read AGENTS.md on main');
	});
});
