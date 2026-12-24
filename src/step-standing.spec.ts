// How each Step of a build's Workflow stands, from its status and its Logbook.
import { describe, expect, it } from 'vitest';
import type { Decision, LogbookEntry, Place } from './logbook.js';
import type { Building } from './status.js';
import {
	lastVerdicts,
	stepStandings,
	stepsEndedIn,
	workflowRanIn,
	type StepVerdict
} from './step-standing.js';

const verdict = (
	step: string,
	v: 'done' | 'unmet' | 'undone',
	ticket?: string,
	workflow = 'w'
): StepVerdict => ({
	at: '2026-10-30T09:00:00.000Z',
	feature: '9',
	kind: 'stepVerdict',
	workflow,
	step,
	verdict: v,
	left: [],
	...(ticket === undefined ? {} : { ticket })
});

const doing = (over: Partial<Building> = {}): Building => ({
	kind: 'building',
	feature: '9',
	ticket: '2',
	step: 'build',
	round: 1,
	rounds: 3,
	session: null,
	startedAt: '2026-10-30T09:00:00.000Z',
	tickets: [
		{ id: '1', title: 'One', state: 'built' },
		{ id: '2', title: 'Two', state: 'building' },
		{ id: '3', title: 'Three', state: 'waiting' }
	],
	workflow: {
		name: 'w',
		steps: [
			{ name: 'docs', point: 'afterAllTickets' },
			{ name: 'lint', point: 'afterEachTicket' }
		]
	},
	...over
});

describe('how the Steps of a build in flight stand', () => {
	it("keeps each Step's last verdict on each Ticket, of the Workflow it is asked for", () => {
		expect(
			stepsEndedIn(
				[
					verdict('lint', 'unmet', '1'),
					verdict('lint', 'done', '1'),
					verdict('lint', 'done', '2'),
					verdict('docs', 'done'),
					verdict('lint', 'undone', '3', 'other')
				],
				'w'
			)
		).toEqual([
			{ step: 'lint', ticket: '1', verdict: 'done' },
			{ step: 'lint', ticket: '2', verdict: 'done' },
			{ step: 'docs', ticket: null, verdict: 'done' }
		]);
	});

	it('gives the last verdict whole, with what the Step left', () => {
		const last = { ...verdict('docs', 'done'), left: ['Keep the old key?'] };
		expect(lastVerdicts([verdict('docs', 'unmet'), last], 'w')).toEqual([last]);
	});

	it('lists the Steps as a build runs them, those after each Ticket first, each with how it stands', () => {
		expect(stepStandings(doing(), [])).toEqual([
			{ name: 'lint', point: 'afterEachTicket', state: 'neutral', said: 'not run yet' },
			{ name: 'docs', point: 'afterAllTickets', state: 'neutral', said: 'not run yet' }
		]);
		const ended = stepsEndedIn([verdict('lint', 'done', '1')], 'w');
		expect(stepStandings(doing({ step: 'step', stepName: 'lint' }), ended)[0]).toEqual({
			name: 'lint',
			point: 'afterEachTicket',
			state: 'live',
			said: 'running now, done on 1 of 3 Tickets',
			count: '1 of 3'
		});
		expect(stepStandings(doing(), ended)[0]).toMatchObject({
			state: 'done',
			said: 'done on 1 of 3 Tickets'
		});
	});

	it('marks a Step that ended not done, and on which Ticket', () => {
		const ended = stepsEndedIn([verdict('lint', 'undone', '1'), verdict('docs', 'unmet')], 'w');
		expect(stepStandings(doing(), ended)).toEqual([
			{ name: 'lint', point: 'afterEachTicket', state: 'failed', said: 'not done on #1' },
			{ name: 'docs', point: 'afterAllTickets', state: 'failed', said: 'its condition unmet' }
		]);
	});

	it('has none for a build with no Workflow', () => {
		const { workflow: _none, ...bare } = doing();
		expect(stepStandings(bare, [])).toEqual([]);
	});
});

describe("how the Steps of a Feature's last build stood when it ended", () => {
	const entry = (e: Decision & Place): LogbookEntry => ({
		at: '2026-10-30T09:00:00.000Z',
		feature: '9',
		...e
	});
	const started = (
		workflow: string | null,
		steps?: { name: string; point: 'afterEachTicket' | 'afterAllTickets' }[]
	) =>
		entry({
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/9-a',
			workflow,
			...(steps === undefined ? {} : { steps })
		});

	it('takes the Steps its start named, the Tickets it built, and its verdicts', () => {
		const ran = workflowRanIn([
			started('w', [
				{ name: 'lint', point: 'afterEachTicket' },
				{ name: 'docs', point: 'afterAllTickets' }
			]),
			entry({ kind: 'ticketBuilt', commit: 'a', ticket: '1' }),
			verdict('lint', 'done', '1'),
			entry({ kind: 'ticketBuilt', commit: 'b', ticket: '2' })
		]);
		expect(ran).toEqual({
			workflow: {
				name: 'w',
				steps: [
					{ name: 'lint', point: 'afterEachTicket' },
					{ name: 'docs', point: 'afterAllTickets' }
				]
			},
			at: { running: null, tickets: 2, over: true },
			ended: [{ step: 'lint', ticket: '1', verdict: 'done' }]
		});
	});

	it('names the Steps its verdicts name when its start named none', () => {
		const ran = workflowRanIn([
			started('w'),
			verdict('lint', 'done', '1'),
			verdict('docs', 'unmet')
		]);
		expect(ran?.workflow.steps).toEqual([
			{ name: 'lint', point: 'afterEachTicket' },
			{ name: 'docs', point: 'afterAllTickets' }
		]);
	});

	it('has none when the last build ran no Workflow', () => {
		expect(workflowRanIn([started('w'), started(null)])).toBeNull();
		expect(workflowRanIn([])).toBeNull();
	});
});
