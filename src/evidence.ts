// Evidence (GLOSSARY.md): the build's own capture of a complete Feature's pages before its Review, and the draft pull request's section that lists them.
import { basename, join, matchesGlob } from 'node:path';
import type { Capture, Shot, Viewport } from './capture.js';
import type { Env } from './git.js';
import type { Note } from './logbook.js';
import type { Serve } from './serve.js';
import type { ItemId } from './tracker.js';
import type { WorkflowConfig } from './workflow.js';

export type CaptureConfig = NonNullable<WorkflowConfig['capture']>;

// Where the screenshots go in the Feature's worktree: under .factory/, which is never committed.
export const EVIDENCE_FOLDER = '.factory/evidence';

// How the build's capture went: skipped, as no file the branch changes is UI by capture.changed, or the screenshots it took and those it did not.
export type Evidence =
	| { readonly kind: 'skipped'; readonly why: string }
	| { readonly kind: 'captured'; readonly shots: readonly Shot[] };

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
}

// Every page at every viewport, not taken for one reason.
const notTaken = (paths: readonly string[], viewports: readonly Viewport[], why: string): Shot[] =>
	paths.flatMap((path) => viewports.map((viewport) => ({ path, viewport: viewport.name, why })));

// Serves the app, captures each page at each viewport, and stops serve, whatever happened. Advisory: nothing here throws for a missing browser, a serve that fails or a page that times out; each is a Shot not taken. Null when there is no page to capture.
export async function takeEvidence(o: EvidenceRun): Promise<Evidence | null> {
	const { config, say } = o;
	const id = `#${o.feature}`;
	const paths = config.paths;
	if (paths.length === 0) {
		say(`${id}: capture: no page to capture`);
		return null;
	}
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
	return { kind: 'captured', shots };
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

// The draft pull request's Evidence section: each page, and under it each viewport with its file or why it was not taken. Null with no screenshot to list.
export function evidenceSection(shots: readonly Shot[]): string | null {
	if (shots.length === 0) return null;
	const pages = new Map<string, Shot[]>();
	for (const shot of shots) pages.set(shot.path, [...(pages.get(shot.path) ?? []), shot]);
	const lines = [...pages].flatMap(([path, each]) => [
		`- \`${path}\``,
		...each.map((s) =>
			'file' in s
				? `  - ${s.viewport}: \`${basename(s.file)}\``
				: `  - ${s.viewport}: not taken: ${firstLine(s.why)}`
		)
	]);
	return `## Evidence\n\nNightjar opened each page of the served app in a headless browser at each screen size, before the Review. The screenshots are in \`${EVIDENCE_FOLDER}/\` of the Feature's worktree on the machine that built it.\n\n${lines.join('\n')}`;
}
