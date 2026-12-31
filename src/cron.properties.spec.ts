import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cronFault, nextDue, parseCron } from './cron.js';
import { holds } from './fakes/property.js';

// one place of a cron field, in each form it may take
const place = (min: number, max: number) => {
	const value = fc.integer({ min, max });
	const range = fc.tuple(value, value).map(([a, b]) => [Math.min(a, b), Math.max(a, b)].join('-'));
	return fc
		.tuple(
			fc.oneof(fc.constant('*'), range, value.map(String)),
			fc.option(fc.integer({ min: 1, max }))
		)
		.map(([at, step]) => (step === null ? at : `${at}/${String(step)}`));
};
const field = (min: number, max: number) =>
	fc.oneof(
		fc.constant('*'),
		fc.array(place(min, max), { minLength: 1, maxLength: 3 }).map((places) => places.join(','))
	);
const expression = fc
	.tuple(field(0, 59), field(0, 23), field(1, 31), field(1, 12), field(0, 7))
	.map((fields) => fields.join(' '))
	.filter((text) => cronFault(text) === null);
const moment = fc.date({
	min: new Date(2026, 0, 1),
	max: new Date(2034, 0, 1),
	noInvalidDate: true
});
// a minute of the machine's clock, and a cron time that names it: each field is the minute's own value after others
const among = (min: number, max: number, value: number) =>
	fc.oneof(
		fc.constant('*'),
		fc
			.array(place(min, max), { maxLength: 3 })
			.map((others) => [...others, String(value)].join(','))
	);
const named = fc
	.date({ min: new Date(2026, 0, 1), max: new Date(2030, 0, 1), noInvalidDate: true })
	.map((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()))
	.chain((at) =>
		fc
			.tuple(
				among(0, 59, at.getMinutes()),
				among(0, 23, at.getHours()),
				among(1, 31, at.getDate()),
				among(1, 12, at.getMonth() + 1),
				among(0, 7, at.getDay())
			)
			.map((fields) => ({ at, text: fields.join(' ') }))
	);

describe('nextDue, for any cron time and any moment', () => {
	it('is later than the moment, on the minute, at an hour, minute and month the time names', async () => {
		await holds(
			fc.property(expression, moment, (text, after) => {
				const cron = parseCron(text);
				const at = nextDue(cron, after);
				if (at === null) throw new Error('a time that comes due has a next one');
				expect(at.getTime()).toBeGreaterThan(after.getTime());
				expect([at.getSeconds(), at.getMilliseconds()]).toEqual([0, 0]);
				expect(cron.minutes).toContain(at.getMinutes());
				expect(cron.hours).toContain(at.getHours());
				expect(cron.months).toContain(at.getMonth() + 1);
			})
		);
	});

	it('skips no time: from just before a moment the time names it gives that moment, and from the moment itself a later one', async () => {
		await holds(
			fc.property(named, ({ text, at }) => {
				const cron = parseCron(text);
				expect(nextDue(cron, new Date(at.getTime() - 1))).toEqual(at);
				expect(nextDue(cron, at)?.getTime()).toBeGreaterThan(at.getTime());
			})
		);
	});
});

// A date that must also fall on a weekday: the rare ones, years apart. One of the two day fields has to start with `*` for that, so `*/31` (the 1st) and `*/7` (Sunday) lead a list, or stand alone.
const listed = (of: fc.Arbitrary<number>) => fc.uniqueArray(of, { minLength: 1, maxLength: 3 });
const starred = (star: string, star1: number, of: fc.Arbitrary<number>) =>
	fc.oneof(
		listed(of).map((list) => ({ text: list.join(','), values: list })),
		fc
			.uniqueArray(of, { maxLength: 2 })
			.map((list) => ({ text: [star, ...list].join(','), values: [star1, ...list] }))
	);
const rareDate = fc
	.record({
		day: starred('*/31', 1, fc.oneof(fc.constantFrom(29, 30, 31), fc.integer({ min: 1, max: 31 }))),
		months: listed(fc.oneof(fc.constant(2), fc.integer({ min: 1, max: 12 }))),
		weekday: starred('*/7', 0, fc.integer({ min: 0, max: 7 }))
	})
	.filter(({ day, weekday }) => day.text.startsWith('*') || weekday.text.startsWith('*'))
	.map(({ day, months, weekday }) => ({
		// noon, which no clock skips
		text: `0 12 ${day.text} ${months.join(',')} ${weekday.text}`,
		days: day.values,
		months,
		weekdays: weekday.values.map((n) => n % 7)
	}));
// across 2100, 2200 and 2300, which have no 29 February
const year = fc.oneof(
	fc.integer({ min: 2026, max: 2430 }),
	fc.constantFrom(2088, 2096, 2099, 2100, 2196, 2296)
);
// any moment, or one on a date the time names, just before noon, at it or just after
const momentFor = (days: number[], months: number[]) =>
	fc.oneof(
		fc.date({ min: new Date(2026, 0, 1), max: new Date(2430, 0, 1), noInvalidDate: true }),
		fc
			.tuple(year, fc.constantFrom(...months), fc.constantFrom(...days), fc.constantFrom(-1, 0, 1))
			.map(([y, month, day, ms]) => new Date(y, month - 1, day, 12, 0, 0, ms))
	);
// the most days each month ever has
const LONGEST = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const exists = (days: number[], months: number[]) =>
	months.some((month) => days.some((day) => day <= (LONGEST[month - 1] ?? 0)));

describe('a date that must fall on a weekday, however rare', () => {
	it('is refused exactly when no year has the date', async () => {
		await holds(
			fc.property(rareDate, ({ text, days, months }) => {
				const fault = cronFault(text);
				if (exists(days, months)) expect(fault).toBeNull();
				else expect(fault).toMatch(/never comes due/);
			}),
			2_000
		);
	});

	it('comes due next on the first such date of the calendar after any moment', async () => {
		await holds(
			fc.property(
				rareDate
					.filter(({ days, months }) => exists(days, months))
					.chain((time) => fc.tuple(fc.constant(time), momentFor(time.days, time.months))),
				([{ text, days, months, weekdays }, after]) => {
					// year by year rather than day by day: each named date of a year, where the year has it
					const inYear = (y: number) =>
						months
							.flatMap((month) => days.map((day) => ({ month, at: [y, month - 1, day] as const })))
							.map(({ month, at }) => ({ month, at: new Date(...at, 12, 0) }))
							.filter(({ month, at }) => at.getMonth() === month - 1)
							.map(({ at }) => at)
							.filter((at) => weekdays.includes(at.getDay()) && at.getTime() > after.getTime())
							.sort((a, b) => a.getTime() - b.getTime());
					let first: Date | undefined;
					for (let y = after.getFullYear(); first === undefined && y < 2500; y += 1) {
						first = inYear(y)[0];
					}
					expect(first).toBeDefined();
					expect(nextDue(parseCron(text), after)).toEqual(first);
				}
			),
			2_000
		);
	});
});

describe('cronFault, for any text', () => {
	it('names a fault or finds none, and never throws', async () => {
		const characters = fc.constantFrom(...Array.from('0123456789*/,-@ a\té'));
		await holds(
			fc.property(fc.oneof(fc.string(), fc.string({ unit: characters })), (text) => {
				const fault = cronFault(text);
				if (fault !== null) expect(fault).not.toBe('');
			})
		);
	});
});
