// The Nightjar section of the agent instruction file: what it says for each Tracker, where it goes, and that it keeps to the Ticket contract.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	agentFileOf,
	type AgentSectionSettings,
	appendAgentSection,
	planAgentSection,
	planSectionUpdate,
	renderAgentSection,
	SECTION_END,
	SECTION_START,
	sectionLine,
	writeSectionUpdate
} from './agent-file.js';
import type { Config } from './config.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { packageVersion, releaseOf } from './version.js';

type Settings = Pick<Config, 'tracker' | 'signals'>;

const running = releaseOf(packageVersion());
// a release older than any this repo has made
const OLD = '0.0.1';
// a release newer than any this repo will make soon
const NEWER = '99.0.0';

const github: Settings = { tracker: { type: 'github' }, signals: DEFAULT_SIGNAL_NAMES };
// the Signals as an older release's repo named them: the section it wrote differs from the current one for `github`
const goRenamed: Settings = { ...github, signals: { ...DEFAULT_SIGNAL_NAMES, go: 'nj-go' } };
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
		expect(text.startsWith(`${SECTION_START} release=`)).toBe(true);
		expect(text).toMatch(/^<!-- nightjar:begin [^>]*-->\n## Nightjar\n/);
		expect(text.endsWith(`${SECTION_END}\n`)).toBe(true);
		expect(text).not.toMatch(/\{\{|\}\}/);
	});

	it('records in its begin marker the release that wrote it and a hash of its text', () => {
		const text = renderAgentSection(github, '1.2.3');
		expect(text).toMatch(/^<!-- nightjar:begin release=1\.2\.3 hash=[0-9a-f]{12} -->\n/);
		expect(renderAgentSection(github)).toContain(`release=${running} `);
		const hash = (t: string) => /hash=([0-9a-f]{12})/.exec(t)?.[1];
		// the release is not part of the text the hash covers; the words are
		expect(hash(renderAgentSection(github, '9.9.9'))).toBe(hash(text));
		expect(hash(renderAgentSection(goRenamed, '1.2.3'))).not.toBe(hash(text));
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

	it('says a sub-issue is its Feature`s Ticket and never builds on its own', () => {
		expect(section).toContain(
			"A sub-issue (on Azure DevOps, a child work item) is its Feature's Ticket and builds only with that Feature's Go"
		);
		expect(section).toContain(
			'link work meant to build on its own with a blocking link ("blocked by" links) or a mention instead'
		);
		const onAzure = renderAgentSection(azure('User Story'));
		expect(onAzure).toContain('with a blocking link (Predecessor links) or a mention instead');
	});

	it('says how to work on a draft Nightjar opened', () => {
		expect(section).toContain("don't post plain reply comments");
		expect(section).toContain('Choice letter');
		expect(section).toContain('A pull request with a conflict runs no checks');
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

// the agent file as an older release left it: its own text around a section that release wrote
const older = (settings: AgentSectionSettings, release = OLD) =>
	`# Mine\n\nUse tabs.\n\n${renderAgentSection(settings, release)}\nMore of mine.\n`;

describe('bringing an older section up to date', () => {
	const file = () => join(root, 'AGENTS.md');
	const put = (text: string) => writeFileSync(file(), text);

	it('has nothing to do where there is no agent file, or no section in it', () => {
		expect(planSectionUpdate(root, github)).toEqual({ kind: 'none' });
		put('# Mine\n');
		expect(planSectionUpdate(root, github)).toEqual({ kind: 'none' });
	});

	it('has nothing to do for a section that is current', () => {
		put(older(github, running ?? OLD));
		expect(planSectionUpdate(root, github)).toEqual({ kind: 'none' });
	});

	it('rewrites an untouched older section to the current text, keeping the text around it', () => {
		put(older(goRenamed));
		const update = planSectionUpdate(root, github);
		expect(update.kind).toBe('rewrite');
		if (update.kind !== 'rewrite') return;
		expect(update.standing).toMatchObject({ kind: 'untouched', release: OLD, older: true });
		writeSectionUpdate(root, update);
		expect(readFileSync(file(), 'utf8')).toBe(
			`# Mine\n\nUse tabs.\n\n${renderAgentSection(github)}\nMore of mine.\n`
		);
		// once rewritten it is current, and a later run has nothing to do
		expect(planSectionUpdate(root, github)).toEqual({ kind: 'none' });
	});

	it('keeps `npx nightjar` in a current section of a local install, and writes it into an older one', () => {
		const cli = join(root, 'node_modules', 'nightjar', 'dist', 'cli.js');
		put(older({ ...github, local: true }, running ?? OLD));
		expect(planSectionUpdate(root, github, cli)).toEqual({ kind: 'none' });
		put(older(github));
		const update = planSectionUpdate(root, github, cli);
		expect(update.kind).toBe('rewrite');
		if (update.kind !== 'rewrite') return;
		expect(update.text).toContain('`npx nightjar create FILE`');
	});

	it('shows the lines that change, and the lines it keeps', () => {
		put(older(goRenamed));
		const update = planSectionUpdate(root, github);
		if (update.kind !== 'rewrite') throw new Error('expected a rewrite');
		const removed = update.diff.filter((l) => l.op === 'remove').map((l) => l.text);
		const added = update.diff.filter((l) => l.op === 'add').map((l) => l.text);
		expect(removed.some((l) => l.includes('nj-go'))).toBe(true);
		expect(added.some((l) => l.includes('factory-go'))).toBe(true);
		expect(update.diff.some((l) => l.op === 'same' && l.text === '## Nightjar')).toBe(true);
	});

	it('brings an untouched section of the same text to this release', () => {
		put(older(github));
		const update = planSectionUpdate(root, github);
		if (update.kind !== 'rewrite') throw new Error('expected a rewrite');
		expect(update.diff.filter((l) => l.op !== 'same')).toHaveLength(2);
		writeSectionUpdate(root, update);
		expect(readFileSync(file(), 'utf8')).toContain(`release=${running ?? ''} `);
	});

	it('takes a file saved with other line ends for untouched, and keeps its line ends', () => {
		put(older(goRenamed).replace(/\n/g, '\r\n'));
		const update = planSectionUpdate(root, github);
		if (update.kind !== 'rewrite') throw new Error('expected a rewrite');
		writeSectionUpdate(root, update);
		expect(readFileSync(file(), 'utf8')).toBe(
			`# Mine\n\nUse tabs.\n\n${renderAgentSection(github)}\nMore of mine.\n`.replace(/\n/g, '\r\n')
		);
		// and the section written is untouched and current
		expect(planSectionUpdate(root, github)).toEqual({ kind: 'none' });
	});

	it('leaves a section a person edited, older than this release, to be updated by hand', () => {
		const edited = older(goRenamed).replace('Never add Signals by hand.', 'Do not add Signals.');
		put(edited);
		const update = planSectionUpdate(root, github);
		expect(update).toMatchObject({
			kind: 'by-hand',
			file: 'AGENTS.md',
			standing: { kind: 'edited', release: OLD, older: true }
		});
		if (update.kind !== 'by-hand') return;
		// the current section is there to copy from
		expect(update.section).toBe(renderAgentSection(github));
		expect(readFileSync(file(), 'utf8')).toBe(edited);
	});

	it('leaves an untouched section a newer release wrote, so an older Nightjar does not drop its rules', () => {
		const text = older(goRenamed, NEWER);
		put(text);
		expect(planSectionUpdate(root, github)).toEqual({ kind: 'none' });
		expect(readFileSync(file(), 'utf8')).toBe(text);
	});

	it('finds the section in CLAUDE.md when AGENTS.md is there too, with no section of its own', () => {
		put('# Mine, for any agent\n');
		writeFileSync(join(root, 'CLAUDE.md'), older(goRenamed));
		const update = planSectionUpdate(root, github);
		expect(update).toMatchObject({ kind: 'rewrite', file: 'CLAUDE.md' });
		// and init, adding a section, sees the one CLAUDE.md holds
		expect(planAgentSection(root, github)).toMatchObject({ file: 'CLAUDE.md', keeps: 'marker' });
	});

	it('does not nag about an edited section its own release wrote', () => {
		put(older(github, running ?? OLD).replace('Never add Signals by hand.', 'Do not add Signals.'));
		expect(planSectionUpdate(root, github)).toEqual({ kind: 'none' });
	});

	it.each([
		[
			'a begin marker with no release or hash',
			'# Mine\n\n<!-- nightjar:begin -->\nold\n<!-- nightjar:end -->\n',
			'no-stamp'
		],
		['no end marker', renderAgentSection(github, OLD).replace(SECTION_END, ''), 'no-end']
	])('cannot tell whether %s was edited, so leaves it', (_what, text, why) => {
		put(text);
		const update = planSectionUpdate(root, github);
		expect(update).toMatchObject({
			kind: 'by-hand',
			standing: { kind: 'unmarked', unmarked: why }
		});
		expect(readFileSync(file(), 'utf8')).toBe(text);
	});
});

describe('what doctor says of the section', () => {
	const put = (text: string) => writeFileSync(join(root, 'AGENTS.md'), text);

	it('says nothing where the file holds no section', () => {
		expect(sectionLine(root)).toBeNull();
		put('# Mine\n');
		expect(sectionLine(root)).toBeNull();
	});

	it('is content with a current section, saying whether it was edited', () => {
		put(older(github, running ?? OLD));
		expect(sectionLine(root)).toEqual({
			status: 'ok',
			detail: `the Nightjar section in AGENTS.md is from release ${running ?? ''}, untouched`
		});
		put(older(github, running ?? OLD).replace('Never add', 'Do not add'));
		expect(sectionLine(root)?.detail).toContain(', edited since');
	});

	it('warns that an untouched section is older than the running release, and what brings it up to date', () => {
		put(older(github));
		const line = sectionLine(root);
		expect(line?.status).toBe('warn');
		expect(line?.detail).toContain(
			`written by release ${OLD}, older than this release ${running ?? ''}`
		);
		expect(line?.detail).toContain('is untouched');
		expect(line?.detail).toContain('run `nightjar upgrade` to bring it up to date');
	});

	it('warns that an older section was edited, and how to update it by hand', () => {
		put(older(github).replace('Never add', 'Do not add'));
		const line = sectionLine(root);
		expect(line?.status).toBe('warn');
		expect(line?.detail).toContain('older than this release');
		expect(line?.detail).toContain('was edited since');
		expect(line?.detail).toContain('leaves it alone');
		expect(line?.detail).toContain('to update it by hand');
		expect(line?.detail).toContain('`nightjar init --dry-run`');
	});

	it('warns that a section with no stamp cannot be told from an edited one', () => {
		put('<!-- nightjar:begin -->\nold\n<!-- nightjar:end -->\n');
		const line = sectionLine(root);
		expect(line?.status).toBe('warn');
		expect(line?.detail).toContain('records no release or hash');
		expect(line?.detail).toContain('to update it by hand');
	});

	it('warns that a stamped section has lost its end marker, not that it has no stamp', () => {
		put(renderAgentSection(github, OLD).replace(SECTION_END, ''));
		const line = sectionLine(root);
		expect(line?.status).toBe('warn');
		expect(line?.detail).toContain('has lost its end marker');
		expect(line?.detail).not.toContain('records no release or hash');
	});

	it('names CLAUDE.md when the section is there and AGENTS.md has none', () => {
		put('# Mine\n');
		writeFileSync(join(root, 'CLAUDE.md'), older(github));
		expect(sectionLine(root)?.detail).toContain('the Nightjar section in CLAUDE.md');
	});

	it('is content with a section a newer release wrote', () => {
		put(older(github, NEWER));
		expect(sectionLine(root)?.status).toBe('ok');
	});
});
