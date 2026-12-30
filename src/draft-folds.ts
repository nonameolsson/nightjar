// The folds a draft pull request body ends with: Tests, Review and Build, which hold what asks nothing of the person, each titled with its result. A build writes them, and a pass after it (a Pull-check fix or a Conflict fix) adds its record to the Build fold. Each stands between two hidden lines, so a pass finds it on a Code host that shows no folds too.
import { COST_MARK, costStart } from './build-cost.js';
import { dollars } from './view-text.js';

export type FoldName = 'tests' | 'review' | 'build';

const opens = (name: FoldName) => `<!-- nightjar-${name} -->`;
const closes = (name: FoldName) => `<!-- /nightjar-${name} -->`;
const FOLD_END = '\n\n</details>';
const COST_HEADING = '## Cost';

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;
const fixes = (n: number, name: string) => `${String(n)} ${name}${n === 1 ? '' : 'es'}`;

// A name and what it came to: "Build: 2 Tickets, $3.10"; the name alone with nothing to say.
const titled = (name: string, parts: readonly string[]) =>
	parts.length === 0 ? name : `${name}: ${parts.join(', ')}`;

// A fold inside a part of the body, with no hidden lines, as nothing is added to it later.
export const details = (title: string, text: string): string =>
	`<details>\n<summary>${title}</summary>\n\n${text}${FOLD_END}`;

// One of the three folds over its sections; null when it has none.
export function foldOf(name: FoldName, title: string, sections: readonly string[]): string | null {
	if (sections.length === 0) return null;
	return `${opens(name)}\n${details(title, sections.join('\n\n'))}\n${closes(name)}`;
}

export interface TestCounts {
	// the test files a Proof run judged, and those of them proven
	readonly files: number;
	readonly proven: number;
	// the tests the branch changed that no Ticket asked for
	readonly unasked: number;
	readonly bugs: number;
	readonly flaky: number;
}

export const testsTitle = (c: TestCounts): string =>
	titled('Tests', [
		...(c.files === 0 ? [] : [`${String(c.proven)} of ${plural(c.files, 'file')} proven`]),
		...(c.unasked === 0 ? [] : [`${String(c.unasked)} changed without a Ticket asking`]),
		...(c.bugs === 0 ? [] : [`${String(c.bugs)} ${c.bugs === 1 ? 'shows' : 'show'} a bug`]),
		...(c.flaky === 0 ? [] : [`${String(c.flaky)} flaky`])
	]);

export interface BuildCounts {
	readonly built: number;
	readonly waiting: number;
	readonly steps: number;
	// of the Steps, those that did not finish or whose condition did not hold
	readonly stepsNotDone: number;
	readonly feedbackRounds: number;
	// the tests that failed on the base commit too
	readonly onBase: number;
	// null when no Session ran
	readonly usd: number | null;
}

const onBaseText = (n: number) => `${plural(n, 'test')} red on the base too`;

export function buildTitle(c: BuildCounts): string {
	const total = c.built + c.waiting;
	const tickets =
		c.waiting === 0 ? plural(total, 'Ticket') : `${String(c.built)} of ${plural(total, 'Ticket')}`;
	const notDone = c.stepsNotDone === 0 ? '' : ` (${String(c.stepsNotDone)} not done)`;
	return titled('Build', [
		...(total === 0 ? [] : [tickets]),
		...(c.steps === 0 ? [] : [`${plural(c.steps, 'Step')}${notDone}`]),
		...(c.feedbackRounds === 0 ? [] : [plural(c.feedbackRounds, 'Feedback round')]),
		...(c.onBase === 0 ? [] : [onBaseText(c.onBase)]),
		...(c.usd === null ? [] : [dollars(c.usd)])
	]);
}

export interface BuiltFacts {
	// the Feature, and each Ticket built in Build order, as the Tracker names them with their titles
	readonly feature: string;
	readonly tickets: readonly string[];
	// the short commit the build ended at, when its check was green there; null for a red one, which has a section of its own
	readonly green: string | null;
	// the tests that failed on the base commit too, which the check passed on
	readonly onBase: number;
	readonly reviewed: boolean;
}

// What the build made: the Feature, its Tickets, and what no other part of the body says when all went well; null when it built no Ticket.
export function builtSection(f: BuiltFacts): string | null {
	if (f.tickets.length === 0) return null;
	const but = f.onBase === 0 ? '' : `, but for ${onBaseText(f.onBase)}`;
	const said = [
		...(f.green === null ? [] : [`The check was green at \`${f.green}\`${but}.`]),
		...(f.reviewed ? [] : ['The Review did not run.'])
	];
	const list = f.tickets.map((t) => `- ${t}`).join('\n');
	return `## Built\n\n**${f.feature}**\n\n${list}${said.length === 0 ? '' : `\n\n${said.join(' ')}`}`;
}

// Where a fold of the body starts, at the blank line before it, and where what it holds ends; null when the body has none. The last one, as an earlier part may quote a body.
function placeOf(body: string, name: FoldName): { start: number; end: number } | null {
	const start = body.lastIndexOf(`\n\n${opens(name)}\n`);
	const close = start < 0 ? -1 : body.indexOf(`\n${closes(name)}`, start);
	if (close < 0) return null;
	// Azure Repos' body has the hidden lines without the fold's own
	const folded = body.slice(start, close).endsWith(FOLD_END);
	return { start, end: folded ? close - FOLD_END.length : close };
}

// Whether a build wrote the body with its Build fold; a body written before the folds has none.
export const hasBuildFold = (body: string): boolean => placeOf(body, 'build') !== null;

// The body with one part of a fold's title set by what it was: the part `was` matches, else a new one, before the cost a title ends with.
function withTitlePart(
	body: string,
	name: FoldName,
	was: RegExp,
	part: (had: string | undefined) => string
): string {
	const at = placeOf(body, name);
	if (at === null) return body;
	// the title as GitHub shows it, or in bold as Azure Repos does
	const line = /^(\n\n<!-- [^\n]* -->\n(?:<details>\n<summary>|\*\*))([^\n]*?)(?=<\/summary>|\*\*)/;
	const set = (title: string) => {
		const [head = '', said] = title.split(': ');
		const parts = said === undefined ? [] : said.split(', ');
		const had = parts.findIndex((p) => was.test(p));
		if (had >= 0) return titled(head, parts.with(had, part(parts[had])));
		const cost = parts.findIndex((p) => p.startsWith('$'));
		return titled(head, parts.toSpliced(cost < 0 ? parts.length : cost, 0, part(undefined)));
	};
	const fold = body.slice(at.start).replace(line, (_, o: string, t: string) => `${o}${set(t)}`);
	return `${body.slice(0, at.start)}${fold}`;
}

const insertedAt = (body: string, at: number, text: string) =>
	`${body.slice(0, at)}${text}${body.slice(at)}`;

// The cost's hidden line with no cost after it, as a build that ran no Session writes it.
const BARE_COST = new RegExp(`\n\n${COST_MARK}(?=\n\n|$)`);

// The hidden lines a body ends with.
const LAST_MARKS = /(?:\n\n<!-- [^\n]* -->)*$/;

// The body with a section a pass after the build adds: in the Build fold, before the cost. A body whose build left the fold out, with nothing to put in it, gets one. A body written before the folds gets the section before its cost, else at its end.
export function withBuildSection(body: string, section: string): string {
	if (!hasBuildFold(body) && BARE_COST.test(body)) {
		const fold = foldOf('build', 'Build', [section, COST_MARK]) ?? '';
		return body.replace(BARE_COST, () => `\n\n${fold}`);
	}
	const cost = costStart(body);
	return insertedAt(body, cost < 0 ? body.search(LAST_MARKS) : cost, `\n\n${section}`);
}

// The body with a section a pass after the build adds to the Tests fold, which is made, ahead of the Review's, when the build had no test to tell of. Only for a body with a Build fold.
export function withTestsSection(body: string, section: string): string {
	const tests = placeOf(body, 'tests');
	if (tests !== null) return insertedAt(body, tests.end, `\n\n${section}`);
	const next = placeOf(body, 'review') ?? placeOf(body, 'build');
	const fold = foldOf('tests', 'Tests', [section]) ?? '';
	return insertedAt(body, next?.start ?? body.length, `\n\n${fold}`);
}

// The body with how many tests its Tests fold lists as flaky in the fold's title.
export const withFlakyCount = (body: string, n: number): string =>
	withTitlePart(body, 'tests', / flaky$/, () => `${String(n)} flaky`);

// The body with how many tests its Build fold lists as red on the base too in the fold's title.
export const withOnBaseCount = (body: string, n: number): string =>
	withTitlePart(body, 'build', / red on the base too$/, () => onBaseText(n));

// The body with a fix after the build counted in its Build fold: how many ran, `count`, in the title, and what this one cost as a line of the cost and in the title's sum. A body written before the folds is as it was, as the fix's own record says its cost.
export function withFixCounted(
	body: string,
	fix: {
		readonly name: 'Conflict fix' | 'Pull-check fix';
		readonly round: number;
		readonly count: number;
		readonly usd: number;
	}
): string {
	const at = placeOf(body, 'build');
	if (at === null) return body;
	const none = body.slice(at.start, at.end).endsWith(COST_MARK);
	const line = `- ${fix.name} ${String(fix.round)}: ${dollars(fix.usd)}`;
	const listed = insertedAt(body, at.end, none ? `\n${COST_HEADING}\n\n${line}` : `\n${line}`);
	const counted = withTitlePart(listed, 'build', new RegExp(` ${fix.name}(?:es)?$`), () =>
		fixes(fix.count, fix.name)
	);
	return withTitlePart(counted, 'build', /^\$/, (had = '$0') =>
		dollars(Number(had.slice(1)) + fix.usd)
	);
}

// The cost, which ends the Build fold: a hidden line that sections added later go before, then its lines; the hidden line alone when no Session ran.
export const costPart = (lines: readonly string[]): string =>
	lines.length === 0 ? COST_MARK : `${COST_MARK}\n${COST_HEADING}\n\n${lines.join('\n')}`;
