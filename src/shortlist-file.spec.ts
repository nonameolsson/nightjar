// A Shortlist's file, written to a temp folder: its name and its shape.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
	readNewestShortlist,
	shortlistFile,
	ShortlistFileSchema,
	writeShortlistFile,
	type ShortlistFile
} from './shortlist-file.js';

// Local noon, so the file's local date is the 26th in any time zone.
const NOW = new Date(2026, 10, 26, 12);

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-shortlist-file-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const row = {
	issue: 'o/lib#3',
	title: 'Saved filters',
	author: 'eve',
	trusted: false,
	state: { updatedAt: NOW.toISOString(), labels: [], signals: [], milestone: null, tickets: [] },
	evidence: null
};

const SHORTLIST: ShortlistFile = {
	at: NOW.toISOString(),
	session: 's-1',
	costUsd: 1.5,
	summary: 'What failed most first.',
	pulls: [
		{
			repo: 'o/app',
			number: 7,
			url: 'https://example.com/7',
			title: null,
			feature: null,
			signals: ['needsInfo'],
			standing: { kind: 'waiting', for: ['Tripwire'] },
			showed: { pullChecks: false, changes: true }
		}
	],
	pullsUnread: ['o/lib'],
	next: [{ ...row, reason: 'It is next.' }],
	close: [{ ...row, as: 'replaced', why: 'Issue 9 took its place.' }],
	dropped: [{ issue: '99', why: 'unknown' }]
};

it('is written under .factory/plans by its local date, and reads back as it was', () => {
	const file = writeShortlistFile(root, NOW, SHORTLIST);
	expect(file).toBe('.factory/plans/shortlist-2026-11-26.json');
	const text = readFileSync(join(root, file), 'utf8');
	expect(ShortlistFileSchema.parse(JSON.parse(text))).toEqual(SHORTLIST);
	expect(writeShortlistFile(root, NOW, SHORTLIST)).toBe(
		'.factory/plans/shortlist-2026-11-26-2.json'
	);
});

it('is found as the newest one, by the file it is in', () => {
	expect(readNewestShortlist(root)).toEqual({ kind: 'none' });
	writeShortlistFile(root, NOW, { ...SHORTLIST, summary: 'The first.' });
	const file = writeShortlistFile(root, NOW, SHORTLIST);
	const read = readNewestShortlist(root);
	expect(read).toEqual({ kind: 'read', name: 'shortlist-2026-11-26-2', plan: SHORTLIST });
	expect(shortlistFile('shortlist-2026-11-26-2')).toBe(file);
});
