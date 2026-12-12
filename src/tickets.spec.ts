// A client's check of a Feature's Tickets, as @nonameolsson/nightjar/tickets exports it, over Features and Tickets built by hand, with no Tracker (docs/adr/0016).
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
	buildOrder,
	checkTickets,
	signalsFrom,
	tallyChecks,
	ticketSettings,
	type BlockedTicket,
	type Feature,
	type Signal,
	type SignalNames,
	type Ticket
} from './tickets.js';

const GOOD = '## Acceptance criteria\n\n- [ ] it works';
const feature: Feature = { id: '1', title: 'A Feature', body: 'About it.' };
const ref = (id: string) => `#${id}`;

function ticket(id: string, over: Partial<Ticket> = {}): Ticket {
	return {
		id,
		title: `Ticket ${id}`,
		body: GOOD,
		open: true,
		signals: ['ready'] satisfies Signal[],
		blockedBy: [],
		...over
	};
}

describe('checkTickets', () => {
	it('finds no fault in a Feature whose Tickets all hold', () => {
		const checks = checkTickets(feature, [ticket('2'), ticket('3')], [], ref);
		expect([...checks.tickets.entries()]).toEqual([
			['2', []],
			['3', []]
		]);
		expect(checks.feature).toEqual([]);
		expect(tallyChecks(checks)).toEqual({ meet: 2, of: 2 });
	});

	it('names each Ticket fault', () => {
		const checks = checkTickets(
			feature,
			[
				ticket('2', { body: 'no criteria' }),
				ticket('3', { body: `${GOOD}\n**Model:**\n**Effort:**` }),
				ticket('4', { signals: [] }),
				ticket('5', { blockedBy: [{ id: '90', open: true }] })
			],
			[],
			ref
		);
		expect(checks.tickets.get('2')).toEqual([expect.stringContaining('Acceptance criteria')]);
		expect(checks.tickets.get('3')).toEqual([
			expect.stringContaining('**Model:**'),
			expect.stringContaining('**Effort:**')
		]);
		expect(checks.tickets.get('4')).toEqual([expect.stringContaining('ready Signal')]);
		expect(checks.tickets.get('5')).toEqual([expect.stringContaining('#90')]);
		expect(tallyChecks(checks)).toEqual({ meet: 0, of: 4 });
	});

	it('names a Feature fault: no open Ticket, a loop, an unknown Workflow', () => {
		expect(checkTickets(feature, [ticket('2', { open: false })], [], ref).feature).toEqual([
			expect.stringContaining('no open Ticket')
		]);
		const loop = checkTickets(
			feature,
			[
				ticket('2', { blockedBy: [{ id: '3', open: true }] }),
				ticket('3', { blockedBy: [{ id: '2', open: true }] })
			],
			[],
			ref
		);
		expect(loop.feature).toEqual([expect.stringContaining('#2, #3')]);
		const flow = checkTickets(
			{ ...feature, body: '**Workflow:** nope' },
			[ticket('2')],
			['research'],
			ref
		);
		expect(flow.feature).toEqual([expect.stringContaining('`nope`')]);
		const known = checkTickets(
			{ ...feature, body: '**Workflow:** Research' },
			[ticket('2')],
			['research'],
			ref
		);
		expect(known.feature).toEqual([]);
	});

	it('names the Blocking Feature of an outside blocker when given what the reader found, and only the blocker without', () => {
		const tickets = [ticket('2', { blockedBy: [{ id: '90', open: true }] })];
		const found: BlockedTicket[] = [
			{
				ticket: { id: '2', title: 'Ticket 2' },
				blocker: '90',
				feature: { id: '89', title: 'Other' },
				pull: null,
				state: 'queued'
			}
		];
		expect(checkTickets(feature, tickets, [], ref, found).tickets.get('2')).toEqual([
			'It waits on #90, a Ticket of Feature #89, which has no pull request yet (queued). Next step: wait for it, then give the Go again.'
		]);
		expect(checkTickets(feature, tickets, [], ref).tickets.get('2')).toEqual([
			expect.stringContaining(
				'It is blocked by #90, which is open and not a Ticket of this Feature'
			)
		]);
	});

	it('does not check a closed Ticket', () => {
		const checks = checkTickets(
			feature,
			[ticket('2', { open: false, body: 'nothing', signals: [] }), ticket('3')],
			[],
			ref
		);
		expect([...checks.tickets.keys()]).toEqual(['3']);
		expect(tallyChecks(checks)).toEqual({ meet: 1, of: 1 });
	});
});

describe('buildOrder', () => {
	it('puts a Ticket after a blocker inside the Feature, and one a closed blocker or an outside open one holds', () => {
		const order = buildOrder([
			ticket('2', { blockedBy: [{ id: '3', open: true }] }),
			ticket('3'),
			ticket('4', { blockedBy: [{ id: '90', open: false }] })
		]);
		expect(order.map((t) => t.id)).toEqual(['3', '2', '4']);
		const held = buildOrder([ticket('2', { blockedBy: [{ id: '90', open: true }] }), ticket('3')]);
		expect(held.map((t) => t.id)).toEqual(['3', '2']);
	});

	it('puts the Tickets of a loop last, in the Feature order', () => {
		const order = buildOrder([
			ticket('2', { blockedBy: [{ id: '3', open: true }] }),
			ticket('3', { blockedBy: [{ id: '2', open: true }] }),
			ticket('4')
		]);
		expect(order.map((t) => t.id)).toEqual(['4', '2', '3']);
	});
});

describe('ticketSettings', () => {
	it('reads both lines, lower-cased', () => {
		expect(ticketSettings('**Model:** Sonnet\n**Effort:** Medium\n')).toEqual({
			model: 'sonnet',
			effort: 'medium'
		});
	});

	it('gives neither when the Ticket has no line', () => {
		expect(ticketSettings(GOOD)).toEqual({});
	});

	it('gives none for an empty line, as the build reads it', () => {
		expect(ticketSettings('**Model:**\n**Effort:** high')).toEqual({ effort: 'high' });
	});
});

describe('signalsFrom', () => {
	const names: SignalNames = {
		go: 'Go-Now',
		ready: 'queued',
		working: 'busy',
		needsInfo: 'question',
		human: 'person',
		explore: 'look-into'
	};

	it('finds each Signal under renamed Signal names, in any case', () => {
		expect(signalsFrom(['QUEUED', 'go-now', 'Person'], names)).toEqual(['go', 'ready', 'human']);
	});

	it('ignores other marks, and the default names once renamed', () => {
		expect(signalsFrom(['bug', 'ready-for-agent', 'factory-go'], names)).toEqual([]);
		expect(signalsFrom([], names)).toEqual([]);
	});
});

describe('the package surface of @nonameolsson/nightjar/tickets', () => {
	const PACKAGE = join(import.meta.dirname, '..');

	it('exports ./tickets with its types and default entries, built from src/tickets.ts', () => {
		const pkg = z
			.object({ exports: z.record(z.string(), z.unknown()) })
			.parse(JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')));
		expect(pkg.exports['./tickets']).toEqual({
			types: './dist/tickets.d.ts',
			default: './dist/tickets.js'
		});
		expect(existsSync(join(PACKAGE, 'src', 'tickets.ts'))).toBe(true);
	});

	it('loads no Tracker or Code host Adapter, all the way down its imports', () => {
		const src = join(PACKAGE, 'src');
		const seen = new Set<string>();
		const follow = (file: string) => {
			if (seen.has(file)) return;
			seen.add(file);
			const text = readFileSync(file, 'utf8');
			for (const [, from] of text.matchAll(/(?:^|\n)(?:import|export)[^;]*?from '(\.[^']+)'/g)) {
				if (from !== undefined) follow(join(dirname(file), from.replace(/\.js$/, '.ts')));
			}
		};
		follow(join(src, 'tickets.ts'));
		const loaded = [...seen].map((f) => relative(src, f));
		expect(loaded).toContain('feature-faults.ts');
		expect(loaded.filter((f) => /^(github|azure-devops)\//.test(f))).toEqual([]);
	});
});
