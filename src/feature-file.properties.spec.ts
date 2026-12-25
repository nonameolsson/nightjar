import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { readFeatureFile } from './feature-file.js';
import { criteriaOf } from './ticket-contract.js';

// a line of prose, as a person may type it: anything but a mark that starts a block or a setting of its own
const words = fc
	.string({ unit: 'grapheme', minLength: 1 })
	.map((text) => text.replace(/\s+/g, ' ').trim())
	.filter((text) => /^[^#`~*\-\s]/.test(text) && !/^(Blocked by|Model|Effort|Takes):/i.test(text));

// a code block, whose lines may look like a Ticket's own, or like the other kind of fence
const block = fc
	.record({
		fence: fc.constantFrom('```', '~~~', '````'),
		lines: fc.array(
			fc.oneof(
				words,
				fc.constantFrom('## Ticket 9: Not one', '### Acceptance criteria', '- [ ] not one'),
				fc.constantFrom('```', '~~~', '```sh', '## Notes')
			),
			{ maxLength: 4 }
		)
	})
	// a line that would close the block is no line of it
	.filter(({ fence, lines }) => !lines.some((l) => l === fence))
	.map(({ fence, lines }) => [fence, ...lines, fence].join('\n'));

const prose = fc.array(fc.oneof(words, block), { maxLength: 4 }).map((parts) => parts.join('\n\n'));

const ticket = fc.record({
	title: words,
	prose,
	criteria: fc.array(words, { minLength: 1, maxLength: 4 }),
	// which of the Tickets above it blocks it
	blocked: fc.array(fc.boolean(), { maxLength: 4 })
});

const feature = fc
	.record({ title: words, body: prose, tickets: fc.array(ticket, { minLength: 1, maxLength: 4 }) })
	.map(({ title, body, tickets }) => ({
		title,
		body,
		tickets: tickets.map((t, i) => ({
			title: t.title,
			criteria: t.criteria,
			blockedBy: t.blocked.flatMap((yes, j) => (yes && j < i ? [j + 1] : [])),
			body: [t.prose, '### Acceptance criteria', t.criteria.map((c) => `- [ ] ${c}`).join('\n')]
				.filter((part) => part !== '')
				.join('\n\n')
		}))
	}));

describe('readFeatureFile, for any Feature written as the contract says', () => {
	it.each([
		['\n', 'LF'],
		['\r\n', 'CRLF']
	])('reads back the Feature and every Ticket as written, with %j line ends (%s)', async (end) => {
		await holds(
			fc.property(feature, (f) => {
				const file = [
					`# ${f.title}`,
					f.body,
					...f.tickets.flatMap((t, i) => [
						`## Ticket ${String(i + 1)}: ${t.title}`,
						`**Blocked by:** ${t.blockedBy.join(', ') || 'none'}`,
						t.body
					])
				].join('\n\n');
				const plan = readFeatureFile(file.replaceAll('\n', end));
				expect(plan.feature).toEqual({ title: f.title, body: f.body });
				expect(plan.tickets).toEqual(
					f.tickets.map((t, i) => ({
						number: i + 1,
						title: t.title,
						body: t.body,
						blockedBy: t.blockedBy
					}))
				);
				expect(plan.tickets.map((t) => criteriaOf(t.body))).toEqual(
					f.tickets.map((t) => t.criteria)
				);
			})
		);
	});
});
