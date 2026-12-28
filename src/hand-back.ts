// The Hand-back comment (docs/adr/0073, GLOSSARY.md): the parts of one, its layout, and the words of each stop that uses it. A stop gives its parts and never finished text, so every comment has one shape and the page, the terminal and the Status note say the same Next step.
import { causeArticle, type Cause } from './cause.js';
import type { Pull } from './code-host.js';
import { DOCS_SITE, footer } from './footer.js';
import type { NextStep } from './next-step.js';
import type { ReviewIssue } from './prompt.js';
import type { SignalNames } from './signals.js';
import type { Tripwire } from './tripwires.js';

// What a Hand-back comment says, in the order it says it, in Markdown.
export interface HandBackWords {
	// the headline: what the person does, never a state word
	readonly move: string;
	// one or two sentences on why Nightjar stopped
	readonly why: string;
	// 'options': the person does one of `lines`; 'steps': all of them, in order
	readonly kind: 'options' | 'steps';
	// each with what it leads to
	readonly lines: readonly string[];
	// what else the person may do, after the list
	readonly after?: string;
}

// The Next step the page, the terminal and the Status note say for the comment: its own sentences.
export const nextOf = ({ lines, after }: HandBackWords): NextStep => [
	...lines,
	...(after === undefined ? [] : [after])
];

// An option opens with its choice in bold, which is how a page tells one from a step.
const option = (choice: string, line: string) => `**${choice}:** ${line}`;
export const isOption = (line: string): boolean => /^\*\*[^*]+:\*\* /.test(line);

export function handBackCommentText(
	c: {
		// a hidden line the comment opens with, by which Nightjar finds it again
		readonly mark?: string;
		// the login the comment opens by @mentioning (docs/adr/0051)
		readonly mention?: string;
		readonly words: HandBackWords;
	},
	cause: Cause
): string {
	const { move, why, kind, lines, after } = c.words;
	const mark = c.mark === undefined ? '' : `${c.mark}\n`;
	const mention = c.mention === undefined ? '' : `@${c.mention} `;
	const list = lines.map((l, i) => `${kind === 'steps' ? `${String(i + 1)}.` : '-'} ${l}`);
	const article = causeArticle(cause);
	const parts = [
		`${mark}${mention}**${move}**`,
		why,
		list.join('\n'),
		...(after === undefined ? [] : [after]),
		`[Why Nightjar stops for this](${DOCS_SITE}/${article}/)`
	];
	return `${parts.join('\n\n')}${footer(article)}`;
}

// What every stop with a draft pull request says of the build behind it.
export interface BuiltFacts {
	readonly tickets: { readonly built: number; readonly total: number };
	// a Lone issue is its own Ticket, so its comment counts none
	readonly lone: boolean;
	readonly pull: Pull;
	readonly signals: SignalNames;
}

const code = (text: string) => `\`${text}\``;

// a link and not a bare "#7", which a Tracker of another repo or on Azure DevOps reads as something else
const pullLink = ({ id, url }: Pull) => `[#${String(id)}](${url})`;

const swap = (n: SignalNames) => `swap the label ${code(n.human)} for ${code(n.go)}`;

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const inWords = (n: number) => NUMBERS[n] ?? String(n);

// "All 4 Tickets are built", with no full stop.
function builtText({ tickets: { built, total }, lone }: BuiltFacts): string {
	if (lone) return built === 0 ? 'The issue is not built yet' : 'The issue is built';
	if (built < total) return `${String(built)} of ${String(total)} Tickets are built`;
	if (total === 1) return 'The Ticket is built';
	return total === 2 ? 'Both Tickets are built' : `All ${String(total)} Tickets are built`;
}

// The most guarded files a headline names; more are counted.
const MOST_FILES = 2;

// A Feature that a change to a guarded file holds (docs/adr/0050). `redOnBase`: the check passed but for tests that fail on that branch too.
export function tripwireWords(
	facts: BuiltFacts,
	found: readonly Tripwire[],
	redOnBase: string | null
): HandBackWords {
	const files = [...new Set(found.map((t) => t.file))];
	const one = files.length === 1;
	const named =
		files.length <= MOST_FILES ? files.map(code).join(' and ') : plural(files.length, 'file');
	// a line that skips a test or quiets a check, in a file that is not guarded itself
	const lines = found.every((t) => t.kind === 'pattern');
	const check =
		redOnBase === null
			? 'and the check passes'
			: `and the check fails only where ${code(redOnBase)} fails too`;
	const asked = `Nightjar stopped because ${facts.lone ? 'the issue did not ask' : 'no Ticket asked'} for ${one ? 'this change' : 'these changes'}`;
	const risk = lines
		? `${one ? 'which skips' : 'which skip'} a test or ${one ? 'quiets' : 'quiet'} a check`
		: `and a change to ${one ? 'this file' : 'these files'} can weaken the checks`;
	const undo = lines
		? `take the added lines out${one ? ' of the file' : ''} on the branch`
		: `revert ${one ? 'the file' : 'its file'} on the branch`;
	return {
		move: `Decide: keep or undo the ${one ? 'change' : 'changes'} to ${named}`,
		why: `${builtText(facts)} ${check}. ${asked}, ${risk}.`,
		kind: 'options',
		lines: [
			option(
				one ? 'Keep it' : 'Keep them',
				`review and merge ${pullLink(facts.pull)}. Nothing else is needed.`
			),
			option(
				one ? 'Undo it' : 'Undo any of them',
				`${undo}, then ${swap(facts.signals)}. Nightjar then continues from there.`
			)
		]
	};
}

// What the build's last Review left: its issues, and what Nightjar did about them. 'person': no round was to run, as each is a person's to settle; 'exhausted': `rounds` rounds ran; 'failed': the last round was thrown away.
export interface ReviewFacts {
	readonly issues: readonly Pick<ReviewIssue, 'fix' | 'choices'>[];
	readonly end:
		| { readonly kind: 'person' }
		| { readonly kind: 'failed' }
		| { readonly kind: 'exhausted'; readonly rounds: number };
	// a pick starts no round by itself any more: the pull request had as many as it may have
	readonly atLimit: boolean;
}

const isQuestion = (i: ReviewFacts['issues'][number]) =>
	i.fix === 'person' && (i.choices?.length ?? 0) > 0;

// A Feature whose Review has questions, or still asks for changes.
export function reviewWords(facts: BuiltFacts, review: ReviewFacts): HandBackWords {
	return review.end.kind === 'person'
		? answerWords(facts, review)
		: settleWords(facts, review, review.end);
}

// Every issue is the person's: the answers are what Nightjar goes on with. One with no answers to pick from takes a reply in words, which only the label has Nightjar read.
function answerWords(facts: BuiltFacts, { issues, atLimit }: ReviewFacts): HandBackWords {
	const n = issues.length;
	const one = n === 1;
	const picks = issues.every(isQuestion);
	const pull = pullLink(facts.pull);
	const swapped = `${swap(facts.signals).replace('swap', 'Swap')}. Nightjar then makes the changes you ${picks ? 'picked' : 'asked for'}.`;
	return {
		move: picks
			? `Answer ${plural(n, 'question')} from the Review`
			: `Settle ${plural(n, 'issue')} the Review found`,
		why: `${builtText(facts)}. The Review found ${inWords(n)} ${picks ? 'choice' : 'issue'}${one ? '' : 's'} that only you can ${picks ? 'make' : 'settle'}.`,
		kind: 'steps',
		lines: [
			picks
				? `Read the ${one ? 'question' : 'questions'} in ${pull} and reply${one ? '' : ' to each'} with its number and your pick, such as ${code('1 A')}.`
				: `Read ${one ? 'it' : 'them'} in ${pull} and reply${one ? '' : ' to each'} with what you want.`,
			picks && !atLimit
				? 'Nightjar then makes the changes you picked, the next time it runs.'
				: swapped
		],
		after: 'Happy with the code as it is? Merge the pull request instead.'
	};
}

// Nightjar could not answer the Review itself, so the person says who is right.
function settleWords(
	facts: BuiltFacts,
	{ issues }: ReviewFacts,
	end: Exclude<ReviewFacts['end'], { kind: 'person' }>
): HandBackWords {
	const one = issues.length === 1;
	const them = one ? 'it' : 'them';
	const pull = pullLink(facts.pull);
	const left = one ? 'this issue is left' : 'these issues are left';
	const tried =
		end.kind === 'failed'
			? 'Nightjar tried to fix what the Review found, but the fix did not work and was thrown away.'
			: end.rounds === 0
				? `The Review found problems, and ${left}.`
				: `Nightjar tried ${end.rounds === 1 ? 'once' : plural(end.rounds, 'time')} to fix what the Review found, and ${left}.`;
	return {
		move: `Settle ${plural(issues.length, 'issue')} the Review found`,
		why: `${builtText(facts)}. ${tried} The Review can be wrong.`,
		kind: 'options',
		lines: [
			option(`You disagree with ${them}`, `merge ${pull}. Nothing else is needed.`),
			option(
				'You agree',
				`fix ${them} on the branch and merge, or ${swap(facts.signals)} to let Nightjar try again.`
			),
			...(issues.some(isQuestion)
				? [
						option(
							'If one is a question',
							`first reply in ${pull} with your pick, such as ${code('1 A')}.`
						)
					]
				: [])
		]
	};
}

// A Feature that asked for findings and not code: the report is in its pull request, for a person to read.
export function noteWords({ lone, pull }: Pick<BuiltFacts, 'lone' | 'pull'>): HandBackWords {
	const asked = lone ? 'issue' : 'Feature';
	return {
		move: `Read the report in ${pullLink(pull)}`,
		why: `This ${asked} asked for findings, not code, and they are ready.`,
		kind: 'options',
		lines: [
			option('Keep the report', 'merge the pull request.'),
			option("Don't keep it", `close the pull request and this ${asked}.`)
		],
		after: 'If the report calls for work, write a new Feature for it.'
	};
}
