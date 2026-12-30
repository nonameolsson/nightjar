// What a view says of one Logbook decision: one line, and what it folds beneath it. Plain text; a Signal's name and a command sit in backticks, which the page sets as code.
import { stopSentence } from './fix-stop.js';
import type { ReviewAxisRun, ReviewPass } from './logbook-reader.js';
import type { LogbookEntry, OwedWrite } from './logbook.js';
import { AXIS_NAMES, problemText, SKIPPED_TEXT, type IssueFixer } from './prompt.js';
import type { SignalNames } from './signals.js';
import { STOPPED_BY } from './standing.js';
import { moveReason } from './login-moves.js';
import { STATE_WORDS, untilText } from './status-note.js';
import { takeModelText, takeOutcomeText, takesFrom, wonText } from './takes.js';
import { GUARD_WORDS } from './tripwires.js';
import { elapsed } from './view-text.js';

export interface DecisionText {
	// what happened, in one line
	readonly line: string;
	// what the view folds beneath the line until it is opened: its label, and the text it holds
	readonly more?: { readonly label: string; readonly text: string };
}

const count = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

const NO_ANSWER = {
	setup: 'its setup failed',
	broken: 'the check could not run',
	unnamed: 'it named no failing test'
} as const;

const CHECK_RUN = {
	work: 'Check',
	afterSetup: 'Check after setup ran again',
	flakeRerun: 'Flake re-run'
} as const;

const CHECK_END = { green: 'green', red: 'red', broken: 'could not run' } as const;

// A Base run: what the base said of the Feature's failing tests, each one's verdict folded beneath.
function baseRunText(entry: Extract<LogbookEntry, { kind: 'baseRun' }>): DecisionText {
	const aside = entry.shared
		? ', shared'
		: entry.durationMs === undefined
			? ''
			: `, took ${elapsed(entry.durationMs)}`;
	const on = `Base run on ${entry.base.slice(0, 7)}${aside}`;
	if (entry.outcome === 'none') {
		return {
			line: `${on}${aside === '' ? '' : ','} gave no answer: ${NO_ANSWER[entry.reason ?? 'unnamed']}, so the fix rounds go on`
		};
	}
	const base = entry.verdicts.filter((v) => v.on === 'base').length;
	const own = entry.verdicts.length - base;
	// the Feature's own though the base fails it too, as its branch changed the test's file
	const failed = new Set(entry.tests);
	const both = (v: (typeof entry.verdicts)[number]) => v.on === 'feature' && failed.has(v.test);
	const ownRed = entry.verdicts.filter(both).length;
	const line =
		entry.outcome === 'green'
			? `${on}: green, so ${count(own, 'test')} the Feature's own`
			: `${on}: ${count(base + ownRed, 'test')} red on the base too, ${count(own, 'test')} the Feature's own${ownRed === 0 ? '' : `, ${String(ownRed)} of them both`}`;
	const text = entry.verdicts
		.map(
			(v) =>
				`${v.test}: ${
					v.on === 'base'
						? 'red on the base too'
						: both(v)
							? "the Feature's own, though red on the base too, as it is in the Feature's change"
							: "the Feature's own, as the base passes it"
				}`
		)
		.join('\n');
	return { line, ...(text === '' ? {} : { more: { label: 'Verdicts', text } }) };
}

const VERDICT = {
	done: 'done',
	unmet: 'ran every round with its condition unmet',
	undone: 'not done'
} as const;

const FEEDBACK_END = {
	answered: 'answered',
	thrownAway: 'thrown away',
	paused: 'paused',
	stopped: 'stopped'
} as const;

const REVIEW_ROUND_END = {
	fixed: 'fixed',
	thrownAway: 'thrown away',
	paused: 'paused',
	stopped: 'stopped'
} as const;

const PULL_FIX_END = {
	pushed: 'pushed a fix',
	gaveUp: 'gave up',
	paused: 'paused',
	stopped: 'stopped',
	diverged: 'set its fix aside',
	faulted: 'could not push'
} as const;

const CONFLICT_FIX_END = {
	...PULL_FIX_END,
	pushed: 'pushed its merge',
	diverged: 'set its merge aside'
} as const;

// A write the run owes, as a line says it.
const OWED_TEXT: Readonly<Record<OwedWrite, string>> = {
	note: 'Status note write',
	signal: 'Signal write',
	comment: 'comment',
	working: 'removal of the working Signal'
};

const why = (text: string | undefined) => (text === undefined || text === '' ? '' : `: ${text}`);

// A Review's issues, one to a line: where it sits, then what is wrong and who settles it.
export const issuesText = (
	issues: readonly {
		readonly file: string;
		readonly line?: number | undefined;
		readonly problem: string;
		readonly fix?: IssueFixer | undefined;
	}[]
) =>
	issues
		.map((i) => `${i.file}${i.line === undefined ? '' : `:${String(i.line)}`} ${problemText(i)}`)
		.join('\n');

// A Review's Advisory issues, one to a line, with no mark that one is a person's to settle, as nothing waits on it.
export const noticedText = (issues: Parameters<typeof issuesText>[0]) =>
	issuesText(issues.map((i) => ({ ...i, fix: undefined })));

// How one axis of a Review came out: approved, found issues, did not finish, was skipped (no Session ran), or was paused.
export type AxisOutcome = 'approved' | 'changes' | 'unfinished' | 'skipped' | 'paused';

export function axisOutcome(run: ReviewAxisRun): AxisOutcome {
	if (run.skipped) return 'skipped';
	if (run.entry !== undefined) {
		if (run.entry.verdict === null) return 'unfinished';
		return run.entry.verdict === 'approve' ? 'approved' : 'changes';
	}
	// with no verdict logged, as for a pause, the last Session's own line says
	const last = run.sessions.at(-1)?.outcome ?? '';
	if (last === 'approve') return 'approved';
	if (last === 'changes') return 'changes';
	return /^paused\b/.test(last) ? 'paused' : 'unfinished';
}

// One axis in a few words: "Standards: 2 issues", "Spec: approved", "Standards: skipped", "Spec: did not finish".
export function axisText(run: ReviewAxisRun): string {
	const name = AXIS_NAMES[run.axis];
	switch (axisOutcome(run)) {
		case 'approved':
			return `${name}: approved`;
		case 'changes':
			return run.entry === undefined
				? `${name}: asked for changes`
				: `${name}: ${count(run.entry.issues.length, 'issue')}`;
		case 'skipped':
			return `${name}: skipped`;
		case 'paused':
			return `${name}: paused`;
		case 'unfinished':
			return `${name}: did not finish`;
	}
}

// How a whole Review came out, as Nightjar decides it: approved only when every axis that ran approved, as asking for changes when one found an issue or did not finish, and did not finish when none did; a skipped axis holds nothing back.
export function reviewOutcome(pass: ReviewPass): Exclude<AxisOutcome, 'skipped'> {
	const ran = pass.axes.map(axisOutcome).filter((o) => o !== 'skipped');
	if (ran.includes('paused')) return 'paused';
	if (ran.every((o) => o === 'unfinished')) return 'unfinished';
	return ran.every((o) => o === 'approved') ? 'approved' : 'changes';
}

export const REVIEW_TEXT: Readonly<Record<Exclude<AxisOutcome, 'skipped'>, string>> = {
	approved: 'Review approved',
	changes: 'Review asked for changes',
	unfinished: 'Review did not finish',
	paused: 'Review paused'
};

export function decisionText(entry: LogbookEntry, signals: SignalNames): DecisionText {
	switch (entry.kind) {
		case 'buildStarted': {
			const by =
				entry.by === 'go'
					? 'by the Go'
					: `by a request for changes${entry.asked === undefined ? '' : ` (${entry.asked})`}`;
			const workflow = entry.workflow === null ? '' : `, Workflow ${entry.workflow}`;
			return { line: `Build started ${by} on ${entry.branch}${workflow}` };
		}
		case 'baseMerge':
			return {
				line:
					entry.end === 'merged'
						? `Base merge: took in ${entry.base}, which the branch was behind`
						: entry.handedBack === true
							? `Base merge undone: merging ${entry.base} would conflict, and the branch's merged pull request is not taken in, so the Go was handed back`
							: `Base merge undone: merging ${entry.base} would conflict, so the build went on from the branch as it stood`
			};
		case 'catchUp':
			return {
				line:
					entry.end === 'merged'
						? `Catch-up: took in ${entry.base}, which holds the branch's merged pull request`
						: entry.end === 'conflicts'
							? `Catch-up clashed: the branch's merged pull request is in ${entry.base}, and what the branch did since conflicts with it`
							: `Catch-up: nothing to take in from ${entry.base} for the branch's merged pull request`
			};
		case 'setup': {
			if (entry.again !== 'check') {
				return { line: `Setup \`${entry.command}\` ${entry.ok ? 'ran' : 'failed'}` };
			}
			const then =
				entry.checkAfter === 'green'
					? ', and the check then passed'
					: entry.checkAfter === 'red'
						? ', and the check was still red'
						: '';
			return {
				line: `Setup \`${entry.command}\` ${entry.ok ? 'ran again' : 'failed again'} because the check was red${then}`
			};
		}
		case 'ticketStarted':
			return { line: `Ticket started${why(entry.title)}` };
		case 'ticketBuilt':
			return {
				line: `Ticket built in commit ${entry.commit}${entry.alreadyDone === true ? ', already done on the branch' : ''}`
			};
		case 'take': {
			const ran =
				entry.outcome === 'notStarted'
					? ''
					: `, ${count(entry.rounds, 'fix round')}, ${count(entry.lines, 'changed line')}`;
			const kept = entry.branch === null ? '' : `, kept on ${entry.branch}`;
			return {
				line: `Take ${String(entry.take)} of ${String(entry.of)} on ${takeModelText(entry.model)}${takesFrom(entry.workflow)}: ${takeOutcomeText(entry.outcome, entry.why)}${ran}${kept}`
			};
		}
		case 'picked':
			return { line: `Take ${String(entry.take)} picked: ${wonText(entry)}` };
		case 'check': {
			if (entry.skipped !== undefined)
				return { line: `${CHECK_RUN[entry.run]}: skipped, as ${entry.skipped}` };
			const took = entry.durationMs === undefined ? '' : `, took ${elapsed(entry.durationMs)}`;
			// under a second there is no time to say, and an older entry holds none
			const ms = entry.waitedMs ?? 0;
			const waited = ms < 1000 ? '' : `, after waiting ${elapsed(ms)} for a Turn`;
			return { line: `${CHECK_RUN[entry.run]}: ${CHECK_END[entry.end]}${took}${waited}` };
		}
		case 'checkRed':
			return {
				line: `Check red, so fix round ${String(entry.round)} of ${String(entry.rounds)}`,
				more: { label: 'Gate report', text: entry.report }
			};
		case 'quickRed':
			return {
				line: `Quick check \`${entry.command}\` red, so Quick round ${String(entry.round)} of ${String(entry.rounds)}`,
				more: { label: 'Quick check output', text: entry.report }
			};
		case 'flaky':
			return {
				line: `Check red on ${count(entry.tests.length, 'test')} outside the Feature's change, green on its re-run: flaky, so no fix round`,
				more: { label: 'Flaky tests', text: entry.tests.join('\n') }
			};
		case 'baseRun':
			return baseRunText(entry);
		case 'proof': {
			const of = entry.round === undefined ? '' : ` of Review round ${String(entry.round)}`;
			const line = `Proof run${of} on ${entry.base.slice(0, 7)}: ${String(entry.proven)} proven, ${String(entry.notProven)} not proven, ${String(entry.notRun)} not run`;
			const text = entry.files
				.map((f) => `${f.file}: ${f.verdict}${f.reason === undefined ? '' : `: ${f.reason}`}`)
				.join('\n');
			return text === '' ? { line } : { line, more: { label: 'Test files', text } };
		}
		case 'fixStopped':
			return { line: stopSentence(entry).slice(0, -1) };
		case 'thrownAway':
			return {
				line: `${entry.branch === null ? 'Thrown away, leaving nothing' : `Thrown away onto ${entry.branch}`}${why(entry.why)}`
			};
		case 'stepVerdict': {
			const rounds = entry.rounds === undefined ? '' : ` after ${count(entry.rounds, 'round')}`;
			const line = `Step ${entry.step} of Workflow ${entry.workflow}: ${VERDICT[entry.verdict]}${rounds}${why(entry.why)}`;
			return entry.left.length === 0
				? { line }
				: { line, more: { label: 'Left', text: entry.left.join('\n') } };
		}
		case 'stepRound': {
			const line = `Step ${entry.step} of Workflow ${entry.workflow}: round ${String(entry.round)} of ${String(entry.rounds)}, ${entry.holds ? 'its condition holds' : `${String(entry.left.length)} left`}`;
			return entry.left.length === 0
				? { line }
				: { line, more: { label: 'Left', text: entry.left.join('\n') } };
		}
		case 'capture':
			return {
				line:
					entry.skipped === true
						? `Capture skipped${why(entry.why)}`
						: `Capture took ${count(entry.taken, 'screenshot')}, ${String(entry.notTaken)} not taken`
			};
		case 'preflight':
			return {
				line:
					entry.answer === null
						? `Preflight gave no answer${why(entry.why)}, so the build went on`
						: `Preflight answered ${entry.answer}${why(entry.why)}`
			};
		case 'review': {
			// a Review logged before the axes names none; the views read the axes' entries as one Review, so this line is the entry on its own
			const review = entry.axis === undefined ? 'Review' : `Review ${AXIS_NAMES[entry.axis]} axis`;
			const verdict =
				entry.verdict === 'approve'
					? `${review} approved`
					: entry.verdict === 'changes'
						? `${review} asked for changes`
						: `${review} did not finish`;
			const line = `${verdict}${why(entry.summary ?? undefined)}`;
			if (entry.issues.length === 0) return { line };
			return {
				line,
				more: { label: count(entry.issues.length, 'issue'), text: issuesText(entry.issues) }
			};
		}
		case 'reviewRound': {
			// a round that declined nothing says only how it ended; one that did counts them, each with its reason in the fold
			const line = `Review round ${String(entry.round)} ${REVIEW_ROUND_END[entry.end]}${why(entry.why)}`;
			if (entry.declined.length === 0) return { line };
			return {
				line: `${line}; ${count(entry.declined.length, 'issue')} declined`,
				more: {
					label: `${String(entry.declined.length)} declined`,
					text: entry.declined
						.map(
							(d) =>
								`${d.file}${d.line === undefined ? '' : `:${String(d.line)}`} ${d.problem}\n  Reason: ${d.reason}`
						)
						.join('\n')
				}
			};
		}
		case 'reviewSkipped':
			return { line: `Review ${AXIS_NAMES[entry.axis]} axis ${SKIPPED_TEXT}` };
		case 'signal':
			return {
				line: `Signal \`${signals[entry.signal]}\` ${entry.on ? 'put on' : 'taken off'}`
			};
		case 'markFailed':
			return {
				line:
					entry.on === 'pull'
						? `The Code host refused the Nightjar mark on the draft pull request${why(entry.why)}`
						: `The Tracker refused the Nightjar mark${why(entry.why)}`
			};
		case 'reviewRequestFailed':
			return {
				line: `The Code host refused to ask ${entry.reviewer} for a review when the pull request was ${entry.when}${why(entry.why)}`
			};
		case 'mirrorFailed':
			return {
				line: `The Tracker refused to write ${STATE_WORDS[entry.standing]} to its status${why(entry.why)}`
			};
		case 'pullOpened':
			return {
				line: `${entry.created ? 'Draft pull request opened' : 'Draft pull request updated'}: ${entry.url}`
			};
		case 'paused':
			return {
				line: `Paused${entry.until === undefined ? '' : ` until ${untilText(entry.until)}`}${why(entry.why)}`
			};
		case 'sessionResumed':
			return {
				line: 'Session resumed after the usage limit reset, its work as the Pause left it'
			};
		case 'loginMoved':
			return {
				line: `Moved from the login ${entry.from} to the login ${entry.to}: ${moveReason(entry, untilText)}`
			};
		case 'feedbackRound': {
			const commit = entry.commit === undefined ? '' : ` in commit ${entry.commit}`;
			const none = entry.noChange ?? [];
			const needed =
				none.length === 0
					? ''
					: none.length === entry.answered.length
						? ', no change needed'
						: `, ${String(none.length)} needing no change`;
			const line = `Feedback round ${FEEDBACK_END[entry.end]}${commit}${why(entry.why)}: ${String(entry.answered.length)} answered, ${String(entry.left.length)} left${needed}`;
			const text = [
				...entry.answered.map(
					(id) => `answered ${id}${none.includes(id) ? ', no change needed' : ''}`
				),
				...entry.left.map((l) => `left ${l.id}: ${l.why}`)
			].join('\n');
			return text === '' ? { line } : { line, more: { label: 'Feedback', text } };
		}
		case 'pullFix': {
			const line = `Pull-check fix round ${String(entry.round)} of ${String(entry.rounds)} ${PULL_FIX_END[entry.end]}${why(entry.why)}`;
			const text = entry.failing
				.map((f) => [f.check, f.job, f.step].filter((s) => s !== '').join(' / '))
				.join('\n');
			return text === ''
				? { line }
				: { line, more: { label: count(entry.failing.length, 'failing Pull check'), text } };
		}
		case 'conflictFix': {
			const line = `Conflict fix ${String(entry.round)} of ${String(entry.rounds)} ${CONFLICT_FIX_END[entry.end]}${why(entry.why)}`;
			return entry.conflicting.length === 0
				? { line }
				: {
						line,
						more: {
							label: count(entry.conflicting.length, 'conflicting file'),
							text: entry.conflicting.join('\n')
						}
					};
		}
		case 'madeBySource':
			return {
				line: `Made by the Source ${entry.source}${entry.key === undefined ? '' : ` for ${entry.key}`}`
			};
		case 'happenedAgain':
			return {
				line: `The Source ${entry.source} said it happened again (${count(entry.times, 'time')})`
			};
		case 'resolved':
			return {
				line: `The Source ${entry.source} said its alert group resolved, as a poll no longer found it firing`
			};
		case 'standingGo':
			return {
				line: `The Source ${entry.source} gave the standing Go and assigned it to ${entry.owner}`
			};
		case 'skipped':
			return { line: `Skipped${why(entry.why)}` };
		case 'goMoved':
			return {
				line:
					entry.already === true
						? `Took the Go ${entry.by} gave Ticket #${entry.from} off it: this Feature already carried the Go`
						: `Moved the Go ${entry.by} gave Ticket #${entry.from} to this Feature, which a run builds`
			};
		case 'handed': {
			const open = entry.open ?? [];
			// a hand-back recorded without Open issues keeps its one line
			const left =
				open.length === 0
					? ''
					: `. ${count(open.length, 'Open issue')}: ${open
							.map((issue) => {
								const axis = issue.axis === undefined ? '' : `${AXIS_NAMES[issue.axis]}: `;
								const at =
									issue.path === undefined
										? ''
										: ` (${issue.path}${issue.line === undefined ? '' : `:${String(issue.line)}`})`;
								return `${axis}${issue.text}${at}`;
							})
							.join('; ')}`;
			return {
				// the Open issues start a sentence of their own, so a reason that ends in a full stop gives it up
				line: `Handed back with \`${signals[entry.to]}\`${why(left === '' ? entry.why : entry.why.replace(/\.+\s*$/, ''))}${left}`
			};
		}
		case 'owed':
			return {
				line: `The Tracker refused the ${OWED_TEXT[entry.what]}, so the run owes it${why(entry.why)}`
			};
		case 'paid':
			return { line: `The run made the ${OWED_TEXT[entry.what]} it owed` };
		case 'stranded':
			return {
				line: `Stranded: the run that took this Feature at ${untilText(entry.started)} ended without an outcome${why(entry.why)}. Handed back with \`${signals.needsInfo}\`; ${entry.pushed ? 'its branch was pushed' : 'nothing was pushed'}`
			};
		case 'tripwire':
			return {
				line:
					entry.tripped === 'path'
						? `Tripwire shown: ${entry.file} changed, ${entry.guard === undefined ? 'why it is guarded was not recorded' : GUARD_WORDS[entry.guard]}`
						: `Tripwire shown: ${entry.file}${entry.line === undefined ? ' (line not recorded)' : `:${String(entry.line)}`} adds ${entry.pattern ?? 'a pattern that was not recorded'}`
			};
		case 'goRefused':
			return {
				line: `Go handed back with \`${signals.human}\`, and no build started: still open: ${entry.steps.join(', ')}`
			};
		case 'tripwireCall':
			return {
				line:
					entry.call === 'keep'
						? `${entry.by} kept the change to ${entry.file}: its Tripwire is lifted while the file stays as it is`
						: `${entry.by} asked to undo the change to ${entry.file}: the next build reverts it to its base`
			};
		case 'takenOver':
			return {
				line: `${entry.by} took it over: the Go is off, and it waits on them with \`${signals.human}\``
			};
		case 'tripwireUndone':
			return {
				line:
					entry.commit === undefined
						? `Undo of ${entry.file} asked for: it already stood as its base`
						: `Reverted ${entry.file} to its base, as asked, in ${entry.commit}`
			};
		case 'stopped':
			if (entry.by !== undefined) {
				return {
					line: `Ended with no draft opened and nothing pushed: ${STOPPED_BY[entry.by]}`
				};
			}
			return {
				line: `Stopped by a person from the Fleet: the Tickets committed before it stay on the branch, and it waits on them with \`${signals.human}\``
			};
		case 'retry':
			return {
				line: `Passing fault on try ${String(entry.attempt)} of ${String(entry.of)}: the Go is back on, and the run tries it again at ${untilText(entry.until)}${why(entry.why)}`
			};
		case 'fault': {
			const line = `Stopped on a fault ${entry.place}${why(entry.why)}${entry.passing ? ' (a passing fault)' : ''}`;
			return entry.stack === undefined
				? { line }
				: { line, more: { label: 'Stack trace', text: entry.stack } };
		}
	}
}
