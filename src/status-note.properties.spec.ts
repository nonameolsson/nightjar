import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAUSES } from './cause.js';
import { holds } from './fakes/property.js';
import { HAND_BACK } from './next-step.js';
import {
	readStatusNote,
	STATE_WORDS,
	statusNoteText,
	ticketsOfNote,
	tickedNote,
	waitingOfNote,
	withEarlier,
	type NoteState,
	type StatusNote
} from './status-note.js';

// what a reason, a title or a fault may hold that a note's reader looks for
const odd = fc.constantFrom(
	'\n',
	'\n\n',
	'\r\n',
	'**',
	'`',
	'```',
	'-->',
	'<!-- ',
	'- ',
	'1. ',
	': ',
	'Written for ',
	'**Next step**',
	'**Tickets**',
	'**Earlier runs**',
	'the Go',
	'a Ticket',
	'the Review round',
	'Logbook: ',
	HAND_BACK
);
const text = fc
	.array(fc.oneof(fc.string({ unit: 'grapheme', maxLength: 30 }), odd), { maxLength: 6 })
	.map((parts) => parts.join(''));
const oneLine = text.map((t) => t.replace(/[\r\n]+/g, ' '));

const date = fc
	.date({ min: new Date('2000-01-01'), max: new Date('2099-12-31'), noInvalidDate: true })
	.map((d) => d.toISOString());
const states = fc.constantFrom(
	...Object.keys(STATE_WORDS).filter((s): s is NoteState => Object.hasOwn(STATE_WORDS, s))
);
const url = fc.webUrl();
const cause = fc.constantFrom(...CAUSES);
// a git commit's name, SHA-1 or SHA-256
const commit = fc.stringMatching(/^[0-9a-f]{40}([0-9a-f]{24})?$/);

const ticket = fc.record(
	{
		id: fc.nat().map(String),
		title: oneLine,
		state: fc.constantFrom('built', 'building', 'waiting'),
		why: oneLine,
		handBack: url
	},
	{ requiredKeys: ['id', 'title', 'state'] }
);
const step = fc.record({
	cause,
	title: oneLine,
	why: oneLine,
	act: url,
	read: fc.array(fc.record({ text: oneLine, url }), { maxLength: 2 })
});
const earlier = fc.array(
	fc.record({ at: date, state: states, sentence: oneLine }, { requiredKeys: ['at', 'sentence'] }),
	{ maxLength: 3 }
);
const nextLine = fc.oneof(
	text,
	text.map((t) => `${HAND_BACK} ${t}`)
);

// a note as a run writes it: every write dates it (`at`)
const noteOf = (sentence: fc.Arbitrary<string>, state: fc.Arbitrary<NoteState> = states) =>
	fc.record(
		{
			state,
			until: date,
			sentence,
			cause,
			faults: fc.array(text, { maxLength: 3 }),
			tickets: fc.array(ticket, { maxLength: 3 }),
			pull: fc.option(fc.record({ url, yourMove: fc.boolean() })),
			next: fc.option(fc.array(nextLine, { maxLength: 3 })),
			steps: fc.array(step, { maxLength: 3 }),
			earlier,
			logbook: fc.record({ feature: fc.nat().map(String), session: fc.constant(null) }),
			at: date
		},
		{ requiredKeys: ['state', 'sentence', 'tickets', 'pull', 'next', 'earlier', 'logbook', 'at'] }
	) satisfies fc.Arbitrary<StatusNote>;

const settled = fc.constantFrom<NoteState>('waiting', 'paused', 'pull', 'stopped');

const PARAGRAPH =
	/\n\nWritten for `([0-9a-f]+)`\. If the pull request has a newer commit, some of this may already be settled\./g;
const without = (body: string) => body.replace(PARAGRAPH, '');
const named = (body: string) => [...body.matchAll(PARAGRAPH)].map((m) => m[1]);

const readBack = (body: string) => ({
	note: readStatusNote(body, '2026-01-01T00:00:00Z'),
	waiting: waitingOfNote(body, '2026-01-01T00:00:00Z'),
	tickets: ticketsOfNote(body)
});

describe('the commit a Status note names', () => {
	it('is read back as no part of the note', async () => {
		await holds(
			fc.property(noteOf(text), commit, fc.boolean(), (note, sha, crlf) => {
				const stored = (body: string) => (crlf ? body.replaceAll('\n', '\r\n') : body);
				expect(readBack(stored(statusNoteText({ ...note, commit: sha })))).toEqual(
					readBack(stored(statusNoteText(note)))
				);
			})
		);
	});

	it('is one paragraph under the headline of a note a newer commit may settle', async () => {
		await holds(
			fc.property(noteOf(oneLine, settled), commit, (note, sha) => {
				const body = statusNoteText({ ...note, commit: sha });
				expect(named(body)).toEqual([expect.stringMatching(/^.{7}$/)]);
				expect(sha.startsWith(named(body)[0] ?? 'none')).toBe(true);
				expect(without(body)).toBe(statusNoteText(note));
				const above = body.slice(0, body.search(PARAGRAPH));
				expect(above).toContain(`**${STATE_WORDS[note.state]}**`);
				// the headline and its hidden lines alone
				expect(above).not.toContain('\n\n');
			})
		);
	});

	it('changes nothing on any other note', async () => {
		const other = states.filter((s) => s === 'shelf' || s === 'queue' || s === 'building');
		await holds(
			fc.property(
				noteOf(text, fc.oneof(other, fc.constant<NoteState>('merged'))),
				fc.boolean(),
				commit,
				({ state, ...stateless }, kept, sha) => {
					const note = kept ? { ...stateless, state } : stateless;
					expect(statusNoteText({ ...note, commit: sha })).toBe(statusNoteText(note));
				}
			)
		);
	});

	it('stays as it was when steps are ticked and Earlier runs are rewritten', async () => {
		const listed = noteOf(oneLine, fc.constant<NoteState>('waiting'));
		await holds(
			fc.property(
				listed,
				fc.array(step, { minLength: 2, maxLength: 4 }),
				fc.array(cause),
				earlier.filter((lines) => lines.length > 0),
				commit,
				(note, steps, done, lines, sha) => {
					const rewrite = (body: string) => withEarlier(tickedNote(body, new Set(done)), lines);
					const before = statusNoteText({ ...note, steps, commit: sha });
					const after = rewrite(before);
					expect(named(after)).toEqual(named(before));
					expect(without(after)).toBe(rewrite(statusNoteText({ ...note, steps })));
					expect(rewrite(after)).toBe(after);
				}
			)
		);
	});
});
