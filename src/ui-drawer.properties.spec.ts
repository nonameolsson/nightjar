import * as fc from 'fast-check';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { reasonHtml } from './ui-drawer.js';

// what a build records as why it stopped: a sentence, or a raw log with markup, backticks, colour codes and very long lines
const short = fc.oneof(
	fc.constantFrom('`', '``', ' ', '\t', '\r', '\0', '\u001b[31m', '…', '🌙', '&amp;', '&#60;'),
	fc.constantFrom('<', '>', '&', '"', "'", '</div>', '</p>', '</details>', '<img src=x>', '<!--'),
	fc.string({ unit: 'grapheme' })
);
// a long run is one piece said many times, which shrinks fast, where a long string of its own fills the memory as it shrinks
const piece = fc.oneof(
	{ weight: 6, arbitrary: short },
	{
		weight: 1,
		arbitrary: fc
			.tuple(short, fc.integer({ min: 100, max: 3_000 }))
			.map(([said, times]) => said.repeat(times))
	}
);
const line = fc.array(piece, { maxLength: 4 }).map((pieces) => pieces.join(''));
const reason = fc.array(line, { maxLength: 6 }).map((lines) => lines.join('\n'));
const lead = fc.constantFrom('', 'Last recorded: ');

const window = new Window();
afterAll(async () => {
	await window.happyDOM.close();
});
const drawn = (markup: string) => {
	const body = window.document.createElement('div');
	body.innerHTML = markup;
	return body;
};
// The words a person reads: a backtick may be drawn as a mark of code, and an HTML parser has its own way with a NUL and a carriage return
const read = (text: string) =>
	text
		.replaceAll('`', '')
		.replaceAll('\0', '')
		.replace(/[\r\n]+/g, '\n');
const tags = (body: ReturnType<typeof drawn>) =>
	[...body.querySelectorAll('*')].map((el) => el.tagName.toLowerCase());

describe('reasonHtml', () => {
	it('shows the whole of any reason open on the factory, as words and never as markup', async () => {
		await holds(
			fc.property(reason, lead, (why, before) => {
				const body = drawn(reasonHtml(why, '5', before, true));
				if (why.trim() === '') {
					expect(body.textContent).toBe('');
					return;
				}
				expect(body.children).toHaveLength(1);
				expect(read(body.textContent)).toBe(read(before + why.trim()));
				expect(
					tags(body)
						.slice(1)
						.filter((tag) => tag !== 'code')
				).toEqual([]);
			}),
			2_000
		);
	});

	it('loses nothing of any reason in the drawer: one short line says it, or the fold holds it all', async () => {
		await holds(
			fc.property(reason, lead, (why, before) => {
				const body = drawn(reasonHtml(why, '5', before));
				const whole = why.trim();
				if (whole === '') {
					expect(body.textContent).toBe('');
					return;
				}
				const said = body.querySelector('p.cause')?.textContent ?? '';
				const fold = body.querySelector('details > p');
				if (fold === null) expect(read(said)).toBe(read(before + whole));
				else {
					expect(read(fold.textContent)).toBe(read(whole));
					// the line over the fold is the start of the reason, and stays a line
					expect(read(before + whole).startsWith(read(said).replace(/…$/, ''))).toBe(true);
					expect(said.length).toBeLessThanOrEqual(before.length + 160);
					expect(said).not.toContain('\n');
				}
				expect(
					tags(body).filter((tag) => !['p', 'code', 'details', 'summary'].includes(tag))
				).toEqual([]);
			}),
			2_000
		);
	});
});
