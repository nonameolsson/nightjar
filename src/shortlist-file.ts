// A Shortlist's file, `.factory/plans/shortlist-<date>.json`: what the Shortlist said, and how each issue stood then, so the Shortlist tab of `nightjar ui` can tell which rows have changed since. Its shape, how it is written and how the newest is read.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { planFile, plansPath, readNewestPlan, type NewestPlan } from './plan-file.js';
import { SHORTLIST_CLOSE_KINDS } from './prompt.js';

// Nightjar's own count, as `Evidence` in src/shortlist-gather.ts
const EvidenceSchema = z.object({
	handedBack: z.number(),
	failed: z.number(),
	costUsd: z.number(),
	since: z.string(),
	until: z.string()
});

// How an issue stood when the Shortlist read it; any part that differs now is a change since
const StateSchema = z.object({
	// when the Tracker last changed it, as the Tracker gives it
	updatedAt: z.string(),
	labels: z.array(z.string()).readonly(),
	signals: z.array(z.string()).readonly(),
	milestone: z.string().nullable(),
	// its open Tickets, whose changes do not show in the issue's own updatedAt
	tickets: z.array(z.object({ id: z.string(), updatedAt: z.string() })).readonly()
});

const RowSchema = z.object({
	issue: z.string(),
	title: z.string(),
	author: z.string(),
	// false: the title is the text of someone who is not trusted, so data
	trusted: z.boolean(),
	state: StateSchema,
	// null when this machine recorded nothing
	evidence: EvidenceSchema.nullable()
});

const StandingSchema = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('ready') }),
	z.object({ kind: z.literal('waiting'), for: z.array(z.string()).readonly() }),
	z.object({ kind: z.literal('building'), why: z.string() })
]);

// What the Code host showed of a pull request then, as `PullShowed` in src/shortlist-gather.ts
const ShowedSchema = z.object({
	pullChecks: z.boolean().optional(),
	conflict: z.boolean().optional(),
	changes: z.boolean().optional()
});

export const ShortlistFileSchema = z.object({
	// when the issues were read, as an ISO time: what `state` holds is as of then
	at: z.string(),
	// the Session that ranked them, or null when there was no open issue to rank and none ran
	session: z.string().nullable(),
	costUsd: z.number(),
	// the Session's summary, or empty when none ran
	summary: z.string(),
	// Nightjar's open pull requests, the finished ones and those still being built
	pulls: z
		.array(
			z.object({
				repo: z.string(),
				number: z.number(),
				url: z.string(),
				title: z.string().nullable(),
				feature: z.string().nullable(),
				// the Signals its Feature carried
				signals: z.array(z.string()).readonly(),
				standing: StandingSchema,
				showed: ShowedSchema
			})
		)
		.readonly(),
	// the repos whose Code host cannot list its open pull requests
	pullsUnread: z.array(z.string()).readonly(),
	// the issues to build next, the first one first; `reason` is in the Session's words
	next: z.array(RowSchema.extend({ reason: z.string() })).readonly(),
	// the issues that look done, replaced or doubled, each one whose whole file the Session read
	close: z
		.array(RowSchema.extend({ as: z.enum(SHORTLIST_CLOSE_KINDS), why: z.string() }))
		.readonly(),
	// what Nightjar dropped of the answer: the issue as the Session named it, and why
	dropped: z.array(z.object({ issue: z.string(), why: z.string() })).readonly()
});

export type ShortlistFile = z.infer<typeof ShortlistFileSchema>;
export type ShortlistRow = z.infer<typeof RowSchema>;

export type ShortlistRead = NewestPlan<ShortlistFile>;

// The Shortlist file of a Shortlist's name, from the repo's root.
export const shortlistFile = (name: string) => `.factory/plans/${name}.json`;

// The newest Shortlist, or that there is none, or why the newest cannot be read.
export const readNewestShortlist = (root: string): ShortlistRead =>
	readNewestPlan(root, 'shortlist', 'Shortlist', ShortlistFileSchema);

// Writes a Shortlist to a file of its own, and gives its name from the repo's root. `now` names the day.
export function writeShortlistFile(root: string, now: Date, shortlist: ShortlistFile): string {
	const file = planFile(root, 'shortlist', now);
	mkdirSync(plansPath(root), { recursive: true });
	writeFileSync(join(root, file), `${JSON.stringify(shortlist, null, '\t')}\n`);
	return file;
}
