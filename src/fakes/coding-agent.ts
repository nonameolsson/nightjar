// A Coding agent whose every Session ends at once and as asked: it builds each Ticket by writing a file of its own, both axes of the Review approve, and every other Session ends done. For the build loop's specs over the in-memory worktree.
import type {
	BuildOutcome,
	BuildRequest,
	CodingAgent,
	ConflictsOutcome,
	ConflictsRequest,
	FeedbackOutcome,
	FeedbackRequest,
	FixOutcome,
	FixRequest,
	JudgeOutcome,
	JudgeRequest,
	PreflightOutcome,
	PreflightRequest,
	ReviewOutcome,
	ReviewRequest,
	ReviewRoundOutcome,
	ReviewRoundRequest,
	StepOutcome,
	StepRequest,
	VerifierOutcome,
	VerifierRequest
} from '../coding-agent.js';
import type { ReviewAxis } from '../prompt.js';
import { DiePoint } from './die.js';

// Each Session by what it works on: a Ticket's build by its Ticket, the Review by its axis, any other by its kind.
export type SessionName =
	| `build #${string}`
	| `review ${ReviewAxis}`
	| 'fix'
	| 'step'
	| 'feedback'
	| 'conflicts'
	| 'reviewRound'
	| 'judge'
	| 'preflight'
	| 'verify';

export class FakeCodingAgent implements Omit<CodingAgent, 'retro' | 'survey' | 'explore'> {
	// the Session a run dies in, after it wrote what it writes, as one killed mid-Session leaves its files
	readonly dies = new DiePoint<SessionName>();
	// every Session started, by name, in order
	readonly started: SessionName[] = [];

	constructor(
		// writes a file in the worktree at `folder`, as a Session does
		private readonly write: (folder: string, file: string) => void
	) {}

	// the Session `name`'s answer, unless the run dies in it
	private end<T>(name: SessionName, answer: T): Promise<T> {
		this.started.push(name);
		return this.dies.reached(name) ?? Promise.resolve(answer);
	}

	build = (req: BuildRequest): Promise<BuildOutcome> => {
		const n = req.ticket.id;
		this.write(req.at.folder, `ticket-${n}.txt`);
		const { sessionId } = req;
		return this.end(`build #${n}`, {
			kind: 'built',
			summary: `Built #${n}`,
			sessionId,
			costUsd: 3
		});
	};

	fix = (req: FixRequest): Promise<FixOutcome> =>
		this.end('fix', { kind: 'fixed', summary: 'Fixed it.', sessionId: req.resume, costUsd: 1 });

	step = (req: StepRequest): Promise<StepOutcome> =>
		this.end('step', {
			kind: 'done',
			summary: 'Did it.',
			left: [],
			untilHolds: true,
			sessionId: req.sessionId,
			costUsd: 1
		});

	feedback = (req: FeedbackRequest): Promise<FeedbackOutcome> => {
		this.write(req.at.folder, `feedback-${req.sessionId}.txt`);
		return this.end('feedback', {
			kind: 'answered',
			summary: 'Answered the feedback.',
			items: req.feedback.map((f) => ({
				id: f.id,
				answered: true,
				note: `Changed it for ${f.id}.`
			})),
			sessionId: req.sessionId,
			costUsd: 2
		});
	};

	// the Session writes each conflicting file, as one that resolves it does
	conflicts = (req: ConflictsRequest): Promise<ConflictsOutcome> => {
		for (const file of req.files) this.write(req.at.folder, file);
		return this.end('conflicts', {
			kind: 'resolved',
			summary: 'Kept both sides.',
			files: req.files,
			sessionId: req.sessionId,
			costUsd: 2
		});
	};

	review = (req: ReviewRequest): Promise<ReviewOutcome> =>
		this.end(`review ${req.axis}`, {
			kind: 'reviewed',
			review: { verdict: 'approve', summary: 'Reads well.', issues: [] },
			sessionId: req.sessionId,
			costUsd: 0.5
		});

	reviewRound = (req: ReviewRoundRequest): Promise<ReviewRoundOutcome> => {
		this.write(req.at.folder, `review-${req.sessionId}.txt`);
		return this.end('reviewRound', {
			kind: 'fixed',
			summary: 'Fixed what the Review found.',
			declined: [],
			sessionId: req.sessionId,
			costUsd: 2
		});
	};

	// picks the last green Take
	judge = (req: JudgeRequest): Promise<JudgeOutcome> =>
		this.end('judge', {
			kind: 'picked',
			winner: req.takes.at(-1)?.k ?? 0,
			reason: 'It does all the Ticket asks.',
			sessionId: req.sessionId,
			costUsd: 0.5
		});

	preflight = (req: PreflightRequest): Promise<PreflightOutcome> =>
		this.end('preflight', {
			kind: 'answered',
			answer: { answer: 'buildable' },
			sessionId: req.sessionId,
			costUsd: 0.4
		});

	verify = (req: VerifierRequest): Promise<VerifierOutcome> =>
		this.end('verify', {
			kind: 'answered',
			answer: { specs: [], skipped: [] },
			sessionId: req.sessionId,
			costUsd: 0.3
		});
}
