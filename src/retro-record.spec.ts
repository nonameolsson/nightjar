// A Retro's record on disk and the marker that names it.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RetroRecord } from './prompt.js';
import {
	readRetroMarker,
	readRetroRecord,
	recordFeature,
	retroMarker,
	writeRetroRecord
} from './retro-record.js';

const RECORD: RetroRecord = {
	at: '2026-11-26T12:00:00.000Z',
	session: 's-retro',
	window: { from: '2026-10-27T12:00:00.000Z', to: '2026-11-26T12:00:00.000Z', days: 30 },
	outcome: 'nothing',
	summary: 'Nothing to change.',
	evidence: [],
	proposals: [],
	forNightjar: ''
};

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-retro-record-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the Retro marker', () => {
	it('reads back the name it wrote, from among other text', () => {
		const body = `Text.\n\n${retroMarker('retro-2026-11-26-2')}\n`;
		expect(readRetroMarker(body)).toBe('retro-2026-11-26-2');
	});

	it('reads no name from a body without one, or from one that is a path', () => {
		expect(readRetroMarker('Text.')).toBeNull();
		expect(readRetroMarker('<!-- nightjar:retro=../../x -->')).toBeNull();
		expect(readRetroMarker('<!-- nightjar:source=retro key=1 -->')).toBeNull();
	});
});

describe('a Retro record', () => {
	it('is written and read back by its schema', () => {
		writeRetroRecord(root, 'retro-2026-11-26', RECORD);
		expect(readRetroRecord(root, 'retro-2026-11-26')).toEqual(RECORD);
	});

	it('is null when missing or not a record', () => {
		expect(readRetroRecord(root, 'retro-2026-11-26')).toBeNull();
		mkdirSync(join(root, '.factory', 'retros'), { recursive: true });
		writeFileSync(join(root, '.factory', 'retros', 'retro-2026-11-26.json'), '{"x":1}');
		expect(readRetroRecord(root, 'retro-2026-11-26')).toBeNull();
	});

	it('takes the Feature’s id, keeping the rest', () => {
		writeRetroRecord(root, 'retro-2026-11-26', RECORD);
		expect(recordFeature(root, 'retro-2026-11-26', '42')).toBeNull();
		expect(readRetroRecord(root, 'retro-2026-11-26')).toEqual({ ...RECORD, feature: '42' });
	});

	it('says why it could not, and writes nothing, for a missing record', () => {
		expect(recordFeature(root, 'retro-2026-11-26', '42')).toBe(
			'.factory/retros/retro-2026-11-26.json is missing or unreadable'
		);
		expect(() => readFileSync(join(root, '.factory', 'retros', 'retro-2026-11-26.json'))).toThrow();
	});
});
