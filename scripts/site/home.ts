// The whole site GitHub Pages serves (`npm run site`): the showcase page (website/) at its root, and the docs (scripts/site/build.ts) under docs/. The docs held the root before the showcase page did, and pull requests, comments and released versions of Nightjar link to them there, so each docs page leaves a page at its old address that sends the reader on with their anchor (ADR 0060). An old anchor of the docs' index is sent on by the showcase page's own script. The pictures of `nightjar ui` stay at pictures/, where the Articles link them.
import { cpSync, readdirSync } from 'node:fs';
import { ArticleError } from '../../src/handbook/reader.js';
import { INDEX, OUT, PICTURES_DIR, buildSite, command, writeSite, type Page } from './build.js';
import { REDIRECT_SCRIPT, movedPage, redirectScript } from './redirects.js';

export const HOME = 'website';
export const DOCS = 'docs';
const LOST = '404.html';
const FOLDER_PAGE = /^([^/]+)\/index\.html$/;

// The docs' pages at their places in the whole site, with a page at each one's old address. GitHub Pages serves the 404 page from the root alone. `taken` names what the showcase page holds at the root, which no old address may cover.
export function wholeSite(docs: readonly Page[], taken: readonly string[]): Page[] {
	const folders = docs.flatMap((p) => FOLDER_PAGE.exec(p.path)?.[1] ?? []);
	const clash = folders.find((f) => [...taken, DOCS, PICTURES_DIR].includes(f));
	if (clash !== undefined)
		throw new ArticleError(
			INDEX,
			1,
			`the page ${clash} would cover ${clash}/ at the site's root: name the Article otherwise`
		);
	return [
		...docs.map((p) => (p.path === LOST ? p : { ...p, path: `${DOCS}/${p.path}` })),
		...folders.map((f) => ({
			path: `${f}/index.html`,
			html: movedPage(`../${DOCS}/${f}/`)
		})),
		{ path: REDIRECT_SCRIPT, html: redirectScript() }
	];
}

// Writes the whole site under `out`: the docs' pages, then the showcase page's files from `home`.
export function writeWholeSite(out: string, docs: readonly Page[], home: string = HOME): void {
	writeSite(out, wholeSite(docs, readdirSync(home)));
	cpSync(home, out, { recursive: true });
}

if (import.meta.filename === process.argv[1])
	await command(() => {
		const docs = buildSite('.');
		writeWholeSite(OUT, docs);
		console.log(
			`site: the showcase page, and ${String(docs.length)} files of the docs, in ${OUT}/`
		);
	});
