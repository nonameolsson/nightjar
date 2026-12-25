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
