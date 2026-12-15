// The Nightjar section of the agent instruction file: what it says for each Tracker, where it goes, and that it keeps to the Ticket contract.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	agentFileOf,
	appendAgentSection,
	planAgentSection,
	renderAgentSection,
	SECTION_END,
	SECTION_START
} from './agent-file.js';
import type { Config } from './config.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';

type Settings = Pick<Config, 'tracker' | 'signals'>;

const github: Settings = { tracker: { type: 'github' }, signals: DEFAULT_SIGNAL_NAMES };
const azure = (ticketType?: string): Settings => ({
	tracker: {
		type: 'azure-devops',
		organization: 'contoso',
		project: 'Fabrikam',
		featureType: 'Feature',
		...(ticketType === undefined ? {} : { ticketType })
	},
	signals: DEFAULT_SIGNAL_NAMES
});

const repoFile = (...path: string[]) =>
	readFileSync(fileURLToPath(new URL(`../${path.join('/')}`, import.meta.url)), 'utf8');

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-agent-file-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe('the Nightjar section, as a repo`s settings fill it', () => {
	it('is bracketed by the markers a later run finds', () => {
		const text = renderAgentSection(github);
		expect(text.startsWith(`${SECTION_START}\n## Nightjar\n`)).toBe(true);
		expect(text.endsWith(`${SECTION_END}\n`)).toBe(true);
		expect(text).not.toMatch(/\{\{|\}\}/);
	});

	it('names the ready and Go Signals this repo uses, and no label it does not', () => {
		const renamed = renderAgentSection({
			...github,
			signals: { ...DEFAULT_SIGNAL_NAMES, ready: 'ready-to-build', go: 'nj-go' }
		});
		expect(renamed).toContain('`ready-to-build`');
		expect(renamed).toContain('`nj-go`');
		for (const unused of ['ready-for-agent', 'factory-go']) expect(renamed).not.toContain(unused);
		const standard = renderAgentSection(github);
		for (const unused of ['agent-working', 'needs-info', 'ready-for-human'])
			expect(standard).not.toContain(unused);
	});

	it('says Signals are labels on GitHub, with blocked by links', () => {
		const text = renderAgentSection(github);
		expect(text).toContain('GitHub Issues');
		expect(text).toContain('shown as labels');
		expect(text).toContain('"blocked by" links');
		expect(text).not.toContain('ticketType');
	});

	it('says Signals are tags on Azure DevOps, and names the Ticket type', () => {
		const text = renderAgentSection(azure('User Story'));
		expect(text).toContain('Azure DevOps Boards');
		expect(text).toContain('shown as tags');
		expect(text).toContain('Predecessor links');
		expect(text).toContain('as a `User Story` work item');
	});

	it('asks for a Ticket type where an Azure DevOps setup names none', () => {
		const text = renderAgentSection(azure());
		expect(text).toContain('`nightjar create` needs `tracker.ticketType`');
	});

	it('names neither tags nor a Ticket type for a Tracker module', () => {
		const text = renderAgentSection({
			tracker: { type: 'module', path: 'tracker.mjs' },
			signals: DEFAULT_SIGNAL_NAMES
		});
		expect(text).toContain('your Tracker');
		expect(text).not.toContain('ticketType');
	});
});

describe('the command the section writes', () => {
	it('is `nightjar` for a global install, and for none said', () => {
		const text = renderAgentSection(github);
		expect(renderAgentSection({ ...github, local: false })).toBe(text);
		expect(text).toContain('`nightjar create --dry-run FILE`, then `nightjar create FILE`');
		expect(text).toContain('`nightjar init --skills`');
		expect(text).not.toContain('npx');
	});

	it('is `npx nightjar` for a local install', () => {
		const text = renderAgentSection({ ...github, local: true });
		expect(text).toContain('`npx nightjar create --dry-run FILE`, then `npx nightjar create FILE`');
		expect(text).toContain('`npx nightjar init --skills`');
		expect(text).not.toMatch(/`nightjar (create|init)/);
		expect(text).not.toMatch(/\{\{|\}\}/);
	});

	it('is `npx nightjar` in the Azure DevOps note too', () => {
		expect(renderAgentSection({ ...azure(), local: true })).toContain(
			'`npx nightjar create` needs `tracker.ticketType`'
		);
	});
});

describe('whether the install is local', () => {
	const inside = () => join(root, 'node_modules', '@nonameolsson', 'nightjar', 'dist', 'cli.js');
	const outside = () => join(tmpdir(), 'elsewhere', 'node_modules', 'nightjar', 'dist', 'cli.js');

	it('is local for a CLI inside <root>/node_modules', () => {
		const plan = planAgentSection(root, github, inside());
		expect(plan.section).toBe(renderAgentSection({ ...github, local: true }));
		expect(plan.section).toContain('`npx nightjar create FILE`');
	});

	it.each([
		['a CLI outside the repo', outside],
		['a CLI in the repo but not in node_modules', () => join(root, 'dist', 'cli.js')],
		['a folder that only starts with node_modules', () => join(root, 'node_modules-x', 'cli.js')]
	])('is not local for %s', (_what, cli) => {
		const plan = planAgentSection(root, github, cli());
		expect(plan.section).toBe(renderAgentSection(github));
	});

	it('is not local for the CLI running these specs, which is not in a repo`s node_modules', () => {
		expect(planAgentSection(root, github).section).toBe(renderAgentSection(github));
	});
});

describe('the section keeps to the Ticket contract', () => {
	const contract = repoFile('docs', 'ticket-contract.md');
	const section = renderAgentSection(github);

	it('holds the checklist heading the contract requires', () => {
		expect(contract).toContain('`Acceptance criteria`');
		expect(section).toContain('`Acceptance criteria` heading with a checklist');
	});

	it('files work with `nightjar create`, dry run first, as the contract says', () => {
		expect(contract).toContain('nightjar create --dry-run FILE');
		expect(section).toContain('`nightjar create --dry-run FILE`, then `nightjar create FILE`');
	});

	it('says never to add Signals by hand', () => {
		expect(section).toContain('Never add Signals by hand');
	});

	it('says the person gives the Go, never the agent', () => {
		expect(contract).toContain('that stays with a person');
		expect(section).toContain('Never give the Go yourself');
		expect(section).toContain('the person gives the Go');
	});

	it('names the optional lines, and a Lone issue for a small job', () => {
		expect(section).toContain('`**Model:**` and `**Effort:**`');
		expect(section).toContain('Lone issue');
	});

	it('links the Ticket contract and the Article, which are in this repo', () => {
		expect(section).toContain('/blob/main/docs/ticket-contract.md');
		expect(section).toContain('/blob/main/docs/articles/write-a-feature.md');
		expect(contract.length).toBeGreaterThan(0);
		expect(repoFile('docs', 'articles', 'write-a-feature.md').length).toBeGreaterThan(0);
	});
});

describe('where the section goes', () => {
	it.each([
		['AGENTS.md when both are there', ['AGENTS.md', 'CLAUDE.md'], 'AGENTS.md'],
		['an existing CLAUDE.md', ['CLAUDE.md'], 'CLAUDE.md'],
		['an existing AGENTS.md', ['AGENTS.md'], 'AGENTS.md'],
		['a new AGENTS.md when neither is there', [], 'AGENTS.md']
	])('%s', (_what, present, chosen) => {
		for (const name of present) writeFileSync(join(root, name), '# Mine\n');
		expect(agentFileOf(root)).toBe(chosen);
		expect(planAgentSection(root, github).file).toBe(chosen);
	});
});

describe('adding the section', () => {
	const config = () => github;
	const add = () => {
		const plan = planAgentSection(root, config());
		if (plan.keeps === null) appendAgentSection(root, plan);
		return plan;
	};

	it.each([
		['after the text and a blank line', '# Mine\n\nRules.\n', '# Mine\n\nRules.\n\n'],
		['after a file with no end of line', '# Mine\n\nRules.', '# Mine\n\nRules.\n\n'],
		['after a file that ends in a blank line', '# Mine\n\n', '# Mine\n\n']
	])('appends %s, leaving the text as it was', (_what, before, kept) => {
		writeFileSync(join(root, 'CLAUDE.md'), before);
		add();
		expect(readFileSync(join(root, 'CLAUDE.md'), 'utf8')).toBe(
			`${kept}${renderAgentSection(config())}`
		);
	});

	it('makes AGENTS.md holding only the section where there is no file', () => {
		add();
		expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe(renderAgentSection(config()));
	});

	it('adds nothing the second time', () => {
		add();
		const once = readFileSync(join(root, 'AGENTS.md'), 'utf8');
		expect(add().keeps).toBe('marker');
		expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe(once);
	});

	it.each(['## Nightjar', '# nightjar', '### Nightjar  '])(
		'leaves a file with its own %j heading',
		(heading) => {
			const own = `# Mine\n\n${heading}\n\nUse nightjar create.\n`;
			writeFileSync(join(root, 'AGENTS.md'), own);
			expect(add().keeps).toBe('heading');
			expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe(own);
		}
	);

	it('does not take a longer heading for its own', () => {
		writeFileSync(join(root, 'AGENTS.md'), '## Nightjar and Claude\n');
		expect(add().keeps).toBeNull();
	});
});
