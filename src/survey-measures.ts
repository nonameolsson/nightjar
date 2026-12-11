// What a Survey starts from: the repo measured from git alone, in any language, with no parser. A read only; it changes nothing in the checkout.
import { readFileSync, statSync } from 'node:fs';
import { basename, extname, join, matchesGlob } from 'node:path';
import { run, type Env, type Run } from './git.js';
import { SETUP_INPUTS } from './worktree.js';

// How far back `churn` and `together` look.
export const SURVEY_DAYS = 90;
// How many rows each list holds.
export const SURVEY_TOP = 20;
// A commit touching more files than this is a sweep (a rename, a format run) and counts for nothing.
export const SWEEP_FILES = 30;
// How many commits a pair must share to be listed in `together`.
export const TOGETHER_AT_LEAST = 3;
// A tracked file larger than this is left out, as data rather than code.
export const LARGEST_BYTES = 1024 * 1024;

// The lock files among `SETUP_INPUTS`, left out wherever they sit: their size and churn say nothing about the code.
export const LOCK_FILES: readonly string[] = SETUP_INPUTS.filter((name) =>
	/lock|shrinkwrap|\.sum$/.test(name)
);

// A test file's path: a `test`, `tests`, `spec`, `specs` or `__tests__` part, in any case. Part of the guess used while `survey.testFiles` is not set.
export const TEST_PATH = /(^|[/._-])(test|tests|spec|specs|__tests__)([/._-]|$)/i;

// The extensions guessed to be source code while `survey.sourceFiles` is not set; a README or a JSON file is never called untested.
const SOURCE_EXTENSIONS = new Set(
	(
		'ts tsx mts cts js jsx mjs cjs vue svelte py rb go rs java kt kts scala groovy swift m mm c h cc cpp cxx hpp hh ' +
		'cs fs vb php pl pm lua r dart ex exs erl hrl clj cljs elm hs ml mli nim zig jl cr sol sh bash zsh ps1 sql'
	)
		.split(' ')
		.map((ext) => `.${ext}`)
);

// Which files `untested` counts as source and as tests: `factory.json`'s `survey.sourceFiles` and `survey.testFiles`, globs over repo-relative paths. A list left out is guessed, and the measures say so.
export interface UntestedFiles {
	readonly sourceFiles?: readonly string[];
	readonly testFiles?: readonly string[];
}

// Whether the source and the test files were named in factory.json or guessed.
export interface UntestedBy {
	readonly source: 'factory.json' | 'guess';
	readonly tests: 'factory.json' | 'guess';
}

const anyGlob = (globs: readonly string[]) => (file: string) =>
	globs.some((glob) => matchesGlob(file, glob));

const guessedSource = (file: string) => SOURCE_EXTENSIONS.has(extname(file).toLowerCase());
const guessedTest = (file: string) => TEST_PATH.test(file);

// One git command in the main checkout, never through a shell: the seam a spec points at a fixture repo.
export type SurveyGit = (args: readonly string[]) => Promise<Run>;

// Git in `root`, with room for the output of a large repo's history.
export const surveyGit =
	(root: string, env: Env): SurveyGit =>
	(args) =>
		run('git', args, root, env, { maxBuffer: 256 * 1024 * 1024 });

export interface FileLines {
	readonly file: string;
	readonly lines: number;
}

// One measured file as the Survey tab draws it: every file in `files`, not only the top lists'.
export interface FileMeasure {
	readonly file: string;
	readonly lines: number;
	// commits that changed it in the window; 0 when none, and a sweep counts for none
	readonly commits: number;
	// whether a test file's path names it, by the rule `untested` uses; a test file is itself tested
	readonly tested: boolean;
}

export interface Churn {
	readonly file: string;
	// commits that changed it in the period
	readonly commits: number;
	readonly added: number;
	readonly removed: number;
}

export interface Together {
	readonly files: readonly [string, string];
	// commits that changed both
	readonly count: number;
	// of each file's commits, the share that changed the other too, from 0 to 1, in the order of `files`
	readonly shares: readonly [number, number];
}

export interface Adr {
	readonly file: string;
	// its first Markdown heading, or null when it has none
	readonly title: string | null;
}

export interface SurveyMeasures {
	readonly days: number;
	// the repo-relative folder or file the measures cover, or null for the whole repo
	readonly path: string | null;
	// every tracked text file measured, under `path`
	readonly files: readonly FileLines[];
	// every file in `files`, with its commits and whether a test names it
	readonly perFile: readonly FileMeasure[];
	readonly largest: readonly FileLines[];
	readonly churn: readonly Churn[];
	readonly together: readonly Together[];
	readonly untested: readonly FileLines[];
	readonly untestedBy: UntestedBy;
	// every file under docs/adr/, whatever `path` is; empty when the folder is not there
	readonly adrs: readonly Adr[];
}

export interface MeasureOptions {
	// the checkout's folder, where the ADRs and file sizes are read
	readonly root: string;
	readonly git: SurveyGit;
	// the time the SURVEY_DAYS count back from
	readonly now: Date;
	// repo-relative, with `/`; the command checks it is inside the repo and tracks a file
	readonly path?: string;
	readonly untested?: UntestedFiles;
}

async function git(seam: SurveyGit, args: readonly string[]): Promise<string> {
	const got = await seam(args);
	if (!got.ok) throw new Error(`git ${args.join(' ')}: ${got.err.trim()}`);
	return got.out;
}

const byCountThenName =
	<T>(count: (t: T) => number, name: (t: T) => string) =>
	(a: T, b: T) =>
		count(b) - count(a) || name(a).localeCompare(name(b));

const top = <T>(list: readonly T[], order: (a: T, b: T) => number): T[] =>
	[...list].sort(order).slice(0, SURVEY_TOP);

const cleanPath = (path: string | undefined): string | null => {
	const clean = path
		?.replace(/\\/g, '/')
		.replace(/^(\.\/)+/, '')
		.replace(/\/+$/, '');
	return clean === undefined || clean === '' || clean === '.' ? null : clean;
};

const under = (path: string | null) => (file: string) =>
	path === null || file === path || file.startsWith(`${path}/`);

// Every tracked text file with its line count: `git diff --numstat` from the empty tree to the working tree shows each tracked file's lines as added, and `-` for a binary. Lock files and files over `LARGEST_BYTES` are left out.
async function trackedText(o: MeasureOptions): Promise<FileLines[]> {
	const empty = (await git(o.git, ['hash-object', '-t', 'tree', '/dev/null'])).trim();
	const out = await git(o.git, [
		'diff',
		'--numstat',
		'-z',
		'--no-renames',
		'--no-ext-diff',
		'--no-textconv',
		empty
	]);
	const files: FileLines[] = [];
	for (const entry of out.split('\0')) {
		const [added, , file] = entry.split('\t');
		if (file === undefined || added === undefined || added === '-') continue;
		if (LOCK_FILES.includes(basename(file))) continue;
		if (sizeOf(join(o.root, file)) > LARGEST_BYTES) continue;
		files.push({ file, lines: Number(added) });
	}
	return files;
}

function sizeOf(file: string): number {
	try {
		return statSync(file).size;
	} catch {
		return 0;
	}
}

interface Commit {
	readonly changes: readonly { file: string; added: number; removed: number }[];
}

// The commits of the SURVEY_DAYS up to `now`, without merges, each with the files it changed by `--numstat`.
async function history(seam: SurveyGit, now: Date): Promise<Commit[]> {
	const since = new Date(now.getTime() - SURVEY_DAYS * 86_400_000);
	const out = await git(seam, [
		'-c',
		'core.quotePath=false',
		'log',
		`--since=${since.toISOString()}`,
		'--numstat',
		'--no-merges',
		'--no-renames',
		'--no-ext-diff',
		'--format=%x1e'
	]);
	return out
		.split('\x1e')
		.map((block) => ({
			changes: block
				.split('\n')
				.map((line) => line.split('\t'))
				.filter((parts) => parts.length === 3)
				.map(([added = '', removed = '', file = '']) => ({
					file,
					added: Number(added) || 0,
					removed: Number(removed) || 0
				}))
		}))
		.filter((c) => c.changes.length > 0);
}

function churnOf(commits: readonly Commit[], counted: (file: string) => boolean): Churn[] {
	const per = new Map<string, { commits: number; added: number; removed: number }>();
	for (const commit of commits) {
		for (const change of commit.changes) {
			if (!counted(change.file)) continue;
			const was = per.get(change.file) ?? { commits: 0, added: 0, removed: 0 };
			per.set(change.file, {
				commits: was.commits + 1,
				added: was.added + change.added,
				removed: was.removed + change.removed
			});
		}
	}
	return [...per].map(([file, c]) => ({ file, ...c }));
}

function togetherOf(
	commits: readonly Commit[],
	counted: (file: string) => boolean,
	commitsOf: ReadonlyMap<string, number>
): Together[] {
	const pairs = new Map<string, number>();
	for (const commit of commits) {
		const files = [...new Set(commit.changes.map((c) => c.file).filter(counted))].sort();
		for (let i = 0; i < files.length; i++) {
			for (let j = i + 1; j < files.length; j++) {
				const key = `${files[i] ?? ''}\0${files[j] ?? ''}`;
				pairs.set(key, (pairs.get(key) ?? 0) + 1);
			}
		}
	}
	const list: Together[] = [];
	for (const [key, count] of pairs) {
		if (count < TOGETHER_AT_LEAST) continue;
		const [a = '', b = ''] = key.split('\0');
		const share = (file: string) => count / (commitsOf.get(file) ?? count);
		list.push({ files: [a, b], count, shares: [share(a), share(b)] });
	}
	return list;
}

// The lower-cased paths of the test files anywhere in the repo.
const testPaths = (all: readonly FileLines[], isTest: (file: string) => boolean): string[] =>
	all.filter((f) => isTest(f.file)).map((f) => f.file.toLowerCase());

// Whether a test file's path contains the file's name without the extension; false for a file with no name.
function namedByTest(file: string, tests: readonly string[]): boolean {
	const name = basename(file, extname(file)).toLowerCase();
	return name !== '' && tests.some((test) => test.includes(name));
}

// A source file is untested when no test file's path, anywhere in the repo, contains its name without the extension.
function untestedOf(
	files: readonly FileLines[],
	all: readonly FileLines[],
	isSource: (file: string) => boolean,
	isTest: (file: string) => boolean
): FileLines[] {
	const tests = testPaths(all, isTest);
	return files.filter(({ file }) => {
		if (!isSource(file) || isTest(file)) return false;
		const name = basename(file, extname(file)).toLowerCase();
		return name !== '' && !namedByTest(file, tests);
	});
}

// Every measured file with its lines, its commits in the window (0 when none) and whether a test names it by the rule `untested` uses; a test file is itself tested.
function perFileOf(
	files: readonly FileLines[],
	all: readonly FileLines[],
	commitsOf: ReadonlyMap<string, number>,
	isTest: (file: string) => boolean
): FileMeasure[] {
	const tests = testPaths(all, isTest);
	return files.map(({ file, lines }) => ({
		file,
		lines,
		commits: commitsOf.get(file) ?? 0,
		tested: isTest(file) || namedByTest(file, tests)
	}));
}

async function adrsOf(o: MeasureOptions): Promise<Adr[]> {
	const out = await git(o.git, ['-c', 'core.quotePath=false', 'ls-files', '-z', '--', 'docs/adr']);
	return out
		.split('\0')
		.filter((file) => file !== '')
		.sort()
		.map((file) => ({ file, title: firstHeading(join(o.root, file)) }));
}

function firstHeading(file: string): string | null {
	try {
		return /^#{1,6}\s+(.+?)\s*#*\s*$/m.exec(readFileSync(file, 'utf8'))?.[1] ?? null;
	} catch {
		return null;
	}
}

// The repo measured for a Survey, under `path` when one is given.
export async function measureRepo(o: MeasureOptions): Promise<SurveyMeasures> {
	const path = cleanPath(o.path);
	const all = await trackedText(o);
	const files = all.filter((f) => under(path)(f.file));
	const measured = new Set(files.map((f) => f.file));
	const counted = (file: string) => measured.has(file);
	const commits = (await history(o.git, o.now)).filter((c) => c.changes.length <= SWEEP_FILES);
	const churn = churnOf(commits, counted);
	const commitsOf = new Map(churn.map((c) => [c.file, c.commits]));
	const { sourceFiles, testFiles } = o.untested ?? {};
	const isSource = sourceFiles === undefined ? guessedSource : anyGlob(sourceFiles);
	const isTest = testFiles === undefined ? guessedTest : anyGlob(testFiles);
	const byLines = byCountThenName<FileLines>(
		(f) => f.lines,
		(f) => f.file
	);
	return {
		days: SURVEY_DAYS,
		path,
		files,
		perFile: perFileOf(files, all, commitsOf, isTest),
		largest: top(files, byLines),
		churn: top(
			churn,
			byCountThenName(
				(c) => c.commits,
				(c) => c.file
			)
		),
		together: top(
			togetherOf(commits, counted, commitsOf),
			byCountThenName(
				(t) => t.count,
				(t) => t.files.join('\0')
			)
		),
		untested: top(untestedOf(files, all, isSource, isTest), byLines),
		untestedBy: {
			source: sourceFiles === undefined ? 'guess' : 'factory.json',
			tests: testFiles === undefined ? 'guess' : 'factory.json'
		},
		adrs: await adrsOf(o)
	};
}

// A Markdown table, or "none" when it has no rows; `\` and `|` in a cell are escaped.
function table(head: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
	if (rows.length === 0) return 'none';
	const cell = (v: string | number) => String(v).replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
	const line = (cells: readonly (string | number)[]) => `| ${cells.map(cell).join(' | ')} |`;
	return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}

const percent = (share: number) => `${String(Math.round(share * 100))}%`;

// Where the untested list's idea of source and test files came from, so a guess is never read as a fact.
export function untestedNote(by: UntestedBy): string {
	const said = (what: string, key: string, from: 'factory.json' | 'guess') =>
		from === 'guess'
			? `${what} are guessed from common names, as factory.json sets no \`survey.${key}\``
			: `${what} are the ones factory.json's \`survey.${key}\` names`;
	return `${said('Source files', 'sourceFiles', by.source)}; ${said('test files', 'testFiles', by.tests)}.`;
}

// The measures as Markdown for a Survey's prompt: the period and the path they cover, then one table a list.
export function measuresText(m: SurveyMeasures): string {
	const where = m.path === null ? 'the whole repo' : `\`${m.path}\``;
	return [
		`Measured from git over ${where}: ${String(m.files.length)} tracked text files, and the commits of the last ${String(m.days)} days without merges. Commits touching more than ${String(SWEEP_FILES)} files are left out, and so are binary files, files over 1 MB and these lock files, guessed from common package managers: ${LOCK_FILES.map((name) => `\`${name}\``).join(', ')}.`,
		`## Largest files\n\n${table(
			['File', 'Lines'],
			m.largest.map((f) => [`\`${f.file}\``, f.lines])
		)}`,
		`## Most changed files\n\n${table(
			['File', 'Commits', 'Added', 'Removed'],
			m.churn.map((c) => [`\`${c.file}\``, c.commits, c.added, c.removed])
		)}`,
		`## Files that change together (at least ${String(TOGETHER_AT_LEAST)} commits)\n\n${table(
			['File', 'File', 'Commits', 'Share of each'],
			m.together.map((t) => [
				`\`${t.files[0]}\``,
				`\`${t.files[1]}\``,
				t.count,
				`${percent(t.shares[0])}, ${percent(t.shares[1])}`
			])
		)}`,
		`## Source files no test file names\n\n${untestedNote(m.untestedBy)}\n\n${table(
			['File', 'Lines'],
			m.untested.map((f) => [`\`${f.file}\``, f.lines])
		)}`,
		`## Recorded decisions (docs/adr/)\n\n${table(
			['File', 'Title'],
			m.adrs.map((a) => [`\`${a.file}\``, a.title ?? '(no heading)'])
		)}`
	].join('\n\n');
}
