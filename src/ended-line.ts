// The line a draft pull request body opens with (docs/adr/0049): why Nightjar's work on it ended, in the past tense and at the commit it ended on, so the line stays true once a person moves the branch or merges the pull request. The Feature's state is its Status note's to say, never the body's.
import { isHeadline, shortCommit } from './status-note.js';

const LINE = /^Nightjar's build ended at `[^`]+`: /;

// "Nightjar's build ended at `abc1234`: <clause>", the clause in the past tense, saying why.
export const endedLine = (commit: string, clause: string): string =>
	`Nightjar's build ended at \`${shortCommit(commit)}\`: ${clause}`;

// What the build's last Review came to, as the line of a green build says it: null for one that did not finish.
export function cameTo(review: { readonly verdict: 'approve' | 'changes' } | null): string {
	if (review === null) return 'the Review did not finish';
	return review.verdict === 'approve' ? 'the Review approved it' : 'the Review asked for changes';
}

// A sentence whose subject is Nightjar as the line's clause: after "Nightjar's build ended", "Nightjar could not…" reads "it could not…".
export const asClause = (sentence: string): string => sentence.replace(/^Nightjar /, 'it ');

// The body with `line` as its first line: the ended line it opens with, or the state-word headline a body opened with before, is replaced; a body that opens with neither gets the line ahead of what it said. The rest of the body is as it was.
export function withEndedLine(body: string, line: string): string {
	const [first = '', ...rest] = body.split('\n');
	const cr = first.endsWith('\r') ? '\r' : '';
	const bare = first.slice(0, first.length - cr.length);
	if (LINE.test(bare) || isHeadline(bare)) return [`${line}${cr}`, ...rest].join('\n');
	return `${line}\n\n${body}`;
}
