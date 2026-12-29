// The one watch of a repo's .factory/ and of its Claude logins' Pauses, which `nightjar ui` and `watchRun` (src/run.ts) share (docs/adr/0015).
import { statSync, watch as fsWatch, type FSWatcher } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Env } from './git.js';
import { readerPausePaths } from './login-pause.js';

// how long after a file change the look comes, so a burst of writes brings one
const DEBOUNCE_MS = 50;
// the slow look, which also catches what no file says: a run whose process died, a Pause whose reset has passed
const SLOW_MS = 2000;

export interface FactoryWatch {
	// stops the file watches and the slow look; no look comes after it
	readonly close: () => void;
}

// What brought a look: a file that changed, or the slow look, which may find nothing new.
export type LookFor = 'file' | 'slow';

// One file watch of a folder, which `start` begins once the folder is there.
interface FolderWatch {
	readonly start: () => void;
	readonly close: () => void;
}

// A watched folder that goes away ends its watch; the next `start` begins it again.
function folderWatch(open: () => FSWatcher): FolderWatch {
	let watcher: FSWatcher | null = null;
	return {
		start: () => {
			if (watcher !== null) return;
			try {
				const started = open();
				watcher = started;
				started.on('error', () => {
					started.close();
					if (watcher === started) watcher = null;
				});
			} catch {
				// no folder yet: the slow look finds it
			}
		},
		close: () => {
			watcher?.close();
			watcher = null;
		}
	};
}

// The Pause file at `path` as it stands: its time and size, or none
const signature = (path: string): string => {
	try {
		const s = statSync(path);
		return `${String(s.mtimeMs)}:${String(s.size)}`;
	} catch {
		return 'none';
	}
};

// A watch of the login's folder that holds the Pause file at `path`. It holds much besides, so only a change to that file brings a look. An event that names no file (as macOS gives at times) brings one only when the Pause file changed since the last look.
function pauseWatch(path: string, soon: () => void): FolderWatch {
	let seen = signature(path);
	const name = basename(path);
	return folderWatch(() =>
		fsWatch(dirname(path), (_event, file) => {
			if (file !== null && file !== name) return;
			const now = signature(path);
			if (file === null && now === seen) return;
			seen = now;
			soon();
		})
	);
}

// Calls `look` within about 50 ms of a change anywhere under `root`'s .factory/ and of a Claude login's Pause file being written or removed (each login `env` names; the process's own by default), and every two seconds, which also starts a file watch once its folder appears. It does not look at the start: the caller does.
export function watchFactory(
	root: string,
	look: (why: LookFor) => void,
	env: Env = process.env
): FactoryWatch {
	let closed = false;
	let timer: NodeJS.Timeout | undefined;

	const soon = () => {
		clearTimeout(timer);
		timer = setTimeout(() => look('file'), DEBOUNCE_MS);
	};

	const watches = [
		folderWatch(() => fsWatch(join(root, '.factory'), { recursive: true }, soon)),
		...readerPausePaths(env).map((path) => pauseWatch(path, soon))
	];
	const start = () => {
		for (const watch of watches) watch.start();
	};

	start();
	const slow = setInterval(() => {
		start();
		look('slow');
	}, SLOW_MS);

	return {
		close: () => {
			if (closed) return;
			closed = true;
			clearInterval(slow);
			clearTimeout(timer);
			for (const watch of watches) watch.close();
		}
	};
}
