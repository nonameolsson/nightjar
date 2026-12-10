// A Survey file: its name, its writer and the reader of the newest, over a temp folder.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	madeOf,
	readNewestSurvey,
	recordMade,
	surveyName,
	writeSurveyFile,
	type SurveyFile
} from './survey-file.js';

const NOW = new Date(2026, 10, 26, 12);

const SURVEY: SurveyFile = {
	at: NOW.toISOString(),
	path: 'src',
	days: 90,
	costUsd: 0.5,
	summary: 'Split the page.',
	perFile: [{ file: 'src/page.ts', lines: 300, commits: 7, tested: false }],
	together: [{ files: ['src/a.ts', 'src/b.ts'], count: 4, shares: [0.5, 1] }],
	candidates: []
};

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-survey-file-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const plans = (name: string, text: string) => {
	mkdirSync(join(root, '.factory', 'plans'), { recursive: true });
	writeFileSync(join(root, '.factory', 'plans', name), text);
};

describe('recordMade', () => {
	it('records which candidate made which Feature, keeping the rest of the file, and madeOf reads it back', () => {
		writeSurveyFile(root, 'survey-2026-11-26', SURVEY);
		recordMade(root, 'survey-2026-11-26', { rank: 2, feature: '12', at: NOW.toISOString() });
		recordMade(root, 'survey-2026-11-26', { rank: 1, feature: '14', at: NOW.toISOString() });
		const read = readNewestSurvey(root);
		if (read.kind !== 'survey') throw new Error(read.kind);
		expect(read.survey).toEqual({
			...SURVEY,
			made: [
				{ rank: 2, feature: '12', at: NOW.toISOString() },
				{ rank: 1, feature: '14', at: NOW.toISOString() }
			]
		});
		expect(madeOf(read.survey, 1)?.feature).toBe('14');
		expect(madeOf(read.survey, 3)).toBeUndefined();
		// a file written before a candidate could be made reads as none made
		expect(madeOf(SURVEY, 1)).toBeUndefined();
	});

	it('throws, and writes nothing, where the file is not a Survey file', () => {
		plans('survey-2026-11-26.json', '{ not json');
		expect(() =>
			recordMade(root, 'survey-2026-11-26', { rank: 1, feature: '1', at: NOW.toISOString() })
		).toThrow();
		expect(readNewestSurvey(root)).toMatchObject({ kind: 'unreadable' });
	});
});

describe('readNewestSurvey', () => {
	it('answers none with no plans folder or no Survey file', () => {
		expect(readNewestSurvey(root)).toEqual({ kind: 'none' });
		plans('survey-2026-11-26.md', '# A Feature');
		plans('retro-2026-11-26.json', '{}');
		expect(readNewestSurvey(root)).toEqual({ kind: 'none' });
	});

	it('reads back what the writer wrote', () => {
		writeSurveyFile(root, 'survey-2026-11-26', SURVEY);
		expect(readNewestSurvey(root)).toEqual({
			kind: 'survey',
			name: 'survey-2026-11-26',
			survey: SURVEY
		});
	});

	it('takes the newest by its day, then by the number of a later one that day', () => {
		writeSurveyFile(root, 'survey-2026-11-25', { ...SURVEY, summary: 'old' });
		writeSurveyFile(root, 'survey-2026-11-26', { ...SURVEY, summary: 'first' });
		writeSurveyFile(root, 'survey-2026-11-26-2', { ...SURVEY, summary: 'second' });
		writeSurveyFile(root, 'survey-2026-11-26-10', { ...SURVEY, summary: 'tenth' });
		expect(readNewestSurvey(root)).toMatchObject({
			name: 'survey-2026-11-26-10',
			survey: { summary: 'tenth' }
		});
	});

	it('answers unreadable, with a reason, for a file its schema refuses', () => {
		plans('survey-2026-11-26.json', JSON.stringify({ ...SURVEY, perFile: 'many' }));
		const got = readNewestSurvey(root);
		expect(got.kind).toBe('unreadable');
		expect(got.kind === 'unreadable' && got.why).toContain(
			'.factory/plans/survey-2026-11-26.json is not a Survey file'
		);
		expect(got.kind === 'unreadable' && got.why).toContain('perFile');
	});

	it('answers unreadable for a file that is not JSON, and does not fall back to an older one', () => {
		writeSurveyFile(root, 'survey-2026-11-25', SURVEY);
		plans('survey-2026-11-26.json', '{ not json');
		const got = readNewestSurvey(root);
		expect(got).toMatchObject({ kind: 'unreadable', name: 'survey-2026-11-26' });
		expect(got.kind === 'unreadable' && got.why).toContain('could not be read as JSON');
	});
});

describe('surveyName', () => {
	it('is survey-<local date>, and numbers a later one when either file is taken', () => {
		expect(surveyName(root, NOW)).toBe('survey-2026-11-26');
		plans('survey-2026-11-26.md', 'edited');
		expect(surveyName(root, NOW)).toBe('survey-2026-11-26-2');
		plans('survey-2026-11-26-2.json', '{}');
		expect(surveyName(root, NOW)).toBe('survey-2026-11-26-3');
	});
});
