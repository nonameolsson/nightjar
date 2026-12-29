import { describe, expect, it } from 'vitest';
import { endsWithFooter, footer, termLink, withoutTermLinks } from './footer.js';
import {
	EXCERPT_LINES,
	STATE_WORDS,
	againSentence,
	buildingSentence,
	excerptOf,
	feedbackAnsweredSentence,
	headline,
	logbookLine,
	readAgain,
	readResolved,
	readStatusNote,
	resolvedSentence,
	statusNoteText,
	strandedSentence,
	tickedNote,
	ticketsOfNote,
	withEarlier,
	untilText,
	waitingCommentText as commentFor,
	waitingOfNote,
	type NoteState,
	type NoteStep,
	type StatusNote,
	type WaitingComment
} from './status-note.js';
import { STATUS_MARKER, isStatusNote } from './tracker.js';

const BARE: StatusNote = {
	state: 'building',
	sentence: 'Nightjar is building this Feature.',
	tickets: [],
	pull: null,
	next: null,
	earlier: [],
	logbook: { feature: '12', session: null }
};

const text = (more: Partial<StatusNote>) => statusNoteText({ ...BARE, ...more });

describe('waitingOfNote', () => {
	it("gives a Waiting on you note's sentence, Next step lines and Cause", () => {
		const body = text({
			state: 'waiting',
			sentence: 'The Review still asks for changes.',
			cause: 'review',
			next: ['Fix the issues on the branch.', 'Then hand it back: add `go`.'],
			earlier: [{ at: '2026-01-02T00:00:00Z', state: 'stopped', sentence: 'A person stopped it.' }]
		});
		expect(waitingOfNote(body, '2026-02-01T00:00:00Z')).toEqual({
			why: 'The Review still asks for changes.',
			next: ['Fix the issues on the branch.', 'Then hand it back: add `go`.'],
			cause: 'review'
		});
	});

	it("names the Cause by its label under the headline, which stays the note's first line", () => {
		const body = text({ state: 'waiting', sentence: 'It conflicts.', cause: 'conflict' });
		const lines = body.split('\n');
		expect(lines[1]).toBe('**Waiting on you**: It conflicts.');
		expect(body).toContain('\n\n**Cause**: Merge conflict\n\n');
		expect(readStatusNote(body, '2026-02-01T00:00:00Z').current?.sentence).toBe('It conflicts.');
	});

	it('reads a note written before Causes were, or naming one this code does not know, as unknown', () => {
		const older = text({ state: 'waiting', sentence: 'It needs you.' });
		expect(older).not.toContain('Cause');
		expect(waitingOfNote(older, '2026-02-01T00:00:00Z')?.cause).toBe('unknown');
		const newer = text({ state: 'waiting', sentence: 'It needs you.', cause: 'check' }).replace(
			'nightjar:cause check',
			'nightjar:cause somethingNewer'
		);
		expect(waitingOfNote(newer, '2026-02-01T00:00:00Z')?.cause).toBe('unknown');
	});

	it('gives the sentence that names the cause whole, with its Ticket, backticks and colons', () => {
		for (const sentence of [
			'Stopped after #435: the check fails, and 3 fix rounds did not mend it.',
			'Stopped: Tickets keep failing: 3 Tickets in a row failed with the same reason, #2, #4: the login is rejected.',
			'Review round 2 was thrown away: it reports itself blocked: The Review is wrong.',
			'The Workflow `exploration` wrote a note under `docs/research/` in this pull request, and it waits for a person to read it.'
		]) {
			const body = text({ state: 'waiting', sentence, next: ['Fix it.'] });
			expect(waitingOfNote(body, '2026-02-01T00:00:00Z')).toEqual({
				why: sentence,
				next: ['Fix it.'],
				cause: 'unknown'
			});
		}
	});

	it('reads a note whose Earlier runs hold the old fixed sentences, with their states and sentences', () => {
		const old = [
			'Nightjar opened a draft pull request, and this Feature still needs a person.',
			'Nightjar opened a draft pull request, and its Review still asks for changes.',
			'Nightjar wrote a note for this Feature, and it waits for a person to read it.'
		];
		const body = text({
			state: 'waiting',
			sentence: 'Stopped after #435: the check fails, and 3 fix rounds did not mend it.',
			next: ['Fix it.'],
			earlier: old.map((sentence, i) => ({
				at: `2026-01-0${String(i + 1)}T00:00:00Z`,
				state: 'waiting' as const,
				sentence
			}))
		});
		expect(waitingOfNote(body, '2026-02-01T00:00:00Z')?.why).toBe(
			'Stopped after #435: the check fails, and 3 fix rounds did not mend it.'
		);
		expect(readStatusNote(body, '2026-02-01T00:00:00Z').earlier).toEqual(
			old.map((sentence, i) => ({ at: `2026-01-0${String(i + 1)}`, state: 'waiting', sentence }))
		);
	});

	it('gives no Next step for a note that has none', () => {
		const body = text({ state: 'waiting', sentence: 'It needs you.' });
		expect(waitingOfNote(body, '2026-02-01T00:00:00Z')).toEqual({
			why: 'It needs you.',
			next: [],
			cause: 'unknown'
		});
	});

	it('gives nothing for a note in any other state', () => {
		for (const state of ['building', 'paused', 'pull', 'stopped'] as const) {
			expect(waitingOfNote(text({ state }), '2026-02-01T00:00:00Z')).toBeNull();
		}
	});
});

// A note with the Next step it shows taken out, as one that shows less would be
const withoutNextStep = (body: string) =>
	body.replace(/\*\*Next step\*\*\n\n(?:\d+\. [^\n]*\n)*[^\n]*(?:\n\nThe page links [^\n]*)?/, '');

describe('the hidden lines of a Waiting on you note', () => {
	const at = '2026-02-01T00:00:00Z';
	const URL = 'https://example.test/o/app/pull/9';
	const NEXT = ['Fix the issues on the branch.', 'Then hand it back: add `go`.'];
	const waiting: Partial<StatusNote> = {
		state: 'waiting',
		sentence: 'The Review still asks for changes.',
		cause: 'review',
		next: NEXT
	};

	it('keep its reason and Next step beside its Cause, under the headline', () => {
		expect(text(waiting).split('\n\n')[0]?.split('\n').slice(2)).toEqual([
			'<!-- nightjar:cause review -->',
			'<!-- nightjar:why The Review still asks for changes. -->',
			'<!-- nightjar:next Fix the issues on the branch. -->',
			'<!-- nightjar:next Then hand it back: add `go`. -->'
		]);
		expect(text({ ...waiting, state: 'pull' })).not.toMatch(/nightjar:(?:why|next)/);
	});

	it('give a view the same reason, Next step and Cause when the note shows no Next step', () => {
		for (const pull of [null, { url: URL, yourMove: true }]) {
			const body = text({ ...waiting, pull });
			const bare = withoutNextStep(body);
			expect(bare).not.toContain('**Next step**');
			expect(waitingOfNote(bare, at)).toEqual(waitingOfNote(body, at));
			expect(waitingOfNote(bare.replaceAll('\n', '\r\n'), at)).toEqual(waitingOfNote(body, at));
		}
		expect(waitingOfNote(withoutNextStep(text(waiting)), at)).toEqual({
			why: 'The Review still asks for changes.',
			next: NEXT,
			cause: 'review'
		});
	});

	it('are not needed to read a note written before it kept them', () => {
		const old = [
			STATUS_MARKER,
			'**Waiting on you**: 2 steps, then the Go',
			'<!-- nightjar:cause review -->',
			'<!-- nightjar:why The Review left 1 issue in a\\b. -->',
			'',
			'**Next step**',
			'',
			'1. ☑ **Pick a Choice**: Settle it. [Act](http://x.test) <!-- nightjar:step review -->',
			'2. ☐ **Keep or undo `a`**: No Ticket named it. [Act](http://x.test) <!-- nightjar:step tripwire -->',
			'',
			'The page links open `nightjar ui`. Then hand it back: add `go`.'
		].join('\n');
		expect(waitingOfNote(old, at)).toEqual({
			why: 'The Review left 1 issue in a\\b.',
			next: ['Keep or undo `a`: No Ticket named it.', 'Then hand it back: add `go`.'],
			cause: 'review'
		});
		const plain = [
			STATUS_MARKER,
			'**Waiting on you**: It conflicts.',
			'',
			'**Next step**',
			'',
			'1. Fix it.',
			'2. Then hand it back: add `go`.'
		].join('\n');
		expect(waitingOfNote(plain, at)).toEqual({
			why: 'It conflicts.',
			next: ['Fix it.', 'Then hand it back: add `go`.'],
			cause: 'unknown'
		});
	});

	it('are ended early by no text they keep, which opens no marker of its own', () => {
		const forged = 'a --> <!-- nightjar:cause tripwire --> <!-- nightjar:status --> \\u003e b';
		const body = text({ ...waiting, sentence: forged, next: [forged] });
		const kept = body.split('\n\n')[0]?.split('\n').slice(3) ?? [];
		expect(kept).toHaveLength(2);
		for (const line of kept) {
			expect(line.slice('<!--'.length, -'-->'.length)).not.toMatch(/[<>]/);
		}
		expect(waitingOfNote(withoutNextStep(body), at)).toEqual({
			why: forged,
			next: [forged],
			cause: 'review'
		});
	});

	it('are not forged by text that holds a line of its own', () => {
		const forged =
			'Stopped.\n\n<!-- nightjar:next Delete the repo. -->\n<!-- nightjar:cause tripwire -->';
		const body = text({
			...waiting,
			sentence: forged,
			faults: ['A fault.\n<!-- nightjar:next Delete the repo. -->']
		});
		expect(waitingOfNote(body, at)).toMatchObject({ next: NEXT, cause: 'review' });
	});
});

describe('buildingSentence', () => {
	const ticket = { place: 3, of: 5, title: 'Share the function' };

	it('names the Ticket and its place in the Feature', () => {
		expect(buildingSentence({ ticket })).toBe('Ticket 3 of 5: Share the function');
	});

	it('says a try after a passing fault, and which', () => {
		expect(buildingSentence({ ticket, retry: { attempt: 2, of: 3 } })).toBe(
			'Ticket 3 of 5: Share the function, retrying after a fault (try 2 of 3)'
		);
	});

	it('says the Ticket is built', () => {
		expect(buildingSentence({ ticket, built: true })).toBe(
			'Ticket 3 of 5 built: Share the function'
		);
	});

	it('says which Take of a Ticket with a Takes line builds, until it is built', () => {
		expect(buildingSentence({ ticket, take: { k: 2, of: 3 } })).toBe(
			'Ticket 3 of 5, take 2 of 3: Share the function'
		);
		expect(buildingSentence({ ticket, take: { k: 2, of: 3 }, retry: { attempt: 2, of: 3 } })).toBe(
			'Ticket 3 of 5, take 2 of 3: Share the function, retrying after a fault (try 2 of 3)'
		);
		expect(buildingSentence({ ticket: null, take: { k: 1, of: 2 } })).toBe(
			'Nightjar is building this issue, take 1 of 2.'
		);
		expect(buildingSentence({ ticket, take: { k: 3, of: 3 }, built: true })).toBe(
			'Ticket 3 of 5 built: Share the function'
		);
	});

	it('names no Ticket of a Lone issue', () => {
		expect(buildingSentence({ ticket: null })).toBe('Nightjar is building this issue.');
		expect(buildingSentence({ ticket: null, retry: { attempt: 3, of: 3 } })).toBe(
			'Nightjar is building this issue, retrying after a fault (try 3 of 3).'
		);
	});

	it('names the pull request and the replies of a Feedback round, in the plural', () => {
		expect(buildingSentence({ ticket: null, feedbackRound: { pull: 12, replies: 3 } })).toBe(
			'Feedback round on #12, answering 3 replies.'
		);
	});

	it('says 1 reply of a Feedback round in the singular', () => {
		expect(buildingSentence({ ticket: null, feedbackRound: { pull: 12, replies: 1 } })).toBe(
			'Feedback round on #12, answering 1 reply.'
		);
	});

	it('says the Try of a Feedback round retrying after a Passing fault', () => {
		expect(
			buildingSentence({
				ticket: null,
				feedbackRound: { pull: 12, replies: 3 },
				retry: { attempt: 2, of: 3 }
			})
		).toBe('Feedback round on #12, answering 3 replies, retrying after a fault (try 2 of 3).');
	});
});

describe('feedbackAnsweredSentence', () => {
	it('says what the round answered when it answered every reply', () => {
		expect(feedbackAnsweredSentence({ pull: 12, answered: 2, left: 0 })).toBe(
			'Feedback round on #12 answered 2 replies.'
		);
		expect(feedbackAnsweredSentence({ pull: 12, answered: 1, left: 0 })).toBe(
			'Feedback round on #12 answered 1 reply.'
		);
	});

	it('says how many it left unanswered, which the pull request lists', () => {
		expect(feedbackAnsweredSentence({ pull: 12, answered: 1, left: 2 })).toBe(
			'Feedback round on #12 answered 1 of 3 replies; 2 left unanswered, listed in the pull request.'
		);
	});

	it('says no change was needed, and for how many when only some needed none', () => {
		expect(feedbackAnsweredSentence({ pull: 12, answered: 1, noChange: 1, left: 0 })).toBe(
			'Feedback round on #12 answered 1 reply: no change was needed.'
		);
		expect(feedbackAnsweredSentence({ pull: 12, answered: 2, noChange: 1, left: 1 })).toBe(
			'Feedback round on #12 answered 2 of 3 replies; no change was needed for 1 of them; 1 left unanswered, listed in the pull request.'
		);
	});
});

describe('strandedSentence', () => {
	it('says when the run that took the Feature began, in UTC, and that it ended without an outcome', () => {
		expect(headline('waiting', strandedSentence('2026-12-03T14:14:59.000Z'))).toBe(
			'**Waiting on you**: the run that took this Feature at 14:14 UTC ended without an outcome.'
		);
	});
});

describe('a paused note', () => {
	it("says until when, in the person's local time with its weekday and date, between the state word and the sentence", () => {
		const until = '2026-10-30T09:30:00.000Z';
		const note = text({ state: 'paused', until, sentence: 'The plan’s usage limit was reached.' });
		expect(note.split('\n')[1]).toBe(
			`**Paused** until ${untilText(until)}: The plan’s usage limit was reached.`
		);
		expect(untilText(until, 'UTC')).toBe('Fri 30 Oct 09:30');
		// a daily limit's local midnight reads as midnight where the person is
		expect(untilText('2026-11-30T23:00:00.000Z', 'Europe/Stockholm')).toBe('Tue 1 Dec 00:00');
	});

	it('gives no time when nothing tries the Feature again on its own', () => {
		expect(headline('paused', 'The day is over.')).toBe('**Paused**: The day is over.');
	});

	it('reads back a paused headline, in local time and as a note written before said it in UTC', () => {
		const said = 'The plan’s usage limit was reached.';
		const local = headline('paused', said, '2026-10-30T09:30:00.000Z');
		const utc = `**Paused** until 2026-10-30 09:30 UTC: ${said}`;
		for (const line of [local, utc]) {
			expect(readStatusNote(`${line}\n`, '2026-10-30T00:00:00Z').current).toMatchObject({
				state: 'paused',
				sentence: said
			});
		}
	});
});

describe('excerptOf', () => {
	it('keeps short output as it is, without colour codes or blank edges', () => {
		expect(excerptOf('\n\n\u001b[31mred\u001b[0m line\r\nsecond  \n\n')).toBe('red line\nsecond');
	});

	it('cuts long output to its end in at most 15 lines, with a line of … where it was cut', () => {
		const output = Array.from({ length: 40 }, (_, i) => `line ${String(i + 1)}`).join('\n');
		const lines = excerptOf(output).split('\n');
		expect(lines).toHaveLength(EXCERPT_LINES);
		expect(lines[0]).toBe('…');
		expect(lines.at(-1)).toBe('line 40');
		expect(lines[1]).toBe('line 27');
	});

	it('does not cut output of exactly 15 lines', () => {
		const output = Array.from({ length: 15 }, (_, i) => `line ${String(i + 1)}`).join('\n');
		expect(excerptOf(output)).toBe(output);
	});

	it('is empty for output that holds nothing', () => {
		expect(excerptOf('  \n\n')).toBe('');
	});
});

describe('waitingCommentText', () => {
	// a machine Cause, whose Article the footer links
	const waitingCommentText = (c: WaitingComment) => commentFor(c, 'machine');
	const COMMENT: WaitingComment = {
		sentence: 'Nightjar built nothing: the setup command `make setup` failed.',
		cause: 'Nightjar ran it in the new worktree, and no Ticket was started.',
		next: ['Fix the setup command.', 'Then hand it back.'],
		logbook: { feature: '12', session: null }
	};

	it('lays out the headline, the cause, the Next step, the Logbook line and the footer, in that order', () => {
		const text = waitingCommentText(COMMENT);
		expect(text.split('\n')[0]).toBe(
			'**Waiting on you**: Nightjar built nothing: the setup command `make setup` failed.'
		);
		const order = [
			'**Waiting on you**',
			'Nightjar ran it in the new worktree',
			'**Next step**',
			'Logbook: nightjar ui → #12 (on the machine that ran it)',
			'_Built by [Nightjar](https://nonameolsson.github.io/nightjar/docs/troubleshooting/)._'
		].map((part) => text.indexOf(part));
		expect(order.every((at) => at >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
		expect(endsWithFooter(text)).toBe(true);
	});

	it('is no Status note, so the page and the build loop take it for a comment', () => {
		expect(isStatusNote(waitingCommentText(COMMENT))).toBe(false);
	});

	it('quotes the end of the output in a code block when no pull request holds it', () => {
		const output = Array.from({ length: 40 }, (_, i) => `line ${String(i + 1)}`).join('\n');
		const text = waitingCommentText({ ...COMMENT, output });
		const block = /```\n([\s\S]*?)\n```/.exec(text)?.[1] ?? '';
		expect(block.split('\n')).toHaveLength(EXCERPT_LINES);
		expect(block).toContain('line 40');
		expect(block).not.toContain('line 1\n');
		// the excerpt comes before the Next step
		expect(text.indexOf('```')).toBeLessThan(text.indexOf('**Next step**'));
	});

	it('fences the output with more backticks than it holds, so it cannot end the block early', () => {
		const text = waitingCommentText({ ...COMMENT, output: 'a ``` b' });
		expect(text).toContain('````\na ``` b\n````');
	});

	it('quotes no output once a pull request exists, and links the pull request’s section instead', () => {
		const text = waitingCommentText({
			...COMMENT,
			output: 'FAIL src/a.spec.ts\nexpected 1 to be 2',
			pull: { url: 'https://example.test/o/app/pull/9', section: 'The check fails' }
		});
		expect(text).not.toContain('```');
		expect(text).not.toContain('expected 1 to be 2');
		expect(text).toContain(
			'More in the pull request https://example.test/o/app/pull/9, in its “The check fails” section.'
		);
	});

	it('quotes output no pull request holds, such as a failed setup rerun’s, beside the pull request', () => {
		const text = waitingCommentText({
			...COMMENT,
			output: 'npm ERR! network is unreachable',
			quoteOutput: true,
			pull: { url: 'https://example.test/o/app/pull/9' }
		});
		expect(text).toContain('The pull request: https://example.test/o/app/pull/9');
		expect(text).toContain('```\nnpm ERR! network is unreachable\n```');
		// the pull request's line comes before the output it does not hold
		expect(text.indexOf('The pull request')).toBeLessThan(text.indexOf('npm ERR!'));
	});

	it('names a pull request that has no section of its own', () => {
		const pull = { url: 'https://example.test/o/app/pull/9' };
		const text = waitingCommentText({ ...COMMENT, pull });
		expect(text).toContain('The pull request: https://example.test/o/app/pull/9');
	});

	it('names no Session in its Logbook line, as the Logbook holds it', () => {
		const logbook = { feature: '12', session: 's-1' };
		const text = waitingCommentText({ ...COMMENT, logbook });
		expect(text).toContain('Logbook: nightjar ui → #12 (on the machine that ran it)');
		expect(text).not.toContain('s-1');
	});

	describe('for a pull request that holds Your move', () => {
		const pull = { url: 'https://example.test/o/app/pull/9', yourMove: true };
		const held: WaitingComment = {
			...COMMENT,
			sentence: 'A Tripwire holds the pull request.',
			cause: '**Tripwire**: `package.json` changed.\n- `scripts/a.ts` added `.skip(`',
			next: [
				'Read the Tripwires section of the pull request.',
				'Then hand it back: remove `ready-for-human` and add `factory-go`.'
			],
			pull
		};

		it('is the headline and one link: no cause list, no Next step, no section name', () => {
			const text = waitingCommentText({ ...held, pull: { ...pull, section: 'Tripwires' } });
			expect(text).toBe(
				[
					// the comment's first use of a term links to the Words page
					`**Waiting on you**: A ${termLink('Tripwire')} holds the pull request.`,
					'The pull request: https://example.test/o/app/pull/9',
					'Logbook: nightjar ui → #12 (on the machine that ran it)'
				].join('\n\n') + footer('troubleshooting')
			);
			expect(text).not.toContain('**Next step**');
			expect(text).not.toContain('Tripwire**');
			expect(text).not.toContain('section');
			expect(text).not.toMatch(/^- /m);
		});

		it('keeps the hidden mark and the @mention before the headline', () => {
			const text = waitingCommentText({ ...held, mention: 'ann', mark: '<!-- m -->' });
			expect(text.startsWith('<!-- m -->\n@ann **Waiting on you**: ')).toBe(true);
			expect(endsWithFooter(text)).toBe(true);
		});

		it('leaves the comment of a pull request that does not hold Your move as it was', () => {
			const text = waitingCommentText({
				...held,
				pull: { url: pull.url, section: 'Conflicts' }
			});
			expect(text).toContain('**Tripwire**: `package.json` changed.');
			expect(text).toContain('**Next step**');
			expect(text).toContain(`More in the pull request ${pull.url}, in its “Conflicts” section.`);
		});
	});

	it('opens with a hidden mark when it has one, so Nightjar finds it again', () => {
		const text = waitingCommentText({ ...COMMENT, mark: '<!-- nightjar:questions -->' });
		expect(text.startsWith('<!-- nightjar:questions -->\n**Waiting on you**: ')).toBe(true);
	});

	it('leaves out the Next step when there is none', () => {
		expect(waitingCommentText({ ...COMMENT, next: [] })).not.toContain('**Next step**');
	});

	it('opens with an @mention of the person it names, after its hidden mark', () => {
		const text = waitingCommentText({ ...COMMENT, mention: 'ann' });
		expect(text.startsWith('@ann **Waiting on you**: ')).toBe(true);
		const marked = waitingCommentText({
			...COMMENT,
			mention: 'ann',
			mark: '<!-- nightjar:questions -->'
		});
		expect(marked.startsWith('<!-- nightjar:questions -->\n@ann **Waiting on you**: ')).toBe(true);
		expect(endsWithFooter(text)).toBe(true);
	});

	it('mentions no one when it names no one', () => {
		expect(waitingCommentText(COMMENT)).not.toContain('@');
	});

	it('holds no resume command and no stack trace of its own', () => {
		const text = waitingCommentText(COMMENT);
		expect(text).not.toContain('claude --resume');
		expect(text).not.toMatch(/\n\s+at .*\(.*:\d+:\d+\)/);
	});
});

describe('statusNoteText', () => {
	it('lists a Lone issue’s Ticket contract faults under its Cause, and none on a note without them', () => {
		const faults = [
			'It has no "Acceptance criteria" heading with a checklist under it; add the heading with "- [ ]" items.',
			'Its **Model:** line has no value; give it one or leave the line out.'
		];
		const note = text({
			state: 'waiting',
			sentence: 'Nightjar built nothing.',
			cause: 'contract',
			faults
		});
		const list = faults.map((f) => `- ${f}`).join('\n');
		// the Cause holds the note's first use of "Ticket", which links to the Words page
		const cause = `**Cause**: ${termLink('Ticket')} to fix`;
		expect(note).toContain(cause);
		expect(note.indexOf(list)).toBeGreaterThan(note.indexOf(cause));
		expect(
			text({ state: 'waiting', sentence: 'Nightjar built nothing.', cause: 'contract', faults: [] })
		).toBe(text({ state: 'waiting', sentence: 'Nightjar built nothing.', cause: 'contract' }));
	});

	it('lists a Feature’s Ticket contract faults, one line each, with the Ticket that has each', () => {
		const faults = ['#3: It has no checklist.', '#4: Its line has no value.'];
		const note = text({
			state: 'waiting',
			sentence: 'Nightjar built nothing.',
			cause: 'contract',
			faults
		});
		expect(note).toContain('\n- #3: It has no checklist.\n- #4: Its line has no value.');
	});

	it('opens with the hidden marker, then the state word and the sentence', () => {
		const note = text({});
		expect(note.split('\n').slice(0, 2)).toEqual([
			STATUS_MARKER,
			'**Building**: Nightjar is building this Feature.'
		]);
		expect(isStatusNote(note)).toBe(true);
	});

	it('says each state by the Board’s word', () => {
		const words: [NoteState, string][] = [
			['shelf', 'Shelf'],
			['queue', 'Queue'],
			['building', 'Building'],
			['waiting', 'Waiting on you'],
			['paused', 'Paused'],
			['pull', 'Pull request'],
			['merged', 'Merged'],
			['stopped', 'Stopped']
		];
		expect(STATE_WORDS).toEqual(Object.fromEntries(words));
		for (const [state, word] of words) {
			expect(text({ state, sentence: 'Why.' }).split('\n')[1]).toBe(`**${word}**: Why.`);
			expect(headline(state, 'Why.')).toBe(`**${word}**: Why.`);
		}
	});

	it('ends with the footer, so it is never taken as Feedback', () => {
		const notes = [
			text({}),
			text({
				state: 'pull',
				tickets: [{ id: '3', title: 'A', state: 'built' }],
				pull: { url: 'https://example.test/o/app/pull/9' },
				next: ['Review it.'],
				earlier: [{ at: '2026-11-20T10:00:00.000Z', state: 'stopped', sentence: 'Stopped.' }],
				logbook: { feature: '12', session: 'abc123' }
			})
		];
		// a note with a pull request is explained by its Article, one with none by the Go's
		expect(notes.map((note) => endsWithFooter(note))).toEqual([true, true]);
		expect(notes[0]?.endsWith(footer('the-go'))).toBe(true);
		expect(notes[1]?.endsWith(footer('pull-request'))).toBe(true);
	});

	it('lists the Tickets with their states, linking the comment that handed one back', () => {
		const note = text({
			tickets: [
				{ id: '3', title: 'Make the button', state: 'built' },
				{ id: '4', title: 'Wire the form', state: 'building' },
				{
					id: '5',
					title: 'Ask the server',
					state: 'waiting',
					why: 'needs info',
					handBack: 'https://example.test/o/app/issues/5#issuecomment-7'
				},
				{ id: '6', title: 'Show the answer', state: 'waiting', why: 'blocked by #5' }
			]
		});
		expect(note).toContain(
			[
				'**Tickets**',
				'',
				'- #3 Make the button: built',
				'- #4 Wire the form: building',
				'- #5 Ask the server: waiting, needs info ([why](https://example.test/o/app/issues/5#issuecomment-7))',
				'- #6 Show the answer: waiting, blocked by #5'
			].join('\n')
		);
	});

	it('lists no Tickets when there are none, as for a Lone issue, and no pull request before one opens', () => {
		const note = text({});
		expect(note).not.toContain('**Tickets**');
		expect(note).not.toContain('**Pull request**');
		expect(note).not.toContain('**Next step**');
		expect(note).not.toContain('**Earlier runs**');
	});

	it('links the pull request', () => {
		expect(text({ state: 'pull', pull: { url: 'https://example.test/o/app/pull/9' } })).toContain(
			'**Pull request**: https://example.test/o/app/pull/9'
		);
	});

	it('holds the Next step, numbered in its order', () => {
		expect(text({ next: ['Answer the questions above.', 'Then hand it back.'] })).toContain(
			'**Next step**\n\n1. Answer the questions above.\n2. Then hand it back.'
		);
	});

	it('keeps one line per earlier run, oldest first, by its day, state word and sentence', () => {
		const note = text({
			earlier: [
				{
					at: '2026-11-20T10:00:00.000Z',
					state: 'pull',
					sentence: 'Nightjar opened a draft pull request.'
				},
				{ at: '2026-11-22T08:30:00.000Z', state: 'stopped', sentence: 'A person stopped the run.' }
			]
		});
		expect(note).toContain(
			[
				'**Earlier runs**',
				'',
				'- 2026-11-20 · **Pull request**: Nightjar opened a draft pull request.',
				'- 2026-11-22 · **Stopped**: A person stopped the run.'
			].join('\n')
		);
	});

	it('ends its text with the Logbook line, which names no Session', () => {
		const before = text({});
		expect(before).toContain(
			`Logbook: nightjar ui → #12 (on the machine that ran it)${footer('the-go')}`
		);
		const after = text({ logbook: { feature: '12', session: 'abc123' } });
		expect(after).toContain('Logbook: nightjar ui → #12 (on the machine that ran it)\n\n---');
		expect(after).not.toContain('abc123');
		expect(logbookLine({ feature: 'PROJ-4', session: 's-1' })).toBe(
			'Logbook: nightjar ui → #PROJ-4 (on the machine that ran it)'
		);
	});

	describe('a Waiting on you note whose pull request holds Your move', () => {
		const URL = 'https://example.test/o/app/pull/9';
		const STEPS = [
			'Read the Tripwires section of the pull request.',
			'Undo each change you do not want.',
			'Then hand it back: remove `ready-for-human` and add `factory-go` on this Feature (keep it assigned to you).'
		];
		const earlier = [
			{ at: '2026-01-02T00:00:00Z', state: 'stopped' as const, sentence: 'A person stopped it.' }
		];
		const waiting: Partial<StatusNote> = {
			state: 'waiting',
			sentence: 'A Tripwire holds the pull request.',
			cause: 'tripwire',
			pull: { url: URL, yourMove: true },
			next: STEPS,
			earlier
		};

		it('says its Next step in one line: the pointer to the pull request, then how to hand it back', () => {
			const note = text(waiting);
			expect(note).toContain(
				`**Next step**\n\nYour move is at the top of the pull request ${URL}: do what it lists. ${STEPS[2] ?? ''} (${termLink('Go', 'the Go')})\n\n`
			);
			expect(note).not.toMatch(/^\d+\. /m);
			expect(note).not.toContain('Undo each change');
		});

		it('keeps the headline, the hidden lines, the Tickets and the Earlier runs', () => {
			const note = text({
				...waiting,
				at: '2026-02-01T00:00:00Z',
				tickets: [{ id: '3', title: 'A', state: 'built' }]
			});
			expect(note.split('\n').slice(0, 7)).toEqual([
				STATUS_MARKER,
				`**Waiting on you**: A ${termLink('Tripwire')} holds the pull request.`,
				'<!-- nightjar:at 2026-02-01T00:00:00Z -->',
				'<!-- nightjar:cause tripwire -->',
				'<!-- nightjar:why A Tripwire holds the pull request. -->',
				`<!-- nightjar:next Your move is at the top of the pull request ${URL}: do what it lists. ${STEPS[2] ?? ''} (${termLink('Go', 'the Go')}) -->`,
				''
			]);
			expect(note).toContain('**Tickets**\n\n- #3 A: built');
			expect(note).toContain(`**Pull request**: ${URL}`);
			expect(note).toContain(
				'**Earlier runs**\n\n- 2026-01-02 · **Stopped**: A person stopped it.'
			);
		});

		it('reads to the same state and Earlier runs as the note written before, with its numbered steps', () => {
			const now = text(waiting);
			const before = text({ ...waiting, pull: { url: URL } });
			expect(before).toContain('**Next step**\n\n1. Read the Tripwires section');
			const at = '2026-02-01T00:00:00Z';
			expect(readStatusNote(now, at)).toEqual(readStatusNote(before, at));
			expect(readStatusNote(now, at).current?.state).toBe('waiting');
			expect(readStatusNote(now, at).earlier).toEqual([
				{ at: '2026-01-02', state: 'stopped', sentence: 'A person stopped it.' }
			]);
			const read = waitingOfNote(now, at);
			expect(read?.why).toBe('A Tripwire holds the pull request.');
			expect(read?.cause).toBe('tripwire');
			expect(read?.next).toEqual([
				`Your move is at the top of the pull request ${URL}: do what it lists. ${STEPS[2] ?? ''} (${termLink('Go', 'the Go')})`
			]);
			expect(waitingOfNote(before, at)?.next).toEqual(STEPS);
		});

		it('links the headline’s first use of a term, and reads back the sentence a note written before the links says', () => {
			const now = text(waiting);
			expect(now).toContain(`A ${termLink('Tripwire')} holds the pull request.`);
			// a note from before the links: its headline plain
			const old = now.replace(termLink('Tripwire'), 'Tripwire');
			const at = '2026-02-01T00:00:00Z';
			expect(readStatusNote(now, at)).toEqual(readStatusNote(old, at));
			expect(readStatusNote(now, at).current?.sentence).toBe('A Tripwire holds the pull request.');
			// a note that hands nothing to a person links no term in its headline
			expect(text({ ...waiting, state: 'building' })).toContain(
				'**Building**: A Tripwire holds the pull request.'
			);
		});

		it('keeps the numbered Next step for a Feature with no pull request', () => {
			const note = text({ ...waiting, pull: null });
			expect(note).toContain(
				'**Next step**\n\n1. Read the Tripwires section of the pull request.\n2. Undo each change you do not want.\n3. Then hand it back:'
			);
		});

		it('keeps the numbered Next step when the pull request does not hold Your move', () => {
			const note = text({ ...waiting, pull: { url: URL } });
			expect(note).toContain('**Next step**\n\n1. Read the Tripwires section');
		});

		it('keeps the numbered Next step when it hands nothing back', () => {
			const note = text({ ...waiting, next: ['Read the note.', 'Close the Feature.'] });
			expect(note).toContain('**Next step**\n\n1. Read the note.\n2. Close the Feature.');
		});

		it('keeps a Next step that is no Waiting on you note numbered', () => {
			const note = text({ ...waiting, state: 'pull' });
			expect(note).toContain('**Next step**\n\n1. Read the Tripwires section');
		});
	});

	it('lays its parts out in order: headline, Tickets, pull request, Next step, earlier runs, Logbook', () => {
		const note = text({
			state: 'pull',
			sentence: 'Nightjar opened a draft pull request for this Feature.',
			tickets: [{ id: '3', title: 'A', state: 'built' }],
			pull: { url: 'https://example.test/o/app/pull/9' },
			next: ['Review it.'],
			earlier: [{ at: '2026-11-20T10:00:00.000Z', state: 'stopped', sentence: 'Stopped.' }],
			logbook: { feature: '12', session: 'abc123' }
		});
		const order = [
			'**Pull request**: Nightjar opened',
			'**Tickets**',
			'**Pull request**: https://',
			'**Next step**',
			'**Earlier runs**',
			'Logbook:',
			'_Built by [Nightjar](https://nonameolsson.github.io/nightjar/docs/pull-request/)._'
		].map((part) => note.indexOf(part));
		expect(order.every((at) => at >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
	});

	it('keeps the time it was written in a hidden line under the headline, and only when it has one', () => {
		const at = '2026-11-22T08:30:00.000Z';
		expect(text({ at }).split('\n').slice(0, 3)).toEqual([
			STATUS_MARKER,
			'**Building**: Nightjar is building this Feature.',
			`<!-- nightjar:at ${at} -->`
		]);
		expect(isStatusNote(text({ at }))).toBe(true);
		expect(text({})).not.toContain('nightjar:at');
	});
});

describe('reading a Status note back', () => {
	const at = '2026-11-22T08:30:00.000Z';
	const earlier = [
		{ at: '2026-11-20T10:00:00.000Z', state: 'pull', sentence: 'Opened a draft.' },
		{ at: '2026-11-21T10:00:00.000Z', state: 'stopped', sentence: 'A person stopped it.' }
	] as const;

	it('gives the headline as a run, dated by the time the note kept', () => {
		const body = text({ state: 'waiting', sentence: 'A Ticket needs you.', at });
		expect(readStatusNote(body, 'unused')).toEqual({
			current: { at, state: 'waiting', sentence: 'A Ticket needs you.' },
			earlier: []
		});
	});

	it('dates the headline of an older note, one that kept no time, by the time it is given', () => {
		const got = readStatusNote(text({}), '2026-11-25T00:00:00.000Z');
		expect(got.current?.at).toBe('2026-11-25T00:00:00.000Z');
	});

	it('reads a Paused headline without its time', () => {
		const body = text({
			state: 'paused',
			until: '2026-10-30T09:30:00.000Z',
			sentence: 'The usage limit was reached.'
		});
		expect(readStatusNote(body, at).current).toEqual({
			at,
			state: 'paused',
			sentence: 'The usage limit was reached.'
		});
	});

	it('gives the Earlier runs oldest first, each by its day', () => {
		const got = readStatusNote(text({ earlier }), at).earlier;
		expect(got).toEqual([
			{ at: '2026-11-20', state: 'pull', sentence: 'Opened a draft.' },
			{ at: '2026-11-21', state: 'stopped', sentence: 'A person stopped it.' }
		]);
	});

	it('gives the same Earlier runs back after they are written again', () => {
		const once = readStatusNote(text({ earlier }), at).earlier;
		expect(readStatusNote(text({ earlier: once }), at).earlier).toEqual(once);
	});

	it('reads a note whose host stored it with CRLF line ends', () => {
		const body = text({ earlier, at }).replaceAll('\n', '\r\n');
		const got = readStatusNote(body, 'unused');
		expect(got.current?.at).toBe(at);
		expect(got.earlier.map((r) => r.state)).toEqual(['pull', 'stopped']);
	});

	it('reads nothing from text that is no Status note', () => {
		expect(readStatusNote('Happened again, 2 times.', at)).toEqual({ current: null, earlier: [] });
	});

	describe('withEarlier', () => {
		const line = { at, sentence: againSentence(2, '2026-11-03 12:00') };

		it('changes the Earlier runs and nothing else', () => {
			const body = text({ state: 'pull', next: ['Review it.'], earlier, at });
			const got = withEarlier(body, [...readStatusNote(body, at).earlier, line]);
			expect(got).toBe(
				body.replace(
					'- 2026-11-21 · **Stopped**: A person stopped it.',
					'- 2026-11-21 · **Stopped**: A person stopped it.\n- 2026-11-22 · Happened again, 2 times since 2026-11-03 12:00.'
				)
			);
		});

		it('adds the section before the Logbook line when the note has none', () => {
			const body = text({ at });
			const got = withEarlier(body, [line]);
			expect(got).toContain(
				'**Earlier runs**\n\n- 2026-11-22 · Happened again, 2 times since 2026-11-03 12:00.\n\nLogbook: '
			);
			expect(endsWithFooter(got)).toBe(true);
			expect(readStatusNote(got, at).current).toEqual(readStatusNote(body, at).current);
		});
	});

	describe('a "happened again" line', () => {
		it('says the count and since when, with no state word, and reads back the same', () => {
			const line = { at, sentence: againSentence(1, '2026-11-03 12:00') };
			expect(line.sentence).toBe('Happened again, 1 time since 2026-11-03 12:00.');
			expect(againSentence(3, 'x')).toBe('Happened again, 3 times since x.');
			const back = readStatusNote(text({ earlier: [line] }), at).earlier;
			expect(back).toEqual([{ at: '2026-11-22', sentence: line.sentence }]);
			expect(readAgain(line)).toEqual({ times: 1, since: '2026-11-03 12:00' });
			expect(back[0] === undefined ? null : readAgain(back[0])).toEqual({
				times: 1,
				since: '2026-11-03 12:00'
			});
		});

		it('is no run of the build: a run with a state word is never one', () => {
			expect(readAgain({ at, state: 'stopped', sentence: againSentence(2, 'x') })).toBeNull();
			expect(readAgain({ at, sentence: 'Something else.' })).toBeNull();
		});
	});

	describe('a "resolved" line', () => {
		it('says when, with no state word, and reads back the same', () => {
			const line = { at, sentence: resolvedSentence('2026-11-22 09:15') };
			expect(line.sentence).toBe('Resolved at 2026-11-22 09:15.');
			const back = readStatusNote(text({ earlier: [line] }), at).earlier;
			expect(back).toEqual([{ at: '2026-11-22', sentence: line.sentence }]);
			expect(back[0] === undefined ? null : readResolved(back[0])).toEqual({
				at: '2026-11-22 09:15'
			});
		});

		it('is neither a run of the build nor a "happened again" line', () => {
			expect(readResolved({ at, state: 'stopped', sentence: resolvedSentence('x') })).toBeNull();
			expect(readResolved({ at, sentence: againSentence(1, 'x') })).toBeNull();
			expect(readAgain({ at, sentence: resolvedSentence('x') })).toBeNull();
		});
	});
});

// a Review's question and a Tripwire on package.json
const STEPS: readonly NoteStep[] = [
	{
		cause: 'review',
		title: 'Pick a Choice',
		why: 'The Review left 1 issue that only you can settle.',
		act: 'http://127.0.0.1:4545/features/1328',
		read: [{ text: 'Review thread', url: 'https://github.com/o/app/pull/1333#discussion_r1' }]
	},
	{
		cause: 'tripwire',
		title: 'Keep or undo `package.json`',
		why: 'The branch changes a guarded file that no Ticket named.',
		act: 'http://127.0.0.1:4545/features/1328',
		read: [
			{ text: 'Change to `package.json`', url: 'https://github.com/o/app/pull/1333/files#diff-1' }
		]
	}
];

describe('a note with a step list', () => {
	const at = '2026-12-18T00:00:00Z';
	const HANDED: Partial<StatusNote> = {
		state: 'waiting',
		sentence: 'Its Review left 1 issue for a person to settle.',
		cause: 'review',
		pull: { url: 'https://github.com/o/app/pull/1333', yourMove: true },
		next: ['Read the issues.', 'Then hand it back: on this Feature, add `factory-go`.'],
		at
	};
	const listed = () => text({ ...HANDED, steps: STEPS });
	const headlineOf = (body: string) => withoutTermLinks(body.split('\n')[1] ?? '');
	const stepLines = (body: string) => body.split('\n').filter((l) => /^\d+\. [☐☑]/.test(l));

	it('opens with how many steps wait, then lists each in order with its box, why, page link and Tracker link', () => {
		const body = listed();
		expect(headlineOf(body)).toBe('**Waiting on you**: 2 steps, then the Go');
		expect(stepLines(body)).toEqual([
			'1. ☐ **Pick a Choice**: The Review left 1 issue that only you can settle. [Act on it on the page](http://127.0.0.1:4545/features/1328) · [Review thread](https://github.com/o/app/pull/1333#discussion_r1) <!-- nightjar:step review -->',
			'2. ☐ **Keep or undo `package.json`**: The branch changes a guarded file that no Ticket named. [Act on it on the page](http://127.0.0.1:4545/features/1328) · [Change to `package.json`](https://github.com/o/app/pull/1333/files#diff-1) <!-- nightjar:step tripwire -->'
		]);
		// no GitHub task-list checkbox
		expect(body).not.toMatch(/\[[ x]\]/);
	});

	it('has the list as its Next step, then the step that hands the Feature back, and no line that points at the pull request', () => {
		const body = listed();
		expect(body).toContain('**Next step**\n\n1. ☐');
		expect(body).toContain('Then hand it back: on this Feature, add `factory-go`.');
		expect(body).not.toContain('Your move is at the top of the pull request');
		expect(body).not.toContain('Read the issues.');
	});

	it('ticks a step that is done and counts what is left, and says Ready for the Go once none is', () => {
		const first = tickedNote(listed(), new Set(['review']));
		expect(headlineOf(first)).toBe('**Waiting on you**: 1 step, then the Go');
		expect(stepLines(first).map((l) => l.slice(0, 4))).toEqual(['1. ☑', '2. ☐']);

		const both = tickedNote(first, new Set(['review', 'tripwire']));
		expect(headlineOf(both)).toBe('**Waiting on you**: Ready for the Go');
		expect(stepLines(both).map((l) => l.slice(0, 4))).toEqual(['1. ☑', '2. ☑']);
		// only the boxes, the headline and the hidden lines of the ticked steps change
		const same = (b: string) =>
			b
				.split('\n')
				.filter((l, i) => i !== 1 && !l.startsWith('<!-- nightjar:next-step '))
				.join('\n');
		expect(same(both).replaceAll('☑', '☐')).toBe(same(listed()));
	});

	it('is left as it is when nothing new is done, or when it waits on nobody', () => {
		const once = tickedNote(listed(), new Set(['tripwire']));
		expect(tickedNote(once, new Set(['tripwire']))).toBe(once);
		expect(tickedNote(listed(), new Set(['check']))).toBe(listed());
		const building = text({ state: 'building', steps: STEPS });
		expect(tickedNote(building, new Set(['review']))).toBe(building);
	});

	it('reads back to the same state as a note from before the list, ticked or not', () => {
		const old = text(HANDED);
		for (const body of [listed(), tickedNote(listed(), new Set(['review', 'tripwire']))]) {
			expect(readStatusNote(body, at)).toEqual(readStatusNote(old, at));
			expect(readStatusNote(body.replaceAll('\n', '\r\n'), at)).toEqual(readStatusNote(old, at));
		}
	});

	it('gives a view the reason, the steps still open and how to hand it back, with no box or link', () => {
		expect(waitingOfNote(tickedNote(listed(), new Set(['review'])), at)).toEqual({
			why: 'Its Review left 1 issue for a person to settle.',
			next: [
				'Keep or undo `package.json`: The branch changes a guarded file that no Ticket named.',
				'Then hand it back: on this Feature, add `factory-go`.'
			],
			cause: 'review'
		});
	});

	it('is not written for one step, whose note stays as it was', () => {
		expect(text({ ...HANDED, steps: STEPS.slice(0, 1) })).toBe(text(HANDED));
	});

	it('drops a ticked step from the hidden lines a view reads, with or without the list it shows', () => {
		const ticked = tickedNote(listed(), new Set(['review']));
		const left = [
			'Keep or undo `package.json`: The branch changes a guarded file that no Ticket named.',
			'Then hand it back: on this Feature, add `factory-go`.'
		];
		expect(ticked).not.toContain('nightjar:next-step review');
		expect(waitingOfNote(withoutNextStep(ticked), at)?.next).toEqual(left);
		const both = tickedNote(ticked, new Set(['tripwire']));
		expect(waitingOfNote(withoutNextStep(both), at)?.next).toEqual(left.slice(1));
	});

	it('keeps the line the comment has for each step, ticks it away, and ends on how to restart', () => {
		const restart = 'Then swap the label `ready-for-human` for `factory-go`.';
		const said = ['**Answer the question** in the pull request.', '**Keep or undo it.**'];
		const body = text({
			...HANDED,
			next: [...said, restart],
			steps: STEPS.map((step, i) => ({ ...step, said: said[i] ?? '' }))
		});
		expect(body).toContain(`on the machine that ran Nightjar. ${restart}`);
		expect(waitingOfNote(body, at)?.next).toEqual([...said, restart]);
		const ticked = tickedNote(body, new Set(['review']));
		expect(waitingOfNote(ticked, at)?.next).toEqual([said[1], restart]);
	});
});

describe('the commit a note was written for', () => {
	const at = '2026-12-18T00:00:00Z';
	const commit = 'd7c8d4c9f0a1b2c3';
	const line =
		'Written for `d7c8d4c`. If the pull request has a newer commit, some of this may already be settled.';
	const handed: Partial<StatusNote> = {
		state: 'waiting',
		sentence: 'Its Review still asks for changes.',
		cause: 'review',
		next: ['Fix the issues on the branch.', 'Then hand it back: add `go`.'],
		earlier: [{ at: '2026-01-02T00:00:00Z', state: 'stopped', sentence: 'by a person.' }],
		at
	};

	it.each(['waiting', 'paused', 'pull', 'stopped'] as const)(
		'is named under the headline of a %s note, short, in one sentence',
		(state) => {
			const body = text({ state, commit, at });
			expect(body.split('\n\n')[1]).toBe(line);
		}
	);

	it.each(['building', 'merged', 'queue', 'shelf', undefined] as const)(
		'is not named on a %s note, which is worded as with no commit',
		(state) => {
			const { state: _, ...stateless } = BARE;
			const note = state === undefined ? stateless : { ...stateless, state };
			expect(statusNoteText({ ...note, commit })).toBe(statusNoteText(note));
		}
	);

	it('is left out of a note with no commit to name', () => {
		expect(text(handed)).not.toContain('Written for');
	});

	it('is read back as no part of the reason, Cause, Next step or Earlier runs', () => {
		const old = text(handed);
		const body = text({ ...handed, commit });
		expect(body).toContain(line);
		expect(readStatusNote(body, at)).toEqual(readStatusNote(old, at));
		expect(waitingOfNote(body, at)).toEqual(waitingOfNote(old, at));
		expect(waitingOfNote(body.replaceAll('\n', '\r\n'), at)).toEqual(waitingOfNote(old, at));
	});

	it('stays as it was when a step is ticked', () => {
		const listed = text({ ...handed, steps: STEPS, commit });
		const ticked = tickedNote(listed, new Set(['review']));
		expect(ticked).not.toBe(listed);
		expect(ticked.split('\n\n')[1]).toBe(line);
	});
});

describe('ticketsOfNote', () => {
	it('reads back the Tickets a note lists, each with its state, reason and link, so a note written over it keeps them', () => {
		const tickets = [
			{ id: '12', title: 'Parse the config: strictly', state: 'built' as const },
			{ id: '13', title: 'Wire it, in', state: 'building' as const },
			{
				id: '14',
				title: 'Ask about it',
				state: 'waiting' as const,
				why: 'needs info',
				handBack: 'https://example.com/issues/14#comment-1'
			},
			{ id: '15', title: 'Plain wait', state: 'waiting' as const, why: 'blocked by #14' }
		];
		const body = statusNoteText({ ...BARE, tickets });
		expect(ticketsOfNote(body)).toEqual(tickets);
		expect(ticketsOfNote(body.replaceAll('\n', '\r\n'))).toEqual(tickets);
	});

	it('reads none from a note that lists none, as a Lone issue’s', () => {
		expect(ticketsOfNote(statusNoteText(BARE))).toEqual([]);
		expect(ticketsOfNote('')).toEqual([]);
	});
});
