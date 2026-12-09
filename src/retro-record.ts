// A Retro's record, `.factory/retros/<name>.json`: where it is, how it is read and written, and the Feature id `makeFeature` puts in it.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RetroRecordSchema, type RetroRecord } from './prompt.js';
import type { ItemId } from './tracker.js';

// The hidden marker at the end of a Retro's Feature file, naming its record. A marker of its own, not `nightjar:source=`, so a Source named `retro` never collides with it.
export const retroMarker = (name: string): string => `<!-- nightjar:retro=${name} -->`;

// A name is a Retro's own (`retro-2026-11-26`, `-2` for a later one that day), never a path.
const MARKER = /<!-- nightjar:retro=(retro-\d{4}-\d{2}-\d{2}(?:-\d+)?) -->/;
// A record's file, by its name.
const NAME = /^(retro-\d{4}-\d{2}-\d{2}(?:-\d+)?)\.json$/;
export const RETRO_MARKER_LINE = /^[ \t]*<!-- nightjar:retro=\S+ -->[ \t]*\n?/gm;

// The name of the Retro whose marker is first in a Feature's body; null when it has none.
export const readRetroMarker = (body: string): string | null => MARKER.exec(body)?.[1] ?? null;

export const retrosPath = (root: string) => join(root, '.factory', 'retros');

// The record of a Retro's name, from the repo's root.
export const recordFile = (name: string) => `.factory/retros/${name}.json`;

// A Retro's record, or null when it is missing or does not parse.
export function readRetroRecord(root: string, name: string): RetroRecord | null {
	try {
		const parsed = RetroRecordSchema.safeParse(
			JSON.parse(readFileSync(join(root, recordFile(name)), 'utf8'))
		);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

// Every record in `.factory/retros/` that parses, by its name; none when the folder is missing.
export function everyRetroRecord(
	root: string
): { readonly name: string; readonly record: RetroRecord }[] {
	let files: string[];
	try {
		files = readdirSync(retrosPath(root));
	} catch {
		return [];
	}
	return files.flatMap((file) => {
		const name = NAME.exec(file)?.[1];
		if (name === undefined) return [];
		const record = readRetroRecord(root, name);
		return record === null ? [] : [{ name, record }];
	});
}

export function writeRetroRecord(root: string, name: string, record: RetroRecord): void {
	mkdirSync(retrosPath(root), { recursive: true });
	writeFileSync(join(root, recordFile(name)), `${JSON.stringify(record, null, '\t')}\n`);
}

// Writes the Feature's id into the record of Retro `name`. Null when it did, else why it did not (a missing or unreadable record), for the caller to warn with.
export function recordFeature(root: string, name: string, feature: ItemId): string | null {
	const record = readRetroRecord(root, name);
	if (record === null) {
		return `${recordFile(name)} is missing or unreadable`;
	}
	try {
		writeRetroRecord(root, name, { ...record, feature });
		return null;
	} catch {
		return `${recordFile(name)} could not be written`;
	}
}
