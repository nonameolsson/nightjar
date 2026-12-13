import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readTemplates, shippedTemplates } from './workflow-templates.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-templates-'));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe('Workflow templates', () => {
	it('reads each template by its file name, with its entry keyed by that name as the file holds it', () => {
		writeFileSync(
			join(dir, 'qa.json'),
			JSON.stringify({ description: 'Tests first.', prompt: 'Test it.' })
		);
		const [qa] = readTemplates(dir);
		expect(qa?.name).toBe('qa');
		expect(qa?.workflow).toEqual({ description: 'Tests first.', prompt: 'Test it.', steps: [] });
		// the file's own keys, with no default added, one tab in
		expect(qa?.entry).toBe('"qa": {\n\t"description": "Tests first.",\n\t"prompt": "Test it."\n}');
	});

	it('leaves out a file that is no Workflow factory.json would load, and lists the rest by name', () => {
		writeFileSync(join(dir, 'b.json'), JSON.stringify({ prompt: 'B.' }));
		writeFileSync(join(dir, 'a.json'), JSON.stringify({ prompt: 'A.' }));
		writeFileSync(join(dir, 'broken.json'), '{ not json');
		writeFileSync(join(dir, 'empty.json'), JSON.stringify({ description: 'No Steps, no prompt.' }));
		writeFileSync(join(dir, 'notes.md'), '# not a template');
		expect(readTemplates(dir).map((t) => t.name)).toEqual(['a', 'b']);
		expect(readTemplates(join(dir, 'missing'))).toEqual([]);
	});

	it('reads the templates shipped with the running Nightjar, every one of them', () => {
		const names = shippedTemplates().map((t) => t.name);
		expect(names).toEqual(expect.arrayContaining(['bug', 'docs', 'exploration', 'qa', 'security']));
	});
});
