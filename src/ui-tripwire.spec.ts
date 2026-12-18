import { describe, expect, it } from 'vitest';
import type { LatestBuild } from './builds.js';
import { caller, TRIPWIRE_PATH, tripwireCallEntry, tripwireCallInput } from './ui-tripwire.js';

// a hand-back of the Review's question first, then a Tripwire on package.json at blob-1 (#1328's facts)
const handed: Pick<LatestBuild, 'state' | 'handBackSteps'> = {
	state: 'handedBack',
	handBackSteps: [
		{ cause: 'review', issues: [0] },
		{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'blob-1' }] }
	]
};
const AT = '2026-12-18T12:00:00.000Z';

describe('a call posted from the Feature page', () => {
	it('reads the file and the call from the JSON the press sends, and nothing else', () => {
		expect(tripwireCallInput('{"file":"package.json","call":"keep"}')).toEqual({
			file: 'package.json',
			call: 'keep'
		});
		expect(tripwireCallInput('{"file":"a b.json","call":"undo"}')).toEqual({
			file: 'a b.json',
			call: 'undo'
		});
		for (const raw of [
			'not json',
			'null',
			'{"file":"package.json"}',
			'{"file":"package.json","call":"delete"}',
			'{"file":"","call":"keep"}',
			'{"file":3,"call":"keep"}'
		])
			expect(tripwireCallInput(raw)).toBeNull();
	});

	it('is posted to the Feature’s own path', () => {
		expect(TRIPWIRE_PATH.exec('/features/12/tripwire')?.[1]).toBe('12');
		expect(TRIPWIRE_PATH.test('/features/12/reply')).toBe(false);
	});
});

describe('the Logbook entry of a call', () => {
	it('records the file, the content id the hand-back recorded, the call, who made it and when', () => {
		expect(
			tripwireCallEntry('8', handed, { file: 'package.json', call: 'keep' }, 'ann', AT)
		).toEqual({
			entry: {
				kind: 'tripwireCall',
				file: 'package.json',
				content: 'blob-1',
				call: 'keep',
				by: 'ann',
				at: AT,
				feature: '8'
			}
		});
	});

	it('refuses a file no Tripwire step of the latest hand-back names, and a Feature not handed back', () => {
		const refused = {
			status: 409,
			body: { ok: false, why: 'the last build asks nothing of this file; open the page again' }
		};
		expect(
			tripwireCallEntry('8', handed, { file: 'factory.json', call: 'keep' }, 'ann', AT)
		).toEqual(refused);
		expect(
			tripwireCallEntry(
				'8',
				{ ...handed, state: 'building' },
				{ file: 'package.json', call: 'undo' },
				'ann',
				AT
			)
		).toEqual(refused);
		expect(tripwireCallEntry('8', null, { file: 'package.json', call: 'undo' }, 'ann', AT)).toEqual(
			refused
		);
	});

	it('names the person by the machine’s user', () => {
		expect(caller({ USER: 'ann' })).toBe('ann');
		expect(caller({ USERNAME: 'bo' })).toBe('bo');
		expect(caller({})).toMatch(/\S/);
	});
});
