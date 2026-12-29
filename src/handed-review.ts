// What a build records when it hands a Feature back for its Review (`HandedReview`, src/status-shape.ts), with Tickets that wait on Blocking Features (`HandedBlocked`), or with every move it asks (`HandedSteps`), as the schema the `needs-info` event in status.json and the Logbook's `handed` note both read it with. Each field reads as absent where an older file lacks it or a hand edit made it something else, so a bad value costs only itself.
import { z } from 'zod';
import { CAUSES } from './cause.js';
import type { LogbookEntry } from './logbook.js';
import type { ReviewIssue } from './prompt.js';
import type {
	HandBackStep,
	HandedBlocked,
	HandedReview,
	HandedSteps,
	OpenIssue
} from './status-shape.js';

const OpenIssueSchema = z.object({
	axis: z.enum(['standards', 'spec']).optional().catch(undefined),
	text: z.string(),
	path: z.string().optional().catch(undefined),
	line: z.number().optional().catch(undefined),
	fix: z.enum(['agent', 'person']),
	// a list that does not read is left out, so the issue still reads without its Choices
	choices: z
		.array(
			z.object({
				letter: z.string(),
				label: z.string(),
				consequence: z.string(),
				recommended: z.boolean()
			})
		)
		.readonly()
		.optional()
		.catch(undefined),
	replyUrl: z.string().optional().catch(undefined),
	decision: z.number().optional().catch(undefined),
	question: z.string().optional().catch(undefined)
});

// a list of which an issue that does not read is left out, so one bad issue costs only itself
const known = z
	.array(z.unknown())
	.transform((items) =>
		items.flatMap((value) => {
			const read = OpenIssueSchema.safeParse(value);
			return read.success ? [read.data] : [];
		})
	)
	.readonly()
	.optional()
	.catch(undefined);

// the fields to spread into a schema of an entry that may carry them
export const handedReviewShape = {
	open: known,
	rounds: z.object({ used: z.number(), limit: z.number() }).optional().catch(undefined),
	feedback: z.object({ used: z.number(), limit: z.number() }).optional().catch(undefined),
	head: z.string().optional().catch(undefined),
	reviewUsd: z.number().optional().catch(undefined)
};

// A Review's issue as an Open issue: its problem, its file where it names one, and the Choices of a person's issue where the Review offered them, with where a person replies to it (`place`, from the Code host's `questions`).
export const openIssueOf = (issue: ReviewIssue, place?: ReplyPlace): OpenIssue => ({
	...(issue.axis === undefined ? {} : { axis: issue.axis }),
	text: issue.problem,
	...(issue.file === '' ? {} : { path: issue.file }),
	...(issue.line === undefined ? {} : { line: issue.line }),
	fix: issue.fix,
	...(issue.choices === undefined || issue.choices.length === 0
		? {}
		: {
				choices: issue.choices.map(({ letter, label, consequence, recommended }) => ({
					letter,
					label,
					consequence,
					recommended
				}))
			}),
	...(place?.url === undefined ? {} : { replyUrl: place.url }),
	...(place?.decision === undefined ? {} : { decision: place.decision }),
	...(place?.question === undefined ? {} : { question: place.question })
});

// Where a person replies to a person's issue: its thread, or its Decision's number and comment.
export interface ReplyPlace {
	readonly url?: string;
	readonly decision?: number;
	readonly question?: string;
}

// Each person's issue of `issues` that has Choices, matched by its problem to a question the Code host read back from the Review it posted, with where to reply to it; a question matches once.
export function replyPlaces(
	issues: readonly ReviewIssue[],
	questions: readonly {
		readonly id?: string;
		readonly problem: string;
		readonly url?: string;
		readonly decision?: number;
	}[]
): (ReplyPlace | undefined)[] {
	const left = [...questions];
	return issues.map((issue) => {
		if (issue.fix !== 'person') return undefined;
		const at = left.findIndex((q) => q.problem.trim() === issue.problem.trim());
		if (at === -1) return undefined;
		const [q] = left.splice(at, 1);
		return {
			...(q?.url === undefined ? {} : { url: q.url }),
			...(q?.decision === undefined ? {} : { decision: q.decision }),
			...(q?.id === undefined ? {} : { question: q.id })
		};
	});
}

// The Open issues a Session can fix that the last hand-back on `branch` left, as a Review's issues, for a new build's first Review round (docs/adr/0077): none once a Review read the branch after that hand-back, or a round answered them, as what stands then is not known from it. `entries` is the Feature's Logbook, oldest first.
export function issuesHandedOver(
	entries: readonly LogbookEntry[],
	branch: string
): readonly ReviewIssue[] {
	let left: readonly OpenIssue[] = [];
	let on: string | undefined;
	let from: string | undefined;
	for (const e of entries) {
		if (e.kind === 'buildStarted') on = e.branch;
		else if (e.kind === 'review' || (e.kind === 'reviewRound' && e.end === 'fixed')) left = [];
		else if (e.kind === 'handed' && e.open !== undefined) {
			left = e.open;
			from = on;
		}
	}
	if (from !== branch) return [];
	return left.flatMap((i): ReviewIssue[] =>
		i.fix === 'agent'
			? [
					{
						file: i.path ?? '',
						...(i.line === undefined ? {} : { line: i.line }),
						problem: i.text,
						fix: 'agent',
						...(i.axis === undefined ? {} : { axis: i.axis })
					}
				]
			: []
	);
}

// The fields of a record that are there, in the shape a note or event is written with: nothing for a field it lacks.
export const handedReviewOf = (record: HandedReview): HandedReview => ({
	...(record.open === undefined ? {} : { open: record.open }),
	...(record.rounds === undefined ? {} : { rounds: record.rounds }),
	...(record.feedback === undefined ? {} : { feedback: record.feedback }),
	...(record.head === undefined ? {} : { head: record.head }),
	...(record.reviewUsd === undefined ? {} : { reviewUsd: record.reviewUsd })
});

// What a hand-back with Tickets that wait on Blocking Features records of them (`HandedBlocked`, src/status-shape.ts), read the same way: absent where an older file lacks it or a hand edit spoiled it.
export const handedBlockedShape = {
	blocking: z.array(z.string()).readonly().optional().catch(undefined)
};

// The Blocking Features a record names, in the shape a note or event is written with: nothing when it names none.
export const handedBlockedOf = (record: HandedBlocked): HandedBlocked =>
	record.blocking === undefined ? {} : { blocking: record.blocking };

// One Hand-back step as a file holds it: a Cause this code does not know, as a newer Nightjar's, reads as unknown, and a field that does not read is left out, so the step still reads with its Cause.
const StepSchema = z.object({
	cause: z.enum(CAUSES).catch('unknown'),
	issues: z.array(z.number()).readonly().optional().catch(undefined),
	tripwires: z
		.array(z.object({ file: z.string(), content: z.string().nullable() }))
		.readonly()
		.optional()
		.catch(undefined),
	ticket: z.string().optional().catch(undefined),
	workflow: z.string().optional().catch(undefined),
	blocking: z.array(z.string()).readonly().optional().catch(undefined)
});

// What a hand-back records of its steps (`HandedSteps`, src/status-shape.ts), read the same way: a step that does not read is left out, and a list left with none reads as absent, so the hand-back reads as one step of its Cause (`stepsOf`, src/cause.ts).
export const handedStepsShape = {
	steps: z
		.array(z.unknown())
		.transform((items): HandBackStep[] | undefined => {
			const read = items.flatMap((value) => {
				const step = StepSchema.safeParse(value);
				return step.success ? [step.data] : [];
			});
			return read.length === 0 ? undefined : read;
		})
		.optional()
		.catch(undefined)
};

// The steps a record names, in the shape a note or event is written with: nothing when it names none.
export const handedStepsOf = (record: HandedSteps): HandedSteps =>
	record.steps === undefined ? {} : { steps: record.steps };
