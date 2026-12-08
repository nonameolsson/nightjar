// PROTOTYPE: the one rule the Survey tab keeps, whichever variant wins: the Session's words reach the page as text.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { surveyPrototypeTab } from './ui-survey-prototype.js';

describe('surveyPrototypeTab', () => {
	it('shows the Session words as text in every variant', () => {
		const root = mkdtempSync(join(tmpdir(), 'survey-'));
		mkdirSync(join(root, '.factory'));
		const evil = '<img src=x onerror=alert(1)>';
		writeFileSync(
			join(root, '.factory', 'survey.json'),
			JSON.stringify({
				at: '2026-12-08T07:00:00Z',
				path: null,
				days: 90,
				costUsd: 1,
				summary: evil,
				files: [{ path: 'src/a.ts', lines: 100, changes: 5, features: 2, tested: false }],
				pairs: [{ a: 'src/a.ts', b: 'src/b.ts', together: 3 }],
				candidates: [
					{ title: evil, kind: evil, files: ['src/a.ts'], why: evil, keeps: evil, tickets: [evil] }
				]
			})
		);
		const page = surveyPrototypeTab(root);
		expect(page).not.toContain('<img');
		expect(page).toContain('data-variant="A"');
		expect(page).toContain('data-variant="C"');
	});

	it('says there is no Survey when none was written', () => {
		expect(surveyPrototypeTab(mkdtempSync(join(tmpdir(), 'survey-')))).toContain('No Survey yet');
	});
});
