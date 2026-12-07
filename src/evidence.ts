// Evidence (GLOSSARY.md): the build's own capture of a complete Feature's pages before its Review, and the draft pull request's section that lists them.
import { basename, join, matchesGlob, relative } from 'node:path';
import type { Capture, Shot, Viewport } from './capture.js';
import type { EvidenceLink } from './code-host.js';
import type { Env } from './git.js';
import type { Note } from './logbook.js';
import type { ReviewEvidence } from './prompt.js';
import type { Serve } from './serve.js';
import type { ItemId } from './tracker.js';
import type { WorkflowConfig } from './workflow.js';
import type { TicketPage } from './worktree.js';

export type CaptureConfig = NonNullable<WorkflowConfig['capture']>;

// Where the screenshots go in the Feature's worktree: under .factory/, which is never committed.
export const EVIDENCE_FOLDER = '.factory/evidence';

// The most pages one capture opens, capture.paths and the Sessions' pages together.
export const MAX_PAGES = 12;

// A page the capture opens; `named` when a Ticket's Session named it: the Ticket, and the acceptance criterion it shows.
export interface PageToCapture {
	readonly path: string;
	readonly named?: { readonly ticket: ItemId; readonly shows: string };
}

// What the capture opened and took: each page, the screenshots taken and not taken, and how many pages were left out over MAX_PAGES.
export interface Captured {
	readonly pages: readonly PageToCapture[];
	readonly shots: readonly Shot[];
	readonly left: number;
}

// How the build's capture went: skipped, as no file the branch changes is UI by capture.changed, or the screenshots it took and those it did not.
export type Evidence =
	{ readonly kind: 'skipped'; readonly why: string } | ({ readonly kind: 'captured' } & Captured);

// The pages to open: capture.paths first, then the pages the Sessions named in Build order, each path once with the first `shows`, at most MAX_PAGES; `left` counts the rest.
export function pagesToCapture(
	paths: readonly string[],
	named: readonly TicketPage[]
): { readonly pages: PageToCapture[]; readonly left: number } {
	const all = new Map<string, PageToCapture>();
	for (const path of paths) if (!all.has(path)) all.set(path, { path });
	for (const p of named) {
		if (!all.has(p.path))
			all.set(p.path, { path: p.path, named: { ticket: p.ticket, shows: p.shows } });
	}
	const pages = [...all.values()];
	return { pages: pages.slice(0, MAX_PAGES), left: Math.max(0, pages.length - MAX_PAGES) };
}

export interface EvidenceRun {
	readonly capture: Capture;
	readonly serve: Serve;
	readonly say: (line: string) => void;
	// the Feature's Logbook
	readonly note: Note;
	readonly feature: ItemId;
	// the Workflow's serve command and its capture
	readonly command: string;
	readonly config: CaptureConfig;
	// the Feature's worktree, where serve runs and the screenshots go under EVIDENCE_FOLDER
	readonly folder: string;
	// what serve runs with: the machine's environment and the reserved ports
	readonly env: Env;
	// the port serve listens on; null when the run reserves none
	readonly port: number | null;
	// the browser findBrowser found; null when there is none
	readonly browser: string | null;
	// the files the Feature's branch changes against its base
	readonly files: () => Promise<readonly string[]>;
	// the pages the Sessions of the branch's Tickets named, in Build order
	readonly named: () => Promise<readonly TicketPage[]>;
}

// Every page at every viewport, not taken for one reason.
const notTaken = (paths: readonly string[], viewports: readonly Viewport[], why: string): Shot[] =>
	paths.flatMap((path) => viewports.map((viewport) => ({ path, viewport: viewport.name, why })));

// Serves the app, captures each page at each viewport, and stops serve, whatever happened. Advisory: nothing here throws for a missing browser, a serve that fails or a page that times out; each is a Shot not taken. Null when there is no page to capture.
export async function takeEvidence(o: EvidenceRun): Promise<Evidence | null> {
	const { config, say } = o;
	const id = `#${o.feature}`;
	const { pages, left } = pagesToCapture(config.paths, await o.named());
	if (pages.length === 0) {
		say(`${id}: capture: no page to capture`);
		return null;
	}
	if (left > 0) {
		say(
			`${id}: capture: ${String(left)} more page${left === 1 ? '' : 's'} left out, as a capture opens at most ${String(MAX_PAGES)}`
		);
	}
	const paths = pages.map((p) => p.path);
	const changed = config.changed;
	if (changed !== undefined) {
		const files = await o.files();
		const ui = files.some((file) => changed.some((glob) => matchesGlob(file, glob)));
		if (!ui) {
			const why = `no file the Feature changes matches capture.changed (${changed.join(', ')})`;
			say(`${id}: capture skipped: ${why}`);
			o.note({ kind: 'capture', taken: 0, notTaken: 0, skipped: true, why });
			return { kind: 'skipped', why };
		}
	}
	const shots = await shoot(o, paths);
	const taken = shots.filter((s) => 'file' in s).length;
	say(
		`${id}: captured ${String(taken)} of ${String(shots.length)} screenshots into ${EVIDENCE_FOLDER}/`
	);
	for (const shot of shots) {
		if ('why' in shot)
			say(`${id}: ${shot.path} at ${shot.viewport} not taken: ${firstLine(shot.why)}`);
	}
	o.note({ kind: 'capture', taken, notTaken: shots.length - taken });
	return { kind: 'captured', pages, shots, left };
}

async function shoot(o: EvidenceRun, paths: readonly string[]): Promise<readonly Shot[]> {
	const { viewports } = o.config;
	const port = o.port;
	if (port === null) {
		return notTaken(paths, viewports, 'no port is reserved for serve, so there is no page to open');
	}
	o.say(`#${o.feature}: serving ${o.command} for capture`);
	const served = await o.serve(o.command, o.folder, o.env, port);
	if (!served.ok) return notTaken(paths, viewports, `its serve command failed: ${served.tail}`);
	try {
		return await o.capture({
			browser: o.browser,
			port,
			paths,
			viewports,
			folder: join(o.folder, EVIDENCE_FOLDER)
		});
	} catch (fault) {
		const why = fault instanceof Error ? fault.message : String(fault);
		return notTaken(paths, viewports, `the capture failed: ${why}`);
	} finally {
		await served.stop();
	}
}

const firstLine = (text: string) => text.trim().split('\n')[0] ?? '';

// What the Review's Spec axis is shown of the capture: each screenshot by its file inside the worktree `folder`, with its page, viewport and the criterion a Session named for it, and each page and viewport not taken. Null with no screenshot taken, so the Spec prompt stays as it is without one.
export function reviewEvidence(captured: Captured, folder: string): ReviewEvidence | null {
	const named = new Map(captured.pages.map((p) => [p.path, p.named]));
	const taken: ReviewEvidence['taken'][number][] = [];
	const notTaken: ReviewEvidence['notTaken'][number][] = [];
	for (const shot of captured.shots) {
		if ('file' in shot) {
			const shows = named.get(shot.path)?.shows;
			taken.push({
				file: relative(folder, shot.file),
				page: shot.path,
				viewport: shot.viewport,
				...(shows === undefined ? {} : { shows })
			});
		} else notTaken.push({ page: shot.path, viewport: shot.viewport, why: firstLine(shot.why) });
	}
	return taken.length === 0 ? null : { taken, notTaken };
}

// Why a screenshot the Code host gave no word of is not attached.
export const NOT_ATTACHED = 'the Code host did not attach it';

// The screenshots taken, by their files, as `attachEvidence` takes them.
export const takenFiles = (captured: Captured): string[] =>
	captured.shots.flatMap((s) => ('file' in s ? [s.file] : []));

// A screenshot's line under its page: the image the Code host attached, else its file and why it is not attached, else, from a Code host that attaches none, its file.
function takenLine(
	shot: Shot & { readonly file: string },
	attached: ReadonlyMap<string, EvidenceLink> | null
): string {
	const file = `\`${basename(shot.file)}\``;
	if (attached === null) return `  - ${shot.viewport}: ${file}`;
	const link = attached.get(shot.file);
	if (link !== undefined && 'url' in link) {
		const alt = `${shot.path} at ${shot.viewport}`.replace(/[\\[\]]/g, '\\$&');
		return `  - ${shot.viewport}: ![${alt}](${link.url})`;
	}
	const why = link === undefined ? NOT_ATTACHED : firstLine(link.why);
	return `  - ${shot.viewport}: ${file}, taken but not attached: ${why}`;
}

// The draft pull request's Evidence section: each page, with the Ticket that named it and the criterion it shows, and under it each viewport with its screenshot or why it was not taken; then how many pages were left out. Each screenshot is the image the Code host attached when `attached` has its link, else its file, with why it is not attached when the Code host attaches (`attached` not null). `ref` names a Ticket as the Tracker does. Null with no screenshot to list.
export function evidenceSection(
	captured: Captured,
	ref: (id: ItemId) => string = (id) => `#${id}`,
	attached: readonly EvidenceLink[] | null = null
): string | null {
	const { shots, left } = captured;
	if (shots.length === 0) return null;
	const named = new Map(captured.pages.map((p) => [p.path, p.named]));
	const links = attached === null ? null : new Map(attached.map((l) => [l.file, l]));
	const pages = new Map<string, Shot[]>();
	for (const shot of shots) pages.set(shot.path, [...(pages.get(shot.path) ?? []), shot]);
	const lines = [...pages].flatMap(([path, each]) => {
		const by = named.get(path);
		return [
			`- \`${path}\`${by === undefined ? '' : `, from ${ref(by.ticket)}: ${by.shows}`}`,
			...each.map((s) =>
				'file' in s ? takenLine(s, links) : `  - ${s.viewport}: not taken: ${firstLine(s.why)}`
			)
		];
	});
	const out =
		left === 0
			? ''
			: `\n\n${String(left)} more page${left === 1 ? ' was' : 's were'} left out: a capture opens at most ${String(MAX_PAGES)}, \`capture.paths\` first, then the pages the Tickets' Sessions named, in Build order.`;
	return `## Evidence\n\nNightjar opened each page of the served app in a headless browser at each screen size, before the Review. The screenshots are in \`${EVIDENCE_FOLDER}/\` of the Feature's worktree on the machine that built it.\n\n${lines.join('\n')}${out}`;
}
