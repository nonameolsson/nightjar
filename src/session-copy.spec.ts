import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ledgerPath, record } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { readSession } from './logbook-reader.js';
import {
	copyCommand,
	copyCommandForFeature,
	copyCommandForSession,
	shellQuote
} from './session-copy.js';
import type { Entry } from './spend.js';
import { folderFor, worktreesFor } from './worktree.js';
import { statusFile } from './fakes/status.js';
import type { Building } from './status-shape.js';

describe('shellQuote', () => {
	it('leaves a plain path as it is', () => {
		expect(shellQuote('/home/ann/.nightjar/worktrees/app-1234/1-one')).toBe(
			'/home/ann/.nightjar/worktrees/app-1234/1-one'
		);
	});

	it('quotes a space and a quote', () => {
		expect(shellQuote("/home/a b/it's")).toBe(`'/home/a b/it'\\''s'`);
	});
});

describe('copyCommand', () => {
	it('starts in the worktree and forks the Session in plan mode', () => {
		expect(copyCommand('/w/1-one', 's-1')).toBe(
			'cd /w/1-one && claude --resume s-1 --fork-session --permission-mode plan'
		);
	});
});

describe('copyCommandForFeature', () => {
	const setup = () => {
		const home = mkdtempSync(join(tmpdir(), 'copy-'));
		const root = join(home, 'work', 'app');
		mkdirSync(root, { recursive: true });
		fileLogbook(root).write({
			at: new Date().toISOString(),
			feature: '1',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1-one',
			workflow: null
		});
		return { home, root, folder: folderFor(worktreesFor(home, root), 'factory/1-one') };
	};
	const keep = (home: string, id: string) => {
		mkdirSync(join(home, '.claude', 'projects', 'p'), { recursive: true });
		writeFileSync(join(home, '.claude', 'projects', 'p', `${id}.jsonl`), '');
	};

	it('names the Feature worktree when the Session and the worktree exist', () => {
		const { home, root, folder } = setup();
		mkdirSync(folder, { recursive: true });
		keep(home, 's-1');
		expect(copyCommandForFeature(root, '1', 's-1', {}, home)).toBe(copyCommand(folder, 's-1'));
	});

	describe('with a Login pool', () => {
		const pooled = (home: string, config: string) => {
			mkdirSync(join(home, '.config', 'nightjar'), { recursive: true });
			writeFileSync(join(home, '.config', 'nightjar', 'config.json'), config);
			const project = join(home, '.claude-work', 'projects', 'p');
			mkdirSync(project, { recursive: true });
			writeFileSync(join(project, 's-1.jsonl'), '');
			return join(project, 's-1.jsonl');
		};
		const POOL = JSON.stringify({ profiles: ['default', 'work'] });

		it("gives the transcript's path for a Session another login of the pool keeps", () => {
			const { home, root, folder } = setup();
			mkdirSync(folder, { recursive: true });
			const file = pooled(home, POOL);
			expect(copyCommandForFeature(root, '1', 's-1', {}, home)).toBe(
				`cd ${folder} && claude --resume ${file} --fork-session --permission-mode plan`
			);
			expect(copyCommandForFeature(root, '1', 's-2', {}, home)).toBeNull();
			expect(copyCommandForFeature(root, '1', '../p/s-1', {}, home)).toBeNull();
		});

		it("gives the id for a Session the terminal's own login keeps", () => {
			const { home, root, folder } = setup();
			mkdirSync(folder, { recursive: true });
			pooled(home, POOL);
			keep(home, 's-3');
			expect(copyCommandForFeature(root, '1', 's-3', {}, home)).toBe(copyCommand(folder, 's-3'));
			const work = { CLAUDE_CONFIG_DIR: join(home, '.claude-work') };
			expect(copyCommandForFeature(root, '1', 's-1', work, home)).toBe(copyCommand(folder, 's-1'));
		});

		it('looks at no other login with no pool, or settings that do not read', () => {
			const { home, root, folder } = setup();
			mkdirSync(folder, { recursive: true });
			for (const config of ['{}', '{"profile":"work"}', 'not json']) {
				pooled(home, config);
				expect(copyCommandForFeature(root, '1', 's-1', {}, home)).toBeNull();
			}
		});
	});

	it('offers nothing without the worktree or without Claude Code having the Session', () => {
		const { home, root, folder } = setup();
		keep(home, 's-1');
		expect(copyCommandForFeature(root, '1', 's-1', {}, home)).toBeNull();
		mkdirSync(folder, { recursive: true });
		expect(copyCommandForFeature(root, '1', 's-2', {}, home)).toBeNull();
	});
});

describe('copyCommandForSession', () => {
	const setup = () => {
		const home = mkdtempSync(join(tmpdir(), 'copy-'));
		const root = join(home, 'work', 'app');
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		fileLogbook(root).write({
			at: new Date().toISOString(),
			feature: '1',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1-one',
			workflow: null
		});
		const folder = folderFor(worktreesFor(home, root), 'factory/1-one');
		mkdirSync(folder, { recursive: true });
		return { home, root, folder };
	};
	// a Session with a Transcript here and in Claude Code's own Sessions
	const session = (home: string, root: string, id: string) => {
		writeFileSync(join(root, '.factory', 'logs', `${id}.jsonl`), '');
		mkdirSync(join(home, '.claude', 'projects', 'p'), { recursive: true });
		writeFileSync(join(home, '.claude', 'projects', 'p', `${id}.jsonl`), '');
	};
	const view = (root: string, id: string) => {
		const found = readSession(root, id);
		if (found === null) throw new Error(`no transcript for ${id}`);
		return found;
	};
	const ran = (over: Partial<Entry>): Entry => ({
		at: new Date().toISOString(),
		repo: 'o/app',
		feature: '1',
		ticket: '2',
		branch: 'factory/1-one',
		step: 'build',
		session: 's-1',
		costUsd: 1,
		outcome: 'built',
		...over
	});
	const building = (root: string, feature: string, id: string) => {
		const build: Building = {
			kind: 'building',
			feature,
			ticket: '2',
			step: 'build',
			round: null,
			rounds: null,
			session: id,
			startedAt: new Date().toISOString()
		};
		statusFile(root, {
			at: '2026-01-01T10:00:00.000Z',
			spentTodayUsd: 0,
			dailyUsd: 60,
			pid: 1,
			recent: [],
			run: 'building',
			doing: build,
			builds: [build]
		});
	};

	it("finds the Feature from the Session's ledger line", () => {
		const { home, root, folder } = setup();
		session(home, root, 's-1');
		record(ledgerPath(root), ran({}));
		expect(copyCommandForSession(root, view(root, 's-1'), {}, home)).toBe(
			copyCommand(folder, 's-1')
		);
	});

	it('offers nothing for a Retro, which works on no Feature and has no worktree', () => {
		const { home, root } = setup();
		session(home, root, 'retro-1');
		const retro = { feature: '', ticket: null, branch: '', step: 'retro' as const };
		record(ledgerPath(root), ran({ ...retro, session: 'retro-1', outcome: 'proposed' }));
		expect(copyCommandForSession(root, view(root, 'retro-1'), {}, home)).toBeNull();
	});

	it('offers nothing for a Survey, which works on no Feature either', () => {
		const { home, root } = setup();
		session(home, root, 'survey-1');
		const survey = { feature: '', ticket: null, branch: '', step: 'survey' as const };
		record(ledgerPath(root), ran({ ...survey, session: 'survey-1', outcome: 'proposed' }));
		expect(copyCommandForSession(root, view(root, 'survey-1'), {}, home)).toBeNull();
	});

	it('finds the Feature of a running Session the ledger has no line for from the build status.json names it in', () => {
		const { home, root, folder } = setup();
		session(home, root, 's-1');
		building(root, '1', 's-1');
		expect(copyCommandForSession(root, view(root, 's-1'), {}, home)).toBe(
			copyCommand(folder, 's-1')
		);
	});

	it('offers nothing for a Session no ledger line and no build names', () => {
		const { home, root } = setup();
		session(home, root, 's-1');
		expect(copyCommandForSession(root, view(root, 's-1'), {}, home)).toBeNull();
		building(root, '1', 's-9');
		expect(copyCommandForSession(root, view(root, 's-1'), {}, home)).toBeNull();
	});
});
