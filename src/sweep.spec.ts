// `nightjar sweep` (docs/adr/0023) through runNightjar over a fake Azure DevOps and the machine of stand-ins: the Features made under a Sweep, what they carry, and what the command leaves alone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { machine, type Machine } from './fakes/machine.js';
import { withoutTermLinks } from './footer.js';
import { runNightjar } from './main.js';

const ANN = 'ann@contoso.com';
const TOKEN = 'Bearer fake-azure-devops';
const CRITERIA = '### Acceptance criteria\n\n- [ ] it logs\n';
const SPEC = 'Replace the print calls with the logger.';
const CHILD = 'System.LinkTypes.Hierarchy-Forward';
const PREDECESSOR = 'System.LinkTypes.Dependency-Reverse';

const TRACKER = {
	type: 'azure-devops',
	organization: 'contoso',
	project: 'Fabrikam',
	featureType: 'Feature',
	ticketType: 'User Story'
};
const config = (extra: Record<string, unknown> = {}) => ({
	tracker: TRACKER,
	codeHost: { type: 'azure-devops', organization: 'contoso', project: 'Fabrikam', repo: 'app' },
	check: 'true',
	allowedCommands: ['make check'],
	...extra
});

let out: string[];
let err: string[];
let m: Machine;
let ado: FakeAzureDevOps;
beforeEach(() => {
	out = [];
	err = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

function world(settings: Record<string, unknown> = {}) {
	m = machine();
	ado = new FakeAzureDevOps('contoso', 'Fabrikam', ANN);
	ado.repository('app');
	m.writeConfig(config(settings));
}

// An Epic with the Tickets every repo gets: the first, built before the second, which it blocks. Gives its id.
function sweep(
	body = `${SPEC}\n\n**Repos:** app, api, web`,
	extra: { closedTicket?: true; withTheGo?: true } = {}
) {
	const id = ado.workItem({
		type: 'Epic',
		title: 'Use the logger',
		description: body,
		...(extra.withTheGo ? { assignedTo: ANN, tags: ['factory-go'] } : {})
	});
	const ticket = (title: string, description: string, closed = false) => {
		const t = ado.workItem({
			type: 'User Story',
			title,
			description,
			tags: ['ready-for-agent'],
			closed
		});
		ado.addChild(id, t);
		return t;
	};
	const first = ticket('Add the logger', `${CRITERIA}\n**Model:** sonnet\n**Effort:** high\n`);
	const second = ticket('Use the logger', CRITERIA);
	ado.precede(first, second);
	if (extra.closedTicket) ticket('Drop the old printer', CRITERIA, true);
	return id;
}

const run = (...argv: string[]) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env: m.env,
		request: ado.request
	});

const ids = (relations: { rel: string; url: string }[] | undefined, rel: string): number[] =>
	(relations ?? []).flatMap((r) => {
		const id = r.rel === rel ? /\/workItems\/(\d+)$/i.exec(r.url)?.[1] : undefined;
		return id === undefined ? [] : [Number(id)];
	});

// The batch read's answer, as far as `item` reads it.
const WORK_ITEMS = z.object({
	value: z.array(
		z.object({
			fields: z.object({
				'System.WorkItemType': z.string(),
				'System.Title': z.string(),
				'System.Description': z.string().optional(),
				'System.Tags': z.string().optional(),
				'System.AssignedTo': z.object({ uniqueName: z.string().optional() }).optional()
			}),
			relations: z.array(z.object({ rel: z.string(), url: z.string() })).optional()
		})
	)
});

// A work item as the Tracker shows it: its text, tags, assignee, children and blockers.
async function item(id: number) {
	const reply = await ado.request(
		`https://dev.azure.com/contoso/_apis/wit/workitems?ids=${String(id)}&$expand=relations&api-version=7.1`,
		{ method: 'GET', headers: { Authorization: TOKEN } }
	);
	const { value } = WORK_ITEMS.parse(JSON.parse(reply.text));
	const found = value[0];
	if (found === undefined) throw new Error(`no work item ${String(id)}`);
	const { fields } = found;
	const tags = fields['System.Tags'];
	return {
		type: fields['System.WorkItemType'],
		title: fields['System.Title'],
		description: fields['System.Description'] ?? '',
		tags: tags === undefined ? [] : tags.split(';').map((t) => t.trim()),
		assignee: fields['System.AssignedTo']?.uniqueName,
		children: ids(found.relations, CHILD),
		blockedBy: ids(found.relations, PREDECESSOR)
	};
}

// The Features under the Sweep, each with its Tickets in the order they were made.
async function featuresOf(sweepId: number) {
	const made = [];
	for (const child of (await item(sweepId)).children) {
		const feature = await item(child);
		if (feature.type !== 'Feature') continue;
		const tickets = [];
		for (const t of feature.children) tickets.push({ id: t, ...(await item(t)) });
		made.push({ id: child, ...feature, tickets });
	}
	return made;
}

// The calls that wrote since `from`, by method and address.
const writes = (from: number) =>
	ado.asked
		.slice(from)
		.filter((c) => c.method !== 'GET' && !/wiql/.test(c.url))
		.map((c) => `${c.method} ${c.url}`);

describe('nightjar sweep ID', () => {
	it('makes a Feature under the Sweep for each repo it lists, each with its Repo line, the spec and copies of the Tickets in Build order', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id))).toBe(0);
		expect(err).toEqual([]);

		const made = await featuresOf(id);
		expect(made.map((f) => f.title)).toEqual([
			'Use the logger: app',
			'Use the logger: api',
			'Use the logger: web'
		]);
		for (const [at, repo] of ['app', 'api', 'web'].entries()) {
			const feature = made[at];
			expect(feature?.description).toBe(`**Repo:** ${repo}\n\n${SPEC}`);
			// its own copies, never the Sweep's Tickets
			expect(feature?.tickets.map((t) => t.title)).toEqual(['Add the logger', 'Use the logger']);
			const [first, second] = feature?.tickets ?? [];
			expect(first?.id).toBeGreaterThan(id + 2);
			expect(first?.description).toContain('**Model:** sonnet\n**Effort:** high');
			expect(first?.description).toContain('- [ ] it logs');
			// blocked as the Sweep's Tickets are, and ready as they are
			expect(first?.blockedBy).toEqual([]);
			expect(second?.blockedBy).toEqual([first?.id]);
			expect(first?.tags).toEqual(['ready-for-agent']);
			expect(second?.tags).toEqual(['ready-for-agent']);
		}
		expect(out).toContain('nightjar: made the Feature AB#4 for app with 2 Tickets');
		// the Sweep and its own Tickets are as they were
		expect((await item(id)).tags).toEqual([]);
		expect(writes(0).filter((w) => w.includes(`/workitems/${String(id)}?`))).toEqual([]);
	});

	it('gives no Feature the Go, and assigns none, without --go', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id))).toBe(0);
		for (const f of await featuresOf(id)) {
			expect(f.tags).toEqual([]);
			expect(f.assignee).toBeUndefined();
		}
		expect(out.join('\n')).toContain('no Feature carries the Go');
		expect(ado.asked.some((c) => /System\.AssignedTo/.test(JSON.stringify(c.body)))).toBe(false);
	});

	it('assigns each new Feature to the person and gives it the Go with --go, once its Tickets are made', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id), '--go')).toBe(0);
		expect(err).toEqual([]);
		const made = await featuresOf(id);
		expect(made).toHaveLength(3);
		for (const f of made) {
			expect(f.assignee).toBe(ANN);
			expect(f.tags).toEqual(['factory-go']);
			// the Tickets carry no Go, only ready
			for (const t of f.tickets) expect(t.tags).toEqual(['ready-for-agent']);
		}
		expect(out).toContain(
			`nightjar: made the Feature AB#4 for app with 2 Tickets, assigned to ${ANN} and given the Go`
		);
		// the Sweep is no Feature: it is neither assigned nor given the Go
		const own = await item(id);
		expect(own.assignee).toBeUndefined();
		expect(own.tags).toEqual([]);
		// the Go is the last thing the first Feature gets: both its Tickets were ready before
		const patches = ado.asked
			.filter((c) => c.method === 'PATCH')
			.map((c) => JSON.stringify(c.body));
		const firstGo = patches.findIndex((b) => b.includes('factory-go'));
		expect(patches.slice(0, firstGo).filter((b) => b.includes('ready-for-agent'))).toHaveLength(2);
	});

	it('copies a Sweep’s open Tickets only', async () => {
		world();
		const id = sweep(undefined, { closedTicket: true });
		expect(await run('sweep', String(id))).toBe(0);
		for (const f of await featuresOf(id)) {
			expect(f.tickets.map((t) => t.title)).toEqual(['Add the logger', 'Use the logger']);
		}
	});

	it('makes only the Feature of a repo added to the line when run again, and edits no Feature that exists, though the spec changed', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id))).toBe(0);
		const before = await featuresOf(id);
		const known = ado.asked.length;
		const last = Math.max(
			...before.map((f) => f.id),
			...before.flatMap((f) => f.tickets.map((t) => t.id))
		);

		ado.setDescription(
			id,
			'Use the logger everywhere, with levels.\n\n**Repos:** app, api, web, docs'
		);
		out.length = 0;
		expect(await run('sweep', String(id))).toBe(0);
		expect(err).toEqual([]);

		const after = await featuresOf(id);
		expect(after.map((f) => f.title)).toEqual([
			...before.map((f) => f.title),
			'Use the logger: docs'
		]);
		// the new one has the changed spec; the others are as they were, to the Ticket
		expect(after[3]?.description).toBe('**Repo:** docs\n\nUse the logger everywhere, with levels.');
		expect(after.slice(0, 3)).toEqual(before);
		// nothing that stood was written to: every write names a work item made after it
		const touched = writes(known).flatMap((w) => [...w.matchAll(/workitems\/(\d+)\?/g)]);
		expect(touched.length).toBeGreaterThan(0);
		for (const t of touched) expect(Number(t[1])).toBeGreaterThan(last);
		expect(out.filter((l) => l.includes('already: left as it is'))).toHaveLength(3);
	});

	it('makes nothing when every listed repo has a Feature, and keeps the Feature of a repo taken off the line', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id))).toBe(0);
		const before = await featuresOf(id);
		const known = ado.asked.length;

		ado.setDescription(id, `${SPEC}\n\n**Repos:** app`);
		out.length = 0;
		expect(await run('sweep', String(id))).toBe(0);
		expect(writes(known)).toEqual([]);
		expect(await featuresOf(id)).toEqual(before);
		expect(out.join('\n')).toMatch(
			/AB#\d+ builds in api, which AB#1 no longer lists: kept as it is/
		);
		expect(out.join('\n')).toMatch(
			/AB#\d+ builds in web, which AB#1 no longer lists: kept as it is/
		);
		expect(out).toContain('nightjar: every repo AB#1 lists has a Feature: nothing to make');
	});

	it('counts a closed Feature as the repo’s own, so a finished repo is never made again', async () => {
		world();
		const id = sweep(`${SPEC}\n\n**Repos:** app`);
		const done = ado.workItem({
			type: 'Feature',
			title: 'Use the logger: app',
			description: '**Repo:** app\n\nOlder spec.',
			closed: true
		});
		ado.addChild(id, done);
		expect(await run('sweep', String(id))).toBe(0);
		expect((await featuresOf(id)).map((f) => f.id)).toEqual([done]);
	});

	it('names a repo as a Feature does, once whatever the case, and in backticks', async () => {
		world();
		const id = sweep(`${SPEC}\n\n**Repos:** \`app\`, App, api`);
		expect(await run('sweep', String(id))).toBe(0);
		expect((await featuresOf(id)).map((f) => f.title)).toEqual([
			'Use the logger: app',
			'Use the logger: api'
		]);
	});

	it('names the Feature and what it lacks when the Tracker fails on its second Ticket', async () => {
		world();
		const id = sweep();
		// the second write that makes a User Story fails: the first Feature stands with one Ticket of two
		let stories = 0;
		const failing = (url: string, init: Parameters<typeof ado.request>[1]) => {
			if (init.method === 'POST' && /workitems\/\$User%20Story/i.test(url) && ++stories === 2) {
				ado.failNext(/workitems\/\$User%20Story/i, 500);
			}
			return ado.request(url, init);
		};
		const code = await runNightjar(['sweep', String(id)], {
			os: { platform: 'linux', kernel: '' },
			cwd: m.root,
			env: m.env,
			request: failing
		});
		expect(code).toBe(1);
		const [half] = await featuresOf(id);
		expect(half?.tickets).toHaveLength(1);
		const line = err.join('\n');
		expect(line).toContain(`the Feature AB#${String(half?.id)} for app stands half made`);
		expect(line).toContain('lacks its Tickets: 1 of 2 made');
		expect(line).toContain('made before it: no Feature');
		expect(line).toContain(`finish or delete AB#${String(half?.id)}`);
	});
});

describe('nightjar sweep refuses', () => {
	const refused = async (argv: string[], reason: RegExp, code = 2) => {
		const known = ado.asked.length;
		expect(await run(...argv)).toBe(code);
		expect(err.join('\n')).toMatch(reason);
		expect(writes(known)).toEqual([]);
	};

	it('an item that is not one level above the Feature’s type', async () => {
		world();
		const feature = ado.workItem({
			type: 'Feature',
			title: 'A Feature',
			description: '**Repos:** app'
		});
		await refused(
			['sweep', String(feature)],
			/AB#1 is a Feature; a Sweep is an item of type Epic, one level above Feature/
		);
	});

	it('a Feature type that is the top level of the backlog', async () => {
		world({ tracker: { ...TRACKER, featureType: 'Epic', ticketType: 'Issue' } });
		ado.process = { system: 'Basic' };
		const id = ado.workItem({ type: 'Epic', title: 'E', description: '**Repos:** app' });
		await refused(['sweep', String(id)], /is the top level of the backlog of Fabrikam/);
	});

	it('a Sweep with no Repos line, or one that names no repo or a bad name', async () => {
		world();
		const none = sweep(SPEC);
		await refused(['sweep', String(none)], /AB#1 has no `\*\*Repos:\*\*` line/);
		const empty = sweep(`${SPEC}\n\n**Repos:**`);
		await refused(['sweep', String(empty)], /names no repo/);
		const bad = sweep(`${SPEC}\n\n**Repos:** app, a/b/c/d`);
		await refused(['sweep', String(bad)], /names `a\/b\/c\/d`, which is no repo name/);
	});

	it('a Sweep with no open Ticket to copy', async () => {
		world();
		const id = ado.workItem({ type: 'Epic', title: 'E', description: '**Repos:** app' });
		await refused(['sweep', String(id)], /has no open Ticket for its Features to copy/);
	});

	it('--go for a person the Tracker does not trust, before it makes anything', async () => {
		world({ trusted: ['bob@contoso.com'] });
		const id = sweep();
		await refused(['sweep', String(id), '--go'], /ann@contoso\.com is not trusted/);
		// without --go the Features are made all the same
		expect(await run('sweep', String(id))).toBe(0);
	});

	it('a missing or second Sweep, and an argument it does not know', async () => {
		world();
		await refused(['sweep'], /say which Sweep/);
		await refused(['sweep', '1', '2'], /one Sweep at a time/);
		await refused(['sweep', '1', '--fast'], /unknown argument --fast/);
	});

	it('an item the Tracker has not got', async () => {
		world();
		await refused(['sweep', '99'], /[Ww]ork item 99/, 1);
	});

	it('GitHub with tracker.reach "repo", as a Sweep’s Features are made in the repos it lists', async () => {
		world({
			tracker: { type: 'github', repo: 'o/r' },
			codeHost: { type: 'github', repo: 'o/r' }
		});
		await refused(
			['sweep', '1'],
			/tracker\.reach: on GitHub a Sweep makes each repo's Feature in that repo, so `nightjar sweep` needs "reach": "owner"/
		);
	});
});

describe('a run and a Sweep', () => {
	it('never builds the Sweep: not as the oldest Feature with the Go, and not when it is named', async () => {
		world();
		// the Sweep is assigned to the person and carries the Go, as one given it by mistake would
		const id = sweep(undefined, { withTheGo: true });
		const calls = ado.asked.length;
		expect(await run('--once')).toBe(0);
		expect(m.calls('claude')).not.toContain('-p ');
		expect(out.join('\n')).not.toContain(`#${String(id)}`);

		expect(await run(String(id))).toBe(2);
		expect(err.join('\n')).toContain(`#${String(id)} is a Sweep`);
		expect(err.join('\n')).toContain(`nightjar sweep ${String(id)}`);
		expect(m.calls('claude')).not.toContain('-p ');
		// naming it changed nothing on it
		expect(writes(calls).filter((w) => w.includes(`/workitems/${String(id)}?`))).toEqual([]);
	});

	it('hands back a Feature whose body holds a Repos line, starting no Ticket, as it is a Sweep', async () => {
		world();
		const feature = ado.workItem({
			type: 'Feature',
			title: 'Use the logger',
			description: `${SPEC}\n\n**Repos:** app, api`,
			assignedTo: ANN,
			tags: ['factory-go']
		});
		const ticket = ado.workItem({
			type: 'User Story',
			title: 'Add the logger',
			description: CRITERIA,
			tags: ['ready-for-agent']
		});
		ado.addChild(feature, ticket);
		expect(await run('--once')).toBe(0);
		expect(m.calls('claude')).not.toContain('-p ');
		expect(ado.tagsOf(feature)).toContain('needs-info');
		expect(ado.tagsOf(feature)).not.toContain('factory-go');
		const said = ado.asked
			.filter((c) => c.method === 'POST' && /comments/.test(c.url))
			.map((c) => JSON.stringify(c.body))
			.join('\n');
		expect(said).toContain(`#${String(feature)} is a Sweep`);
		// the comment's first use of "Ticket" links to the Words page; the words are read without it
		expect(withoutTermLinks(said)).toContain('No Ticket was started.');
	});
});
