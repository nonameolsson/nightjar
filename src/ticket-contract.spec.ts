// A Ticket's body checked against docs/ticket-contract.md, with no Coding agent.
import { describe, expect, it } from 'vitest';
import {
	acceptanceCriteria,
	criteriaOf,
	takesOf,
	ticketFaults,
	ticketLine
} from './ticket-contract.js';

const BODY = `**Model:** opus
**Effort:** high

Move \`escapeHtml\` into \`src/escape.ts\`.

### Acceptance criteria

- [ ] one module exports escapeHtml
- [x] the old copy is gone`;

describe('acceptanceCriteria', () => {
	it('gives what is under the heading, up to the next heading of its level or above', () => {
		expect(acceptanceCriteria(BODY)).toBe(
			'- [ ] one module exports escapeHtml\n- [x] the old copy is gone'
		);
		expect(
			acceptanceCriteria(
				'## Acceptance criteria\r\n\r\n- [ ] a\n\n### Detail\n\nmore\n\n## Notes\n\nnot this'
			)
		).toBe('- [ ] a\n\n### Detail\n\nmore');
	});

	it('gives null for a body without the heading, or with it only in a code block', () => {
		expect(acceptanceCriteria('Do it.')).toBeNull();
		expect(acceptanceCriteria('```\n### Acceptance criteria\n- [ ] no\n```')).toBeNull();
	});
});

describe('criteriaOf', () => {
	it('gives the text of each checklist item under the heading, without its checkbox', () => {
		expect(criteriaOf(BODY)).toEqual(['one module exports escapeHtml', 'the old copy is gone']);
		expect(
			criteriaOf(
				'## Acceptance criteria\n\n- [ ] a\n  * [X] nested\n- not a task\n\n## Notes\n\n- [ ] no'
			)
		).toEqual(['a', 'nested']);
	});

	it('gives none for a body without the heading, or an item only in a code block', () => {
		expect(criteriaOf('Do it.')).toEqual([]);
		expect(criteriaOf('### Acceptance criteria\n\n```\n- [ ] in code\n```')).toEqual([]);
	});
});

describe('ticketLine', () => {
	it('reads the first word of a line, bold or plain, lower-cased', () => {
		expect(ticketLine(BODY, 'Model')).toBe('opus');
		expect(ticketLine('Effort: High now', 'Effort')).toBe('high');
	});

	it('gives none for an absent line, and for an empty one rather than the next line’s word', () => {
		expect(ticketLine('Do it.', 'Model')).toBeUndefined();
		expect(ticketLine('**Model:**\n**Effort:** high', 'Model')).toBeUndefined();
		expect(ticketLine('**Model:**   \r\nsonnet', 'Model')).toBeUndefined();
		expect(ticketLine('Model:\nsonnet', 'Model')).toBeUndefined();
	});
});

describe('takesOf', () => {
	it('reads a count', () => {
		expect(takesOf(`**Takes:** 3\n${BODY}`)).toEqual({ count: 3 });
		expect(takesOf('takes: 2')).toEqual({ count: 2 });
		expect(takesOf('**TAKES:** 4')).toEqual({ count: 4 });
	});

	it('reads a list of models, lowercased, in order', () => {
		expect(takesOf(`${BODY}\n**Takes:** opus, sonnet`)).toEqual({ models: ['opus', 'sonnet'] });
		expect(takesOf('Takes: Sonnet,OPUS, haiku , opus')).toEqual({
			models: ['sonnet', 'opus', 'haiku', 'opus']
		});
	});

	it('gives null for a body with no Takes line', () => {
		expect(takesOf(BODY)).toBeNull();
		expect(takesOf('It takes: 3 days')).toBeNull();
	});

	it.each([
		['**Takes:** 1'],
		['**Takes:** 5'],
		['**Takes:** opus'],
		['**Takes:**'],
		['Takes: x y']
	])('gives a fault for %s', (line) => {
		expect(takesOf(`${line}\n${BODY}`)).toEqual({
			fault:
				'Its **Takes:** line must be a number from 2 to 4 or 2 to 4 model names, such as `**Takes:** 3` or `**Takes:** opus, sonnet`.'
		});
	});
});

describe('ticketFaults', () => {
	it('finds no fault in a body with criteria under their heading', () => {
		expect(ticketFaults(BODY)).toEqual([]);
		expect(ticketFaults('## Acceptance criteria\r\n\r\n* [ ] it works')).toEqual([]);
	});

	it('finds no fault in a body with no Model or Effort line', () => {
		expect(ticketFaults(BODY.replace('**Model:** opus\n**Effort:** high\n', ''))).toEqual([]);
	});

	it.each([
		['no criteria heading', BODY.replace('### Acceptance criteria', '### Done when')],
		[
			'a criteria heading with no checklist item',
			BODY.replace('- [ ] one module exports escapeHtml\n- [x] the old copy is gone', 'It works.')
		],
		['an empty checklist item', BODY.replace(/- \[[ x]\] .*/g, '- [ ]')],
		['a checklist under a later heading', BODY.replace('\n\n- [ ]', '\n\n## Notes\n\n- [ ]')],
		['a checklist only in a code block', '### Acceptance criteria\n\n```md\n- [ ] it works\n```'],
		['a checklist above the heading', '- [ ] it works\n\n### Acceptance criteria\n\nSoon.'],
		['an empty body', '']
	])('finds a fault that names the heading in a body with %s', (_what, body) => {
		const faults = ticketFaults(body);
		expect(faults).toHaveLength(1);
		expect(faults[0]).toContain('"Acceptance criteria" heading');
	});

	it('keeps a checklist under a deeper heading inside the criteria', () => {
		expect(ticketFaults(BODY.replace('\n\n- [ ] one', '\n\n#### The module\n\n- [ ] one'))).toEqual(
			[]
		);
	});

	it.each([
		['Model', BODY.replace('**Model:** opus', '**Model:**')],
		['Effort', BODY.replace('**Effort:** high', 'Effort:   ')]
	])('finds a fault that names an empty %s line', (name, body) => {
		expect(ticketFaults(body)).toEqual([
			`Its **${name}:** line has no value; give it one or leave the line out.`
		]);
	});

	it('finds no fault in a Takes line of a count or a list of models', () => {
		expect(ticketFaults(`**Takes:** 3\n${BODY}`)).toEqual([]);
		expect(ticketFaults(`**Takes:** opus, sonnet\n${BODY}`)).toEqual([]);
	});

	it.each([
		['a count of one', '**Takes:** 1'],
		['a count of five', '**Takes:** 5'],
		['one model', '**Takes:** opus'],
		['five models', '**Takes:** opus, sonnet, haiku, opus, sonnet'],
		['an empty line', '**Takes:**'],
		['an empty line without the bold', 'Takes:   '],
		['a model of two words', '**Takes:** opus 4, sonnet'],
		['an empty name in the list', '**Takes:** opus,, sonnet'],
		['a number and a word', '**Takes:** 3 times']
	])('finds the Takes fault in a Ticket with %s', (_what, line) => {
		expect(ticketFaults(`${line}\n${BODY}`)).toEqual([
			'Its **Takes:** line must be a number from 2 to 4 or 2 to 4 model names, such as `**Takes:** 3` or `**Takes:** opus, sonnet`.'
		]);
	});

	it('names every fault at once', () => {
		const faults = ticketFaults('**Model:**\n**Effort:**\n\nNo criteria.');
		expect(faults).toHaveLength(3);
		expect(faults.join('\n')).toMatch(/Acceptance criteria[\s\S]*Model[\s\S]*Effort/);
	});
});
