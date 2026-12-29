import * as fc from 'fast-check';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { failedChecksHtml, reasonHtml } from './ui-drawer.js';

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
// a log's marked lines say so to a screen reader in words that are the page's, not the reason's
const reasonIn = (el: {
	querySelectorAll: (s: string) => Iterable<{ remove(): void }>;
	textContent: string;
}) => {
	for (const said of [...el.querySelectorAll('.sr')]) said.remove();
	return el.textContent;
};
// what a log is drawn with: its box, its marked and Muted lines, and Nightjar's headings
const LOG_TAGS = ['pre', 'span', 'i', 'b'];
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
				expect(
					tags(body)
						.slice(1)
						.filter((tag) => !['code', ...LOG_TAGS].includes(tag))
				).toEqual([]);
				expect(read(reasonIn(body))).toBe(read(before + why.trim()));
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
				const fold = body.querySelector('details > :is(p, pre)');
				if (fold === null) expect(read(said)).toBe(read(before + whole));
				else {
					expect(read(reasonIn(fold))).toBe(read(whole));
					// the line over the fold is the start of the reason, and stays a line
					expect(read(before + whole).startsWith(read(said).replace(/…$/, ''))).toBe(true);
					expect(said.length).toBeLessThanOrEqual(before.length + 160);
					expect(said).not.toContain('\n');
				}
				expect(
					tags(body).filter(
						(tag) => !['p', 'code', 'details', 'summary', ...LOG_TAGS].includes(tag)
					)
				).toEqual([]);
			}),
			2_000
		);
	});
});

// a name as a Code host may give it: anything, markup and character references included
const name = fc.oneof(
	fc.string({ unit: 'binary' }),
	fc.string({ unit: fc.constantFrom('<', '>', '&', '"', "'", '#', ';', '/', 'a', ' ', '\n') })
);
const failed = fc.array(
	fc.record({
		check: name,
		job: fc.oneof(fc.constant(''), name),
		step: fc.oneof(fc.constant(''), name)
	}),
	{ minLength: 1, maxLength: 30, size: 'max' }
);
const head = fc.stringMatching(/^[0-9a-f]{40}$/);

// text as a browser reads it
const unescaped = (markup: string) =>
	markup.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));

describe('failedChecksHtml', () => {
	it('draws one row for each failed check, in order, whose names read back as they were', async () => {
		await holds(
			fc.property(failed, head, fc.boolean(), (checks, commit, nightjarHead) => {
				const list = String(failedChecksHtml({ failed: checks, head: commit, nightjarHead }));
				const rows = [
					...list.matchAll(
						/<li><span>([^<>]*)<\/span>(?:<span class="diwhere">([^<>]*)<\/span>)?<\/li>/g
					)
				].map((row) => [unescaped(row[1] ?? ''), unescaped(row[2] ?? '')]);
				expect(rows).toEqual(
					checks.map(({ check, job, step }) => [
						check,
						[job && `Job ${job}`, step && `Step ${step}`].filter(Boolean).join(' · ')
					])
				);
				// no name opened a tag of its own: every row is one of those above, and no other element came in
				expect(list.split('<li>')).toHaveLength(checks.length + 1);
				expect(new Set([...list.matchAll(/<\/?([a-z0-9]+)/g)].map((tag) => tag[1]))).toEqual(
					new Set([
						'section',
						'h3',
						'small',
						'code',
						'ul',
						'li',
						'span',
						...(nightjarHead ? [] : ['p'])
					])
				);
				expect(/<code>([^<]*)<\/code>/.exec(list)?.[1]).toBe(commit.slice(0, 7));
				expect(list.includes("is not Nightjar's")).toBe(!nightjarHead);
			})
		);
	});
});
