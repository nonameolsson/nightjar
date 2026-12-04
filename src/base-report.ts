// The report Feature (docs/adr/0029): one Feature per repo on the Tracker that tells a person the base is red, driven by what the run's Base run store records and never by the end of a build.
import type { BaseRun, BaseRuns } from './base-run.js';
import type { CodeHost, CommitCheckState } from './code-host.js';
import { run as git, type Env } from './git.js';
import { why } from './say.js';
import { canCreate, type ItemId, type ItemText, type Tracker } from './tracker.js';

// The hidden first line of the report Feature's body, by which a person and the docs name it.
export const BASE_RED_MARKER = '<!-- nightjar:base-red -->';

// The Source the report Feature's second marker names, so the Tracker's marker search (`featuresFrom`) finds it as it finds a Source's Features; its key is the repo, as the run's Tracker holds one report per repo.
export const BASE_RED_SOURCE = 'base-red';

const markers = (repo: string): string =>
	`${BASE_RED_MARKER}\n<!-- nightjar:source=${BASE_RED_SOURCE} key=${repo} -->`;

// The most failing tests the body lists; the rest are counted.
const LISTED = 50;

// What the Code host's checks make of the commit, or null when it cannot say.
export type CodeChecks = CommitCheckState | null;

// A test name as one code span of a line: no backtick or line break to break out of it.
const spelled = (test: string): string => {
	const line = test.replace(/\s+/g, ' ').trim().replaceAll('`', "'");
	return `\`${line.length > 300 ? `${line.slice(0, 299)}…` : line}\``;
};

const short = (commit: string): string => commit.slice(0, 9);

const CHECKS_SAY: Readonly<Record<CommitCheckState, string>> = {
	passed:
		"The Code host's checks pass on this commit, so the cause is this machine (an OS limit, a tool version), not the code.",
	failed: "The Code host's checks fail on this commit too, so the base is red there as well.",
	pending: "The Code host's checks on this commit have not finished yet.",
	none: 'The Code host has no checks on this commit.'
};

export interface RedReport {
	readonly repo: string;
	// the repo's base branch, such as main
	readonly branch: string;
	readonly commit: string;
	readonly tests: readonly string[];
	// null where the Code host cannot read a commit's checks: the report then claims nothing about them
	readonly checks: CodeChecks;
}

export function redReport(r: RedReport): ItemText {
	const listed = r.tests.slice(0, LISTED).map((t) => `- ${spelled(t)}`);
	if (r.tests.length > LISTED) listed.push(`- and ${String(r.tests.length - LISTED)} more`);
	const body = [
		markers(r.repo),
		'',
		`The check is red on \`${r.branch}\` of ${r.repo}, at the base commit \`${r.commit}\` that Nightjar builds on. This is what the check says where Nightjar runs it.`,
		'',
		'### Failing tests',
		'',
		...listed,
		...(r.checks === null
			? []
			: ['', "### The Code host's checks on this commit", '', CHECKS_SAY[r.checks]]),
		'',
		'### What to do',
		'',
		`Fix the base. Give this Feature the Go to have Nightjar fix it. Nightjar closes this Feature once the check runs green on the head of \`${r.branch}\`, unless it carries the Go.`,
		'',
		'### Acceptance criteria',
		'',
		`- [ ] The check passes on \`${r.branch}\``,
		''
	].join('\n');
	return { title: `The check is red on ${r.branch} of ${r.repo}`, body };
}

// How a green base left the report: closed, left open because it carries the Go, left open on a Tracker that cannot close, or left open because the Tracker refused.
export type GreenEnd = 'closed' | 'go' | 'cannot' | 'refused';

const GREEN_SAY: Readonly<Record<GreenEnd, string>> = {
	closed: 'Nightjar closed this Feature.',
	go: 'This Feature carries the Go, so it is a person’s work item and Nightjar leaves it open. Close it when the fix is merged.',
	cannot: 'This Tracker cannot close a Feature Nightjar made, so close it yourself.',
	refused: 'The Tracker refused to close it, so it is still open. Close it yourself.'
};

export function greenReport(r: Omit<RedReport, 'tests' | 'checks'>, end: GreenEnd): ItemText {
	const body = [
		markers(r.repo),
		'',
		`The base is green. The check is green on \`${r.branch}\` of ${r.repo}, at \`${r.commit}\`, the head of the branch, so the base is no longer red.`,
		'',
		GREEN_SAY[end],
		''
	].join('\n');
	return { title: `The check is green on ${r.branch} of ${r.repo}`, body };
}

// The base branch as the repo's checkout has it.
export interface BaseBranch {
	// the commit the remote base branch holds now; null when it cannot be read
	head(): Promise<string | null>;
	// whether `ancestor` is `of` or one of its ancestors
	contains(ancestor: string, of: string): Promise<boolean>;
}

// The remote base branch in the repo's main checkout: fetched, so a green Base run is judged against its head as it is now.
export function gitBaseBranch(root: string, branch: string, env: Env): BaseBranch {
	return {
		async head() {
			await git('git', ['fetch', '-q', 'origin', branch], root, env);
			const got = await git(
				'git',
				['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}^{commit}`],
				root,
				env
			);
			return got.ok && got.out.trim() !== '' ? got.out.trim() : null;
		},
		async contains(ancestor, of) {
			return (await git('git', ['merge-base', '--is-ancestor', ancestor, of], root, env)).ok;
		}
	};
}

export interface ReportSeams {
	readonly tracker: Tracker;
	readonly codeHost: Pick<CodeHost, 'commitChecks'>;
	// what the Tracker's marker names the report by, as the ledger names the repo
	readonly repo: string;
	// the repo's base branch, such as main
	readonly branch: string;
	readonly base: BaseBranch;
	readonly say: (line: string) => void;
}

export interface BaseReport {
	// resolves once every entry recorded so far has been answered; it never rejects
	settled(): Promise<void>;
	// stops watching the store
	stop(): void;
}

// Watches the store: a red entry opens the repo's report Feature, or rewrites the open one when the base commit or the tests changed; a green entry for the head of the base branch closes it, or rewrites it where it cannot be closed or carries the Go; an entry that could not answer changes nothing. The store calls the observer inside `of`, so the work is queued, and a fault in it is said, never thrown.
export function reportBaseRuns(store: BaseRuns, seams: ReportSeams): BaseReport {
	const { tracker, repo, branch } = seams;
	// what this run wrote last: its commit, and the id it made or found, which a search that lags would not show yet
	let written: { commit: string; id: ItemId } | undefined;
	let asked = false;
	let queue: Promise<void> = Promise.resolve();

	const open = async (): Promise<ItemId | undefined> => {
		if (tracker.featuresFrom === undefined) return undefined;
		const found = await tracker.featuresFrom(BASE_RED_SOURCE);
		const ours = found.filter((f) => f.key === repo);
		const first = ours.find((f) => f.open);
		if (first !== undefined) return first.id;
		const mine = written?.id;
		return mine !== undefined && !ours.some((f) => f.id === mine) ? mine : undefined;
	};

	const checksOf = async (commit: string): Promise<CodeChecks> => {
		if (seams.codeHost.commitChecks === undefined) return null;
		try {
			return await seams.codeHost.commitChecks(commit);
		} catch {
			return null;
		}
	};

	const red = async (entry: Extract<BaseRun, { outcome: 'red' }>) => {
		if (tracker.featuresFrom === undefined || !canCreate(tracker)) {
			if (!asked) {
				asked = true;
				seams.say(
					`the base is red on ${branch} at ${short(entry.base)}, but this Tracker cannot make the report Feature (it needs createFeature and featuresFrom)`
				);
			}
			return;
		}
		const head = await seams.base.head();
		// a Base run on a bot's branch, or on a base that cannot be placed, says nothing of this branch
		if (head === null) return;
		if (head !== entry.base && !(await seams.base.contains(entry.base, head))) return;
		// an older base than the one the report already names is not news
		if (
			written !== undefined &&
			written.commit !== entry.base &&
			(await seams.base.contains(entry.base, written.commit))
		) {
			return;
		}
		const text = redReport({
			repo,
			branch,
			commit: entry.base,
			tests: entry.tests,
			checks: await checksOf(entry.base)
		});
		const id = await open();
		if (id === undefined) {
			const made = await tracker.createFeature(text);
			written = { commit: entry.base, id: made };
			seams.say(`the base is red on ${branch} at ${short(entry.base)}: opened #${made} to say so`);
			return;
		}
		written = { commit: entry.base, id };
		const now = await tracker.feature(id);
		if (now.title === text.title && now.body === text.body) return;
		if (tracker.rewriteFeature === undefined) {
			seams.say(
				`the base is red on ${branch} at ${short(entry.base)}; #${id} says another commit, and this Tracker cannot rewrite it`
			);
			return;
		}
		await tracker.rewriteFeature(id, text);
		seams.say(`the base is red on ${branch} at ${short(entry.base)}: rewrote #${id}`);
	};

	const green = async (entry: Extract<BaseRun, { outcome: 'green' }>) => {
		if ((await seams.base.head()) !== entry.base) return;
		const id = await open();
		if (id === undefined) return;
		const at = { repo, branch, commit: entry.base };
		const carriesGo = (await tracker.standing(id)).signals.includes('go');
		let end: GreenEnd = carriesGo ? 'go' : 'cannot';
		if (!carriesGo && tracker.closeFeature !== undefined) {
			try {
				await tracker.closeFeature(id);
				end = 'closed';
			} catch (fault) {
				end = 'refused';
				seams.say(`the base is green on ${branch}, but #${id} could not be closed: ${why(fault)}`);
			}
		}
		if (end === 'closed') written = undefined;
		if (tracker.rewriteFeature !== undefined) {
			await tracker.rewriteFeature(id, greenReport(at, end));
		}
		seams.say(
			end === 'closed'
				? `the base is green on ${branch} at ${short(entry.base)}: closed #${id}`
				: `the base is green on ${branch} at ${short(entry.base)}: left #${id} open`
		);
	};

	const stop = store.observe((entry) => {
		if (entry.outcome === 'none') return;
		queue = queue
			.then(() => (entry.outcome === 'red' ? red(entry) : green(entry)))
			.catch((fault: unknown) => {
				seams.say(`the report of the base on ${branch} failed: ${why(fault)}`);
			});
	});
	return { settled: () => queue, stop };
}
