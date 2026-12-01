// The one watch of a repo's .factory/, which `nightjar ui` and `watchRun` (src/run.ts) share (docs/adr/0015).
import { watch as fsWatch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';

// how long after a file change the look comes, so a burst of writes brings one
const DEBOUNCE_MS = 50;
// the slow look, which also catches what no file says: a run whose process died
const SLOW_MS = 2000;

export interface FactoryWatch {
	// stops the file watch and the slow look; no look comes after it
	readonly close: () => void;
}

// Calls `look` within about 50 ms of a change anywhere under `root`'s .factory/, and every two seconds, which also starts the file watch once .factory/ appears. It does not look at the start: the caller does.
export function watchFactory(root: string, look: () => void): FactoryWatch {
	let closed = false;
	let timer: NodeJS.Timeout | undefined;
	let watcher: FSWatcher | null = null;

	const start = (): FSWatcher | null => {
		try {
			const started = fsWatch(join(root, '.factory'), { recursive: true }, () => {
				clearTimeout(timer);
				timer = setTimeout(look, DEBOUNCE_MS);
			});
			// a watched folder that goes away ends the watch; the slow look starts it again
			started.on('error', () => {
				started.close();
				if (watcher === started) watcher = null;
			});
			return started;
		} catch {
			// no .factory/ yet: the slow look finds it
			return null;
		}
	};

	watcher = start();
	const slow = setInterval(() => {
		watcher ??= start();
		look();
	}, SLOW_MS);

	return {
		close: () => {
			if (closed) return;
			closed = true;
			clearInterval(slow);
			clearTimeout(timer);
			watcher?.close();
			watcher = null;
		}
	};
}
