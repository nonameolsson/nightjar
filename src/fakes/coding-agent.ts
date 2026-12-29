// A Coding agent whose every Session ends at once and as asked: it builds each Ticket by writing a file of its own, both axes of the Review approve unless `issue` is set, and every other Session ends done. For the build loop's specs over the in-memory worktree.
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
import type { ReviewAxis, ReviewIssue } from '../prompt.js';
import { DiePoint } from './die.js';

// What a Review round writes, as the change that answers the Review's issue.
const REVIEW_FILE = 'review-fix.txt';

// What a Session that fixes the Pull checks writes.
const PULL_FIX_FILE = 'pull-fix.txt';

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

export class FakeCodingAgent implements Omit<
	CodingAgent,
	'retro' | 'survey' | 'shortlist' | 'explore'
> {
	// the Session a run dies in, after it wrote what it writes, as one killed mid-Session leaves its files
	readonly dies = new DiePoint<SessionName>();
	// every Session started, by name, in order
	readonly started: SessionName[] = [];

	// an issue the Spec axis of the Review raises until a Review round has answered it; none by default, so every Review approves
	issue: ReviewIssue | null = null;

	constructor(
		// writes a file in the worktree at `folder`, as a Session does
		private readonly write: (folder: string, file: string) => void,
		// whether the worktree at `folder` holds the file, committed or not
		private readonly holds: (folder: string, file: string) => boolean = () => false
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

	// A fix of the Pull checks changes a file, as one that fixes something does; the check's own fix rounds change none.
	fix = (req: FixRequest): Promise<FixOutcome> => {
		if (req.of.kind === 'pullChecks') this.write(req.at.folder, PULL_FIX_FILE);
		return this.end('fix', {
			kind: 'fixed',
			summary: 'Fixed it.',
			sessionId: req.resume,
			costUsd: 1
		});
	};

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

	// The Spec axis raises `issue`, when there is one, while the branch holds no Review round's file; the Standards axis always approves. A Review reads the branch, so a run that dies in a Review round, or after it, finds the same.
	review = (req: ReviewRequest): Promise<ReviewOutcome> => {
		const { issue } = this;
		const raised = req.axis === 'spec' && issue !== null && !this.holds(req.at.folder, REVIEW_FILE);
		const issues = raised ? [issue] : [];
		return this.end(`review ${req.axis}`, {
			kind: 'reviewed',
			review: {
				verdict: issues.length === 0 ? 'approve' : 'changes',
				summary: issues.length === 0 ? 'Reads well.' : 'Asks for a change.',
				issues
			},
			sessionId: req.sessionId,
			costUsd: 0.5
		});
	};

	reviewRound = (req: ReviewRoundRequest): Promise<ReviewRoundOutcome> => {
		this.write(req.at.folder, REVIEW_FILE);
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
