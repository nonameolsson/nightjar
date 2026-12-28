// `nightjar sweep` on GitHub (docs/adr/0026) through runNightjar over a fake GitHub with a repo for each and the machine of stand-ins: each repo's Feature made in that repo under the Sweep, the checks made before anything is, and what the command leaves alone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeGitHub, type SeenIssue } from './github/fake-github.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar } from './main.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';

const ANN = 'ann';
const HOME_REPO = 'o/r';
const CRITERIA = '### Acceptance criteria\n\n- [ ] it logs\n';
const SPEC = 'Replace the print calls with the logger.';
const READY = DEFAULT_SIGNAL_NAMES.ready;
const GO = DEFAULT_SIGNAL_NAMES.go;

const config = (tracker: Record<string, unknown> = {}) => ({
	tracker: { type: 'github', repo: HOME_REPO, reach: 'owner', ...tracker },
	codeHost: { type: 'github', repo: HOME_REPO },
	check: 'true',
	allowedCommands: ['make check']
});

let out: string[];
let err: string[];
let m: Machine;
let github: FakeGitHub;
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

// The repo's fake: the Home repo's, or another of the owner's.
const fakeOf = (repo: string): FakeGitHub => (repo === HOME_REPO ? github : github.other(repo));

// The repo has opted in: a committed factory.json and every Signal label.
function optIn(repo: string, labels = Object.values(DEFAULT_SIGNAL_NAMES)) {
	const fake = fakeOf(repo);
	fake.commitFile('factory.json', '{}');
	for (const label of labels) fake.addRepoLabel(label);
}

// The Home repo o/r and o/api and o/web beside it, each opted in; Ann has write access to the Home repo, so she is trusted.
function world(tracker: Record<string, unknown> = {}) {
	m = machine();
	m.writeConfig(config(tracker));
	github = new FakeGitHub(HOME_REPO, ANN);
	github.grant(ANN, 'write');
	for (const repo of [HOME_REPO, 'o/api', 'o/web']) optIn(repo);
}

// A Sweep in the repo `on` with the Tickets every repo gets: "Use the logger", made first, is blocked by "Add the logger", so their Build order is the other way round. Gives its number.
function sweep(
	body = `${SPEC}\n\n**Repos:** r, api, web`,
	extra: { on?: string; closedTicket?: true; withTheGo?: true } = {}
): number {
	const on = fakeOf(extra.on ?? HOME_REPO);
	const id = on.issue({
		title: 'Use the logger',
		body,
		state: 'open',
		labels: extra.withTheGo ? [GO] : [],
		assignees: extra.withTheGo ? [ANN] : []
	});
	const ticket = (title: string, text: string, state: 'open' | 'closed' = 'open') => {
		const t = on.issue({ title, body: text, state, labels: [READY], assignees: [] });
		on.addSubIssue(id, t);
		return t;
	};
	const use = ticket('Use the logger', CRITERIA);
	const add = ticket('Add the logger', `${CRITERIA}\n**Model:** sonnet\n**Effort:** high\n`);
	on.block(use, add);
	if (extra.closedTicket) ticket('Drop the old printer', CRITERIA, 'closed');
	return id;
}

const run = (...argv: string[]) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env: m.env,
		gh: github.gh
	});

interface MadeFeature extends SeenIssue {
	readonly repo: string;
	readonly number: number;
	readonly tickets: readonly (SeenIssue & { readonly repo: string; readonly number: number })[];
}

// The Features under the Sweep, the sub-issues with a Repo line, each with its Tickets in the order they were made.
function featuresOf(sweepId: number, on = HOME_REPO): MadeFeature[] {
	return fakeOf(on)
		.seen(sweepId)
		.subIssues.map((r) => ({ ...r, ...fakeOf(r.repo).seen(r.number) }))
		.filter((f) => /^\*\*Repo:\*\*/m.test(f.body))
		.map((f) => ({
			...f,
			tickets: f.subIssues.map((t) => ({ ...t, ...fakeOf(t.repo).seen(t.number) }))
		}));
}

// The calls that wrote since `from`, by method and path.
const writes = (from = 0) =>
	github.calls
		.slice(from)
		.filter((c) => c.method !== 'GET')
		.map((c) => `${c.method} ${c.path}`);

describe('nightjar sweep ID on GitHub', () => {
	it('makes each listed repo’s Feature in that repo, under the Sweep, with its Repo line, the spec and copies of the Tickets in Build order with their blocking links', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id))).toBe(0);
		expect(err).toEqual([]);

		const made = featuresOf(id);
		expect(made.map((f) => [f.repo, f.title])).toEqual([
			[HOME_REPO, 'Use the logger: r'],
			['o/api', 'Use the logger: api'],
			['o/web', 'Use the logger: web']
		]);
		for (const [at, name] of ['r', 'api', 'web'].entries()) {
			const feature = made[at];
			expect(feature?.body).toBe(`**Repo:** ${name}\n\n${SPEC}`);
			expect(feature?.labels).toEqual([]);
			expect(feature?.assignees).toEqual([]);
			// its own copies, in its own repo, in Build order: the blocker first
			const [first, second] = feature?.tickets ?? [];
			expect(feature?.tickets.map((t) => [t.repo, t.title])).toEqual([
				[feature?.repo, 'Add the logger'],
				[feature?.repo, 'Use the logger']
			]);
			expect(first?.body).toContain('**Model:** sonnet\n**Effort:** high');
			expect(first?.blockedBy).toEqual([]);
			expect(second?.blockedBy).toEqual([first?.number]);
			expect(first?.labels).toEqual([READY]);
			expect(second?.labels).toEqual([READY]);
		}
		expect(out).toContain('nightjar: made the Feature #4 for r with 2 Tickets');
		expect(out).toContain('nightjar: made the Feature o/api#1 for api with 2 Tickets');
		expect(out).toContain('nightjar: made the Feature o/web#1 for web with 2 Tickets');
		expect(out.join('\n')).toContain('no Feature carries the Go');
		// the Sweep and its own Tickets are as they were, but for the Features under it
		expect(github.seen(id).labels).toEqual([]);
		expect(writes().filter((w) => /^PATCH repos\/o\/r\/issues\/[123]$/.test(w))).toEqual([]);
		expect(github.seen(id).subIssues.slice(0, 2)).toEqual([
			{ repo: HOME_REPO, number: 2 },
			{ repo: HOME_REPO, number: 3 }
		]);
	});

	it('assigns each new Feature to the person and gives it the Go with --go, its Tickets only ready', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id), '--go')).toBe(0);
		expect(err).toEqual([]);
		const made = featuresOf(id);
		expect(made).toHaveLength(3);
		for (const f of made) {
			expect(f.assignees).toEqual([ANN]);
			expect(f.labels).toEqual([GO]);
			for (const t of f.tickets) expect(t.labels).toEqual([READY]);
		}
		expect(out).toContain(
			`nightjar: made the Feature o/api#1 for api with 2 Tickets, assigned to ${ANN} and given the Go`
		);
		expect(github.seen(id).assignees).toEqual([]);
		expect(github.seen(id).labels).toEqual([]);
	});

	it('copies a Sweep’s open Tickets only', async () => {
		world();
		const id = sweep(undefined, { closedTicket: true });
		expect(await run('sweep', String(id))).toBe(0);
		for (const f of featuresOf(id)) {
			expect(f.tickets.map((t) => t.title)).toEqual(['Add the logger', 'Use the logger']);
		}
	});

	it('reads a Sweep that lives in another repo of the owner, named owner/name#N, and makes the Features under it', async () => {
		world();
		const id = sweep(`${SPEC}\n\n**Repos:** r, web`, { on: 'o/api' });
		expect(await run('sweep', `o/api#${String(id)}`)).toBe(0);
		expect(err).toEqual([]);
		expect(featuresOf(id, 'o/api').map((f) => [f.repo, f.title])).toEqual([
			[HOME_REPO, 'Use the logger: r'],
			['o/web', 'Use the logger: web']
		]);
		expect(out).toContain('nightjar: made the Feature #1 for r with 2 Tickets');
	});

	it('makes only the Feature of a repo added to the line when run again, and writes to no Feature that stands', async () => {
		world();
		const id = sweep(`${SPEC}\n\n**Repos:** r, api`);
		expect(await run('sweep', String(id))).toBe(0);
		const before = featuresOf(id);
		const known = github.calls.length;

		github.setBody(id, `Use the logger everywhere.\n\n**Repos:** r, api, web`);
		out.length = 0;
		expect(await run('sweep', String(id))).toBe(0);
		expect(err).toEqual([]);

		const after = featuresOf(id);
		expect(after.slice(0, 2)).toEqual(before);
		expect(after[2]?.repo).toBe('o/web');
		expect(after[2]?.body).toBe('**Repo:** web\n\nUse the logger everywhere.');
		// every write is to o/web, but the one that puts its Feature under the Sweep
		for (const w of writes(known)) {
			expect(
				w.startsWith('POST repos/o/web/') || w === `POST repos/o/r/issues/${String(id)}/sub_issues`
			).toBe(true);
		}
		expect(out.filter((l) => l.includes('already: left as it is'))).toHaveLength(2);
	});

	it('makes nothing when every listed repo has a Feature, and keeps the Feature of a repo taken off the line', async () => {
		world();
		const id = sweep();
		expect(await run('sweep', String(id))).toBe(0);
		const before = featuresOf(id);
		const known = github.calls.length;

		github.setBody(id, `${SPEC}\n\n**Repos:** r`);
		out.length = 0;
		expect(await run('sweep', String(id))).toBe(0);
		expect(writes(known)).toEqual([]);
		expect(featuresOf(id)).toEqual(before);
		expect(out).toContain(
			'nightjar: o/api#1 builds in api, which #1 no longer lists: kept as it is'
		);
		expect(out).toContain('nightjar: every repo #1 lists has a Feature: nothing to make');
	});

	it('counts a closed Feature in its repo as the repo’s own, so a finished repo is never made again', async () => {
		world();
		const id = sweep(`${SPEC}\n\n**Repos:** api`);
		const api = github.other('o/api');
		const done = api.issue({
			title: 'Use the logger: api',
			body: `**Repo:** api\n\n${SPEC}`,
			state: 'closed',
			labels: [],
			assignees: []
		});
		github.addSubIssue(id, done, api);
		const known = github.calls.length;
		expect(await run('sweep', String(id))).toBe(0);
		expect(featuresOf(id).map((f) => [f.repo, f.number])).toEqual([['o/api', done]]);
		expect(writes(known)).toEqual([]);
	});
});

describe('nightjar sweep on GitHub refuses, before it makes anything', () => {
	const refused = async (argv: string[], ...reasons: RegExp[]) => {
		const known = github.calls.length;
		expect(await run(...argv)).toBe(2);
		for (const reason of reasons) expect(err.join('\n')).toMatch(reason);
		expect(writes(known)).toEqual([]);
	};

	it('a Sweep listing a repo that does not exist, one with no factory.json, one lacking a Signal label and one of another owner, naming each', async () => {
		world();
		// o/none has its labels but no factory.json; o/few lacks one label; o/ghost is no repo
		const none = github.other('o/none');
		for (const label of Object.values(DEFAULT_SIGNAL_NAMES)) none.addRepoLabel(label);
		optIn(
			'o/few',
			Object.values(DEFAULT_SIGNAL_NAMES).filter((l) => l !== DEFAULT_SIGNAL_NAMES.explore)
		);
		const id = sweep(`${SPEC}\n\n**Repos:** r, ghost, none, few, p/elsewhere, api`);
		await refused(
			['sweep', String(id)],
			/nothing was made for #1, which fails these checks:/,
			/^ {2}o\/ghost: no such repo of o that gh's login can see$/m,
			/^ {2}o\/none: no factory\.json committed on its default branch/m,
			/^ {2}o\/few: lacks the Signal label factory-explore; run `nightjar init` in it$/m,
			/^ {2}p\/elsewhere: not a repo of o, the owner this run builds in$/m
		);
		expect(err.join('\n')).not.toMatch(/o\/api:|o\/r:/);
		expect(featuresOf(id)).toEqual([]);
	});

	it('a Sweep whose Tickets and Features would pass the 100 sub-issues GitHub holds, saying by how many', async () => {
		world();
		const id = sweep();
		for (let n = 0; n < 97; n += 1) {
			const t = github.issue({
				title: `Ticket ${String(n)}`,
				body: CRITERIA,
				state: 'open',
				labels: [READY],
				assignees: []
			});
			github.addSubIssue(id, t);
		}
		// 99 Tickets and a Feature for each of three repos
		await refused(
			['sweep', String(id)],
			/#1 would hold 102 sub-issues, its 99 Tickets and 3 Features, 2 more than the 100 the Tracker holds under one issue: split it/
		);
	});

	it('on a Home repo whose tracker.reach is "repo", saying why', async () => {
		world({ reach: 'repo' });
		const id = sweep();
		await refused(['sweep', String(id)], /tracker\.reach: .*needs "reach": "owner"/);
	});

	it('an issue with no Repos line', async () => {
		world();
		const id = sweep(SPEC);
		await refused(['sweep', String(id)], /#1 has no `\*\*Repos:\*\*` line/);
	});
});

describe('a run on GitHub and a Sweep', () => {
	it('never builds a Sweep, though it carries the Go and is assigned: it is handed back, and naming it is refused', async () => {
		world();
		const id = sweep(undefined, { withTheGo: true });
		expect(await run('--once')).toBe(0);
		expect(m.calls('claude')).not.toContain('-p ');
		expect(github.labelsOf(id)).not.toContain(GO);
		expect(github.said(id).join('\n')).toContain('**Split this Feature by repo');
		expect(github.said(id).join('\n')).toContain(`nightjar sweep ${String(id)}`);

		expect(await run(String(id))).toBe(2);
		expect(err.join('\n')).toContain(`#${String(id)} is a Sweep`);
		expect(m.calls('claude')).not.toContain('-p ');
	});
});
