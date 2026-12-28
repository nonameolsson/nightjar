// A Feature's `**Repo:**` line through runNightjar, over a fake Azure DevOps and the machine of stand-ins: a run keeps the Features that name its repo, another repo of its project, or none, and skips one that names a repo of another project. Building in the other repo is in many-repos.spec.ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar } from './main.js';

const ANN = 'ann@contoso.com';
// how the run names its repo: organization, project and repo
const OWN = 'contoso/Fabrikam/fabrikam-app';
const CRITERIA = '### Acceptance criteria\n\n- [ ] it works\n';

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

// The one Feature of the person's, with the Go and one Ticket, whose body is `body`; gives its id.
function world(body: string): number {
	m = machine();
	m.writeConfig({
		tracker: {
			type: 'azure-devops',
			organization: 'contoso',
			project: 'Fabrikam',
			featureType: 'Product Backlog Item'
		},
		codeHost: {
			type: 'azure-devops',
			organization: 'contoso',
			project: 'Fabrikam',
			repo: 'fabrikam-app'
		},
		check: 'make check',
		allowedCommands: ['make check']
	});
	ado = new FakeAzureDevOps('contoso', 'Fabrikam', ANN);
	ado.repository('fabrikam-app');
	const feature = ado.workItem({
		type: 'Product Backlog Item',
		title: 'One escape',
		description: body,
		assignedTo: ANN,
		tags: ['factory-go']
	});
	const ticket = ado.workItem({
		type: 'Task',
		title: 'Share the escape',
		description: CRITERIA,
		tags: ['ready-for-agent']
	});
	ado.addChild(feature, ticket);
	return feature;
}

const run = (argv: string[]) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env: m.env,
		request: ado.request,
		// the run lock is read, not the machine's uptime
		bootedAt: 0
	});

// the calls that wrote something: the work item query and its read-back are POSTs that change nothing
const writes = () =>
	ado.asked.filter((c) => c.method !== 'GET' && !/wiql|workitemsbatch/i.test(c.url));

describe('a run in one repo and a Feature’s Repo line', () => {
	it.each([
		['no Repo line', 'Some words about it.'],
		['the repo’s name alone', '**Repo:** fabrikam-app'],
		['project and repo, in any case', 'repo: fabrikam/FABRIKAM-App'],
		['organization, project and repo, with no bold', `Repo: ${OWN}`],
		['the name in backticks', '**Repo:** `fabrikam-app`']
	])('would build a Feature with %s', async (_name, body) => {
		world(body);
		expect(await run(['doctor'])).toBe(0);
		expect(out).toContain('nightjar: would build #1 One escape');
		expect(out.join('\n')).not.toContain('would skip');
		expect(writes()).toEqual([]);
	});

	// a repo of another project, which a run in this one never builds in
	const ELSEWHERE = 'Tailspin/other-app';
	const elsewhere = `its \`**Repo:**\` line names \`${ELSEWHERE}\`, which is not a repo of \`contoso/Fabrikam\`, the project this run builds in`;

	it('would skip a Feature that names a repo of another project, and says why', async () => {
		world(`**Repo:** ${ELSEWHERE}`);
		expect(await run(['doctor'])).toBe(0);
		expect(out).toContain('nightjar: Not building');
		expect(out).toContain(`nightjar:   #1 One escape: would be skipped: ${elsewhere}`);
		expect(out.join('\n')).not.toContain('would build');
		expect(writes()).toEqual([]);
	});

	it('would build a Feature that names another repo of its project, and says which', async () => {
		world('**Repo:** other-app');
		expect(await run(['doctor'])).toBe(0);
		expect(out).toContain('nightjar: would build #1 One escape in contoso/Fabrikam/other-app');
		expect(writes()).toEqual([]);
	});

	it('skips a Feature that names a repo of another project: it keeps its Go and Signals, and nothing is pushed or commented', async () => {
		const feature = world(`**Repo:** ${ELSEWHERE}`);
		expect(await run(['--once'])).toBe(0);
		// the person by the name of their Tracker, beside the Claude account
		expect(out[0]).toBe(`nightjar: ${OWN}, Azure DevOps Boards: ${ANN}, Claude: ann@x.io (Acme)`);
		const why = elsewhere;
		expect(out).toContain(`nightjar: skipped #1 One escape: ${why}`);
		expect(ado.tagsOf(feature)).toEqual(['factory-go']);
		expect(writes()).toEqual([]);
		expect(m.calls('claude')).not.toMatch(/^-p /m);
		const logbook = readFileSync(join(m.root, '.factory', 'logbook', '1.jsonl'), 'utf8');
		expect(JSON.parse(logbook.trim())).toMatchObject({ kind: 'skipped', feature: '1', why });
	});

	it('refuses nightjar FEATURE for a Feature that names a repo of another project, and changes nothing', async () => {
		const feature = world(`**Repo:** ${ELSEWHERE}`);
		expect(await run(['1'])).toBe(2);
		expect(err.join('\n')).toMatch(
			/#1 is skipped: its `\*\*Repo:\*\*` line names `Tailspin\/other-app`.*Run Nightjar in that repo instead\./
		);
		expect(ado.tagsOf(feature)).toEqual(['factory-go']);
		expect(writes()).toEqual([]);
	});
});
