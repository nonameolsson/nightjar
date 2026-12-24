import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { readNewestSurvey, surveyFile, writeSurveyFile, type SurveyFile } from './survey-file.js';
import {
	candidateKey,
	MAKE_WORDS,
	makeCandidate,
	noPresses,
	type FeatureMaker,
	type MakeDeps
} from './ui-survey-make.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-survey-make-'));
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'make check',
			allowedCommands: []
		})
	);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const at = new Date(2026, 11, 9, 14, 0);
const NAME = 'survey-2026-12-09';

const FEATURE = (title: string, extra = '') => `# ${title}

Why it is worth a refactor.${extra}

## Ticket 1: Pin the totals

### Acceptance criteria

- [ ] the totals stay

## Ticket 2: Move tax out

**Blocked by:** 1

### Acceptance criteria

- [ ] tax is its own module
`;

const candidate = (title: string, featureFile = FEATURE(title)) => ({
	title,
	kind: 'logic split across files' as const,
	files: ['src/invoice.ts'],
	why: 'They change together.',
	adr: null,
	featureFile
});

const SURVEY: SurveyFile = {
	at: at.toISOString(),
	path: null,
	days: 90,
	costUsd: 2.41,
	summary: 'Tax is tangled into invoices.',
	perFile: [{ file: 'src/invoice.ts', lines: 1200, commits: 30, tested: true }],
	together: [],
	candidates: [candidate('Pull tax out'), candidate('Test the PDF')]
};

const world = (tracker: FeatureMaker | string = new FakeTracker('ann', () => at)) => {
	writeSurveyFile(root, NAME, SURVEY);
	const deps: MakeDeps = {
		root,
		maker: () => Promise.resolve(tracker),
		presses: noPresses(),
		now: () => at
	};
	return { deps, tracker };
};

const surveyNow = (): SurveyFile => {
	const read = readNewestSurvey(root);
	if (read.kind !== 'survey') throw new Error(`no Survey: ${read.kind}`);
	return read.survey;
};

describe('MAKE_WORDS', () => {
	it('says how to make the Feature after the first press and how to leave it, and that a press made it', () => {
		expect(MAKE_WORDS.again).toBe('Press again to make it on the Tracker, Escape to leave it');
		expect(MAKE_WORDS.made).toBe('Made the Feature');
	});
});

describe('makeCandidate', () => {
	it('makes the candidate’s Feature and its Tickets with no Signal on the Feature, and records which Feature it made', async () => {
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		const answer = await makeCandidate(deps, NAME, '2');
		expect(answer).toEqual({ status: 200, body: { ok: true, feature: '1' } });
		expect(tracker.items.get('1')).toMatchObject({
			title: 'Test the PDF',
			signals: [],
			assignees: [],
			children: ['2', '3']
		});
		// each Ticket is ready, the second blocked by the first, as `nightjar create` makes them
		expect(tracker.items.get('2')).toMatchObject({ title: 'Pin the totals', signals: ['ready'] });
		expect(tracker.items.get('3')).toMatchObject({
			title: 'Move tax out',
			signals: ['ready'],
			blockedBy: ['2']
		});
		expect(surveyNow().made).toEqual([{ rank: 2, feature: '1', at: at.toISOString() }]);
		// the rest of the file is as it was
		expect(surveyNow()).toEqual({
			...SURVEY,
			made: [{ rank: 2, feature: '1', at: at.toISOString() }]
		});
	});

	it('refuses a second request for a candidate that made its Feature, and makes nothing more', async () => {
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		await makeCandidate(deps, NAME, '1');
		const again = await makeCandidate(deps, NAME, '1');
		expect(again.status).toBe(409);
		expect(again.body.why).toBe(
			'candidate 1 made the Feature #1 already, so nothing more was made'
		);
		expect(tracker.items.size).toBe(3);
		expect(surveyNow().made).toHaveLength(1);
	});

	it('refuses a second press while the first is still making the Feature', async () => {
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		const [first, second] = await Promise.all([
			makeCandidate(deps, NAME, '1'),
			makeCandidate(deps, NAME, '1')
		]);
		expect(first.status).toBe(200);
		expect(second.status).toBe(409);
		expect(tracker.items.size).toBe(3);
	});

	it('refuses a rank the Survey does not hold, and makes nothing', async () => {
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		for (const rank of ['0', '3', '-1', '1.5', 'one', '', null]) {
			const answer = await makeCandidate(deps, NAME, rank);
			expect(answer.status).toBe(404);
			expect(answer.body.ok).toBe(false);
		}
		expect(tracker.items.size).toBe(0);
		expect(surveyNow().made).toBeUndefined();
	});

	it('refuses a Survey that is not the newest, or none, and makes nothing', async () => {
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		writeSurveyFile(root, `${NAME}-2`, SURVEY);
		for (const name of [NAME, '../factory', null]) {
			const answer = await makeCandidate(deps, name, '1');
			expect(answer.status).toBe(409);
		}
		expect(tracker.items.size).toBe(0);
	});

	it('refuses where the Tracker cannot make a Feature, and records nothing', async () => {
		const { deps } = world('factory.json: tracker: ./my-tracker.js makes no Features');
		const answer = await makeCandidate(deps, NAME, '1');
		expect(answer).toEqual({
			status: 409,
			body: {
				ok: false,
				why: 'factory.json: tracker: ./my-tracker.js makes no Features, so nothing was made'
			}
		});
		expect(surveyNow().made).toBeUndefined();
	});

	it('refuses a Feature file whose Workflow line names no Workflow factory.json has, as nightjar create does', async () => {
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		writeSurveyFile(root, NAME, {
			...SURVEY,
			candidates: [candidate('Pull tax out', FEATURE('Pull tax out', '\n\n**Workflow:** nope'))]
		});
		const answer = await makeCandidate(deps, NAME, '1');
		expect(answer.status).toBe(409);
		expect(answer.body.why).toContain('nope');
		expect(tracker.items.size).toBe(0);
	});

	it('says which factory.json value to fix, and that a press after the fix needs no restart', async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'make check',
				allowedCommands: [],
				review: { fixRounds: 10 }
			})
		);
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		const answer = await makeCandidate(deps, NAME, '1');
		expect(answer).toEqual({
			status: 409,
			body: {
				ok: false,
				why: `factory.json: review.fixRounds: 10 is too big; it can be at most 5, so set it to 5 or less. Nothing was made: fix factory.json in ${root} and press again, with no restart`
			}
		});
		expect(tracker.items.size).toBe(0);
	});

	it('keeps a failed Tracker write for the card to say, records nothing, and forgets it once a press makes the Feature', async () => {
		const tracker = new FakeTracker('ann', () => at);
		const { deps } = world(tracker);
		const made = tracker.createTicket;
		tracker.createTicket = () => Promise.reject(new Error('gh: Bad Gateway (HTTP 502)'));
		const answer = await makeCandidate(deps, NAME, '1');
		expect(answer.status).toBe(502);
		const said = deps.presses.failed.get(candidateKey(NAME, 1));
		expect(said).toBe('gh: Bad Gateway (HTTP 502); made before it: #1. Nothing was undone.');
		expect(answer.body.why).toBe(said);
		expect(surveyNow().made).toBeUndefined();
		expect(readFileSync(join(root, surveyFile(NAME)), 'utf8')).not.toContain('"made"');
		tracker.createTicket = made;
		expect((await makeCandidate(deps, NAME, '1')).status).toBe(200);
		expect(deps.presses.failed.size).toBe(0);
		expect(deps.presses.making.size).toBe(0);
	});

	it('says a Tracker that cannot be opened on the card', async () => {
		const { deps } = world();
		const failing: MakeDeps = {
			...deps,
			maker: () => Promise.reject(new Error('gh is not signed in'))
		};
		const answer = await makeCandidate(failing, NAME, '1');
		expect(answer.status).toBe(502);
		expect(deps.presses.failed.get(candidateKey(NAME, 1))).toBe(
			'the Tracker could not be opened: gh is not signed in'
		);
		expect(surveyNow().made).toBeUndefined();
	});
});
