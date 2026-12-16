// The Nightjar section `nightjar init` adds to a repo's agent instruction file, so an agent that files work there knows how Nightjar needs it filed. The text is templates/agent-section.md, filled from the settings init has just written. Its begin marker records the release that wrote it and a hash of its text, so a later run can tell an untouched section, which it brings up to date, from one a person edited, which it leaves alone.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from './config.js';
import { lineDiff, type DiffLine } from './line-diff.js';
import { isOlder, packageVersion, releaseOf } from './version.js';

const TEMPLATE = fileURLToPath(new URL('../templates/agent-section.md', import.meta.url));

// the comments that bracket the section, by which a later run finds it; the begin marker goes on with `release=X.Y.Z hash=H`
export const SECTION_START = '<!-- nightjar:begin';
export const SECTION_END = '<!-- nightjar:end -->';

// the begin marker as written: the stamp is optional, as a marker an older release wrote has none
const BEGIN = /<!-- nightjar:begin(?: release=(\d+\.\d+\.\d+) hash=([0-9a-f]{12}))? -->/;

// the release this Nightjar is, as a marker records it
const runningRelease = () => releaseOf(packageVersion()) ?? packageVersion();

// the hash of a section's text between the markers, line ends read as `\n`, so a file saved with other line ends is the same text
const hashOf = (body: string) =>
	createHash('sha256').update(body.replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);

// A section as a file holds it: where it sits, what its begin marker records, and the text between the markers, which the hash covers.
interface Found {
	readonly start: number;
	// just past the end marker; the file's own end where there is none
	readonly end: number;
	readonly closed: boolean;
	readonly release: string | null;
	readonly hash: string | null;
	readonly body: string;
}

function findSection(text: string): Found | null {
	const begin = BEGIN.exec(text);
	if (begin === null) return null;
	const bodyStart =
		begin.index +
		begin[0].length +
		(/^\r?\n/.exec(text.slice(begin.index + begin[0].length))?.[0].length ?? 0);
	const stop = text.indexOf(SECTION_END, bodyStart);
	return {
		start: begin.index,
		end: stop === -1 ? text.length : stop + SECTION_END.length,
		closed: stop !== -1,
		release: begin[1] ?? null,
		hash: begin[2] ?? null,
		body: text.slice(bodyStart, stop === -1 ? text.length : stop)
	};
}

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

// The section as the repo's settings fill it: the Signals it names are the two this repo's `signals` give, and it names no other label. Its begin marker names the release and the hash of the text; `release` is this Nightjar's unless a spec says another.
export function renderAgentSection(
	settings: AgentSectionSettings,
	release: string = runningRelease()
): string {
	const filled = fillTemplate(settings);
	const found = findSection(filled);
	const hash = hashOf(found?.body ?? '');
	return filled.replace(BEGIN, `${SECTION_START} release=${release} hash=${hash} -->`);
}

function fillTemplate({ tracker, signals, local }: AgentSectionSettings): string {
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

// The agent file that holds a Nightjar begin marker, else agentFileOf's: a section in CLAUDE.md is still found once an AGENTS.md is there too.
export function sectionFileOf(root: string): string {
	return (
		AGENT_FILES.find((name) => {
			const path = join(root, name);
			return existsSync(path) && readFileSync(path, 'utf8').includes(SECTION_START);
		}) ?? agentFileOf(root)
	);
}

export function planAgentSection(
	root: string,
	config: Pick<Config, 'tracker' | 'signals'>,
	cliFile: string = RUNNING_CLI
): AgentSectionPlan {
	const file = sectionFileOf(root);
	const path = join(root, file);
	const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
	const keeps = text.includes(SECTION_START) ? 'marker' : HEADING.test(text) ? 'heading' : null;
	const local = isLocalInstall(root, cliFile);
	return { file, section: renderAgentSection({ ...config, local }), keeps };
}

// How a section stands against the markers it carries: `untouched` when its text still hashes to what its begin marker records, `edited` when it does not, `unmarked` when the marker records nothing (an older release wrote it) or the end marker is gone, so nothing can say whether it was edited.
export interface Standing {
	readonly kind: 'untouched' | 'edited' | 'unmarked';
	// the release the marker records; null when it records none
	readonly release: string | null;
	// whether that release is older than the one running
	readonly older: boolean;
	// whether that release is newer than the one running, whose `init` must not rewrite it
	readonly newer: boolean;
	// for an unmarked section, why: the marker records no release or hash, or the end marker is gone
	readonly unmarked: 'no-stamp' | 'no-end' | null;
}

function standingOf(found: Found): Standing {
	const running = runningRelease();
	const newer = found.release !== null && isOlder(running, found.release);
	if (found.release === null || found.hash === null)
		return { kind: 'unmarked', release: found.release, older: true, newer, unmarked: 'no-stamp' };
	if (!found.closed)
		return {
			kind: 'unmarked',
			release: found.release,
			older: !newer,
			newer,
			unmarked: 'no-end'
		};
	return {
		kind: hashOf(found.body) === found.hash ? 'untouched' : 'edited',
		release: found.release,
		older: isOlder(found.release, running),
		newer,
		unmarked: null
	};
}

// What `init` run again does with the section a file holds, as the settings fill it now.
export type SectionUpdate =
	// the file's text with the section rewritten, and the lines that change: the section is untouched and differs from the current text
	| {
			readonly kind: 'rewrite';
			readonly file: string;
			readonly standing: Standing;
			readonly text: string;
			readonly diff: readonly DiffLine[];
	  }
	// left alone: edited (or unmarked) by a person and older than this release, with the current section to copy from
	| {
			readonly kind: 'by-hand';
			readonly file: string;
			readonly standing: Standing;
			readonly section: string;
	  }
	// nothing to say: there is no section, or it is current
	| { readonly kind: 'none' };

export function planSectionUpdate(
	root: string,
	config: Pick<Config, 'tracker' | 'signals'>,
	cliFile: string = RUNNING_CLI
): SectionUpdate {
	const file = sectionFileOf(root);
	const path = join(root, file);
	const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
	const found = findSection(text);
	if (found === null) return { kind: 'none' };
	const standing = standingOf(found);
	// a newer release wrote it: an older Nightjar's text would drop that release's rules
	if (standing.newer) return { kind: 'none' };
	const section = renderAgentSection({ ...config, local: isLocalInstall(root, cliFile) });
	if (standing.kind === 'untouched') {
		const old = text.slice(found.start, found.end);
		if (old.replace(/\r\n/g, '\n') === section.trimEnd()) return { kind: 'none' };
		// the section goes in with the line ends the file already has, so a file saved with `\r\n` does not end up with both
		const eol = text.includes('\r\n') ? '\r\n' : '\n';
		return {
			kind: 'rewrite',
			file,
			standing,
			text: `${text.slice(0, found.start)}${section.trimEnd().replace(/\n/g, eol)}${text.slice(found.end)}`,
			diff: lineDiff(old.replace(/\r\n/g, '\n'), section.trimEnd())
		};
	}
	// a person's edits, kept: said while the section is older, not on every run of a section current for its release
	return standing.older ? { kind: 'by-hand', file, standing, section } : { kind: 'none' };
}

// Writes the file with the section rewritten, as planSectionUpdate planned it.
export function writeSectionUpdate(
	root: string,
	update: Extract<SectionUpdate, { kind: 'rewrite' }>
): void {
	writeFileSync(join(root, update.file), update.text);
}

// What `doctor` says of the section in the agent file: null when the file holds none.
export function sectionLine(
	root: string
): { readonly status: 'ok' | 'warn'; readonly detail: string } | null {
	const file = sectionFileOf(root);
	const path = join(root, file);
	const found = existsSync(path) ? findSection(readFileSync(path, 'utf8')) : null;
	if (found === null) return null;
	const standing = standingOf(found);
	const running = runningRelease();
	const byHand = `to update it by hand, replace the text from the begin marker to the end marker with the current section, which \`nightjar init --dry-run\` prints`;
	if (standing.unmarked === 'no-end') {
		return {
			status: 'warn',
			detail: `the Nightjar section in ${file} has lost its end marker (\`${SECTION_END}\`), so it cannot be told from an edited one; to update it by hand, replace the section, from the begin marker to where it ends, with the current section, which \`nightjar init --dry-run\` prints, end marker included`
		};
	}
	if (standing.kind === 'unmarked') {
		return {
			status: 'warn',
			detail: `the Nightjar section in ${file} records no release or hash (an older release wrote it), so it cannot be told from an edited one; ${byHand}`
		};
	}
	const edited = standing.kind === 'edited';
	if (!standing.older) {
		return {
			status: 'ok',
			detail: `the Nightjar section in ${file} is from release ${standing.release ?? ''}, ${edited ? 'edited since' : 'untouched'}`
		};
	}
	const fix = edited
		? `\`nightjar init\` leaves it alone; ${byHand}`
		: 'run `nightjar init` to bring it up to date';
	return {
		status: 'warn',
		detail: `the Nightjar section in ${file} was written by release ${standing.release ?? ''}, older than this release ${running}, and ${edited ? 'was edited since' : 'is untouched'}; ${fix}`
	};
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
