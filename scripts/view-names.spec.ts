// The user's docs call each view of `nightjar ui` by the one word the page uses (#827): Today's Building band and the Overview's Building section, the Table's outcomes Draft opened, Failed and Handed back, and the Fleet's to look at.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const GUIDE = 'docs/guide';
const DOCS = [
	'README.md',
	'GLOSSARY.md',
	...readdirSync(GUIDE)
		.filter((f) => f.endsWith('.md'))
		.map((f) => join(GUIDE, f))
];

// Each old name, and what the page calls it now. "Running" is a band's name only as a noun: "Running it yourself" is a verb.
const OLD_NAMES: readonly (readonly [RegExp, string])[] = [
	[/\bRunning\b(?! it\b)/, 'Today’s Building band'],
	[/\bCurrent build\b/, 'the Overview’s Building section'],
	[/\bCompleted\b/, 'the outcome Draft opened'],
	[/\bNeeds a person\b/, 'the outcome Handed back (the Signal is “needs a person”, lower case)'],
	[/\bneed you\b/, 'the Fleet’s to look at']
];

describe('the names of the views in the docs', () => {
	it('carries no old name for a view, an outcome or a count', () => {
		const found = DOCS.flatMap((file) =>
			readFileSync(file, 'utf8')
				.split('\n')
				.flatMap((line, i) =>
					OLD_NAMES.filter(([old]) => old.test(line)).map(
						([old, now]) => `${file}:${String(i + 1)}: ${old.source}, now ${now}`
					)
				)
		);
		expect(found).toEqual([]);
	});
});
