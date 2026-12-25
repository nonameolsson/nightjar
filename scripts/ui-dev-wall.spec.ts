import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WINDOWS_SHOWN } from '../src/ui-wall.js';
import {
	BUILDING,
	DRAFTS,
	EVERY_SCENARIO,
	HANDED_BACK,
	MERGED,
	QUEUED,
	SHELVED
} from './ui-dev-wall.js';

describe('the wall scenario of the dev page', () => {
	it('holds 60 Features with those every scenario has, no number twice, and more than a wall shows on the Shelf and merged', () => {
		const added = {
			yours: HANDED_BACK,
			building: BUILDING,
			pull: DRAFTS,
			queue: QUEUED,
			shelf: SHELVED,
			merged: MERGED
		};
		const ids = [
			...Object.values(added).flatMap((group) => group.map((f) => f.id)),
			...Object.values(EVERY_SCENARIO).flat()
		];
		expect(ids).toHaveLength(60);
		expect(new Set(ids).size).toBe(60);
		for (const cut of [
			[...SHELVED, ...EVERY_SCENARIO.shelf],
			[...MERGED, ...EVERY_SCENARIO.merged]
		])
			expect(cut.length).toBeGreaterThan(WINDOWS_SHOWN);
	});

	it('builds one Feature with no Ticket planned, and one each with none, some and all built', () => {
		expect(BUILDING.map((f) => `${String(f.built)}/${String(f.of)}`)).toEqual([
			'0/0',
			'0/3',
			'1/3',
			'4/4'
		]);
	});

	it('is a scenario `npm run ui:dev` takes, and the dev loop names', () => {
		const text = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
		expect(text('./ui-dev.ts').split('] as const;')[0]).toContain("'wall'");
		expect(text('../docs/agents/dev-loop.md')).toMatch(/npm run ui:dev \[[^\]]*\|wall\]/);
	});
});
