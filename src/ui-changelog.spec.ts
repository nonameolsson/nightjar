// The Changelog page of `nightjar ui` (/changelog): the shipped CHANGELOG.md and entry files of changelog/ grouped by release, each entry as the docs site draws it, its links as the Handbook's lead; the sidebar's Changelog entry on every page; and its ? button.
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { CHANGELOG, shippedHandbook } from './handbook/handbook.js';
import { changelogPage, noSessionPage, startUi, workflowsPage, type Ui } from './ui.js';
import { changelogMain, CHANGELOG_PATH, shippedChangelog } from './ui-changelog.js';
import { NO_LINKS } from './ui-links.js';

// Two releases and an Unreleased entry, newest first, written out of order of release so the grouping is the page's
const SAMPLE = `# Changelog

What each release added.

## 2026-12-14 — Fixed — Quiet retries

A retry no longer posts a second comment.

You see one comment per retry. See [the Fleet](docs/articles/fleet.md#the-health-strip) and [the form](docs/agents/changelog.md).

## 2026-12-11 — Added — The Changelog

Version: 0.11.0

See what each release of Nightjar added.

You open it from the sidebar. It is marked New after an upgrade.

Feature: #1086. Decision: \`docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md\`.

## 2026-12-01 — Improved — Faster checks

Version: 0.10.3

The check runs in half the time.

You wait less. See [this entry](CHANGELOG.md#2026-12-11-the-changelog).
`;

// The anchor of this Feature's own entry, which the shipped file holds for good: a shipped entry is never edited
const OWN_ANCHOR = '2026-12-16-the-changelog';

// The entries the shipped Changelog holds, counted by the `## ` lines of its files, listed and read here rather than by the reader the page uses, so an entry or a file the page drops fails
const entriesShipped = (): number => {
	const folder = 'changelog';
	// a release that ships every entry leaves no folder
	const files = existsSync(folder)
		? readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md'))
		: [];
	return [CHANGELOG, ...files.map((f) => join(folder, f))]
		.flatMap((file) => readFileSync(file, 'utf8').split('\n'))
		.filter((l) => l.startsWith('## ')).length;
};

const windows: Window[] = [];
const made: string[] = [];
afterEach(async () => {
	await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
	for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// a checkout with a factory.json; placeholder repo names only, as scripts/leak-check.ts asks
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-ui-changelog-'));
	made.push(root);
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		})
	);
	return root;
}

// markup in a DOM of its own, its scripts not run
const documentOf = (markup: string) => {
	const window = new Window();
	windows.push(window);
	window.document.body.innerHTML = markup;
	return window.document;
};
type Doc = ReturnType<typeof documentOf>;

const mainOf = (changelog: Parameters<typeof changelogMain>[0]) =>
	documentOf(changelogMain(changelog, '0.11.0', shippedHandbook()));

describe('the Changelog page', () => {
	it('groups the entries Unreleased first, then each version newest first, each entry at its anchor', () => {
		const doc = mainOf(SAMPLE);
		const sections = [...doc.querySelectorAll('section.cl-release')];
		expect(sections.map((s) => s.querySelector('h2')?.id)).toEqual([
			'unreleased',
			'v0-11-0',
			'v0-10-3'
		]);
		expect(sections.map((s) => s.querySelector('h2')?.getAttribute('aria-label'))).toEqual([
			'Unreleased',
			'0.11.0',
			'0.10.3'
		]);
		expect(sections.map((s) => [...s.querySelectorAll('h3')].map((h) => h.id))).toEqual([
			['2026-12-14-quiet-retries'],
			['2026-12-11-the-changelog'],
			['2026-12-01-faster-checks']
		]);
	});

	it('draws each entry as the docs site does: its kind, name, date, lead, rest and pointer', () => {
		const entry = mainOf(SAMPLE).querySelector('article.cl-entry[data-version="0.11.0"]');
		expect(entry?.querySelector('.cl-kind')?.textContent).toBe('Added');
		expect(entry?.querySelector('.cl-kind')?.getAttribute('data-kind')).toBe('Added');
		expect(entry?.querySelector('h3')?.getAttribute('aria-label')).toBe('The Changelog');
		expect(entry?.querySelector('h3 a.anchor')?.getAttribute('href')).toBe(
			'#2026-12-11-the-changelog'
		);
		expect(entry?.querySelector('.cl-date time')?.getAttribute('datetime')).toBe('2026-12-11');
		expect(entry?.querySelector('.cl-lead')?.textContent).toBe(
			'See what each release of Nightjar added.'
		);
		expect(entry?.querySelector('.cl-lead + p')?.textContent).toBe(
			'You open it from the sidebar. It is marked New after an upgrade.'
		);
		const issue = entry?.querySelector('.cl-pointer a');
		expect(issue?.getAttribute('href')).toBe(
			'https://github.com/nonameolsson/nightjar/issues/1086'
		);
		expect(issue?.getAttribute('target')).toBe('_blank');
		expect(entry?.querySelector('.cl-pointer code')?.textContent).toBe(
			'docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md'
		);
	});

	it('carries the version of an entry a release holds, with a New mark hidden until the browser shows it, and none on an Unreleased entry', () => {
		const doc = mainOf(SAMPLE);
		expect(doc.querySelector('[data-changelog]')).not.toBeNull();
		const entries = [...doc.querySelectorAll('article.cl-entry')];
		expect(entries.map((e) => e.getAttribute('data-version'))).toEqual([null, '0.11.0', '0.10.3']);
		expect(
			entries.map((e) => e.querySelector('[data-new]')?.hasAttribute('hidden') ?? null)
		).toEqual([null, true, true]);
		expect(doc.body.textContent).toContain('This is Nightjar 0.11.0.');
	});

	it('opens a link to an Article in the Handbook with the way back here, one to the Changelog itself on this page, and any other file on GitHub', () => {
		const links = [...mainOf(SAMPLE).querySelectorAll('.cl-entry p a')].map((a) =>
			a.getAttribute('href')
		);
		expect(links).toContain('/handbook/fleet?from=%2Fchangelog#the-health-strip');
		expect(links).toContain(
			'https://github.com/nonameolsson/nightjar/blob/main/docs/agents/changelog.md'
		);
		expect(links).toContain('/changelog#2026-12-11-the-changelog');
	});

	it('says there are no entries yet when CHANGELOG.md has none', () => {
		const doc = mainOf('# Changelog\n\nWhat each release added.\n');
		expect(doc.querySelector('section.cl-release')).toBeNull();
		expect(doc.body.textContent).toContain('There are no entries yet.');
		expect(mainOf('').body.textContent).toContain('There are no entries yet.');
	});

	it('says why in place of the entries when the file is out of form or missing', () => {
		const bad = mainOf('# Changelog\n\n## 2026-12-11 - Added - Hyphens\n\nA lead.\n\nOne more.\n');
		expect(bad.querySelector('[role="alert"]')?.textContent).toContain('out of form');
		expect(bad.querySelector('pre')?.textContent).toContain(`${CHANGELOG}:3:`);
		expect(mainOf(null).querySelector('[role="alert"]')?.textContent).toContain(
			'could not be read'
		);
	});

	it('shows an entry that is only a file as Unreleased, at the anchor it keeps after release', () => {
		const entry = '## 2026-12-20 — Added — A file\n\nYou see it.\n\nIt works.\n';
		const root = repo();
		writeFileSync(join(root, CHANGELOG), SAMPLE);
		mkdirSync(join(root, 'changelog'));
		writeFileSync(join(root, 'changelog', '7.md'), entry);
		const unreleased = (doc: Doc) => [
			...doc.querySelectorAll('section.cl-release:has(h2#unreleased) h3')
		];
		const before = documentOf(changelogMain(shippedChangelog(root), '0.11.0', shippedHandbook()));
		expect(unreleased(before).map((h) => h.id)).toEqual([
			'2026-12-20-a-file',
			'2026-12-14-quiet-retries'
		]);

		// as a release leaves it: in CHANGELOG.md with its Version: line, and no file
		rmSync(join(root, 'changelog'), { recursive: true });
		writeFileSync(
			join(root, CHANGELOG),
			SAMPLE.replace('## ', `${entry.replace('\n\n', '\n\nVersion: 0.12.0\n\n')}\n## `)
		);
		const after = documentOf(changelogMain(shippedChangelog(root), '0.12.0', shippedHandbook()));
		expect(after.querySelector('section.cl-release:has(h2#v0-12-0) h3')?.id).toBe(
			'2026-12-20-a-file'
		);
	});

	it('reads the shipped Changelog and draws each of its entries at its anchor', () => {
		const shipped = shippedChangelog();
		expect(shipped).not.toBeNull();
		const doc = mainOf(shipped);
		expect(doc.querySelector('[role="alert"]')).toBeNull();
		const ids = [...doc.querySelectorAll('.cl-entry h3')].map((h) => h.id);
		expect(ids).toHaveLength(entriesShipped());
		expect(ids).toContain(OWN_ANCHOR);
	});
});

describe('the Changelog in the sidebar', () => {
	const pages = (doc: Doc) =>
		[...doc.querySelectorAll('.side-pages a')].map((a) => [
			a.getAttribute('href'),
			a.getAttribute('aria-current')
		]);

	it('is listed after Workflows on every page, marked current on /changelog alone', async () => {
		expect(pages(documentOf(changelogPage(NO_LINKS, undefined, SAMPLE)))).toEqual([
			['/workflows', null],
			[CHANGELOG_PATH, 'page'],
			['/settings', null]
		]);
		expect(pages(documentOf(noSessionPage('s-1')))).toEqual([
			['/workflows', null],
			[CHANGELOG_PATH, null],
			['/settings', null]
		]);
		expect(pages(documentOf(await workflowsPage(repo())))).toEqual([
			['/workflows', 'page'],
			[CHANGELOG_PATH, null],
			['/settings', null]
		]);
	});

	it('carries the running version and a New mark, hidden, that a screen reader hears as new entries', () => {
		const link = documentOf(noSessionPage('s-1')).querySelector(`a[href="${CHANGELOG_PATH}"]`);
		expect(link?.getAttribute('data-running')).toMatch(/^\d+\.\d+\.\d+/);
		const mark = link?.querySelector('[data-new]');
		expect(mark?.hasAttribute('hidden')).toBe(true);
		expect(mark?.querySelector('[aria-hidden="true"]')?.textContent).toBe('New');
		expect(mark?.querySelector('.sr')?.textContent).toBe(', new entries');
	});
});

describe('the Changelog’s ? button', () => {
	it('opens How this works from the "Changelog" section of the ui Article', () => {
		const doc = documentOf(changelogPage(NO_LINKS, undefined, SAMPLE));
		const button = doc.querySelector('.pagebar .how-open');
		expect(button?.getAttribute('popovertarget')).toBe('how-changelog');
		const box = doc.getElementById('how-changelog');
		expect(box?.querySelector('.how-title')?.textContent).toBe('How the Changelog works');
		expect(box?.querySelector('.how-title')?.getAttribute('data-place')).toBe('changelog');
		expect(box?.querySelector('.how-lead')?.textContent).toContain('/changelog');
		expect(box?.querySelector('.how-more')?.getAttribute('href')).toBe(
			'/handbook/ui?from=%2Fchangelog#changelog'
		);
	});
});

describe('GET /changelog', () => {
	let ui: Ui | null = null;
	afterEach(async () => {
		await ui?.close();
		ui = null;
	});

	it('answers 200 with the shipped Changelog', async () => {
		ui = await startUi({ root: repo(), port: 0 });
		const got = await fetch(`http://127.0.0.1:${String(ui.port)}${CHANGELOG_PATH}`);
		expect(got.status).toBe(200);
		const doc = documentOf(await got.text());
		expect(doc.querySelector('h1')?.textContent).toBe('Changelog');
		expect(doc.querySelector('[role="alert"]')).toBeNull();
		const ids = [...doc.querySelectorAll('.cl-entry h3')].map((h) => h.id);
		expect(ids).toHaveLength(entriesShipped());
		expect(ids).toContain(OWN_ANCHOR);
	});
});
