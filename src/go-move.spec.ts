// A Go a person gives a Ticket: a run moves a trusted person's to its Feature and builds the Feature, leaves an untrusted one, and `doctor` says what it would do and writes nothing.
import { describe, expect, it } from 'vitest';
import type { FeatureOutcome } from './build.js';
import { memoryLogbook } from './fakes/logbook.js';
import { FakeTracker } from './fakes/tracker.js';
import { footer } from './footer.js';
import { GO_ON_A_TICKET_URL, ticketGosOf } from './go-move.js';
import { dryRun, queue, type QueueDeps } from './queue.js';
import { RateLimit } from './rate-limit.js';

// ann's run. Feature #40 (assigned to ann) has Ticket #41, which `cat`, a trusted person, may give the Go; `mallory` is trusted by nobody.
function world(
	o: {
		readonly featureGo?: boolean;
		readonly assignees?: readonly string[];
		// a second Ticket, #42
		readonly two?: boolean;
	} = {}
) {
	const tracker = new FakeTracker('ann').trust('cat');
	tracker.add({
		id: '40',
		title: 'The Feature',
		assignees: o.assignees ?? ['ann'],
		signals: o.featureGo === true ? ['go'] : [],
		children: o.two === true ? ['41', '42'] : ['41']
	});
	tracker.add({ id: '41', title: 'The Ticket', signals: ['ready'] });
	if (o.two === true) tracker.add({ id: '42', title: 'Another Ticket', signals: ['ready'] });
	const logbook = memoryLogbook();
	const lines: string[] = [];
	// what each build found on the Feature it took: the Go must be on it by then
	const built: { readonly id: string; readonly go: boolean }[] = [];
	const stop = new AbortController();
	const deps: QueueDeps = {
		tracker,
		person: 'ann',
		logbook,
		build: ({ id }): Promise<FeatureOutcome> => {
			built.push({ id, go: tracker.signalsOf(id).includes('go') });
			// as the build loop does, the Go comes off the Feature it takes
			return tracker.removeSignal(id, 'go').then(() => ({ kind: 'nothing', waiting: [] }));
		},
		status: {
			codeMoved: () => undefined,
			doing: () => undefined,
			finished: () => undefined,
			happened: () => undefined,
			refreshed: () => undefined
		},
		now: () => new Date(2026, 9, 30, 9),
		say: (line) => lines.push(line),
		sleep: () => {
			stop.abort();
			return Promise.resolve();
		},
		signal: stop.signal
	};
	return { tracker, deps, logbook, lines, built };
}

describe('a Go on a Ticket', () => {
	describe('given by a trusted person', () => {
		it('ends with the Go on its Feature and not on the Ticket, a comment on each, and the Feature built on that tick', async () => {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			expect(await queue(w.deps, true)).toBe(0);
			// the Go was on the Feature when its build took it, and the build took it off
			expect(w.built).toEqual([{ id: '40', go: true }]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready']);
			expect(w.tracker.said('40')).toEqual([
				`Nightjar moved the Go here from Ticket #41, as a Ticket is built by its Feature and never alone ([The Go](${GO_ON_A_TICKET_URL})).${footer('the-go')}`
			]);
			expect(w.tracker.said('41')).toEqual([
				`Nightjar moved the Go from this Ticket to its Feature, #40, as a Ticket is built by its Feature and never alone ([The Go](${GO_ON_A_TICKET_URL})).${footer('the-go')}`
			]);
		});

		it('records the move in the Feature’s Logbook', async () => {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			await queue(w.deps, true);
			expect(w.logbook.read('40')).toMatchObject([{ kind: 'goMoved', from: '41', by: 'cat' }]);
		});

		it('moves it under --watch as well', async () => {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			expect(await queue(w.deps, false)).toBe(130);
			expect(w.built).toEqual([{ id: '40', go: true }]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready']);
		});

		it('is a person the Tracker trusts by default: the signed-in one', async () => {
			const w = world();
			w.tracker.giveGo('41', 'ann');
			await queue(w.deps, true);
			expect(w.built.map((b) => b.id)).toEqual(['40']);
		});

		it('leaves the Go on the Feature, unbuilt, when the Feature is not assigned to the person', async () => {
			const w = world({ assignees: ['bob'] });
			w.tracker.giveGo('41', 'cat');
			await queue(w.deps, true);
			expect(w.built).toEqual([]);
			expect(w.tracker.signalsOf('40')).toEqual(['go']);
			expect(w.tracker.signalsOf('41')).toEqual(['ready']);
		});

		it('only takes the Go off the Ticket, with a comment, when its Feature carries it, and builds the Feature once', async () => {
			const w = world({ featureGo: true });
			w.tracker.giveGo('41', 'cat');
			await queue(w.deps, true);
			await queue(w.deps, true);
			expect(w.built).toEqual([{ id: '40', go: true }]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready']);
			expect(w.tracker.said('41')).toEqual([
				`Nightjar took the Go off this Ticket, as its Feature, #40, carries it already and a Ticket is built by its Feature, never alone ([The Go](${GO_ON_A_TICKET_URL})).${footer('the-go')}`
			]);
			expect(w.tracker.said('40')).toEqual([]);
			expect(w.logbook.read('40')).toMatchObject([{ kind: 'goMoved', from: '41', already: true }]);
		});

		it('gives two Tickets of one Feature the Go once, and takes each Ticket’s off', async () => {
			const w = world({ two: true });
			w.tracker.giveGo('41', 'cat').giveGo('42', 'cat');
			await queue(w.deps, true);
			expect(w.built).toEqual([{ id: '40', go: true }]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready']);
			expect(w.tracker.signalsOf('42')).toEqual(['ready']);
			expect(w.tracker.said('40')).toHaveLength(1);
		});
	});

	describe('that the Tracker does not take off the Ticket', () => {
		// the Tracker answers the first write that takes the Go off #41 with `fault`
		function refusing(fault: Error) {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			const remove = w.tracker.removeSignal;
			let refused = false;
			w.tracker.removeSignal = (id, signal) => {
				if (id !== '41' || refused) return remove(id, signal);
				refused = true;
				return Promise.reject(fault);
			};
			return w;
		}

		it('holds its Feature until a later tick takes it off, and builds it once', async () => {
			const w = refusing(new Error('the Tracker refused'));
			let built = -1;
			const sleep: QueueDeps['sleep'] = (ms, signal) => {
				if (built !== -1) return w.deps.sleep(ms, signal);
				built = w.built.length;
				return Promise.resolve();
			};
			await queue({ ...w.deps, sleep }, false);
			// nothing by the end of the first tick, whose write failed
			expect(built).toBe(0);
			expect(w.lines).toContain(
				'#41: could not move its Go to #40, which is not built until it has moved: the Tracker refused'
			);
			expect(w.built).toEqual([{ id: '40', go: true }]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready']);
			expect(w.tracker.signalsOf('40')).toEqual([]);
		});

		it('leaves both for the next run under --once, on a Rate limit too', async () => {
			for (const fault of [new Error('the Tracker refused'), new RateLimit('the limit')]) {
				const w = refusing(fault);
				await queue(w.deps, true);
				expect(w.built).toEqual([]);
				expect(w.tracker.signalsOf('40')).toEqual(['go']);
				await queue(w.deps, true);
				expect(w.built).toEqual([{ id: '40', go: true }]);
				expect(w.tracker.signalsOf('41')).toEqual(['ready']);
			}
		});
	});

	describe('whose giver the Tracker cannot be asked for', () => {
		// #41, whose giver cannot be read, beside Ticket #51 of Feature #50, whose giver can
		function unread(fault: Error) {
			const w = world();
			w.tracker
				.add({ id: '50', title: 'Another Feature', assignees: ['ann'], children: ['51'] })
				.add({ id: '51', title: 'Its Ticket', signals: ['ready'] })
				.giveGo('41', 'cat')
				.giveGo('51', 'cat');
			const giver = w.tracker.goGivenBy;
			w.tracker.goGivenBy = (id) => (id === '41' ? Promise.reject(fault) : giver(id));
			return w;
		}
		const WHY = 'could not read who gave the Go, or its Feature: HTTP 403';

		it('stays, said with the reason, and holds up no other Ticket’s Go', async () => {
			const w = unread(new Error('HTTP 403'));
			await queue(w.deps, true);
			expect(w.built).toEqual([{ id: '50', go: true }]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready', 'go']);
			expect(w.lines).toContain(
				`#41 The Ticket: the Go is on Ticket #41 and a run does not move it: ${WHY}`
			);
		});

		it('is listed by doctor, which goes on to the rest', async () => {
			const w = unread(new Error('HTTP 403'));
			await dryRun(w.deps);
			expect(w.lines).toEqual([
				'would move the Go from Ticket #51 to its Feature, #50',
				'Not building',
				`  #41 The Ticket: the Go is on Ticket #41; put it on its Feature, #40 (a run does not move it: ${WHY})`
			]);
		});

		it('stops the reads on a Rate limit, which would refuse the rest too', async () => {
			const w = unread(new RateLimit('the limit'));
			const carriers = await w.tracker.carryingGo();
			await expect(ticketGosOf(w.tracker, carriers)).rejects.toBeInstanceOf(RateLimit);
		});
	});

	describe('given by a person who is not trusted', () => {
		it('is not moved, builds nothing, and is said with its reason', async () => {
			const w = world();
			w.tracker.giveGo('41', 'mallory');
			expect(await queue(w.deps, true)).toBe(0);
			expect(w.built).toEqual([]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready', 'go']);
			expect(w.tracker.signalsOf('40')).toEqual([]);
			expect(w.tracker.said('40')).toEqual([]);
			expect(w.tracker.said('41')).toEqual([]);
			expect(w.logbook.all()).toEqual([]);
			expect(w.lines).toContain(
				'#41 The Ticket: the Go is on Ticket #41 and a run does not move it: @mallory, who gave the Go, is not trusted'
			);
		});

		it('is not moved when the Tracker keeps no record of who gave the Go', async () => {
			const w = world();
			// an item added with the Go already on has no giver recorded
			const bare = new FakeTracker('ann');
			bare.add({ id: '40', title: 'The Feature', assignees: ['ann'], children: ['41'] });
			bare.add({ id: '41', title: 'The Ticket', signals: ['ready', 'go'] });
			await queue({ ...w.deps, tracker: bare }, true);
			expect(bare.signalsOf('41')).toEqual(['ready', 'go']);
			expect(bare.signalsOf('40')).toEqual([]);
		});

		it('is not moved when the Tracker names no Feature for the Ticket, whoever gave it', async () => {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			// as a Tracker lists a Ticket whose parent is an Epic, or an issue of a repo it does not reach
			const whole = w.tracker.carryingGo;
			w.tracker.carryingGo = async () => (await whole()).map(({ feature: _none, ...c }) => c);
			await queue(w.deps, true);
			expect(w.lines).toContain(
				'#41 The Ticket: the Go is on Ticket #41 and a run does not move it: the Tracker names no Feature of it that this run reaches'
			);
			expect(w.built).toEqual([]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready', 'go']);
			expect(w.tracker.signalsOf('40')).toEqual([]);
		});

		it('is not moved by a Tracker that cannot say who gave the Go', async () => {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			const { goGivenBy: _gone, ...older } = w.tracker;
			await queue({ ...w.deps, tracker: older }, true);
			expect(w.built).toEqual([]);
			expect(w.tracker.signalsOf('41')).toEqual(['ready', 'go']);
			expect(w.tracker.signalsOf('40')).toEqual([]);
		});
	});

	describe('doctor', () => {
		it('names the move it would make and writes nothing', async () => {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			const before = structuredClone([...w.tracker.items.values()]);
			await dryRun(w.deps);
			// the person has nothing to do about it, so it is not under Not building
			expect(w.lines).toEqual(['would move the Go from Ticket #41 to its Feature, #40']);
			expect([...w.tracker.items.values()]).toEqual(before);
			expect(w.built).toEqual([]);
			expect(w.logbook.all()).toEqual([]);
		});

		it('says it would only take the Go off a Ticket whose Feature carries it', async () => {
			const w = world({ featureGo: true });
			w.tracker.giveGo('41', 'cat');
			await dryRun(w.deps);
			expect(w.lines).toEqual([
				'would take the Go off Ticket #41: its Feature, #40, carries it already',
				'would build #40 The Feature'
			]);
		});

		it('lists the Feature the Go would move to when it is assigned to nobody', async () => {
			const w = world({ assignees: [] });
			w.tracker.giveGo('41', 'cat');
			await dryRun(w.deps);
			expect(w.lines).toEqual([
				'would move the Go from Ticket #41 to its Feature, #40',
				'Not building',
				'  #40 The Feature: will carry the Go once it moves here from Ticket #41, but is assigned to nobody; assign it to yourself'
			]);
		});

		it('lists the Feature the Go would move to when a run would hand it back', async () => {
			const w = world();
			w.tracker.giveGo('41', 'cat');
			await dryRun({ ...w.deps, handBack: () => Promise.resolve('#41: It has no criteria.') });
			expect(w.lines).toEqual([
				'would move the Go from Ticket #41 to its Feature, #40',
				'Not building',
				'  #40 The Feature: will carry the Go once it moves here from Ticket #41, but would be handed back: #41: It has no criteria.'
			]);
		});

		it('says why a run would not move the Go of a person who is not trusted', async () => {
			const w = world();
			w.tracker.giveGo('41', 'mallory');
			await dryRun(w.deps);
			expect(w.lines).toEqual([
				'no Feature with the Go is assigned to ann',
				'Not building',
				'  #41 The Ticket: the Go is on Ticket #41; put it on its Feature, #40 (a run does not move it: @mallory, who gave the Go, is not trusted)'
			]);
		});
	});
});
