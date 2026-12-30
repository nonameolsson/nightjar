// A Session Claude's usage limit cut off (docs/adr/0019): what the next build needs to resume it as the same piece of work under the same cap. The worktree keeps it beside the work the Session left, which stays as it was until then.
import { z } from 'zod';
import { ISSUE_FIXERS, REVIEW_AXES } from './prompt.js';
import type { Halt } from './workflow.js';

// a Review issue as the round was given it; a note written before issues named who fixes them holds only issues a Session fixes
const Issue = z.object({
	file: z.string(),
	line: z.number().optional(),
	problem: z.string(),
	fix: z.enum(ISSUE_FIXERS).default('agent'),
	axis: z.enum(REVIEW_AXES).optional(),
	// kept, as the Review after a resumed round carries a person's issue that is still there as it was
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
		.optional(),
	// why the Review before the round called it still there, so the resumed round is told too
	why: z.string().optional()
});

const CutSchema = z.object({
	// the piece of work whose Session it was: a Ticket's (its build, a Quick round or a fix round), a Step's, a Review round's or a Feedback round's
	work: z.enum(['ticket', 'step', 'reviewRound', 'feedback']),
	// the Ticket it was, or the one an afterEachTicket Step ran after; null for none
	ticket: z.string().nullable(),
	session: z.string(),
	// what the piece of work had spent when it was cut, the cut Session too, against its cap
	spent: z.number(),
	// the fix rounds and Quick rounds that began on it, the cut one too: the resumed Session spends none
	rounds: z.number(),
	quickRounds: z.number(),
	// the summaries of the Sessions and rounds before the cut, for its commit
	summaries: z.array(z.string()),
	// the test the Ticket's Session said shows its bug, when it said one before the cut
	test: z.string().optional(),
	// a Step's key (`stepKey`) and the round of it that was cut
	step: z.object({ key: z.string(), round: z.number() }).optional(),
	// a Review round's round of the build, the issues it was given and those declined before it
	review: z
		.object({
			round: z.number(),
			issues: z.array(Issue),
			declined: z.array(Issue.extend({ reason: z.string() })),
			// the Advisory issues noticed so far, and the axes the Review after the round reads whole; each left out when there are none
			advisory: z.array(Issue).optional(),
			whole: z.array(z.enum(REVIEW_AXES)).optional(),
			// what the last Review that said it told of the branch's change, for the draft and the Review after the round; left out when none did
			whatChanged: z.string().optional()
		})
		.optional()
});

export type Cut = z.infer<typeof CutSchema>;

// What any piece of work keeps of itself when the usage limit cuts its Session off, and starts from again when it resumes it; the rest of a Cut is the work's own.
export type CutState = Pick<Cut, 'session' | 'spent' | 'rounds' | 'quickRounds' | 'summaries'>;

export const cutState = (cut: Cut): CutState => ({
	session: cut.session,
	spent: cut.spent,
	rounds: cut.rounds,
	quickRounds: cut.quickRounds,
	summaries: cut.summaries
});

// Whether a halt is Claude's usage limit, or its paid overage, cutting a running Session off: its work is kept for the Session to go on after the reset. A Pause on the daily limit comes before a Session starts, and one on an API key is no limit's, so their work goes as before; so does one where every login of the Login pool was paused before the Session (`refused`), whichever limit it names. One whose login signed out while the pool's others were all paused is cut off as by a limit (`cutOff`), whichever limit those are on.
export const cutsSession = (halt: Halt): boolean =>
	halt.kind === 'paused' &&
	halt.limit?.refused !== true &&
	(halt.limit?.cutOff === true || halt.limit?.limit === 'usage' || halt.limit?.limit === 'overage');

// Whether a halt is a Claude login's limit refusing to start a Session, the Usage reserve's or a whole Login pool's: it comes before the Session, as the daily limit's does, but it is no limit of the repo's, so work whose own Session already ran is kept for it to go on after the reset.
const loginRefuses = (halt: Halt): boolean =>
	halt.kind === 'paused' && (halt.limit?.limit === 'reserve' || halt.limit?.refused === true);

// Whether a piece of work keeps its Session and the work it left through a halt: the usage limit cut its Session off, or it was `resumed` from a cut and any Pause came, the daily limit's before the Session started too, or the login's limit refused a later Session (a Quick round, a fix round) of work whose own Session `ran` and left work. A person's stop never keeps it.
export const keepsWork = (halt: Halt, resumed: boolean, ran = false): boolean =>
	halt.kind === 'paused' && (resumed || cutsSession(halt) || (ran && loginRefuses(halt)));

// The cut as the worktree keeps it.
export const cutText = (cut: Cut): string => `${JSON.stringify(cut)}\n`;

// A cut the worktree kept, or null for none, or one that does not read as a cut (a file a later version wrote, or a broken one).
export function readCut(text: string | null): Cut | null {
	if (text === null) return null;
	try {
		const parsed = CutSchema.safeParse(JSON.parse(text));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}
