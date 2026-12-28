// The Survey over a fake Coding agent, the in-memory ledger and a small fixture repo this spec builds in a temp folder: what it refuses, measures, spends and writes.
import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SurveyOutcome, SurveyRequest } from './coding-agent.js';
import { defined } from './fakes/defined.js';
import { readFeatureFile } from './feature-file.js';
import { memorySpend } from './fakes/spend.js';
import { FakeTracker } from './fakes/tracker.js';
import type { SurveyCandidate } from './prompt.js';
import type { Entry } from './spend.js';
import { readNewestSurvey, type SurveyFile } from './survey-file.js';
import { surveyGit, type SurveyGit } from './survey-measures.js';
import { runSurvey, surveyPath, type SurveyDeps } from './survey.js';

vi.setConfig({ testTimeout: 30_000 });

// Local noon, so the plan's local date is the 26th in any time zone.
const NOW = new Date(2026, 10, 26, 12);
const PLAN = join('.factory', 'plans', 'survey-2026-11-26.md');

let repo: string;
let git: SurveyGit;

beforeAll(() => {
	repo = mkdtempSync(join(tmpdir(), 'nightjar-survey-run-'));
	const env = {
		...process.env,
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	const sh = (...args: string[]) => execFileSync('git', args, { cwd: repo, env, stdio: 'pipe' });
	const write = (file: string, text: string) => {
		mkdirSync(dirname(join(repo, file)), { recursive: true });
		writeFileSync(join(repo, file), text);
	};
	sh('init', '-q', '-b', 'main');
	write('src/ui/page.ts', 'a\nb\nc\n');
	write('src/clock.ts', 'a\n');
	write('lib/tool.py', 'a\nb\n');
	write('docs/adr/first-use-git.md', '# Use git alone\n');
	sh('add', '-A');
	sh('commit', '-q', '-m', 'start');
	// on disk, never added
	write('src/loose.ts', 'a\n');
	git = surveyGit(repo, env);
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

beforeEach(() => rmSync(join(repo, '.factory'), { recursive: true, force: true }));

describe('the PATH of a Survey', () => {
	it('reads a folder or a file from where the command runs, as the repo names it', async () => {
		expect(await surveyPath(repo, repo, 'src/', git)).toEqual({ path: 'src' });
		expect(await surveyPath(repo, repo, './src/ui', git)).toEqual({ path: 'src/ui' });
		expect(await surveyPath(repo, join(repo, 'src'), 'clock.ts', git)).toEqual({
			path: 'src/clock.ts'
		});
		expect(await surveyPath(repo, repo, join(repo, 'lib'), git)).toEqual({ path: 'lib' });
	});

	it('takes the repo itself as the whole repo', async () => {
		expect(await surveyPath(repo, repo, '.', git)).toEqual({ path: null });
		expect(await surveyPath(repo, join(repo, 'src'), '..', git)).toEqual({ path: null });
	});

	it('refuses a path outside the repo, naming it', async () => {
		expect(await surveyPath(repo, repo, '..', git)).toBe(`.. is outside the repo at ${repo}`);
		expect(await surveyPath(repo, repo, '/elsewhere', git)).toBe(
			`/elsewhere is outside the repo at ${repo}`
		);
	});

	it('refuses a path git tracks no file under, naming it', async () => {
		expect(await surveyPath(repo, repo, 'nowhere', git)).toBe('git tracks no file under nowhere');
		expect(await surveyPath(repo, repo, 'src/loose.ts', git)).toBe(
			'git tracks no file under src/loose.ts'
		);
		expect(await surveyPath(repo, repo, 'src/*', git)).toBe('git tracks no file under src/*');
	});
});

const FILE = `# Split the page module

It is the largest file.

## Ticket 1: Characterise the page

### Acceptance criteria

- [ ] a test pins what it renders
`;

const SECOND = `# Test the clock

No test names it.

## Ticket 1: Characterise the clock

### Acceptance criteria

- [ ] a test pins what it reads

## Ticket 2: Move the clock behind an interface

**Blocked by:** 1

### Acceptance criteria

- [ ] the page reads the clock through it
`;

const TOP: SurveyCandidate = {
	title: 'Split the page module',
	kind: 'large file',
	files: ['src/ui/page.ts'],
	why: 'It is the largest file.',
	adr: null,
	featureFile: FILE
};

const NEXT: SurveyCandidate = {
	title: 'Test the clock',
	kind: 'no tests at a boundary',
	files: ['src/clock.ts'],
	why: 'No test names it.',
	adr: 'Keeps first-use-git.md',
	featureFile: SECOND
};

// A Survey's answer of these candidates, best first.
const ranked = (...candidates: SurveyCandidate[]): SurveyOutcome => ({
	kind: 'proposed',
	summary: 'Split the page.',
	candidates,
	sessionId: 's-survey',
	costUsd: 0.75
});

const proposed = ranked(TOP);

const NO_TICKET = '# A title\n\nNo Ticket.';

// A Survey whose Session answers `answer`, over a ledger of `entries`; what it asked, said and recorded is kept.
function survey(
	answer: SurveyOutcome = proposed,
	over: Partial<SurveyDeps> = {},
	entries: readonly Entry[] = []
) {
	const spend = memorySpend();
	for (const e of entries) spend.record(e);
	const asked: SurveyRequest[] = [];
	const said: string[] = [];
	const errors: string[] = [];
	const deps: SurveyDeps = {
		root: repo,
		repo: 'o/app',
		agent: {
			survey: (req) => {
				asked.push(req);
				return Promise.resolve(answer);
			}
		},
		git,
		path: null,
		spend,
		dailyUsd: 50,
		now: () => NOW,
		newId: () => 's-survey',
		say: (line) => said.push(line),
		error: (line) => errors.push(line),
		...over
	};
	return { run: () => runSurvey(deps), spend, asked, said, errors };
}

// The newest Survey file's contents, or null when there is none to read.
function surveyOf(): SurveyFile | null {
	const read = readNewestSurvey(repo);
	return read.kind === 'survey' ? read.survey : null;
}

const spentToday = (costUsd: number): Entry => ({
	at: NOW.toISOString(),
	repo: 'o/app',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-one-escape',
	step: 'build',
	session: 's-1',
	costUsd,
	outcome: 'built'
});

describe('nightjar survey', () => {
	it("hands one Session the repo's measures, at $3 and 10 minutes", async () => {
		const { run, asked, said } = survey();
		await run();
		expect(asked).toHaveLength(1);
		const req = defined(asked[0], 'request');
		expect(req).toMatchObject({
			kind: 'survey',
			sessionId: 's-survey',
			folder: repo,
			budgetUsd: 3,
			minutes: 10,
			path: null
		});
		expect(req.measures).toContain('Measured from git over the whole repo: 4 tracked text files');
		expect(req.measures).toContain('`src/ui/page.ts`');
		expect(req.measures).toContain('`lib/tool.py`');
		expect(said[0]).toBe(
			'measured 4 tracked text files of the repo from git; reading them, the code and its decisions in one read-only Session, at most $3.00 and 10 minutes'
		);
	});

	it('tells the person it guessed the source and test files, while factory.json names none', async () => {
		const { run, said } = survey();
		await run();
		expect(said[1]).toBe(
			'Source files are guessed from common names, as factory.json sets no `survey.sourceFiles`; test files are guessed from common names, as factory.json sets no `survey.testFiles`.'
		);
	});

	it("takes the source and test files from factory.json's survey globs, and says no guess", async () => {
		const { run, asked, said } = survey(proposed, {
			untested: { sourceFiles: ['lib/**'], testFiles: ['**/*.spec.ts'] }
		});
		await run();
		const req = defined(asked[0], 'request');
		expect(req.measures).toContain("the ones factory.json's `survey.sourceFiles` names");
		expect(said.some((line) => line.includes('guessed'))).toBe(false);
	});

	it('narrows the measures to its PATH', async () => {
		const { run, asked } = survey(proposed, { path: 'src' });
		await run();
		const req = defined(asked[0], 'request');
		expect(req.path).toBe('src');
		expect(req.measures).toContain('Measured from git over `src`: 2 tracked text files');
		expect(req.measures).not.toContain('`lib/tool.py`');
	});

	it('writes the Feature file under .factory/plans, which nightjar create reads, and records its cost', async () => {
		const { run, spend, said } = survey();
		expect(await run()).toBe(0);
		const text = readFileSync(join(repo, PLAN), 'utf8');
		expect(text).toBe(FILE);
		expect(readFeatureFile(text).feature.title).toBe('Split the page module');
		expect(said).toContain(
			'wrote .factory/plans/survey-2026-11-26.md: Split the page module, 1 Ticket'
		);
		expect(said).toContain(
			'read it, then make it with: nightjar create .factory/plans/survey-2026-11-26.md'
		);
		expect(spend.entries().at(-1)).toEqual({
			at: NOW.toISOString(),
			repo: 'o/app',
			feature: '',
			ticket: null,
			branch: '',
			step: 'survey',
			session: 's-survey',
			costUsd: 0.75,
			outcome: 'proposed',
			end: 'done',
			durationMs: 0
		});
		expect(spend.today(NOW)).toBe(0.75);
	});

	it('records on the ledger line what the Session ran under', async () => {
		const fingerprint = { model: 'opus', effort: 'high', nightjar: '1.0.0' };
		const { run, spend } = survey(proposed, { fingerprint: () => Promise.resolve(fingerprint) });
		await run();
		expect(spend.entries().at(-1)).toMatchObject({ step: 'survey', fingerprint });
	});

	it('never writes over an earlier Survey of the same day', async () => {
		mkdirSync(join(repo, '.factory', 'plans'), { recursive: true });
		writeFileSync(join(repo, PLAN), 'edited');
		const { run, said } = survey();
		expect(await run()).toBe(0);
		expect(readFileSync(join(repo, PLAN), 'utf8')).toBe('edited');
		expect(said).toContain(
			'wrote .factory/plans/survey-2026-11-26-2.md: Split the page module, 1 Ticket'
		);
	});

	it('gets what is left of the day when that is under $3', async () => {
		const { run, asked } = survey(proposed, {}, [spentToday(48)]);
		await run();
		expect(defined(asked[0], 'request').budgetUsd).toBe(2);
	});

	it('starts no Session once the day has reached its limit', async () => {
		const { run, asked, errors } = survey(proposed, {}, [spentToday(50)]);
		expect(await run()).toBe(1);
		expect(asked).toEqual([]);
		expect(errors).toEqual([
			"no survey: today's estimated spend, $50.00, reached the daily limit of $50.00"
		]);
	});

	it('writes the first candidate’s Feature file as the plan file, and keeps every candidate in the Survey file', async () => {
		const { run, said, errors } = survey(ranked(TOP, NEXT));
		expect(await run()).toBe(0);
		expect(errors).toEqual([]);
		expect(readFileSync(join(repo, PLAN), 'utf8')).toBe(FILE);
		expect(said).toContain(
			'wrote .factory/plans/survey-2026-11-26.md: Split the page module, 1 Ticket'
		);
		expect(surveyOf()?.candidates).toEqual([TOP, NEXT]);
		expect(surveyOf()?.summary).toBe('Split the page.');
	});

	it('with --create, makes the first candidate only', async () => {
		const tracker = new FakeTracker();
		const { run } = survey(ranked(TOP, NEXT), { create: { writer: tracker, go: 'factory-go' } });
		expect(await run()).toBe(0);
		expect([...tracker.items.values()].map((i) => i.title)).toEqual([
			'Split the page module',
			'Characterise the page'
		]);
	});

	it('leaves out a file the measures do not hold, and says so', async () => {
		const { run, said, errors } = survey(
			ranked({ ...TOP, files: ['src/ui/page.ts', 'src/gone.ts', 'src/ui/page.ts'] })
		);
		expect(await run()).toBe(0);
		expect(errors).toEqual([]);
		expect(said).toContain(
			'candidate 1, "Split the page module": left out src/gone.ts, which the measures do not hold'
		);
		expect(surveyOf()?.candidates).toEqual([TOP]);
	});

	it('drops a candidate with no measured file, or one nightjar create would refuse, naming each and why', async () => {
		const unmeasured = { ...TOP, title: 'Split the loose file', files: ['src/loose.ts'] };
		const refused = { ...TOP, title: 'Merge the pages', featureFile: NO_TICKET };
		const { run, said, errors } = survey(ranked(unmeasured, refused, NEXT));
		expect(await run()).toBe(0);
		expect(errors).toEqual([
			'dropped candidate 1, "Split the loose file": the measures hold none of its files (src/loose.ts)',
			'dropped candidate 2, "Merge the pages": nightjar create would refuse its Feature file; the file holds no Ticket; start each with "## Ticket 1: Title"'
		]);
		// the first kept candidate is the plan file
		expect(readFileSync(join(repo, PLAN), 'utf8')).toBe(SECOND);
		expect(said).toContain('wrote .factory/plans/survey-2026-11-26.md: Test the clock, 2 Tickets');
		expect(surveyOf()?.candidates).toEqual([NEXT]);
	});

	it('ends as nothing, saying why, when it drops every candidate', async () => {
		const tracker = new FakeTracker();
		const { run, said, errors, spend } = survey(
			ranked({ ...TOP, files: [] }, { ...NEXT, featureFile: NO_TICKET }),
			{ create: { writer: tracker, go: 'factory-go' } }
		);
		expect(await run()).toBe(0);
		const why =
			'Nightjar dropped every candidate the Session ranked: candidate 1, "Split the page module", it names no file; candidate 2, "Test the clock", nightjar create would refuse its Feature file; the file holds no Ticket; start each with "## Ticket 1: Title"';
		expect(errors).toHaveLength(2);
		expect(said).toContain(`the survey proposes no refactor: ${why}`);
		expect(readdirSync(join(repo, '.factory', 'plans'))).toEqual(['survey-2026-11-26.json']);
		expect(surveyOf()).toMatchObject({ summary: why, candidates: [] });
		expect(tracker.items.size).toBe(0);
		// the ledger keeps what the Session answered
		expect(spend.entries().at(-1)).toMatchObject({ step: 'survey', outcome: 'proposed' });
	});

	it('with --create, makes the Feature with no Signal and its Tickets ready', async () => {
		const tracker = new FakeTracker();
		const { run, said } = survey(proposed, { create: { writer: tracker, go: 'factory-go' } });
		expect(await run()).toBe(0);
		expect(tracker.items.get('1')).toMatchObject({
			title: 'Split the page module',
			signals: [],
			assignees: []
		});
		expect(defined(tracker.items.get('2'), 'Ticket #2').signals).toEqual(['ready']);
		expect(said).toContain(
			'#1 carries no Signal: assign it to yourself and give it the Go (factory-go) to build it.'
		);
	});

	it('writes a Survey file beside the Feature file, with the measures and the Session’s words', async () => {
		const { run } = survey();
		expect(await run()).toBe(0);
		const read = readNewestSurvey(repo);
		expect(read).toMatchObject({ kind: 'survey', name: 'survey-2026-11-26' });
		const { survey: file } = read.kind === 'survey' ? read : { survey: null };
		expect(file).toMatchObject({
			at: NOW.toISOString(),
			path: null,
			days: 90,
			costUsd: 0.75,
			summary: 'Split the page.',
			together: [],
			candidates: [TOP]
		});
		expect(file?.perFile.map((f) => f.file).sort()).toEqual([
			'docs/adr/first-use-git.md',
			'lib/tool.py',
			'src/clock.ts',
			'src/ui/page.ts'
		]);
	});

	it('names the Survey file as the Feature file, never writing over an earlier one', async () => {
		mkdirSync(join(repo, '.factory', 'plans'), { recursive: true });
		writeFileSync(join(repo, '.factory', 'plans', 'survey-2026-11-26.json'), 'edited');
		const { run } = survey();
		expect(await run()).toBe(0);
		expect(existsSync(join(repo, '.factory', 'plans', 'survey-2026-11-26-2.md'))).toBe(true);
		expect(readFileSync(join(repo, '.factory', 'plans', 'survey-2026-11-26.json'), 'utf8')).toBe(
			'edited'
		);
		expect(readNewestSurvey(repo)).toMatchObject({ kind: 'survey', name: 'survey-2026-11-26-2' });
	});

	it('writes only the Survey file when the Session proposes nothing', async () => {
		const nothing: SurveyOutcome = {
			kind: 'nothing',
			summary: 'The code is sound.',
			sessionId: 's-survey',
			costUsd: 0.25
		};
		const { run, said, spend } = survey(nothing);
		expect(await run()).toBe(0);
		expect(said).toContain('the survey proposes no refactor: The code is sound.');
		expect(readdirSync(join(repo, '.factory', 'plans'))).toEqual(['survey-2026-11-26.json']);
		expect(readNewestSurvey(repo)).toMatchObject({
			kind: 'survey',
			survey: { summary: 'The code is sound.', costUsd: 0.25 }
		});
		expect(spend.entries().at(-1)).toMatchObject({
			step: 'survey',
			outcome: 'nothing to propose',
			costUsd: 0.25
		});
	});

	it('records a Session that failed, with why, and writes no file, no Survey file either', async () => {
		const failed: SurveyOutcome = {
			kind: 'failed',
			why: 'it reached its budget',
			failure: 'budget',
			sessionId: 's-survey',
			costUsd: 3
		};
		const { run, errors, spend } = survey(failed);
		expect(await run()).toBe(1);
		expect(errors).toEqual(["the survey's Session failed: it reached its budget"]);
		expect(spend.entries().at(-1)).toMatchObject({
			step: 'survey',
			outcome: 'failed: it reached its budget',
			failure: 'budget'
		});
		expect(existsSync(join(repo, '.factory', 'plans'))).toBe(false);
	});
});
