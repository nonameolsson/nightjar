// How a copy stands against the record it carries: untouched, edited, or with nothing to tell by.
import { describe, expect, it } from 'vitest';
import { hashOf, runningRelease, standingOf, type Recorded } from './stamp.js';

const body = 'one\ntwo\n';
const recorded = (over: Partial<Recorded> = {}): Recorded => ({
	release: '0.0.1',
	hash: hashOf(body),
	body,
	closed: true,
	...over
});

describe('hashOf', () => {
	it('reads other line ends as the same text', () => {
		expect(hashOf('one\r\ntwo\r\n')).toBe(hashOf(body));
		expect(hashOf('one\n')).not.toBe(hashOf(body));
	});
});

describe('standingOf', () => {
	it('tells an untouched copy from an edited one', () => {
		expect(standingOf(recorded())).toMatchObject({ kind: 'untouched', older: true, newer: false });
		expect(standingOf(recorded({ body: 'mine\n' }))).toMatchObject({ kind: 'edited' });
	});

	it('takes a copy of this release for neither older nor newer', () => {
		expect(standingOf(recorded({ release: runningRelease() }))).toMatchObject({
			older: false,
			newer: false
		});
	});

	it('says a later release is newer', () => {
		expect(standingOf(recorded({ release: '99.0.0' }))).toMatchObject({
			older: false,
			newer: true
		});
	});

	it.each([
		['no release', { release: null }, 'no-stamp'],
		['no hash', { hash: null }, 'no-stamp'],
		['no end', { closed: false }, 'no-end']
	])('cannot tell for a copy with %s', (_what, over, unmarked) => {
		expect(standingOf(recorded(over))).toMatchObject({ kind: 'unmarked', unmarked });
	});
});
