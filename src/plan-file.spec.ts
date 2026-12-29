// The Feature file a Retro or a Survey proposes, written to a temp folder over the fake Tracker: its name, its checks, and the Feature --create makes.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { FakeTracker } from './fakes/tracker.js';
import { planFile, planLedgerLine, readNewestPlan, writePlan, type PlanDeps } from './plan-file.js';

// Local noon, so the plan's local date is the 26th in any time zone.
const NOW = new Date(2026, 10, 26, 12);

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-plan-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const FILE = `# Split the page module

Why.

## Ticket 1: Characterise the page

### Acceptance criteria

- [ ] a test pins what it renders

## Ticket 2: Split it

**Blocked by:** 1

### Acceptance criteria

- [ ] two modules
`;

function deps(over: Partial<PlanDeps> = {}) {
	const said: string[] = [];
	const errors: string[] = [];
	const d: PlanDeps = {
		root,
		say: (line) => said.push(line),
		error: (line) => errors.push(line),
		...over
	};
	return { d, said, errors };
}

describe('the name of a plan', () => {
	it('is the prefix and the local date, under .factory/plans', () => {
		expect(planFile(root, 'retro', NOW)).toBe('.factory/plans/retro-2026-11-26.md');
		expect(planFile(root, 'survey', NOW)).toBe('.factory/plans/survey-2026-11-26.md');
	});

	it('ends in .json for a Shortlist, which proposes no Feature, and takes the next number there too', () => {
		expect(planFile(root, 'shortlist', NOW)).toBe('.factory/plans/shortlist-2026-11-26.json');
		mkdirSync(join(root, '.factory', 'plans'), { recursive: true });
		writeFileSync(join(root, '.factory', 'plans', 'shortlist-2026-11-26.json'), '{}');
		expect(planFile(root, 'shortlist', NOW)).toBe('.factory/plans/shortlist-2026-11-26-2.json');
	});

	it("takes the next number rather than write over that day's file, whoever proposed the other", () => {
		mkdirSync(join(root, '.factory', 'plans'), { recursive: true });
		writeFileSync(join(root, '.factory', 'plans', 'survey-2026-11-26.md'), 'edited');
		writeFileSync(join(root, '.factory', 'plans', 'survey-2026-11-26-2.md'), 'edited');
		expect(planFile(root, 'survey', NOW)).toBe('.factory/plans/survey-2026-11-26-3.md');
		expect(planFile(root, 'retro', NOW)).toBe('.factory/plans/retro-2026-11-26.md');
	});
});

describe('the newest plan of a prefix', () => {
	const Plan = z.object({ n: z.number() });
	const plans = (files: Record<string, string>) => {
		mkdirSync(join(root, '.factory', 'plans'), { recursive: true });
		for (const [name, text] of Object.entries(files))
			writeFileSync(join(root, '.factory', 'plans', name), text);
		return readNewestPlan(root, 'shortlist', 'Shortlist', Plan);
	};

	it('is the last day’s, by its number and not its letters, and no other prefix’s', () => {
		expect(readNewestPlan(root, 'shortlist', 'Shortlist', Plan)).toEqual({ kind: 'none' });
		expect(
			plans({
				'shortlist-2026-11-25-11.json': '{"n":1}',
				'shortlist-2026-11-26-2.json': '{"n":2}',
				'shortlist-2026-11-26-10.json': '{"n":10}',
				'shortlist-2026-11-26-10.json.bak': '{"n":4}',
				'survey-2026-11-27.json': '{"n":3}'
			})
		).toEqual({ kind: 'read', name: 'shortlist-2026-11-26-10', plan: { n: 10 } });
	});

	it('says why it cannot be read, and reads no older one in its place', () => {
		const json = plans({
			'shortlist-2026-11-25.json': '{"n":1}',
			'shortlist-2026-11-26.json': '{'
		});
		expect(json).toMatchObject({ kind: 'unreadable', name: 'shortlist-2026-11-26' });
		expect(json.kind === 'unreadable' && json.why).toContain(
			'.factory/plans/shortlist-2026-11-26.json could not be read as JSON: '
		);
		const shape = plans({ 'shortlist-2026-11-27.json': '{"n":"x"}' });
		expect(shape.kind === 'unreadable' && shape.why).toMatch(
			/shortlist-2026-11-27\.json is not a Shortlist file: .* at n$/
		);
	});
});

describe('writing a plan', () => {
	it('writes the file with a last newline, names it, and says how to make it', async () => {
		const { d, said, errors } = deps();
		expect(await writePlan(d, 'survey', FILE.trimEnd(), NOW)).toBe(0);
		expect(readFileSync(join(root, '.factory/plans/survey-2026-11-26.md'), 'utf8')).toBe(FILE);
		expect(said).toEqual([
			'wrote .factory/plans/survey-2026-11-26.md: Split the page module, 2 Tickets',
			'read it, then make it with: nightjar create .factory/plans/survey-2026-11-26.md'
		]);
		expect(errors).toEqual([]);
	});

	it('makes the Feature with --create, blocked Tickets linked, and no Signal on it', async () => {
		const tracker = new FakeTracker();
		const { d, said } = deps({ create: { writer: tracker, go: 'go-now' } });
		expect(await writePlan(d, 'retro', FILE, NOW)).toBe(0);
		expect(tracker.items.get('1')).toMatchObject({ title: 'Split the page module', signals: [] });
		expect(said.at(-1)).toBe(
			'#1 carries no Signal: assign it to yourself and give it the Go (go-now) to build it.'
		);
	});

	it('says why and exits 1 when the Tracker refuses, with the file still written', async () => {
		const refusing = new FakeTracker();
		refusing.createFeature = () => Promise.reject(new Error('the Tracker refused'));
		const { d, errors } = deps({ create: { writer: refusing, go: 'go-now' } });
		expect(await writePlan(d, 'survey', FILE, NOW)).toBe(1);
		expect(errors.join('\n')).toContain('the Tracker refused');
		expect(readFileSync(join(root, '.factory/plans/survey-2026-11-26.md'), 'utf8')).toBe(FILE);
	});
});

describe("the ledger's words for a plan's Session", () => {
	const ran = { sessionId: 's-1', costUsd: 1 };
	it.each([
		[
			{ kind: 'proposed', summary: 's', featureFile: FILE },
			{ outcome: 'proposed', end: 'done' }
		],
		[
			{ kind: 'nothing', summary: 's' },
			{ outcome: 'nothing to propose', end: 'done' }
		],
		[
			{ kind: 'failed', why: 'it reached its budget', failure: 'budget' },
			{ outcome: 'failed: it reached its budget', end: 'failed', failure: 'budget' }
		],
		[
			{ kind: 'paused', why: 'the daily limit' },
			{ outcome: 'paused: the daily limit', end: 'paused' }
		],
		[{ kind: 'aborted' }, { outcome: 'stopped by a person', end: 'stopped' }]
	] as const)('%o', (got, words) => {
		expect(planLedgerLine({ ...ran, ...got })).toEqual(words);
	});
});
