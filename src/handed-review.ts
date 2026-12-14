// What a build records when it hands a Feature back for its Review (`HandedReview`, src/status-shape.ts), or with Tickets that wait on Blocking Features (`HandedBlocked`), as the schema the `needs-info` event in status.json and the Logbook's `handed` note both read it with. Each field reads as absent where an older file lacks it or a hand edit made it something else, so a bad value costs only itself.
import { z } from 'zod';
import type { ReviewIssue } from './prompt.js';
import type { HandedBlocked, HandedReview, OpenIssue } from './status-shape.js';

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
		.catch(undefined)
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
	head: z.string().optional().catch(undefined),
	reviewUsd: z.number().optional().catch(undefined)
};

// A Review's issue as an Open issue: its problem, its file where it names one, and the Choices of a person's issue where the Review offered them.
export const openIssueOf = (issue: ReviewIssue): OpenIssue => ({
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
			})
});

// The fields of a record that are there, in the shape a note or event is written with: nothing for a field it lacks.
export const handedReviewOf = (record: HandedReview): HandedReview => ({
	...(record.open === undefined ? {} : { open: record.open }),
	...(record.rounds === undefined ? {} : { rounds: record.rounds }),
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
