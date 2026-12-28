// The one watch of a repo's .factory/ and of its Claude login's Pause, which `nightjar ui` and `watchRun` (src/run.ts) share (docs/adr/0015).
import { statSync, watch as fsWatch, type FSWatcher } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Env } from './git.js';
import { readerPausePath } from './login-pause.js';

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

// Calls `look` within about 50 ms of a change anywhere under `root`'s .factory/ and of the Claude login's Pause file being written or removed (the login `env` names; the process's own by default), and every two seconds, which also starts a file watch once its folder appears. It does not look at the start: the caller does.
export function watchFactory(
	root: string,
	look: (why: LookFor) => void,
	env: Env = process.env
): FactoryWatch {
	let closed = false;
	let timer: NodeJS.Timeout | undefined;
	let watcher: FSWatcher | null = null;
	let login: FSWatcher | null = null;
	const pausePath = readerPausePath(env);

	const soon = () => {
		clearTimeout(timer);
		timer = setTimeout(() => look('file'), DEBOUNCE_MS);
	};

	// a watched folder that goes away ends its watch; the slow look starts it again
	const guard = (started: FSWatcher, forget: () => void) => {
		started.on('error', () => {
			started.close();
			forget();
		});
		return started;
	};

	const start = (): FSWatcher | null => {
		try {
			const started = fsWatch(join(root, '.factory'), { recursive: true }, soon);
			return guard(started, () => {
				if (watcher === started) watcher = null;
			});
		} catch {
			// no .factory/ yet: the slow look finds it
			return null;
		}
	};

	// The Pause file as it stands: its time and size, or none
	const signature = (): string => {
		try {
			const s = statSync(pausePath);
			return `${String(s.mtimeMs)}:${String(s.size)}`;
		} catch {
			return 'none';
		}
	};
	let seen = signature();

	// The login's folder holds much besides the Pause, so only a change to its file brings a look. An event that names no file (as macOS gives at times) brings one only when the Pause file changed since the last look.
	const startLogin = (): FSWatcher | null => {
		try {
			const name = basename(pausePath);
			const started = fsWatch(dirname(pausePath), (_event, file) => {
				if (file !== null && file !== name) return;
				const now = signature();
				if (file === null && now === seen) return;
				seen = now;
				soon();
			});
			return guard(started, () => {
				if (login === started) login = null;
			});
		} catch {
			// no login folder yet: the slow look finds it
			return null;
		}
	};

	watcher = start();
	login = startLogin();
	const slow = setInterval(() => {
		watcher ??= start();
		login ??= startLogin();
		look('slow');
	}, SLOW_MS);

	return {
		close: () => {
			if (closed) return;
			closed = true;
			clearInterval(slow);
			clearTimeout(timer);
			watcher?.close();
			watcher = null;
			login?.close();
			login = null;
		}
	};
}
