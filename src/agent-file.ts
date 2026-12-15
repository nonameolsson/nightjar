// The Nightjar section `nightjar init` adds to a repo's agent instruction file, so an agent that files work there knows how Nightjar needs it filed. The text is templates/agent-section.md, filled from the settings init has just written.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from './config.js';

const TEMPLATE = fileURLToPath(new URL('../templates/agent-section.md', import.meta.url));

// the comments that bracket the section, by which a later run finds it
export const SECTION_START = '<!-- nightjar:begin -->';
export const SECTION_END = '<!-- nightjar:end -->';

// the heading a person's own Nightjar guidance is likely to carry too, at any level
const HEADING = /^#{1,6}[ \t]+Nightjar[ \t]*$/im;

// the files an agent loads by default, in the order init prefers them: the first that exists, else the first is made
const AGENT_FILES = ['AGENTS.md', 'CLAUDE.md'] as const;

type Tracker = Config['tracker'];

// how the Tracker is named, and its blocking links and Signals
const TRACKER_WORDS: Record<Tracker['type'], { name: string; blocking: string; marks: string }> = {
	github: { name: 'GitHub Issues', blocking: '"blocked by" links', marks: 'labels' },
	'azure-devops': { name: 'Azure DevOps Boards', blocking: 'Predecessor links', marks: 'tags' },
	module: { name: 'your Tracker', blocking: 'blocking links', marks: 'labels or tags' }
};

// the one line only an Azure DevOps Tracker adds: `nightjar create` needs the type of a Ticket; empty for another
function trackerNote(tracker: Tracker, runner: string): string {
	if (tracker.type !== 'azure-devops') return '';
	return tracker.ticketType === undefined
		? `- \`${runner} create\` needs \`tracker.ticketType\` in \`factory.json\`, the work item type of a Ticket; ask the person to set it before you file.`
		: `- \`${runner} create\` makes each Ticket as a \`${tracker.ticketType}\` work item, the \`tracker.ticketType\` of \`factory.json\`.`;
}

// What the section's settings are: the Tracker and Signals, and whether Nightjar is installed in the repo's own node_modules.
export type AgentSectionSettings = Pick<Config, 'tracker' | 'signals'> & {
	// true when the section is to write `npx nightjar`, as a local install has no `nightjar` on the PATH; else `nightjar`
	readonly local?: boolean;
};

// The section as the repo's settings fill it: the Signals it names are the two this repo's `signals` give, and it names no other label.
export function renderAgentSection({ tracker, signals, local }: AgentSectionSettings): string {
	const words = TRACKER_WORDS[tracker.type];
	const runner = local === true ? 'npx nightjar' : 'nightjar';
	const values: Record<string, string> = {
		tracker: words.name,
		blocking: words.blocking,
		marks: words.marks,
		ready: signals.ready,
		go: signals.go,
		nightjar: runner,
		'tracker note': trackerNote(tracker, runner)
	};
	return (
		readFileSync(TEMPLATE, 'utf8')
			.replace(/\r\n/g, '\n')
			// a line that holds only an empty value goes
			.replace(/^\{\{ ([a-z ]+) \}\}\n/gm, (_line, key: string) =>
				values[key] === '' ? '' : `${values[key] ?? ''}\n`
			)
			.replace(/\{\{ ([a-z ]+) \}\}/g, (_hole, key: string) => values[key] ?? '')
	);
}

// What init would do with the agent file: which file, the section, and why it would leave the file alone, if it would.
export interface AgentSectionPlan {
	// the file's name at the repo's root
	readonly file: string;
	readonly section: string;
	// null when the section is to be added; else what already holds it
	readonly keeps: 'marker' | 'heading' | null;
}

// The existing AGENTS.md, else the existing CLAUDE.md, else a new AGENTS.md.
export function agentFileOf(root: string): string {
	return AGENT_FILES.find((name) => existsSync(join(root, name))) ?? AGENT_FILES[0];
}

// The file of the running CLI: in `dist/` of the package, which a local install puts under the repo's node_modules.
const RUNNING_CLI = fileURLToPath(import.meta.url);

// Whether the CLI at `cliFile` sits inside `<root>/node_modules`, so a bare `nightjar` is not on the PATH.
export function isLocalInstall(root: string, cliFile: string): boolean {
	const inside = relative(join(root, 'node_modules'), cliFile);
	return inside !== '' && !inside.startsWith('..') && !isAbsolute(inside);
}

export function planAgentSection(
	root: string,
	config: Pick<Config, 'tracker' | 'signals'>,
	cliFile: string = RUNNING_CLI
): AgentSectionPlan {
	const file = agentFileOf(root);
	const path = join(root, file);
	const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
	const keeps = text.includes(SECTION_START) ? 'marker' : HEADING.test(text) ? 'heading' : null;
	const local = isLocalInstall(root, cliFile);
	return { file, section: renderAgentSection({ ...config, local }), keeps };
}

// Appends the section after the file's own text, which stays as it is; makes the file where there is none.
export function appendAgentSection(root: string, plan: AgentSectionPlan): void {
	const path = join(root, plan.file);
	if (!existsSync(path)) {
		writeFileSync(path, plan.section);
		return;
	}
	const text = readFileSync(path, 'utf8');
	const gap = text === '' ? '' : text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
	appendFileSync(path, `${gap}${plan.section}`);
}
