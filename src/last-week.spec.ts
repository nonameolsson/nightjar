import { describe, expect, it } from 'vitest';
import { lastWeek, NO_WEEK, weekOf, type WeekSource } from './last-week.js';

// Fri 30 Oct 2026, 09:00 local: the week is Sat 24 Oct 00:00 up to Sat 31 Oct 00:00
const now = new Date(2026, 9, 30, 9, 0);
const local = (day: number, hour = 12, month = 9) => new Date(2026, month, day, hour, 0);

const source = (parts: Partial<WeekSource>): WeekSource => ({
	sessions: [],
	builds: [],
	faults: [],
	...parts
});

// a Build of a Feature that ended at a moment
const ended = (feature: string, state: WeekSource['builds'][number]['state'], at: Date) => ({
	feature,
	state,
	endedAt: at.toISOString()
});

describe('the last seven days', () => {
	it('is today and the six local days before it, midnight to midnight', () => {
		const { from, until } = weekOf(now);
		expect(new Date(from)).toEqual(local(24, 0));
		expect(new Date(until)).toEqual(local(31, 0));
	});

	it('counts nothing for nothing', () => {
		expect(lastWeek(source({}), now)).toEqual(NO_WEEK);
	});

	it('sums the Sessions of the seven local days and no others', () => {
		const session = (at: Date, costUsd: number) => ({ at: at.getTime(), costUsd });
		const week = lastWeek(
			source({
				sessions: [
					// the evening before the week, and the morning after it
					session(local(23, 23), 100),
					session(local(31, 0), 200),
					session(local(24, 0), 1),
					session(local(27), 2),
					session(local(30, 23), 4),
					// a line whose time does not read
					{ at: Number.NaN, costUsd: 400 }
				]
			}),
			now
		);
		expect(week.spentUsd).toBe(7);
	});

	it('counts a Feature once, by how its Builds last ended in the week', () => {
		const week = lastWeek(
			source({
				builds: [
					// failed and then mended: a completion
					ended('1', 'failed', local(25)),
					ended('1', 'draftOpened', local(26)),
					// completed and then failed again
					ended('2', 'draftOpened', local(25)),
					ended('2', 'failed', local(28)),
					ended('3', 'draftOpened', local(29)),
					ended('4', 'failed', local(29)),
					// before the week
					ended('5', 'draftOpened', local(23, 23)),
					// a Feature whose earlier Build is outside the week keeps only its Build inside it
					ended('6', 'failed', local(20)),
					ended('6', 'draftOpened', local(30, 8))
				]
			}),
			now
		);
		expect(week.completed).toBe(3);
		expect(week.failed).toBe(2);
	});

	it('counts Draft opened, Failed and Handed back Builds, and leaves out Stopped, Paused and Building ones', () => {
		const week = lastWeek(
			source({
				builds: [
					ended('1', 'draftOpened', local(25)),
					ended('2', 'failed', local(25)),
					ended('3', 'handedBack', local(25)),
					ended('4', 'stopped', local(25)),
					ended('5', 'paused', local(25)),
					{ feature: '6', state: 'building', endedAt: null },
					// a Build whose time does not read is in no week
					{ feature: '7', state: 'draftOpened', endedAt: null },
					{ feature: '8', state: 'draftOpened', endedAt: 'not a time' }
				]
			}),
			now
		);
		expect([week.completed, week.failed, week.handed]).toEqual([1, 1, 1]);
	});

	it('counts a Stopped or Paused Build after a result as no change to it', () => {
		const week = lastWeek(
			source({
				builds: [
					ended('1', 'draftOpened', local(25)),
					ended('1', 'stopped', local(27)),
					ended('2', 'failed', local(25)),
					ended('2', 'paused', local(27))
				]
			}),
			now
		);
		expect([week.completed, week.failed]).toEqual([1, 1]);
	});

	it('counts a Feature by its latest Build in the week, whatever order the Builds come in', () => {
		const week = lastWeek(
			source({
				builds: [
					ended('1', 'failed', local(28)),
					ended('1', 'draftOpened', local(25)),
					ended('2', 'draftOpened', local(26))
				]
			}),
			now
		);
		expect(week.completed).toBe(1);
		expect(week.failed).toBe(1);
	});

	it('counts a fault that no Logbook holds, once', () => {
		const week = lastWeek(
			source({
				builds: [ended('1', 'draftOpened', local(25))],
				faults: [
					{ feature: '2', at: local(26).toISOString() },
					{ feature: '2', at: local(26).toISOString() },
					// before the week
					{ feature: '3', at: local(23, 23).toISOString() }
				]
			}),
			now
		);
		expect([week.completed, week.failed]).toEqual([1, 1]);
	});

	it('counts the Features handed back, a Feature once however many of its Builds were', () => {
		const week = lastWeek(
			source({
				builds: [
					ended('1', 'handedBack', local(25)),
					ended('1', 'handedBack', local(26)),
					ended('2', 'handedBack', local(30, 1)),
					ended('3', 'handedBack', local(23, 23)),
					{ feature: '4', state: 'handedBack', endedAt: 'not a time' }
				]
			}),
			now
		);
		expect(week.handed).toBe(2);
	});

	it('counts a Feature that failed as failed alone, though a Build of it was handed back too', () => {
		const week = lastWeek(
			source({
				builds: [
					ended('1', 'handedBack', local(27)),
					ended('1', 'failed', local(28)),
					ended('2', 'handedBack', local(28))
				]
			}),
			now
		);
		expect([week.failed, week.handed]).toEqual([1, 1]);
	});

	it('counts the local day, across the month boundary', () => {
		const early = new Date(2026, 10, 2, 8, 0);
		const week = lastWeek(
			source({
				sessions: [
					{ at: new Date(2026, 9, 27, 12).getTime(), costUsd: 1 },
					{ at: new Date(2026, 9, 26, 12).getTime(), costUsd: 10 }
				]
			}),
			early
		);
		// Nov 2 reaches back to Oct 27
		expect(week.spentUsd).toBe(1);
	});
});
