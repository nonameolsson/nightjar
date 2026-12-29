// The files the Dusk look draws with (src/styles/dusk.css, ADR 0063): the showcase page's two typefaces and the nightjar, awake and asleep. `nightjar ui` serves them from its own address, and a browser asks for one only while Dusk is on.
import { existsSync, readFileSync } from 'node:fs';

const LOOK_PATH = '/look/';

// Beside this module in a built package (dist/look/, which `npm run build` fills); from a checkout, where the showcase page and the docs site keep them.
export function lookFile(name: string, home: string): Buffer {
	const built = new URL(`./look/${name}`, import.meta.url);
	return readFileSync(existsSync(built) ? built : new URL(`../${home}/${name}`, import.meta.url));
}

const font = (name: string) => ({
	type: 'font/woff2',
	read: () => lookFile(name, 'website/fonts')
});

// bird.svg holds the open eye and the closed lid; each drawing hides one of them
const bird = (hidden: 'eye' | 'lid') => ({
	type: 'image/svg+xml',
	read: () => Buffer.from(hidePart(lookFile('bird.svg', 'scripts/site').toString('utf8'), hidden))
});

/** bird.svg with its eye or its lid not drawn. */
export const hidePart = (drawn: string, part: 'eye' | 'lid'): string =>
	drawn.replace(`class="${part}"`, `class="${part}" display="none"`);

const FILES: Readonly<Record<string, { readonly type: string; readonly read: () => Buffer }>> = {
	'schibsted-grotesk-latin.woff2': font('schibsted-grotesk-latin.woff2'),
	'fragment-mono-400-latin.woff2': font('fragment-mono-400-latin.woff2'),
	'bird.svg': bird('lid'),
	'bird-asleep.svg': bird('eye')
};

export interface LookFile {
	readonly type: string;
	readonly body: Buffer;
}

const kept = new Map<string, LookFile>();

/** The Dusk look's file at `path`, or null when it has none there. Each is read once. */
export function lookAnswer(path: string): LookFile | null {
	const name = path.startsWith(LOOK_PATH) ? path.slice(LOOK_PATH.length) : '';
	const file = Object.hasOwn(FILES, name) ? FILES[name] : undefined;
	if (file === undefined) return null;
	const had = kept.get(name);
	if (had !== undefined) return had;
	const got = { type: file.type, body: file.read() };
	kept.set(name, got);
	return got;
}
