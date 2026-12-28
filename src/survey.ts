// `nightjar survey [PATH] [--create]`: Nightjar measures the repo from git, then one read-only Session reads the measures, the code and its decisions, and ranks up to five refactors of code that is hard to change, each as a Feature file. The top one Nightjar keeps is the plan file; the Survey file holds them all.
import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { Args } from './args.js';
import { LIMITS } from './build.js';
import type { Ready } from './checks.js';
import type { CodingAgent } from './coding-agent.js';
import { FeatureFileError, readFeatureFile } from './feature-file.js';
import { fingerprinter } from './fingerprint.js';
import { fileSpend, ledgerPath } from './ledger.js';
import {
	planCreate,
	planLedgerLine,
	withPlanAgent,
	writePlanAt,
	type PlanDeps
} from './plan-file.js';
import type { SurveyCandidate } from './prompt.js';
import { say, why } from './say.js';
import type { Spend } from './spend.js';
import { surveyName, surveyPlanFile, writeSurveyFile } from './survey-file.js';
import {
	measureRepo,
	measuresText,
	surveyGit,
	untestedNote,
	type SurveyGit,
	type SurveyMeasures,
	type UntestedFiles
} from './survey-measures.js';

// One Session, capped at the review's limits, as a Retro is.
export const SURVEY_USD = LIMITS.reviewUsd;
export const SURVEY_MINUTES = LIMITS.reviewMinutes;

// A path as it is on disk, through any link; as given when it is not there.
function real(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}

// The PATH a person gave, as the measures take it: relative to the repo's root with `/`, or null for the whole repo. A line that refuses it when it is outside the repo or git tracks no file under it.
export async function surveyPath(
	root: string,
	cwd: string,
	given: string,
	git: SurveyGit
): Promise<{ readonly path: string | null } | string> {
	const rel = relative(real(root), real(resolve(real(cwd), given)));
	if (rel === '') return { path: null };
	if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`))
		return `${given} is outside the repo at ${root}`;
	const path = rel.split(sep).join('/');
	// a literal pathspec, so a * or a ? in the name is no pattern
	const got = await git(['ls-files', '-z', '--', `:(literal)${path}`]);
	if (!got.ok || got.out.trim() === '') return `git tracks no file under ${given}`;
	return { path };
}

export interface SurveyDeps extends PlanDeps {
	readonly repo: string;
	readonly agent: Pick<CodingAgent, 'survey'>;
	// git in the main checkout, which the measures read
	readonly git: SurveyGit;
	// the checked PATH, repo-relative, or null for the whole repo
	readonly path: string | null;
	// factory.json's survey globs for the untested list; left out, it is guessed
	readonly untested?: UntestedFiles;
	// the ledger: where the Session's cost is recorded, and the day's spend
	readonly spend: Spend;
	readonly dailyUsd: number;
	readonly now: () => Date;
	readonly newId: () => string;
}

// 0 when the Feature file is written (and made, with --create), or the Survey proposes nothing: its Session found nothing, or Nightjar dropped every candidate it ranked; 1 when the day's limit, the measures, the Session, its answer or the Tracker stops it.
export async function runSurvey(d: SurveyDeps): Promise<number> {
	const now = d.now();
	const over = d.spend.dayOver(now, d.dailyUsd);
	if (over !== null) {
		d.error(`no survey: ${over}`);
		return 1;
	}
	const left = d.spend.allowance(d.dailyUsd, d.spend.today(now));
	if (!left.enough) {
		d.error(
			`no survey: $${left.usd.toFixed(2)} is left of the daily limit of $${d.dailyUsd.toFixed(2)}, too little for a Session`
		);
		return 1;
	}
	const budgetUsd = Math.min(SURVEY_USD, left.usd);
	let measures: SurveyMeasures;
	try {
		measures = await measureRepo({
			root: d.root,
			git: d.git,
			now,
			...(d.path === null ? {} : { path: d.path }),
			...(d.untested === undefined ? {} : { untested: d.untested })
		});
	} catch (fault) {
		d.error(`no survey: the repo could not be measured: ${why(fault)}`);
		return 1;
	}
	const where = d.path === null ? 'the repo' : d.path;
	const files = measures.files.length;
	d.say(
		`measured ${String(files)} tracked text file${files === 1 ? '' : 's'} of ${where} from git; reading them, the code and its decisions in one read-only Session, at most $${budgetUsd.toFixed(2)} and ${String(SURVEY_MINUTES)} minutes`
	);
	const by = measures.untestedBy;
	if (by.source === 'guess' || by.tests === 'guess') d.say(untestedNote(by));
	const sessionId = d.newId();
	const got = await d.agent.survey({
		kind: 'survey',
		sessionId,
		folder: d.root,
		budgetUsd,
		minutes: SURVEY_MINUTES,
		measures: measuresText(measures),
		path: d.path
	});
	const end = d.now();
	const fingerprint = await d.fingerprint?.();
	d.spend.record({
		at: end.toISOString(),
		repo: d.repo,
		feature: '',
		ticket: null,
		branch: '',
		step: 'survey',
		session: got.sessionId,
		costUsd: got.costUsd,
		...planLedgerLine(got),
		durationMs: Math.max(0, end.getTime() - now.getTime()),
		...(fingerprint === undefined ? {} : { fingerprint })
	});
	if (got.kind === 'failed' || got.kind === 'paused') {
		d.error(`the survey's Session ${got.kind === 'failed' ? 'failed' : 'paused'}: ${got.why}`);
		return 1;
	}
	if (got.kind === 'aborted') {
		d.error("the survey's Session was stopped");
		return 1;
	}
	// the Survey file shares the Feature file's name, and is kept whether the Survey proposed or not
	const name = surveyName(d.root, now);
	const write = (summary: string, candidates: readonly SurveyCandidate[]) =>
		writeSurveyFile(d.root, name, {
			at: end.toISOString(),
			path: measures.path,
			days: measures.days,
			costUsd: got.costUsd,
			summary,
			perFile: measures.perFile,
			together: measures.together,
			candidates
		});
	if (got.kind === 'nothing') {
		write(got.summary, []);
		d.say(`the survey proposes no refactor: ${got.summary}`);
		return 0;
	}
	const { kept, dropped, trimmed } = keepCandidates(
		got.candidates,
		new Set(measures.perFile.map((f) => f.file))
	);
	for (const line of trimmed) d.say(line);
	for (const drop of dropped) d.error(droppedLine(drop));
	const [top] = kept;
	if (top === undefined) {
		const summary = `Nightjar dropped every candidate the Session ranked: ${dropped.map(droppedText).join('; ')}`;
		write(summary, []);
		d.say(`the survey proposes no refactor: ${summary}`);
		return 0;
	}
	// every kept candidate in the Survey file, and the top one's Feature file beside it, as `nightjar create` and --create take it
	write(got.summary, kept);
	return writePlanAt(d, surveyPlanFile(name), top.featureFile);
}

// A candidate Nightjar dropped: its rank in the Session's answer, its title, and why, each fault a line.
interface DroppedCandidate {
	readonly rank: number;
	readonly title: string;
	readonly why: readonly string[];
}

const named = (c: { readonly rank: number; readonly title: string }) =>
	`candidate ${String(c.rank)}, "${c.title}"`;

const droppedLine = (c: DroppedCandidate) => `dropped ${named(c)}: ${c.why.join('; ')}`;

const droppedText = (c: DroppedCandidate) => `${named(c)}, ${c.why.join('; ')}`;

// What Nightjar keeps of the candidates a Survey's Session ranked, in its order: each with only the files the measures hold, none left with no file, and none whose Feature file `nightjar create` would refuse. `dropped` says which went and why; `trimmed`, a line for each kept candidate that lost a file.
function keepCandidates(
	candidates: readonly SurveyCandidate[],
	measured: ReadonlySet<string>
): {
	readonly kept: readonly SurveyCandidate[];
	readonly dropped: readonly DroppedCandidate[];
	readonly trimmed: readonly string[];
} {
	const kept: SurveyCandidate[] = [];
	const dropped: DroppedCandidate[] = [];
	const trimmed: string[] = [];
	candidates.forEach((c, i) => {
		const rank = i + 1;
		const given = [...new Set(c.files)];
		const files = given.filter((f) => measured.has(f));
		const unmeasured = given.filter((f) => !measured.has(f));
		if (files.length === 0) {
			dropped.push({
				rank,
				title: c.title,
				why: [
					given.length === 0
						? 'it names no file'
						: `the measures hold none of its files (${given.join(', ')})`
				]
			});
			return;
		}
		try {
			readFeatureFile(c.featureFile);
		} catch (fault) {
			if (!(fault instanceof FeatureFileError)) throw fault;
			dropped.push({
				rank,
				title: c.title,
				why: [
					'nightjar create would refuse its Feature file',
					...fault.message.split('\n').filter((line) => line.trim() !== '')
				]
			});
			return;
		}
		if (unmeasured.length > 0)
			trimmed.push(
				`${named({ rank, title: c.title })}: left out ${unmeasured.join(', ')}, which the measures do not hold`
			);
		kept.push({ ...c, files });
	});
	return { kept, dropped, trimmed };
}

// The command, after the machine's checks a build runs: the PATH checked, then one Session on the run's login, model and effort, stopped by Ctrl-C. `cwd` is where the PATH is read from.
export async function runSurveyCommand(args: Args, ready: Ready, cwd: string): Promise<number> {
	const { root, adapters } = ready;
	const error = (line: string) => console.error(`nightjar: ${line}`);
	const git = surveyGit(root, ready.env);
	let path: string | null = null;
	if (args.path !== undefined) {
		const checked = await surveyPath(root, cwd, args.path, git);
		if (typeof checked === 'string') {
			error(`no survey: ${checked}`);
			return 2;
		}
		path = checked.path;
	}
	const create = planCreate(args, ready);
	if (typeof create === 'string') {
		error(create);
		return 2;
	}
	return withPlanAgent(args, ready, (agent) =>
		runSurvey({
			root,
			repo: adapters.repo,
			agent,
			git,
			path,
			...(ready.config.survey === undefined ? {} : { untested: ready.config.survey }),
			spend: fileSpend(ledgerPath(root)),
			fingerprint: fingerprinter({
				root,
				env: ready.env,
				baseBranch: ready.baseBranch,
				config: ready.config,
				flags: args
			}),
			dailyUsd: ready.person.dailyUsd,
			now: () => new Date(),
			newId: () => randomUUID(),
			say,
			error,
			...(create === undefined ? {} : { create })
		})
	);
}
