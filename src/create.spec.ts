// Each Tracker here is real over a fake system, or the in-memory fake; a build reads back what create made.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
		expect(await dryRun(text)).toBe(0);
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
