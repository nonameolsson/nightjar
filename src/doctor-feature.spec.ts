// `nightjar doctor FEATURE` by its output, over a machine of stand-ins and a fake GitHub.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { machine, type Machine } from './fakes/machine.js';
import { GitHubCodeHost, type GitRunner } from './github/code-host.js';
import { failed } from './github/fake-gh.js';
import { FakeGitHub } from './github/fake-github.js';
import { runNightjar } from './main.js';
import { branchFor } from './worktree.js';

let out: string[];
let err: string[];
let m: Machine;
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

const GOOD = '### Acceptance criteria\n\n- [ ] it works\n';

// what it says first of a Feature with no `**Repo:**` line
const NONE =
	'nightjar: #1: names no repo (no `**Repo:**` line), so a run builds it in whichever repo it holds';

// Feature #1 with a Ticket per body, in order, and a closed Ticket that has no criteria.
function feature(bodies: readonly string[], featureBody = ''): FakeGitHub {
	const github = new FakeGitHub('o/r', 'ann');
	const parent = github.issue({
		title: 'A Feature',
		body: featureBody,
		state: 'open',
		labels: ['factory-go'],
		assignees: ['ann']
	});
	for (const body of bodies) {
		const child = github.issue({
			title: 'A Ticket',
			body,
			state: 'open',
			labels: ['ready-for-agent'],
			assignees: ['ann']
		});
		github.addSubIssue(parent, child);
	}
	const closed = github.issue({
		title: 'Done',
		body: 'nothing',
		state: 'closed',
		labels: [],
		assignees: []
	});
	github.addSubIssue(parent, closed);
	return github;
}

const REVIEW = {
	steps: [{ name: 'critique', prompt: '/critique', point: 'afterAllTickets' }]
};

async function doctor(github: FakeGitHub, argv: string[], extra: Record<string, unknown> = {}) {
	m = machine();
	m.writeConfig({
		tracker: { type: 'github' },
		codeHost: { type: 'github' },
		check: 'make check',
		allowedCommands: ['make check'],
		...extra
	});
	return runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env: m.env,
		gh: github.gh
	});
}

describe('nightjar doctor FEATURE', () => {
	it('says ok for each open Ticket and exits 0 when every one passes', async () => {
		const github = feature([GOOD, `${GOOD}\n**Model:** opus\n`]);
		expect(await doctor(github, ['doctor', '1'])).toBe(0);
		expect(out).toEqual([NONE, 'nightjar: #2: ok', 'nightjar: #3: ok']);
		expect(err).toEqual([]);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});

	it('says each fault of a Ticket that fails, exits 1, and writes nothing', async () => {
		const github = feature([GOOD, 'no criteria here\n\n**Effort:**\n']);
		expect(await doctor(github, ['1', '--dry-run'])).toBe(1);
		expect(out[1]).toBe('nightjar: #2: ok');
		expect(out[2]).toMatch(
			/^nightjar: #3: .*Acceptance criteria.* Its \*\*Effort:\*\* line has no value/
		);
		expect(out).toHaveLength(3);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});

	describe('across the Tickets', () => {
		const noWrites = (github: FakeGitHub) =>
			expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);

		it('fails a Ticket blocked by an open issue of no Feature outside it, and says to close that issue', async () => {
			const github = feature([GOOD, GOOD]);
			const outside = github.issue({
				title: 'Elsewhere',
				body: '',
				state: 'open',
				labels: [],
				assignees: []
			});
			github.block(3, outside);
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out[1]).toBe('nightjar: #2: ok');
			expect(out[2]).toBe(
				'nightjar: #3: It waits on #5, which is open (#5 has no Feature). Next step: close #5, then give the Go again.'
			);
			expect(out).toHaveLength(3);
			noWrites(github);
		});

		// Feature #5, titled Other, with its open Ticket #6, which blocks this Feature's #3.
		function blockedByOther(labels: readonly string[]): FakeGitHub {
			const github = feature([GOOD, GOOD]);
			const other = github.issue({
				title: 'Other',
				body: '',
				state: 'open',
				labels,
				assignees: ['ann']
			});
			const theirs = github.issue({
				title: 'Theirs',
				body: GOOD,
				state: 'open',
				labels: ['ready-for-agent'],
				assignees: []
			});
			github.addSubIssue(other, theirs);
			github.block(3, theirs);
			return github;
		}

		it('names the Blocking Feature, links its draft pull request, says where it stands and what to do', async () => {
			const github = blockedByOther(['factory-go']);
			const noGit: GitRunner = () => Promise.resolve(failed('no git here'));
			const host = new GitHubCodeHost('o/r', github.gh, noGit);
			const pull = await host.createDraft({
				title: 'Other',
				head: branchFor('5', 'Other'),
				base: 'main',
				body: 'Built.'
			});
			const writes = github.calls.length;
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			const ref = `#${String(pull.id)}`;
			expect(out[2]).toBe(
				`nightjar: #3: It waits on #6, a Ticket of Feature #5, whose pull request is ${ref} at ${pull.url} (draft open). Next step: merge ${ref}, then give the Go again.`
			);
			expect(github.calls.slice(writes).filter((c) => c.method !== 'GET')).toEqual([]);
		});

		it('says a Blocking Feature has no pull request yet and no Go, and to give it the Go', async () => {
			const github = blockedByOther([]);
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out[2]).toBe(
				'nightjar: #3: It waits on #6, a Ticket of Feature #5, which has no pull request yet (no Go yet). Next step: give #5 the Go.'
			);
			noWrites(github);
		});

		it('says a Blocking Feature that waits on a person is the one to see to', async () => {
			const github = blockedByOther(['factory-go', 'needs-info']);
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out[2]).toBe(
				'nightjar: #3: It waits on #6, a Ticket of Feature #5, which has no pull request yet (waits on a person). Next step: see to #5, which waits on a person.'
			);
		});

		it('passes a blocker that is closed or among the Feature’s Tickets', async () => {
			const github = feature([GOOD, GOOD]);
			// #4 is the Feature's closed Ticket; #2 is an open one
			github.block(3, 2);
			github.block(3, 4);
			const done = github.issue({
				title: 'Elsewhere, done',
				body: '',
				state: 'closed',
				labels: [],
				assignees: []
			});
			github.block(2, done);
			expect(await doctor(github, ['doctor', '1'])).toBe(0);
			expect(out).toEqual([NONE, 'nightjar: #2: ok', 'nightjar: #3: ok']);
		});

		it('fails a blocking loop, naming each Ticket', async () => {
			const github = feature([GOOD, GOOD, GOOD]);
			github.block(2, 3);
			github.block(3, 2);
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out).toEqual([
				NONE,
				'nightjar: #2: ok',
				'nightjar: #3: ok',
				'nightjar: #4: ok',
				'nightjar: #1: The Tickets #2, #3 block each other in a loop, so none of them is built.'
			]);
			noWrites(github);
		});

		it('fails a Ticket that blocks itself, but not a chain', async () => {
			const github = feature([GOOD, GOOD]);
			github.block(2, 2);
			github.block(3, 2);
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out.at(-1)).toBe(
				'nightjar: #1: The Tickets #2 block each other in a loop, so none of them is built.'
			);
			expect(out).toHaveLength(4);
		});

		it('fails an open Ticket without the ready Signal', async () => {
			const github = new FakeGitHub('o/r', 'ann');
			const parent = github.issue({
				title: 'A Feature',
				body: '',
				state: 'open',
				labels: [],
				assignees: []
			});
			const child = github.issue({
				title: 'A Ticket',
				body: GOOD,
				state: 'open',
				labels: [],
				assignees: []
			});
			github.addSubIssue(parent, child);
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out).toEqual([
				NONE,
				'nightjar: #2: It does not carry the ready Signal, so a build skips it; give it the Signal or close it.'
			]);
			noWrites(github);
		});

		it('fails a Feature with no open Tickets', async () => {
			const github = feature([]);
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out).toEqual([
				NONE,
				'nightjar: #1: It has no open Ticket, so a build has nothing to do.'
			]);
			noWrites(github);
		});

		it('fails a Workflow line naming a Workflow factory.json does not have', async () => {
			const github = feature([GOOD], '**Workflow:** design-review\n');
			expect(await doctor(github, ['doctor', '1'], { workflows: { review: REVIEW } })).toBe(1);
			expect(out).toEqual([
				NONE,
				'nightjar: #2: ok',
				'nightjar: #1: Its **Workflow:** line names `design-review`, which factory.json does not have. The Workflows known: review.'
			]);
			noWrites(github);
		});

		it('passes a Workflow line naming a Workflow factory.json has', async () => {
			const github = feature([GOOD], '**Workflow:** Review\n');
			expect(await doctor(github, ['doctor', '1'], { workflows: { review: REVIEW } })).toBe(0);
			expect(out).toEqual([NONE, 'nightjar: #2: ok']);
		});
	});

	describe('the Repo line', () => {
		it('says which repo the Feature names, in any case, with or without the bold', async () => {
			for (const line of ['**Repo:** o/r', 'repo: o/r', '**REPO:**  `o/r`']) {
				out.length = 0;
				const github = feature([GOOD], `${line}\n`);
				expect(await doctor(github, ['doctor', '1'])).toBe(0);
				expect(out).toEqual(['nightjar: #1: names the repo o/r', 'nightjar: #2: ok']);
				m.remove();
			}
		});

		it('says a run in this repo would skip a Feature that names another', async () => {
			const github = feature([GOOD], '**Repo:** o/other\n');
			expect(await doctor(github, ['doctor', '1'])).toBe(0);
			expect(out[0]).toBe('nightjar: #1: names the repo o/other, so a run in o/r skips it');
			expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
		});

		it('says a run with tracker.reach "owner" builds a Feature that names another repo of the owner there, and skips one of another owner', async () => {
			const tracker = { type: 'github', reach: 'owner' };
			const github = feature([GOOD], '**Repo:** other\n');
			expect(await doctor(github, ['doctor', '1'], { tracker })).toBe(0);
			expect(out[0]).toBe(
				'nightjar: #1: names the repo other, which a run in o/r fetches and builds in as o/other'
			);
			m.remove();
			out.length = 0;
			const elsewhere = feature([GOOD], '**Repo:** p/elsewhere\n');
			expect(await doctor(elsewhere, ['doctor', '1'], { tracker })).toBe(0);
			expect(out[0]).toBe('nightjar: #1: names the repo p/elsewhere, so a run in o/r skips it');
		});

		it('fails a line that names no repo, and says why', async () => {
			const github = feature([GOOD], '**Repo:**\n');
			expect(await doctor(github, ['doctor', '1'])).toBe(1);
			expect(out[0]).toBe('nightjar: #1: its `**Repo:**` line names no repo');
		});
	});

	it('runs no machine check', async () => {
		const github = feature([GOOD]);
		expect(await doctor(github, ['doctor', '1', '--use-api-key'])).toBe(0);
		expect(out.join('\n')).not.toMatch(/claude|Node|git signing/);
	});
});
