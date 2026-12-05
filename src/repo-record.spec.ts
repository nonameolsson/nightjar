import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cloneFolder, recordedRepos, recordPath, recordRepo } from './repo-record.js';
import { readRepos } from './run.js';

let home: string;
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'nightjar-record-'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('the record of the repos a person’s runs build in', () => {
	it('is empty with no record, or one that cannot be read', () => {
		expect(recordedRepos(home)).toEqual([]);
		mkdirSync(join(home, '.nightjar'));
		writeFileSync(recordPath(home), 'not json');
		expect(recordedRepos(home)).toEqual([]);
		writeFileSync(recordPath(home), JSON.stringify({ repos: [{ name: 'o/app' }, 7] }));
		expect(recordedRepos(home)).toEqual([]);
	});

	it('keeps each repo once by its root, in the order first built in, and the exported reader reads it', () => {
		recordRepo(home, { name: 'contoso/Fabrikam/app', root: '/work/app' });
		recordRepo(home, { name: 'contoso/Fabrikam/other', root: '/h/.nightjar/repos/other' });
		recordRepo(home, { name: 'contoso/Fabrikam/app', root: '/work/app' });
		expect(readRepos(home)).toEqual([
			{ name: 'contoso/Fabrikam/app', root: '/work/app' },
			{ name: 'contoso/Fabrikam/other', root: '/h/.nightjar/repos/other' }
		]);
	});

	it('gives a root recorded again the name it has now', () => {
		recordRepo(home, { name: 'o/app', root: '/work/app' });
		recordRepo(home, { name: 'o/renamed', root: '/work/app' });
		expect(recordedRepos(home)).toEqual([{ name: 'o/renamed', root: '/work/app' }]);
	});

	it('fetches a repo into a folder per part of its name under ~/.nightjar/repos', () => {
		expect(cloneFolder('/h', 'contoso/Fabrikam/other')).toBe(
			join('/h', '.nightjar', 'repos', 'contoso', 'Fabrikam', 'other')
		);
	});
});
