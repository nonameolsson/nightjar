// The Survey tab's one write (docs/adr/0044): Make this the Feature, `POST /survey/make?survey=<name>&rank=<n>`, which makes a candidate's Feature file a Feature and its Tickets on the Tracker, as `nightjar create` would, with no Signal, so the Go stays with the person. The press names the Survey and the candidate's rank, never a file: the Feature file is read from the newest Survey file, and the Feature made is recorded there. The page refuses a press from another site before it calls this (`fromAnotherSite`, src/ui-fleet-actions.ts).
import { CONFIG_FILE, ConfigError, loadConfig } from './config.js';
import { featureWorkflow, makeFeature } from './create.js';
import { readFeatureFile, type FeaturePlan } from './feature-file.js';
import { why } from './say.js';
import { madeOf, readNewestSurvey, recordMade, surveyFile } from './survey-file.js';
import type { FeatureWriter, ItemId, Tracker } from './tracker.js';
import { idText } from './view-text.js';

export const SURVEY_MAKE_PATH = '/survey/make';

// The Tracker as one that makes a Feature and its Tickets
export type FeatureMaker = Tracker & FeatureWriter;

// What the card's button says, and what the card says of a press that did not make the Feature
export const MAKE_WORDS = {
	button: 'Make this the Feature',
	again: 'Press again to make it on the Tracker, Escape to leave it',
	made: 'Made the Feature',
	making: 'Making the Feature',
	failed: 'Could not make the Feature'
} as const;

// A candidate of a Survey, as the page keys its press: `<survey>#<rank>`
export const candidateKey = (survey: string, rank: number) => `${survey}#${String(rank)}`;

// What the page knows of the presses: those in flight, and the last that failed of each candidate, in words, until a press of it makes its Feature. Kept while the page runs; a failure records nothing in the Survey file.
export interface MakePresses {
	readonly making: Set<string>;
	readonly failed: Map<string, string>;
}

export const noPresses = (): MakePresses => ({ making: new Set(), failed: new Map() });

export interface MakeAnswer {
	readonly status: number;
	readonly body: { readonly ok: boolean; readonly why?: string; readonly feature?: ItemId };
}

export interface MakeDeps {
	// the repo root, whose .factory/plans/ holds the Survey
	readonly root: string;
	// the Tracker that makes the Feature, or why it cannot make one
	readonly maker: () => Promise<FeatureMaker | string>;
	readonly presses: MakePresses;
	readonly now: () => Date;
}

const refused = (status: number, said: string): MakeAnswer => ({
	status,
	body: { ok: false, why: said }
});

// The candidate's Feature file as `nightjar create` reads it, with its Workflow line checked against factory.json; the words that refuse it otherwise, which end saying nothing was made. A factory.json fault says to fix it and press again: each press reads factory.json afresh, so the fix needs no restart.
export function candidatePlan(root: string, featureFile: string): FeaturePlan | string {
	let plan: FeaturePlan;
	try {
		plan = readFeatureFile(featureFile);
	} catch (fault) {
		return `its Feature file is one nightjar create refuses: ${why(fault).split('\n').join('; ')}, so nothing was made`;
	}
	try {
		const workflow = featureWorkflow(loadConfig(root), plan.feature.body);
		if ('fault' in workflow) return `${workflow.fault}, so nothing was made`;
	} catch (fault) {
		if (!(fault instanceof ConfigError)) throw fault;
		return `${fault.message.split('\n').join('; ')}. Nothing was made: fix ${CONFIG_FILE} in ${root} and press again, with no restart`;
	}
	return plan;
}

// One press of Make this the Feature on the candidate of `rank` in the Survey `survey`, both as the request names them. Refused, making nothing, where the Survey is not the newest, holds no such candidate, or the candidate made its Feature already or is being made; a Tracker that fails part way is said on the card (`presses.failed`) and records nothing.
export async function makeCandidate(
	d: MakeDeps,
	survey: string | null,
	rankText: string | null
): Promise<MakeAnswer> {
	const read = readNewestSurvey(d.root);
	if (read.kind !== 'survey' || survey === null || read.name !== survey)
		return refused(
			409,
			'the page shows the newest Survey only, and this is not it, so nothing was made; reload the page'
		);
	const rank = rankText !== null && /^\d{1,3}$/.test(rankText) ? Number(rankText) : NaN;
	const candidate = read.survey.candidates[rank - 1];
	if (candidate === undefined)
		return refused(404, `the Survey holds no candidate ${rankText ?? ''}, so nothing was made`);
	const made = madeOf(read.survey, rank);
	if (made !== undefined)
		return refused(
			409,
			`candidate ${String(rank)} made the Feature ${idText(made.feature)} already, so nothing more was made`
		);
	const key = candidateKey(read.name, rank);
	if (d.presses.making.has(key))
		return refused(409, 'a press is making this Feature already, so nothing more was made');
	const plan = candidatePlan(d.root, candidate.featureFile);
	if (typeof plan === 'string') return refused(409, plan);
	d.presses.making.add(key);
	try {
		let maker: FeatureMaker | string;
		try {
			maker = await d.maker();
		} catch (fault) {
			d.presses.failed.set(key, `the Tracker could not be opened: ${why(fault)}`);
			return refused(502, `the Tracker could not be opened: ${why(fault)}`);
		}
		if (typeof maker === 'string') return refused(409, `${maker}, so nothing was made`);
		let feature: ItemId;
		try {
			feature = (await makeFeature(maker, plan, () => {}, d.root)).feature;
		} catch (fault) {
			d.presses.failed.set(key, why(fault));
			return refused(502, why(fault));
		}
		try {
			recordMade(d.root, read.name, { rank, feature, at: d.now().toISOString() });
		} catch (fault) {
			const said = `made the Feature ${idText(feature)}, but could not record it in ${surveyFile(read.name)}: ${why(fault)}`;
			d.presses.failed.set(key, said);
			return refused(500, said);
		}
		d.presses.failed.delete(key);
		return { status: 200, body: { ok: true, feature } };
	} finally {
		d.presses.making.delete(key);
	}
}
