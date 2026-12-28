// When the live pages of `nightjar ui` are drawn again. A drawing holds the server while it lasts, so a click waits behind it: the pages are drawn when what they read changed, and never back to back while a build writes to its Transcript many times a second.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Env } from './git.js';
import { logsPath } from './coding-agent.js';
import { CONFIG_FILE } from './config.js';
import { logbookFolder } from './logbook.js';
import { pausedLogins, readPausedLogins } from './login-pause.js';
import { personConfigPath } from './person-config.js';
import { buildsOf, readStatus, statusPath } from './status.js';

// after a drawing the server rests this many times as long as it took, so drawing takes a fifth of its time at the most, on a busy machine too
const REST_TIMES = 4;
// the longest rest, so a page on a machine that hardly runs still follows its run
export const REST_MOST_MS = 10_000;
// a slow look draws after this long whatever it finds, as some of what a page says changes with the time alone: a Build that is now Stuck, a retry that is due
export const REDRAW_ANYWAY_MS = 30_000;

export interface Redraws {
	/** Something the page shows changed: it is drawn now, or once the rest after the last drawing is over. */
	readonly changed: () => void;
	/** The watch's slow look: draws only when the mark moved, or the last drawing is old. */
	readonly slowLook: () => void;
	readonly stop: () => void;
}

export interface RedrawOptions {
	readonly draw: () => void;
	// how what the page reads stands now (`pageMark`)
	readonly mark: () => string;
	// milliseconds that only go forward; the process's own unless a spec passes one
	readonly clock?: () => number;
	// runs `run` once after `ms` and gives back how to call it off; setTimeout unless a spec passes its own
	readonly later?: (ms: number, run: () => void) => () => void;
}

const afterMs = (ms: number, run: () => void) => {
	const timer = setTimeout(run, ms);
	return () => clearTimeout(timer);
};

export function pacedRedraws(o: RedrawOptions): Redraws {
	const clock = o.clock ?? (() => performance.now());
	const later = o.later ?? afterMs;
	let seen = o.mark();
	let drawnAt = clock();
	let restsUntil = drawnAt;
	let callOff: (() => void) | null = null;
	let stopped = false;
	const draw = () => {
		callOff = null;
		// marked before the drawing reads, so a change during it moves the mark again
		seen = o.mark();
		const from = clock();
		o.draw();
		drawnAt = clock();
		restsUntil = drawnAt + Math.min((drawnAt - from) * REST_TIMES, REST_MOST_MS);
	};
	const changed = () => {
		if (stopped || callOff !== null) return;
		const left = restsUntil - clock();
		if (left <= 0) draw();
		else callOff = later(left, draw);
	};
	return {
		changed,
		slowLook: () => {
			if (stopped || callOff !== null) return;
			if (clock() - drawnAt >= REDRAW_ANYWAY_MS || o.mark() !== seen) changed();
		},
		stop: () => {
			stopped = true;
			callOff?.();
			callOff = null;
		}
	};
}

// A file's time and size, or that there is none
function fileMark(path: string): string {
	try {
		const { mtimeMs, size } = statSync(path);
		return `${path}:${String(mtimeMs)}:${String(size)}`;
	} catch {
		return `${path}:none`;
	}
}

const namesIn = (folder: string): string[] => {
	try {
		return readdirSync(folder);
	} catch {
		return [];
	}
};

// How what the page reads stands, for each repo at `roots`: its files by their time and size, never read whole, whether the process of its run is alive, and whether its login is paused at `now`. The run's own log is left out, as no page shows it.
export function pageMark(
	roots: readonly string[],
	o: { readonly env: Env; readonly alive: (pid: number) => boolean; readonly now: Date }
): string {
	const parts = [fileMark(personConfigPath(o.env))];
	for (const root of roots) {
		const factory = join(root, '.factory');
		const status = readStatus(statusPath(root));
		const slots = status === null ? [] : buildsOf(status);
		const going = status !== null && o.alive(status.pid) && status.doing.kind !== 'off';
		parts.push(
			fileMark(join(root, CONFIG_FILE)),
			...namesIn(factory)
				.filter((name) => !name.endsWith('.log'))
				.map((name) => fileMark(join(factory, name))),
			...namesIn(logbookFolder(root)).map((name) => fileMark(join(logbookFolder(root), name))),
			// a followed Session, in a repo whose .factory/ has no file watch
			...slots.map((slot) => fileMark(join(logsPath(root), `${String(slot.session)}.jsonl`))),
			String(status !== null && o.alive(status.pid)),
			String(readPausedLogins(pausedLogins(status, going, o.env), o.now) !== null)
		);
	}
	return parts.join('\n');
}
