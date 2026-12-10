// A Survey's file, `.factory/plans/survey-<date>.json`, beside the `.md` Feature file it proposed: what the Survey measured and what its Session said, which the Survey tab of `nightjar ui` draws. Where it is, its shape, how it is written and how the newest is read.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { plansPath } from './plan-file.js';
import { SurveyCandidateSchema } from './prompt.js';
import { why } from './say.js';

const FileMeasureSchema = z.object({
	file: z.string(),
	lines: z.number(),
	commits: z.number(),
	tested: z.boolean()
});

const TogetherSchema = z.object({
	files: z.tuple([z.string(), z.string()]).readonly(),
	count: z.number(),
	shares: z.tuple([z.number(), z.number()]).readonly()
});

// A candidate the person made a Feature from the Survey tab: its rank, from 1, the Feature it made on the Tracker, and when, as an ISO time
const MadeSchema = z.object({
	rank: z.number().int().min(1),
	feature: z.string(),
	at: z.string()
});

export type SurveyMade = z.infer<typeof MadeSchema>;

export const SurveyFileSchema = z.object({
	// when the Session answered, as an ISO time
	at: z.string(),
	// the repo-relative folder or file surveyed, or null for the whole repo
	path: z.string().nullable(),
	// the window the commits were counted over
	days: z.number(),
	costUsd: z.number(),
	// the Session's summary
	summary: z.string(),
	// every measured file, not only the top lists'
	perFile: z.array(FileMeasureSchema).readonly(),
	together: z.array(TogetherSchema).readonly(),
	// the refactors the Session ranked that Nightjar kept, best first, each with only the files the measures hold and a Feature file `nightjar create` takes; empty when the Survey proposed nothing
	candidates: z.array(SurveyCandidateSchema).readonly(),
	// which candidate made which Feature, as the Survey tab's Make this the Feature recorded it; left out until one is made
	made: z.array(MadeSchema).readonly().optional()
});

export type SurveyFile = z.infer<typeof SurveyFileSchema>;

// The Survey's name, survey-<local date>: its Feature file (.factory/plans/<name>.md) and this file (<name>.json) share it. A later Survey on the same day gets -2, -3, so neither file, which a person may have edited, is ever written over.
export function surveyName(root: string, now: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	const day = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	for (let n = 1; ; n += 1) {
		const name = `survey-${day}${n === 1 ? '' : `-${String(n)}`}`;
		const taken =
			existsSync(join(plansPath(root), `${name}.md`)) ||
			existsSync(join(plansPath(root), `${name}.json`));
		if (!taken) return name;
	}
}

// The Feature file of a Survey's name, from the repo's root.
export const surveyPlanFile = (name: string) => `.factory/plans/${name}.md`;

// The Survey file of a Survey's name, from the repo's root.
export const surveyFile = (name: string) => `.factory/plans/${name}.json`;

export function writeSurveyFile(root: string, name: string, survey: SurveyFile): void {
	mkdirSync(plansPath(root), { recursive: true });
	writeFileSync(join(root, surveyFile(name)), `${JSON.stringify(survey, null, '\t')}\n`);
}

// Records in the Survey file of `name` that a candidate made a Feature, read afresh so nothing else in it is lost; throws where the file cannot be read as a Survey file.
export function recordMade(root: string, name: string, made: SurveyMade): void {
	const file = join(root, surveyFile(name));
	const survey = SurveyFileSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
	writeSurveyFile(root, name, { ...survey, made: [...(survey.made ?? []), made] });
}

// The Feature a candidate made, by its rank from 1; undefined for one not made.
export const madeOf = (survey: SurveyFile, rank: number): SurveyMade | undefined =>
	survey.made?.find((m) => m.rank === rank);

// What the newest Survey file holds: none when there is no file, unreadable (with why) when the newest does not parse or its shape is refused, else the Survey.
export type SurveyRead =
	| { readonly kind: 'none' }
	| { readonly kind: 'unreadable'; readonly name: string; readonly why: string }
	| { readonly kind: 'survey'; readonly name: string; readonly survey: SurveyFile };

// A Survey file's name: the day, then the number of a later one that day.
const NAME = /^(survey-(\d{4}-\d{2}-\d{2})(?:-(\d+))?)\.json$/;

// The newest `.factory/plans/survey-*.json`, by its day and then its number; an older one is never read.
export function readNewestSurvey(root: string): SurveyRead {
	let files: string[];
	try {
		files = readdirSync(plansPath(root));
	} catch {
		return { kind: 'none' };
	}
	const named = files.flatMap((file) => {
		const [, name, day, n] = NAME.exec(file) ?? [];
		return name === undefined || day === undefined ? [] : [{ name, day, n: Number(n ?? 1) }];
	});
	named.sort((a, b) => a.day.localeCompare(b.day) || a.n - b.n);
	const newest = named.at(-1);
	if (newest === undefined) return { kind: 'none' };
	const { name } = newest;
	let json: unknown;
	try {
		json = JSON.parse(readFileSync(join(root, surveyFile(name)), 'utf8'));
	} catch (fault) {
		return {
			kind: 'unreadable',
			name,
			why: `${surveyFile(name)} could not be read as JSON: ${why(fault)}`
		};
	}
	const parsed = SurveyFileSchema.safeParse(json);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		const at = issue === undefined || issue.path.length === 0 ? '' : ` at ${issue.path.join('.')}`;
		return {
			kind: 'unreadable',
			name,
			why: `${surveyFile(name)} is not a Survey file: ${issue?.message ?? 'it does not match'}${at}`
		};
	}
	return { kind: 'survey', name, survey: parsed.data };
}
