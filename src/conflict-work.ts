// Conflict work (GLOSSARY.md): what a pull request's Conflict fixes came to. The one fold every view reads it from, so no two differ. It reads no file and loads no Adapter, so @nonameolsson/nightjar/run exports it as it is.
import type { BuildState } from './builds.js';
import { dollars } from './view-text.js';

// How a Conflict fix that ran ended, on its Build's `conflictFix`: whether it gave up, and the files its merge stopped on, none for a merge with no conflict or a fix a fault ended before it wrote its Logbook entry.
export interface ConflictFixEnd {
	readonly gaveUp: boolean;
	readonly conflicting: readonly string[];
}

// What `conflictWork` reads of one Build, which a Build of `readRun` has.
export interface ConflictBuild {
	readonly state: BuildState;
	// what the Build's Conflict fix Sessions cost
	readonly conflictUsd?: number;
	// set on a Build in which a Conflict fix ran
	readonly conflictFix?: ConflictFixEnd;
}

// A file Conflict fixes' merges stopped on, with how many of the fixes it was in.
export interface ConflictedFile {
	readonly file: string;
	readonly fixes: number;
}

// What a pull request's Conflict fixes came to (GLOSSARY.md: Conflict work): how many ran, what they cost in total, how many gave up, and the files their merges stopped on, most first.
export interface ConflictWork {
	readonly fixes: number;
	readonly costUsd: number;
	readonly gaveUp: number;
	readonly files: readonly ConflictedFile[];
}

// The files of several pieces of Conflict work as one list, the most conflicted first and then by name.
export function conflictedFiles(works: readonly Pick<ConflictWork, 'files'>[]): ConflictedFile[] {
	const counts = new Map<string, number>();
	for (const { files } of works)
		for (const { file, fixes } of files) counts.set(file, (counts.get(file) ?? 0) + fixes);
	return [...counts]
		.map(([file, fixes]) => ({ file, fixes }))
		.sort(
			(a, b) =>
				// localeCompare calls names equal that are only written differently, such as é as one character or two
				b.fixes - a.fixes || a.file.localeCompare(b.file) || (a.file < b.file ? -1 : 1)
		);
}

// The Conflict work of one pull request, from its Builds in the order they began; null when no Conflict fix ran. A Conflict fix that paused goes on in the next one, and the two count as one. One still Building is not counted until it ends, nor is its cost, unless it goes on from one that paused. A fault before a Conflict fix began, or after it wrote its Logbook entry, is no fix of its own. The cost takes every Build's Conflict fix Sessions, their check's fix rounds too, and those of a fix that a Rate limit cut off before it wrote its entry. A Base merge is no Conflict fix and costs nothing.
export function conflictWork(builds: readonly ConflictBuild[]): ConflictWork | null {
	const ran: { paused: boolean; gaveUp: boolean; files: Set<string> }[] = [];
	let costUsd = 0;
	for (const b of builds) {
		let fix = ran.at(-1);
		// the count and the cost speak of the same fixes: a running one is in neither, but the paused one it goes on from is already counted. Whatever kind the running Build says it is: a Conflict fix in its quick command or its check's re-run reads as a build
		if (b.state === 'building' && fix?.paused !== true) continue;
		costUsd += b.conflictUsd ?? 0;
		if (b.state === 'building' || b.conflictFix === undefined) continue;
		if (fix?.paused !== true) {
			fix = { paused: false, gaveUp: false, files: new Set() };
			ran.push(fix);
		}
		fix.paused = b.state === 'paused';
		fix.gaveUp = b.conflictFix.gaveUp;
		for (const file of b.conflictFix.conflicting) fix.files.add(file);
	}
	if (ran.length === 0) return null;
	return {
		fixes: ran.length,
		costUsd,
		gaveUp: ran.filter((f) => f.gaveUp).length,
		files: conflictedFiles(
			ran.map((f) => ({ files: [...f.files].map((file) => ({ file, fixes: 1 })) }))
		)
	};
}

// Of one Feature's Builds in the order they began, those on the pull request its latest Build is on: what `conflictWork` takes to say what the drawer and the Logbook page say.
export function latestPullBuilds<B extends { readonly pullUrl: string | null }>(
	builds: readonly B[]
): B[] {
	const url = builds.at(-1)?.pullUrl;
	return builds.filter((b) => b.pullUrl === url);
}

// Conflict work in one line, in the page's words, such as "3 Conflict fixes, $4.20, 1 gave up".
export function conflictWorkWords(
	work: Pick<ConflictWork, 'fixes' | 'costUsd' | 'gaveUp'>
): string {
	const fixes = `${String(work.fixes)} Conflict fix${work.fixes === 1 ? '' : 'es'}`;
	const gaveUp = work.gaveUp === 0 ? '' : `, ${String(work.gaveUp)} gave up`;
	return `${fixes}, ${dollars(work.costUsd)}${gaveUp}`;
}
