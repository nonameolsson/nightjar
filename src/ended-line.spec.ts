import { describe, expect, it } from 'vitest';
import { asClause, endedLine, withEndedLine } from './ended-line.js';
import { headline, STATE_WORDS } from './status-note.js';

const BODY = 'Nightjar built all of #1 One.\n\n## Built';

describe('endedLine', () => {
	it('names the commit, short, and says why in the past tense', () => {
		expect(
			endedLine(
				'7ef6dbb0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6',
				'its Review still asked for changes after 2 Review rounds.'
			)
		).toBe(
			"Nightjar's build ended at `7ef6dbb`: its Review still asked for changes after 2 Review rounds."
		);
	});

	it('opens with no state word', () => {
		const line = endedLine('abc1234', 'it built 2 of 2 Tickets, and the check passed.');
		for (const word of Object.values(STATE_WORDS)) expect(line).not.toContain(`**${word}**`);
	});

	it('reads a sentence whose subject is Nightjar as a clause', () => {
		expect(asClause('Nightjar could not make the Pull checks green.')).toBe(
			'it could not make the Pull checks green.'
		);
		expect(asClause('Review round 1 was thrown away.')).toBe('Review round 1 was thrown away.');
	});
});

describe('withEndedLine', () => {
	const first = endedLine('aaaaaaa', 'it built 2 of 2 Tickets, and the check passed.');
	const second = endedLine('bbbbbbb', 'it could not make the Pull checks green.');

	it('opens a body that has no such line with it, the rest kept', () => {
		expect(withEndedLine(BODY, first)).toBe(`${first}\n\n${BODY}`);
	});

	it('swaps the line a body opens with, and only that line', () => {
		expect(withEndedLine(`${first}\n\n${BODY}`, second)).toBe(`${second}\n\n${BODY}`);
	});

	it('swaps the state-word headline an older body opens with', () => {
		const waiting = headline('waiting', 'Its Review still asks for changes after 2 Review rounds.');
		expect(withEndedLine(`${waiting}\n\n${BODY}`, second)).toBe(`${second}\n\n${BODY}`);
		const paused = headline('paused', 'The usage limit was reached.', '2026-10-30T09:30:00.000Z');
		expect(withEndedLine(`${paused}\n\nrest`, second)).toBe(`${second}\n\nrest`);
	});

	it('swaps the line of a body with Windows line ends', () => {
		expect(withEndedLine(`${first}\r\n\r\nrest`, second)).toBe(`${second}\r\n\r\nrest`);
	});

	it('does not take bold text that is no state word for a headline', () => {
		expect(withEndedLine('**Note**: read it.\n\nrest', first)).toBe(
			`${first}\n\n**Note**: read it.\n\nrest`
		);
	});
});
