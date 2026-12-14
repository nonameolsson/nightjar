// Each Tracker here is real over a fake system, or the in-memory fake; a build reads back what create made.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AzureDevOpsApi } from './azure-devops/api.js';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { AzureBoardsTracker } from './azure-devops/tracker.js';
import { ticketLine } from './coding-agent.js';
import { makeFeature, runCreateCommand } from './create.js';
import { FakeTracker } from './fakes/tracker.js';
import { readFeatureFile } from './feature-file.js';
import { FakeGitHub } from './github/fake-github.js';
import { GitHubTracker } from './github/tracker.js';
import { nextTicket } from './plan.js';
import { RetroRecordSchema } from './prompt.js';
import { DEFAULT_SIGNAL_NAMES, SIGNALS, type Signal } from './signals.js';
import type { FeatureWriter, Tracker } from './tracker.js';

const FILE = `# Share one HTML escape

Two renderers escape HTML their own way.

## Ticket 1: Move the escape into one module

**Model:** opus
**Effort:** high

Move it.

### Acceptance criteria

- [ ] one module exports escapeHtml

## Ticket 2: Use it in the comment renderer

**Blocked by:** 1

### Acceptance criteria

- [ ] comments escape through it

## Ticket 3: Use it in the page renderer

**Blocked by:** 1, 2

### Acceptance criteria

- [ ] pages escape through it
`;

interface Subject {
	readonly tracker: Tracker & FeatureWriter;
	// the Signals an item carries, read from the system itself
	readonly signalsOf: (id: string) => Promise<Signal[]>;
}

const fromNames = (names: readonly string[]) =>
	SIGNALS.filter((s) => names.some((n) => n.toLowerCase() === DEFAULT_SIGNAL_NAMES[s]));

const TRACKERS: [string, () => Subject][] = [
	[
		'the in-memory fake',
		() => {
			const tracker = new FakeTracker();
			return { tracker, signalsOf: (id) => Promise.resolve([...tracker.signalsOf(id)]) };
		}
	],
	[
		'GitHub Issues',
		() => {
			const github = new FakeGitHub('o/r', 'ann');
			return {
				tracker: new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES),
				signalsOf: async (id) => {
					const got = await github.gh(['api', `repos/o/r/issues/${id}`]);
					const issue = z
						.object({ labels: z.array(z.object({ name: z.string() })) })
						.parse(JSON.parse(got.out));
					return fromNames(issue.labels.map((l) => l.name));
				}
			};
		}
	],
	[
		'Azure DevOps Boards',
		() => {
			const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
			const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
			const settings = { project: 'Fabrikam', featureType: 'Epic', ticketType: 'Issue' };
			return {
				tracker: new AzureBoardsTracker(api, settings, DEFAULT_SIGNAL_NAMES),
				signalsOf: (id) => Promise.resolve(fromNames(ado.tagsOf(Number(id))))
			};
		}
	]
];

describe.each(TRACKERS)('makeFeature on %s', (_name, subject) => {
	it('makes the Feature with no Signal and its Tickets ready, which a build reads back in Build order', async () => {
		const { tracker, signalsOf } = subject();
		const plan = readFeatureFile(FILE);
		const made = await makeFeature(tracker, plan, () => undefined);

		expect(await tracker.feature(made.feature)).toEqual({
			id: made.feature,
			title: 'Share one HTML escape',
			body: 'Two renderers escape HTML their own way.'
		});
		expect(await signalsOf(made.feature)).toEqual([]);

		const tickets = await tracker.tickets(made.feature);
		expect(tickets.map((t) => t.id)).toEqual(made.tickets);
		expect(tickets.map((t) => t.title)).toEqual([
			'Move the escape into one module',
			'Use it in the comment renderer',
			'Use it in the page renderer'
		]);
		expect(tickets.map((t) => t.body)).toEqual(plan.tickets.map((t) => t.body));
		expect(tickets.map((t) => t.signals)).toEqual([['ready'], ['ready'], ['ready']]);
		for (const id of made.tickets) expect(await signalsOf(id)).toEqual(['ready']);

		const [a = '', b = '', c = ''] = made.tickets;
		expect(tickets.map((t) => t.blockedBy.map((x) => x.id).sort())).toEqual([
			[],
			[a],
			[a, b].sort()
		]);
		expect([
			ticketLine(tickets[0]?.body ?? '', 'Model'),
			ticketLine(tickets[0]?.body ?? '', 'Effort')
		]).toEqual(['opus', 'high']);
		// built in the order the file gives, each after what blocks it
		const built = new Set<string>();
		const order: string[] = [];
		for (let next = nextTicket(tickets, built); next; next = nextTicket(tickets, built)) {
			order.push(next.id);
			built.add(next.id);
		}
		expect(order).toEqual([a, b, c]);
	});
});

describe('runCreateCommand --dry-run', () => {
	let dir: string;
	let out: string[];
	let err: string[];
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'nightjar-create-'));
		out = [];
		err = [];
		vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => out.push(a.join(' ')));
		vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => err.push(a.join(' ')));
	});
	afterEach(() => {
		vi.restoreAllMocks();
		rmSync(dir, { recursive: true, force: true });
	});
	const dryRun = (text: string) => {
		const file = join(dir, 'plan.md');
		writeFileSync(file, text);
		return runCreateCommand(['--dry-run', file]);
	};

	it('names each Ticket’s Takes, as a count or as the models in order', async () => {
		const text = FILE.replace('**Effort:** high', '**Effort:** high\n**Takes:** 3').replace(
			'**Blocked by:** 1\n',
			'**Blocked by:** 1\n\nTakes: Opus, sonnet\n'
		);
		// run in `dir`, which has no factory.json, so this repo's own defaultWorkflow is not named
		writeFileSync(join(dir, 'plan.md'), text);
		expect(await runCreateCommand(['--dry-run', 'plan.md'], dir)).toBe(0);
		expect(out).toEqual([
			'nightjar: would make the Feature Share one HTML escape',
			'nightjar: would make Ticket 1 Move the escape into one module, on opus at high, 3 takes, ready',
			'nightjar: would make Ticket 2 Use it in the comment renderer, blocked by Ticket 1, takes on opus, sonnet, ready',
			'nightjar: would make Ticket 3 Use it in the page renderer, blocked by Ticket 1 and Ticket 2, ready'
		]);
	});

	it('refuses a file with a bad Takes line, naming its line', async () => {
		expect(await dryRun(FILE.replace('**Effort:** high', '**Effort:** high\n**Takes:** 5'))).toBe(
			2
		);
		expect(err.join('\n')).toContain(
			"line 9: Ticket 1's **Takes:** line must be a number from 1 to 4 or 2 to 4 model names"
		);
		expect(out).toEqual([]);
	});

	it('says nothing of Takes for a Ticket whose Takes line is 1, which builds once', async () => {
		expect(await dryRun(FILE.replace('**Effort:** high', '**Effort:** high\n**Takes:** 1'))).toBe(
			0
		);
		expect(out.join('\n')).not.toContain('take');
	});

	describe('a Feature’s Workflow', () => {
		const withLine = (name: string) =>
			FILE.replace(
				'Two renderers escape HTML their own way.\n',
				`Two renderers escape HTML their own way.\n\n**Workflow:** ${name}\n`
			);
		// a checkout at `dir` whose factory.json has the Workflows bug and docs
		const checkout = (extra: Record<string, unknown> = {}) => {
			spawnSync('git', ['init', '-q', dir]);
			const workflow = { steps: [], prompt: 'Build it.' };
			writeFileSync(
				join(dir, 'factory.json'),
				JSON.stringify({
					tracker: { type: 'github', repo: 'o/r' },
					codeHost: { type: 'github', repo: 'o/r' },
					check: 'make check',
					allowedCommands: [],
					workflows: { bug: workflow, docs: workflow },
					...extra
				})
			);
		};
		const dryIn = (text: string) => {
			writeFileSync(join(dir, 'plan.md'), text);
			return runCreateCommand(['--dry-run', 'plan.md'], dir);
		};

		it('names the Workflow its line picks, by factory.json’s own name', async () => {
			checkout();
			expect(await dryIn(withLine('Bug'))).toBe(0);
			expect(out[0]).toBe(
				'nightjar: would make the Feature Share one HTML escape, on the Workflow bug'
			);
		});

		it('names the repo’s defaultWorkflow for a Feature with no line', async () => {
			checkout({ defaultWorkflow: 'docs' });
			expect(await dryIn(FILE)).toBe(0);
			expect(out[0]).toBe(
				'nightjar: would make the Feature Share one HTML escape, on the default Workflow docs'
			);
		});

		it('names the model and effort a Workflow sets after its name, each on its own, and nothing for one that sets neither', async () => {
			const base = { steps: [], prompt: 'Build it.' };
			checkout({
				workflows: {
					bug: base,
					security: { ...base, model: 'opus', effort: 'high' },
					docs: { ...base, effort: 'low' },
					ui: { ...base, model: 'haiku' }
				}
			});
			const first = async (name: string) => {
				out.length = 0;
				expect(await dryIn(withLine(name))).toBe(0);
				return out[0];
			};
			const title = 'nightjar: would make the Feature Share one HTML escape';
			expect(await first('security')).toBe(`${title}, on the Workflow security, on opus at high`);
			expect(await first('docs')).toBe(`${title}, on the Workflow docs, at low`);
			expect(await first('ui')).toBe(`${title}, on the Workflow ui, on haiku`);
			expect(await first('bug')).toBe(`${title}, on the Workflow bug`);
		});

		it('names the model and effort of the defaultWorkflow too', async () => {
			checkout({
				workflows: { docs: { steps: [], prompt: 'Build it.', model: 'sonnet' } },
				defaultWorkflow: 'docs'
			});
			expect(await dryIn(FILE)).toBe(0);
			expect(out[0]).toBe(
				'nightjar: would make the Feature Share one HTML escape, on the default Workflow docs, on sonnet'
			);
		});

		it('refuses a line naming a Workflow factory.json does not have, listing those it has', async () => {
			checkout();
			expect(await dryIn(withLine('design'))).toBe(2);
			expect(err.join('\n')).toBe(
				"nightjar: plan.md: the Feature's `**Workflow:**` line names `design`, which is no Workflow. The Workflows known: `bug`, `docs`."
			);
			expect(out).toEqual([]);
		});

		it('names a line as written, unchecked, where no factory.json is read', async () => {
			expect(await dryIn(withLine('design'))).toBe(0);
			expect(out[0]).toBe(
				'nightjar: would make the Feature Share one HTML escape, on the Workflow design, unchecked with no factory.json'
			);
		});
	});
});

// The Retro's Feature file, with the marker Nightjar adds to it
const RETRO_FILE = FILE.replace(
	'Two renderers escape HTML their own way.\n',
	'Two renderers escape HTML their own way.\n\n<!-- nightjar:retro=retro-2026-11-26 -->\n'
);

const RECORD = {
	at: '2026-11-26T12:00:00.000Z',
	session: 's-retro',
	window: { from: '2026-10-27T12:00:00.000Z', to: '2026-11-26T12:00:00.000Z', days: 30 },
	outcome: 'proposed',
	summary: 'Name the check.',
	evidence: [],
	proposals: [],
	forNightjar: '',
	plan: '.factory/plans/retro-2026-11-26.md'
};

describe('a Retro’s Feature', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-create-retro-'));
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));
	const recordPath = () => join(root, '.factory', 'retros', 'retro-2026-11-26.json');
	const writeRecord = (text = `${JSON.stringify(RECORD)}\n`) => {
		mkdirSync(join(root, '.factory', 'retros'), { recursive: true });
		writeFileSync(recordPath(), text);
	};
	const recorded = () => RetroRecordSchema.parse(JSON.parse(readFileSync(recordPath(), 'utf8')));

	it('has its id written into the record of the Retro its marker names', async () => {
		writeRecord();
		const lines: string[] = [];
		const made = await makeFeature(
			new FakeTracker(),
			readFeatureFile(RETRO_FILE),
			(line) => lines.push(line),
			root
		);
		expect(recorded()).toEqual({ ...RECORD, feature: made.feature });
		expect(lines.filter((l) => l.startsWith('warning'))).toEqual([]);
	});

	it('is made with a warning when the record is missing', async () => {
		const tracker = new FakeTracker();
		const lines: string[] = [];
		const made = await makeFeature(
			tracker,
			readFeatureFile(RETRO_FILE),
			(line) => lines.push(line),
			root
		);
		expect(lines).toContain(
			'warning: .factory/retros/retro-2026-11-26.json is missing or unreadable, so the Retro is not linked to #1'
		);
		expect(made.tickets).toHaveLength(3);
		expect(existsSync(recordPath())).toBe(false);
	});

	it('is made with a warning when the record does not parse, and the record is left as it was', async () => {
		writeRecord('{ not json');
		const lines: string[] = [];
		const made = await makeFeature(
			new FakeTracker(),
			readFeatureFile(RETRO_FILE),
			(line) => lines.push(line),
			root
		);
		expect(lines.some((l) => l.startsWith('warning: '))).toBe(true);
		expect(made.tickets).toHaveLength(3);
		expect(readFileSync(recordPath(), 'utf8')).toBe('{ not json');
	});

	it('never reaches outside .factory/retros by a marker’s name', async () => {
		const plan = readFeatureFile(
			FILE.replace('their own way.\n', 'their own way.\n\n<!-- nightjar:retro=../../x -->\n')
		);
		const lines: string[] = [];
		await makeFeature(new FakeTracker(), plan, (line) => lines.push(line), root);
		expect(lines.some((l) => l.startsWith('warning'))).toBe(false);
		expect(existsSync(join(root, '.factory'))).toBe(false);
	});

	it('is made as any Feature is without a marker, leaving every record alone', async () => {
		writeRecord();
		const lines: string[] = [];
		await makeFeature(new FakeTracker(), readFeatureFile(FILE), (line) => lines.push(line), root);
		expect(recorded()).toEqual(RECORD);
		expect(lines.filter((l) => l.startsWith('warning'))).toEqual([]);
	});

	it('is made without a warning where no repo is given, as intake makes its Features', async () => {
		const lines: string[] = [];
		await makeFeature(new FakeTracker(), readFeatureFile(RETRO_FILE), (line) => lines.push(line));
		expect(lines.filter((l) => l.startsWith('warning'))).toEqual([]);
	});
});

describe('makeFeature', () => {
	it('says what it made as it goes, by the Tracker’s own references', async () => {
		const lines: string[] = [];
		await makeFeature(new FakeTracker(), readFeatureFile(FILE), (line) => lines.push(line));
		expect(lines).toEqual([
			'made the Feature #1 Share one HTML escape',
			'made Ticket 1 as #2 Move the escape into one module, ready',
			'made Ticket 2 as #3 Use it in the comment renderer, blocked by #2, ready',
			'made Ticket 3 as #4 Use it in the page renderer, blocked by #2 and #3, ready'
		]);
	});

	it('says what it made before the fault when the Tracker fails part way', async () => {
		const tracker = new FakeTracker();
		const make = tracker.createTicket;
		let count = 0;
		tracker.createTicket = (feature, ticket) =>
			(count += 1) === 2 ? Promise.reject(new Error('the Tracker is down')) : make(feature, ticket);
		await expect(makeFeature(tracker, readFeatureFile(FILE), () => undefined)).rejects.toThrow(
			'the Tracker is down; made before it: #1, #2. Nothing was undone.'
		);
	});
});
