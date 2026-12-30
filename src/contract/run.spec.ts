// The runner behind `nightjar contract`: the contract suites over the harnesses a module exports.
import { describe, expect, it } from 'vitest';
import {
	asFakeCodeHost,
	asFakeTracker,
	fakeCodeHostHarness,
	fakeTrackerHarness
} from '../fakes/harness.js';
import { assignContract } from './assign.js';
import { commitChecksContract } from './commit-checks.js';
import { pushProtectionContract } from './push-protection.js';
import { codeHostContract, type CodeHostHarness } from './code-host.js';
import { feedbackContract } from './feedback.js';
import { mergedPullsContract } from './merged-pulls.js';
import { nightjarDraftsContract } from './nightjar-drafts.js';
import { openItemsContract } from './open-items.js';
import { openPullsContract } from './open-pulls.js';
import { botPullsContract } from './bot-pulls.js';
import { publishContract } from './publish.js';
import { pullStateContract } from './pull-state.js';
import { releaseStateContract } from './release-state.js';
import { reviewThreadsContract } from './review-threads.js';
import { ContractRefusal, formatReport, runContract } from './run.js';
import { featureWriterContract } from './feature-writer.js';
import { trackerContract } from './tracker.js';
import { explorationsContract } from './explorations.js';
import { referencedContract } from './referenced.js';
import { shelfContract } from './shelf.js';
import { sourcesContract } from './sources.js';
import { statusNoteContract } from './status-note.js';
import { closeFeatureContract } from './close-feature.js';
import { closeItemContract } from './close-item.js';
import { sweepMakerContract } from './sweep-maker.js';
import { ticketCountsContract } from './ticket-counts.js';
import { waitingOnContract } from './waiting-on.js';
import type { TrackerHarness } from './tracker.js';
import type { FakeTracker } from '../fakes/tracker.js';
import { isStatusNote, type OpenItem } from '../tracker.js';
import type { Pull, ReleaseState, Review } from '../code-host.js';

// A Tracker that never knows who is signed in.
const forgetful: TrackerHarness = async (world) => {
	const subject = await fakeTrackerHarness(world);
	return { ...subject, tracker: Object.assign(subject.tracker, { me: () => Promise.resolve('') }) };
};

describe('runContract', () => {
	it('runs the Tracker suite over trackerHarness and the Code host suite over codeHostHarness', async () => {
		const report = await runContract({
			trackerHarness: fakeTrackerHarness,
			codeHostHarness: fakeCodeHostHarness
		});
		expect(report.suites.map((s) => s.title)).toEqual([
			'Tracker',
			'Tracker creation',
			'Tracker waiting on',
			'Tracker sources',
			'Tracker assign',
			'Tracker ticket counts',
			'Tracker shelf',
			'Tracker Status note',
			'Tracker referenced',
			'Tracker explorations',
			'Tracker close Feature',
			'Tracker Sweeps',
			'Tracker open items',
			'Tracker close item',
			'Code host',
			'Code host Nightjar drafts',
			'Code host feedback',
			'Code host open pull requests',
			'Code host publish',
			'Code host bot pull requests',
			'Code host pull state',
			'Code host Review threads',
			'Code host commit checks',
			'Code host push protection',
			'Code host merged pull requests'
		]);
		expect(report.suites[0]?.results.map((r) => r.name)).toEqual(
			trackerContract.map((c) => c.name)
		);
		expect(report.suites[1]?.results.map((r) => r.name)).toEqual(
			featureWriterContract.map((c) => c.name)
		);
		expect(report.suites[2]?.results.map((r) => r.name)).toEqual(
			waitingOnContract.map((c) => c.name)
		);
		expect(report.suites[3]?.results.map((r) => r.name)).toEqual(
			sourcesContract.map((c) => c.name)
		);
		expect(report.suites[4]?.results.map((r) => r.name)).toEqual(assignContract.map((c) => c.name));
		expect(report.suites[5]?.results.map((r) => r.name)).toEqual(
			ticketCountsContract.map((c) => c.name)
		);
		expect(report.suites[6]?.results.map((r) => r.name)).toEqual(shelfContract.map((c) => c.name));
		expect(report.suites[7]?.results.map((r) => r.name)).toEqual(
			statusNoteContract.map((c) => c.name)
		);
		expect(report.suites[8]?.results.map((r) => r.name)).toEqual(
			referencedContract.map((c) => c.name)
		);
		expect(report.suites[9]?.results.map((r) => r.name)).toEqual(
			explorationsContract.map((c) => c.name)
		);
		expect(report.suites[10]?.results.map((r) => r.name)).toEqual(
			closeFeatureContract.map((c) => c.name)
		);
		expect(report.suites[11]?.results.map((r) => r.name)).toEqual(
			sweepMakerContract.map((c) => c.name)
		);
		expect(report.suites[12]?.results.map((r) => r.name)).toEqual(
			openItemsContract.map((c) => c.name)
		);
		expect(report.suites[13]?.results.map((r) => r.name)).toEqual(
			closeItemContract.map((c) => c.name)
		);
		expect(report.suites[14]?.results.map((r) => r.name)).toEqual(
			codeHostContract.map((c) => c.name)
		);
		expect(report.suites[15]?.results.map((r) => r.name)).toEqual(
			nightjarDraftsContract.map((c) => c.name)
		);
		expect(report.suites[16]?.results.map((r) => r.name)).toEqual(
			feedbackContract.map((c) => c.name)
		);
		expect(report.suites[17]?.results.map((r) => r.name)).toEqual(
			openPullsContract.map((c) => c.name)
		);
		expect(report.suites[18]?.results.map((r) => r.name)).toEqual(
			publishContract.map((c) => c.name)
		);
		expect(report.suites[19]?.results.map((r) => r.name)).toEqual(
			botPullsContract.map((c) => c.name)
		);
		expect(report.suites[20]?.results.map((r) => r.name)).toEqual(
			pullStateContract.map((c) => c.name)
		);
		expect(report.suites[21]?.results.map((r) => r.name)).toEqual(
			reviewThreadsContract.map((c) => c.name)
		);
		expect(report.suites[22]?.results.map((r) => r.name)).toEqual(
			commitChecksContract.map((c) => c.name)
		);
		expect(report.suites[23]?.results.map((r) => r.name)).toEqual(
			pushProtectionContract.map((c) => c.name)
		);
		expect(report.suites[24]?.results.map((r) => r.name)).toEqual(
			mergedPullsContract.map((c) => c.name)
		);
		expect(report.failed).toBe(0);
	});

	it('runs no feedback suite over a Code host without feedback and reply, as a module written before them', async () => {
		const reads: CodeHostHarness = async () => {
			const { codeHost, ...rest } = await fakeCodeHostHarness();
			const {
				feedback: _a,
				reply: _b,
				openPulls: _c,
				publish: _d,
				botPulls: _e,
				pullState: _f,
				postReview: _g,
				commitChecks: _h,
				mergedNightjarPulls: _i,
				pushProtection: _j,
				...only
			} = asFakeCodeHost(codeHost);
			return { ...rest, codeHost: only };
		};
		const report = await runContract({ codeHostHarness: reads });
		expect(report.suites.map((s) => s.title)).toEqual(['Code host', 'Code host Nightjar drafts']);
		expect(report.failed).toBe(0);
	});

	it('runs no nightjarDrafts suite over a Code host without the method, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { nightjarDrafts: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Code host',
			'Code host feedback',
			'Code host open pull requests',
			'Code host publish',
			'Code host bot pull requests',
			'Code host pull state',
			'Code host Review threads',
			'Code host commit checks',
			'Code host push protection',
			'Code host merged pull requests'
		]);
		expect(report.failed).toBe(0);
	});

	it('runs no openPulls suite over a Code host without the method, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { openPulls: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Code host',
			'Code host Nightjar drafts',
			'Code host feedback',
			'Code host publish',
			'Code host bot pull requests',
			'Code host pull state',
			'Code host Review threads',
			'Code host commit checks',
			'Code host push protection',
			'Code host merged pull requests'
		]);
		expect(report.failed).toBe(0);
	});

	it('runs no publish suite over a Code host without the method, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { publish: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Code host',
			'Code host Nightjar drafts',
			'Code host feedback',
			'Code host open pull requests',
			'Code host bot pull requests',
			'Code host pull state',
			'Code host Review threads',
			'Code host commit checks',
			'Code host push protection',
			'Code host merged pull requests'
		]);
		expect(report.failed).toBe(0);
	});

	it('names a publish that is wrong', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			return {
				...subject,
				codeHost: Object.assign(subject.codeHost, { publish: () => Promise.resolve() })
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite = report.suites.find((s) => s.title === 'Code host publish')?.results ?? [];
		expect(suite).toHaveLength(publishContract.length);
		expect(suite.filter((r) => !r.ok).map((r) => r.name)).toEqual(
			publishContract.map((c) => c.name)
		);
	});

	it('names an openPulls that is wrong', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			return {
				...subject,
				codeHost: Object.assign(subject.codeHost, { openPulls: () => Promise.resolve([]) })
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite =
			report.suites.find((s) => s.title === 'Code host open pull requests')?.results ?? [];
		expect(suite).toHaveLength(openPullsContract.length);
		expect(suite.every((r) => !r.ok)).toBe(true);
	});

	it('names a nightjarDrafts that is wrong', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			return {
				...subject,
				codeHost: Object.assign(subject.codeHost, { nightjarDrafts: () => Promise.resolve([]) })
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite = report.suites.find((s) => s.title === 'Code host Nightjar drafts')?.results ?? [];
		expect(suite).toHaveLength(nightjarDraftsContract.length);
		expect(suite.every((r) => !r.ok)).toBe(true);
	});

	it('fails the feedback suite for a harness without a bench', async () => {
		const bare: CodeHostHarness = async () => {
			const { bench: _bench, ...rest } = await fakeCodeHostHarness();
			return rest;
		};
		const report = await runContract({ codeHostHarness: bare });
		const feedback = report.suites.find((s) => s.title === 'Code host feedback')?.results ?? [];
		expect(feedback).toHaveLength(feedbackContract.length);
		expect(feedback.every((r) => !r.ok)).toBe(true);
		expect(feedback[0]?.error).toContain('the harness gives a bench');
	});

	it('runs no creation suite over a Tracker that makes no Features, as a module written before it', async () => {
		const reads: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const {
				createFeature: _a,
				createTicket: _b,
				block: _c,
				waitingOn: _d,
				featuresFrom: _e,
				assign: _f,
				trusts: _g,
				ticketCounts: _h,
				shelf: _i,
				statusNote: _j,
				referenced: _k,
				explorations: _l,
				closeFeature: _m,
				openItems: _n,
				closeItem: _o,
				...only
			} = asFakeTracker(tracker);
			return { ...rest, tracker: only };
		};
		const report = await runContract({ trackerHarness: reads });
		expect(report.suites.map((s) => s.title)).toEqual(['Tracker']);
		expect(report.failed).toBe(0);
	});

	it('runs no waitingOn suite over a Tracker without the method, and the creation suite still runs', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { waitingOn: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Tracker',
			'Tracker creation',
			'Tracker sources',
			'Tracker assign',
			'Tracker ticket counts',
			'Tracker shelf',
			'Tracker Status note',
			'Tracker referenced',
			'Tracker explorations',
			'Tracker close Feature',
			'Tracker Sweeps',
			'Tracker open items',
			'Tracker close item'
		]);
		expect(report.failed).toBe(0);
	});

	it('runs no shelf suite over a Tracker without the method, as a module written before it', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { shelf: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Tracker',
			'Tracker creation',
			'Tracker waiting on',
			'Tracker sources',
			'Tracker assign',
			'Tracker ticket counts',
			'Tracker Status note',
			'Tracker referenced',
			'Tracker explorations',
			'Tracker close Feature',
			'Tracker Sweeps',
			'Tracker open items',
			'Tracker close item'
		]);
		expect(report.failed).toBe(0);
	});

	it('runs no Status note suite over a Tracker without statusNote, as a module written before it', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { statusNote: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Tracker Status note');
		expect(report.failed).toBe(0);
	});

	it('runs no referenced suite over a Tracker without referenced, as a module written before it', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { referenced: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Tracker referenced');
		expect(report.failed).toBe(0);
	});

	it('runs no explorations suite over a Tracker without explorations, as a module written before it', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { explorations: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Tracker explorations');
		expect(report.failed).toBe(0);
	});

	it('names an explorations that gives every item, or none', async () => {
		const wrong =
			(answer: (fake: FakeTracker) => FakeTracker['explorations']): TrackerHarness =>
			async (world) => {
				const subject = await fakeTrackerHarness(world);
				const fake = asFakeTracker(subject.tracker);
				return { ...subject, tracker: Object.assign(fake, { explorations: answer(fake) }) };
			};
		const failing = async (harness: TrackerHarness) => {
			const report = await runContract({ trackerHarness: harness });
			const suite = report.suites.find((s) => s.title === 'Tracker explorations')?.results ?? [];
			expect(suite).toHaveLength(explorationsContract.length);
			return suite.filter((r) => !r.ok).map((r) => r.name);
		};
		const everyone = wrong(
			(fake) => () =>
				Promise.resolve(
					[...fake.items.values()].map((i) => ({
						id: i.id,
						title: i.title,
						createdAt: '2026-10-30T08:00:00.000Z'
					}))
				)
		);
		expect(await failing(everyone)).toHaveLength(explorationsContract.length);
		const nothing = wrong(() => () => Promise.resolve([]));
		expect(await failing(nothing)).toHaveLength(explorationsContract.length);
	});

	it('names a referenced that gives every other item, or none', async () => {
		const wrong =
			(answer: (fake: FakeTracker) => FakeTracker['referenced']): TrackerHarness =>
			async (world) => {
				const subject = await fakeTrackerHarness(world);
				const fake = asFakeTracker(subject.tracker);
				return { ...subject, tracker: Object.assign(fake, { referenced: answer(fake) }) };
			};
		const failing = async (harness: TrackerHarness) => {
			const report = await runContract({ trackerHarness: harness });
			const suite = report.suites.find((s) => s.title === 'Tracker referenced')?.results ?? [];
			expect(suite).toHaveLength(referencedContract.length);
			return suite.filter((r) => !r.ok).map((r) => r.name);
		};
		const everything = wrong(
			(fake) => (id) => Promise.resolve([...fake.items.values()].filter((i) => i.id !== id))
		);
		// the case of an unreadable reference is the one it passes: its world holds nothing else
		expect(await failing(everything)).toHaveLength(referencedContract.length - 1);
		const nothing = wrong(() => () => Promise.resolve([]));
		expect(await failing(nothing)).toHaveLength(referencedContract.length);
	});

	it('runs no close Feature suite over a Tracker without closeFeature, as a module written before it', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { closeFeature: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Tracker close Feature');
		expect(report.failed).toBe(0);
	});

	it('names a closeFeature that closes nothing', async () => {
		const failing = async (
			wrong: (fake: FakeTracker) => FakeTracker['closeFeature']
		): Promise<string[]> => {
			const broken: TrackerHarness = async (world) => {
				const subject = await fakeTrackerHarness(world);
				const fake = asFakeTracker(subject.tracker);
				return { ...subject, tracker: Object.assign(fake, { closeFeature: wrong(fake) }) };
			};
			const report = await runContract({ trackerHarness: broken });
			const suite = report.suites.find((s) => s.title === 'Tracker close Feature')?.results ?? [];
			return suite.filter((r) => !r.ok).map((r) => r.name);
		};
		const nothing = () => () => Promise.resolve();
		expect(await failing(nothing)).toEqual(closeFeatureContract.slice(0, 2).map((c) => c.name));
	});

	it('names an openItems that lists nothing, trusts everyone or leaves out the comments of people it does not trust', async () => {
		// the fake's own list, each item changed by `wrong`
		const failing = async (wrong: (item: OpenItem) => OpenItem[]): Promise<string[]> => {
			const broken: TrackerHarness = async (world) => {
				const subject = await fakeTrackerHarness(world);
				const fake = asFakeTracker(subject.tracker);
				const own = fake.openItems;
				const openItems = async () => (await own()).flatMap(wrong);
				return { ...subject, tracker: Object.assign(fake, { openItems }) };
			};
			const report = await runContract({ trackerHarness: broken });
			const suite = report.suites.find((s) => s.title === 'Tracker open items')?.results ?? [];
			expect(suite).toHaveLength(openItemsContract.length);
			return suite.filter((r) => !r.ok).map((r) => r.name);
		};
		expect(await failing(() => [])).toHaveLength(openItemsContract.length);
		expect(await failing((i) => [{ ...i, trusted: true }])).toEqual([openItemsContract[1]?.name]);
		expect(await failing((i) => [{ ...i, comments: i.comments.filter((c) => c.trusted) }])).toEqual(
			[openItemsContract[1]?.name]
		);
	});

	it('runs no open items suite over a Tracker without openItems, as a module written before it', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { openItems: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Tracker open items');
		expect(report.failed).toBe(0);
	});

	it('runs no close item suite over a Tracker without closeItem, as a module written before it', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { closeItem: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Tracker close item');
		expect(report.failed).toBe(0);
	});

	it('names a closeItem that closes nothing, or closes as done alone', async () => {
		const failing = async (
			wrong: (fake: FakeTracker) => FakeTracker['closeItem']
		): Promise<string[]> => {
			const broken: TrackerHarness = async (world) => {
				const subject = await fakeTrackerHarness(world);
				const fake = asFakeTracker(subject.tracker);
				return { ...subject, tracker: Object.assign(fake, { closeItem: wrong(fake) }) };
			};
			const report = await runContract({ trackerHarness: broken });
			const suite = report.suites.find((s) => s.title === 'Tracker close item')?.results ?? [];
			return suite.filter((r) => !r.ok).map((r) => r.name);
		};
		const named = (...at: number[]) => at.map((i) => closeItemContract[i]?.name);
		expect(await failing(() => () => Promise.resolve())).toEqual(named(0, 1));
		const doneOnly = (fake: FakeTracker) => {
			const own = fake.closeItem;
			return (id: string, as: 'done' | 'not planned') =>
				as === 'done' ? own(id, as) : Promise.resolve();
		};
		expect(await failing(doneOnly)).toEqual(named(1));
	});

	it('names a statusNote that adds a new comment each time, or edits a comment that is not its own', async () => {
		const changed =
			(wrong: (fake: FakeTracker) => FakeTracker['statusNote']): TrackerHarness =>
			async (world) => {
				const subject = await fakeTrackerHarness(world);
				const fake = asFakeTracker(subject.tracker);
				return { ...subject, tracker: Object.assign(fake, { statusNote: wrong(fake) }) };
			};
		const failing = async (harness: TrackerHarness) => {
			const report = await runContract({ trackerHarness: harness });
			const suite = report.suites.find((s) => s.title === 'Tracker Status note')?.results ?? [];
			expect(suite).toHaveLength(statusNoteContract.length);
			return suite.filter((r) => !r.ok).map((r) => r.name);
		};
		const appends = changed((fake) => (id, body) => fake.comment(id, body).then(() => undefined));
		expect(await failing(appends)).toEqual(statusNoteContract.slice(1).map((c) => c.name));
		// the first marked comment, whoever wrote it
		const anyone = changed((fake) => (id, body) => {
			const item = fake.items.get(id);
			const at = item?.comments.findIndex((c) => isStatusNote(c.body)) ?? -1;
			const found = item?.comments[at];
			if (item === undefined || found === undefined) {
				return fake.comment(id, body).then(() => undefined);
			}
			fake.items.set(id, { ...item, comments: item.comments.with(at, { ...found, body }) });
			return Promise.resolve();
		});
		expect(await failing(anyone)).toEqual([statusNoteContract[3]?.name]);
	});

	it('names a shelf that lists the oldest first, counts only those listed, or lists nothing', async () => {
		// the fake's own shelf, its answer changed by `wrong`
		const changed =
			(wrong: (shelf: FakeTracker['shelf']) => FakeTracker['shelf']): TrackerHarness =>
			async (world) => {
				const subject = await fakeTrackerHarness(world);
				const fake = asFakeTracker(subject.tracker);
				return { ...subject, tracker: Object.assign(fake, { shelf: wrong(fake.shelf) }) };
			};
		const failing = async (harness: TrackerHarness) => {
			const report = await runContract({ trackerHarness: harness });
			const suite = report.suites.find((s) => s.title === 'Tracker shelf')?.results ?? [];
			expect(suite).toHaveLength(shelfContract.length);
			return suite.filter((r) => !r.ok).map((r) => r.name);
		};
		const oldestFirst = changed((shelf) => async (person, max) => {
			const all = await shelf(person, Infinity);
			return { features: [...all.features].reverse().slice(0, max), total: all.total };
		});
		expect(await failing(oldestFirst)).toEqual(
			expect.arrayContaining([shelfContract[1]?.name, shelfContract[2]?.name])
		);
		const countsListed = changed((shelf) => async (person, max) => {
			const got = await shelf(person, max);
			return { ...got, total: got.features.length };
		});
		expect(await failing(countsListed)).toEqual([shelfContract[2]?.name]);
		const empty = changed(() => () => Promise.resolve({ features: [], total: 0 }));
		// only the case of a person with no Features passes
		expect(await failing(empty)).toHaveLength(shelfContract.length - 1);
	});

	it('runs no sources suite over a Tracker without featuresFrom', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { featuresFrom: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Tracker',
			'Tracker creation',
			'Tracker waiting on',
			'Tracker assign',
			'Tracker ticket counts',
			'Tracker shelf',
			'Tracker Status note',
			'Tracker referenced',
			'Tracker explorations',
			'Tracker close Feature',
			'Tracker Sweeps',
			'Tracker open items',
			'Tracker close item'
		]);
		expect(report.failed).toBe(0);
	});

	it('runs no assign suite over a Tracker without assign', async () => {
		const lacks: TrackerHarness = async (world) => {
			const { tracker, ...rest } = await fakeTrackerHarness(world);
			const { assign: _gone, ...without } = asFakeTracker(tracker);
			return { ...rest, tracker: without };
		};
		const report = await runContract({ trackerHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Tracker assign');
		expect(report.failed).toBe(0);
	});

	it('names an assign or trusts that is wrong', async () => {
		const wrong: TrackerHarness = async (world) => {
			const subject = await fakeTrackerHarness(world);
			return {
				...subject,
				tracker: Object.assign(subject.tracker, {
					assign: () => Promise.resolve(),
					trusts: () => Promise.resolve(true)
				})
			};
		};
		const report = await runContract({ trackerHarness: wrong });
		const failing = report.suites.find((s) => s.title === 'Tracker assign')?.results ?? [];
		expect(failing.filter((r) => !r.ok).map((r) => r.name)).toEqual(
			assignContract.map((c) => c.name)
		);
	});

	it('names a featuresFrom that is wrong', async () => {
		const wrong: TrackerHarness = async (world) => {
			const subject = await fakeTrackerHarness(world);
			return {
				...subject,
				tracker: Object.assign(subject.tracker, { featuresFrom: () => Promise.resolve([]) })
			};
		};
		const report = await runContract({ trackerHarness: wrong });
		const failing = report.suites.find((s) => s.title === 'Tracker sources')?.results ?? [];
		expect(failing.filter((r) => !r.ok).map((r) => r.name)).toEqual([
			sourcesContract[0]?.name,
			sourcesContract[2]?.name
		]);
	});

	it('names a waitingOn that is wrong', async () => {
		const wrong: TrackerHarness = async (world) => {
			const subject = await fakeTrackerHarness(world);
			return {
				...subject,
				tracker: Object.assign(subject.tracker, { waitingOn: () => Promise.resolve([]) })
			};
		};
		const report = await runContract({ trackerHarness: wrong });
		const failing = report.suites.find((s) => s.title === 'Tracker waiting on')?.results ?? [];
		expect(failing.every((r) => !r.ok)).toBe(true);
		expect(failing).toHaveLength(waitingOnContract.length);
	});

	it('names a ticketCounts that miscounts or drops a Feature', async () => {
		const wrong = (answer: () => Map<string, { total: number; closed: number } | null>) => {
			const harness: TrackerHarness = async (world) => {
				const subject = await fakeTrackerHarness(world);
				return {
					...subject,
					tracker: Object.assign(subject.tracker, { ticketCounts: () => Promise.resolve(answer()) })
				};
			};
			return harness;
		};
		for (const answer of [
			() => new Map<string, { total: number; closed: number } | null>(),
			() => new Map([['1', { total: 9, closed: 9 }]])
		]) {
			const report = await runContract({ trackerHarness: wrong(answer) });
			const suite = report.suites.find((s) => s.title === 'Tracker ticket counts')?.results ?? [];
			expect(suite.filter((r) => !r.ok).length).toBeGreaterThan(0);
		}
	});

	it('runs no botPulls suite over a Code host without the method, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { botPulls: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Code host',
			'Code host Nightjar drafts',
			'Code host feedback',
			'Code host open pull requests',
			'Code host publish',
			'Code host pull state',
			'Code host Review threads',
			'Code host commit checks',
			'Code host push protection',
			'Code host merged pull requests'
		]);
		expect(report.failed).toBe(0);
	});

	it('runs no pullState suite over a Code host without the method, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { pullState: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Code host',
			'Code host Nightjar drafts',
			'Code host feedback',
			'Code host open pull requests',
			'Code host publish',
			'Code host bot pull requests',
			'Code host Review threads',
			'Code host commit checks',
			'Code host push protection',
			'Code host merged pull requests'
		]);
		expect(report.failed).toBe(0);
	});

	it('runs no reviewThreads suite over a Code host without postReview, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { postReview: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Code host Review threads');
		expect(report.failed).toBe(0);
	});

	it('runs no commitChecks suite over a Code host without the method, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { commitChecks: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Code host commit checks');
		expect(report.failed).toBe(0);
	});

	it('runs no releaseState suite unless the harness gives a release world, as a module written before it', async () => {
		// the fake Code host has releaseState, and its harness gives no release world
		const report = await runContract({ codeHostHarness: fakeCodeHostHarness });
		expect(report.suites.map((s) => s.title)).not.toContain('Code host release state');
		expect(report.failed).toBe(0);
	});

	it('names a releaseState that says in release for every pull request as failed, once the harness gives a release world', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const done = () => Promise.resolve();
			return {
				...subject,
				release: { cut: done, commit: done, pick: done },
				codeHost: Object.assign(subject.codeHost, {
					releaseState: () => Promise.resolve<ReleaseState>('in release')
				})
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite = report.suites.find((s) => s.title === 'Code host release state')?.results ?? [];
		expect(suite).toHaveLength(releaseStateContract.length);
		expect(suite.filter((r) => !r.ok).map((r) => r.name)).toContain(
			'says no release branch for a merged pull request when the repo has none'
		);
		expect(suite.filter((r) => r.ok).length).toBeGreaterThan(0);
	});

	it('names a commitChecks that never reads a commit as failed', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			return {
				...subject,
				codeHost: Object.assign(subject.codeHost, { commitChecks: () => Promise.resolve('passed') })
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite = report.suites.find((s) => s.title === 'Code host commit checks')?.results ?? [];
		expect(suite).toHaveLength(commitChecksContract.length);
		expect(suite.filter((r) => !r.ok).map((r) => r.name)).toEqual([
			'says none for a commit no check has run on',
			'says failed for a commit with a check that finished red',
			'says pending for a commit whose checks have not all finished',
			'reads the commit it is given, not another',
			'follows the commit as its checks go on, and when they are run again'
		]);
	});

	it('runs no pushProtection suite over a Code host without the method, as a module written before it', async () => {
		const lacks: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const { pushProtection: _gone, ...without } = asFakeCodeHost(subject.codeHost);
			return { ...subject, codeHost: without };
		};
		const report = await runContract({ codeHostHarness: lacks });
		expect(report.suites.map((s) => s.title)).not.toContain('Code host push protection');
		expect(report.failed).toBe(0);
	});

	it('names a pushProtection that always says yes as failed', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			return {
				...subject,
				codeHost: Object.assign(subject.codeHost, { pushProtection: () => Promise.resolve('yes') })
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite = report.suites.find((s) => s.title === 'Code host push protection')?.results ?? [];
		expect(suite).toHaveLength(pushProtectionContract.length);
		expect(suite.filter((r) => !r.ok).map((r) => r.name)).toEqual([
			'says no for a repo whose push protection is off',
			'says unknown for a repo whose settings the Code host does not show it',
			'follows the setting as it is turned on and off'
		]);
	});

	it('names a postReview that puts every issue in the top text', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			const host = asFakeCodeHost(subject.codeHost);
			const post = host.postReview;
			return {
				...subject,
				codeHost: Object.assign(host, {
					postReview: (pull: Pull, review: Review) =>
						post(pull, {
							...review,
							issues: review.issues.map(({ file, problem, fix }) => ({ file, problem, fix }))
						})
				})
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite = report.suites.find((s) => s.title === 'Code host Review threads')?.results ?? [];
		expect(suite).toHaveLength(reviewThreadsContract.length);
		expect(suite.filter((r) => !r.ok).length).toBeGreaterThan(0);
	});

	it('names a pullState that is wrong', async () => {
		const wrong: CodeHostHarness = async () => {
			const subject = await fakeCodeHostHarness();
			return {
				...subject,
				codeHost: Object.assign(subject.codeHost, {
					pullState: () => Promise.resolve({ merged: true, commits: [] })
				})
			};
		};
		const report = await runContract({ codeHostHarness: wrong });
		const suite = report.suites.find((s) => s.title === 'Code host pull state')?.results ?? [];
		expect(suite).toHaveLength(pullStateContract.length);
		expect(suite.filter((r) => !r.ok).length).toBeGreaterThan(0);
	});

	it('runs only the suite whose harness the module exports', async () => {
		const report = await runContract({ codeHostHarness: fakeCodeHostHarness });
		expect(report.suites.map((s) => s.title)).toEqual([
			'Code host',
			'Code host Nightjar drafts',
			'Code host feedback',
			'Code host open pull requests',
			'Code host publish',
			'Code host bot pull requests',
			'Code host pull state',
			'Code host Review threads',
			'Code host commit checks',
			'Code host push protection',
			'Code host merged pull requests'
		]);
	});

	it('names each behaviour that fails, with why, and keeps going', async () => {
		const report = await runContract({ trackerHarness: forgetful });
		const failing = report.suites[0]?.results.filter((r) => !r.ok) ?? [];
		// comments as the signed-in person also reads who that is
		expect(failing.map((r) => r.name)).toEqual([
			'names the signed-in person',
			'comments as the signed-in person, below the comments already there, with the body unchanged'
		]);
		expect(failing[0]?.error).toContain('Expected values to be strictly equal');
		expect(report.failed).toBe(2);
		expect(report.total).toBe(
			trackerContract.length +
				featureWriterContract.length +
				waitingOnContract.length +
				sourcesContract.length +
				assignContract.length +
				ticketCountsContract.length +
				shelfContract.length +
				statusNoteContract.length +
				referencedContract.length +
				explorationsContract.length +
				closeFeatureContract.length +
				sweepMakerContract.length +
				openItemsContract.length +
				closeItemContract.length
		);
		const text = formatReport(report);
		expect(text).toContain('FAIL  names the signed-in person');
		expect(text).toContain('ok    lists the open Features assigned to a person');
		expect(text).toContain(`2 of ${String(report.total)} behaviours fail.`);
	});

	it('counts a harness that throws as a failure of the behaviour it was building for', async () => {
		const report = await runContract({
			trackerHarness: () => Promise.reject(new Error('no server to reach'))
		});
		expect(report.failed).toBe(trackerContract.length);
		expect(formatReport(report)).toContain('no server to reach');
	});

	it('refuses a module that exports no harness, saying which exports it looks for', async () => {
		await expect(runContract({ other: 1 })).rejects.toThrow(ContractRefusal);
		await expect(runContract({ other: 1 })).rejects.toThrow(
			'exports neither trackerHarness nor codeHostHarness'
		);
	});

	it('refuses a harness that is not a function', async () => {
		await expect(runContract({ trackerHarness: {} })).rejects.toThrow(
			'exports trackerHarness, which is not a function'
		);
	});
});
