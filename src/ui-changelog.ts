// The Changelog page of `nightjar ui` (`/changelog`, GLOSSARY.md): the Changelog shipped with the running Nightjar, CHANGELOG.md and the entry files of changelog/, read by its one reader (src/changelog.ts) on every request and grouped by release as the docs site groups it, Unreleased first, then each version newest first. Each entry is drawn as the docs site draws it, its links leading as the Handbook's do. What is new since this browser last opened the page is marked by src/browser/whats-new.ts, from the versions the page carries.
import {
	allEntries,
	byRelease,
	linkIssues,
	readChangelogSources,
	releaseAnchor,
	releaseName,
	type ChangelogEntry,
	type ChangelogRelease,
	type ChangelogSources
} from './changelog.js';
import { CHANGELOG, PACKAGE_ROOT, type Handbook } from './handbook/handbook.js';
import { blocksHtml, inlineHtml, type Render } from './handbook/render.js';
import { escape, html, joinHtml, type Html } from './html.js';
import { why } from './say.js';
import { GITHUB, repoLink } from './ui-handbook.js';
import { EXTERNAL } from './ui-links.js';

// The page's address on the server.
export const CHANGELOG_PATH = '/changelog';

/** The Changelog installed with this Nightjar; null where it cannot be read. */
export function shippedChangelog(root: string = PACKAGE_ROOT): ChangelogSources | null {
	try {
		const sources = readChangelogSources(root);
		return sources.log === null ? null : sources;
	} catch {
		return null;
	}
}

// How an entry's links lead: an Article into the Handbook with the way back to this page, a link to CHANGELOG.md itself to the entry on this page, any other file of the repo on GitHub, and an address with a scheme (a `#N` of the pointer line among them) in a tab of its own. An entry holds no picture.
function changelogRender(handbook: Handbook | null): Render {
	const link = repoLink(
		handbook,
		CHANGELOG,
		CHANGELOG_PATH,
		(anchor) => `${CHANGELOG_PATH}${anchor === '' ? '' : `#${anchor}`}`
	);
	return {
		resolve: link,
		picture: () => html``,
		linkAttrs: (href) => (/^https?:/.test(href) ? EXTERNAL : html``)
	};
}

// One entry, as the docs site draws it: its kind as a tag, its name as a heading at its anchor (with the link the Handbook's headings have), its date, its lead, its rest and its pointer line, muted. An entry a release holds carries its version, and a New mark the browser shows where this browser has not seen that release (src/browser/whats-new.ts); an Unreleased entry has neither, so it is never New.
function entryHtml(e: ChangelogEntry, r: Render): Html {
	const heading = blocksHtml(
		[
			{
				kind: 'heading',
				line: e.line,
				level: 3,
				text: [{ kind: 'text', text: e.name }],
				anchor: e.anchor
			}
		],
		r
	);
	const pointer =
		e.pointer === null
			? html``
			: html`<p class="cl-pointer">${inlineHtml(linkIssues(e.pointer, e.line, `${GITHUB}/issues`), r)}</p>`;
	const version = e.version === null ? html`` : html` data-version="${escape(e.version)}"`;
	const isNew =
		e.version === null ? html`` : html` <span class="cl-new" data-new hidden>New</span>`;
	return joinHtml(
		[
			html`<article class="cl-entry"${version}>`,
			html`<p class="cl-kind-line"><span class="cl-kind" data-kind="${escape(e.kind)}">${escape(e.kind)}</span>${isNew}</p>`,
			heading,
			html`<p class="cl-date"><time datetime="${escape(e.date)}">${escape(e.date)}</time></p>`,
			html`<p class="cl-lead">${inlineHtml(e.lead, r)}</p>`,
			blocksHtml(e.rest, r),
			pointer,
			html`</article>`
		],
		html`\n`
	);
}

// A release's section: its heading at its anchor, then its entries in file order.
function releaseHtml(release: ChangelogRelease, r: Render): Html {
	const heading = blocksHtml(
		[
			{
				kind: 'heading',
				line: 1,
				level: 2,
				text: [{ kind: 'text', text: releaseName(release.version) }],
				anchor: releaseAnchor(release.version)
			}
		],
		r
	);
	return joinHtml(
		[
			html`<section class="cl-release">`,
			heading,
			...release.entries.map((e) => entryHtml(e, r)),
			html`</section>`
		],
		html`\n`
	);
}

// What the page says under its heading, before the releases: what they are, and which version runs here, against which New is read.
const leadHtml = (running: string) =>
	html`<p>What each release of Nightjar added, improved and fixed, newest first. An entry under Unreleased is on <code>main</code> and in no release yet. This is Nightjar ${escape(running)}.</p>`;

/** The Changelog page's content, from the Changelog (a text is CHANGELOG.md with no entry file; null where the install has none) and the version that runs: each release in a section, Unreleased first; with no entry, a line that says so; with a file out of form, the reader's fault in their place. */
export function changelogMain(
	changelog: ChangelogSources | string | null,
	running: string,
	handbook: Handbook | null
): Html {
	const head = html`<h1 id="changelog">Changelog</h1>`;
	const page = (body: Html) =>
		html`<article class="prose cl" data-changelog>${head}${leadHtml(running)}${body}</article>`;
	if (changelog === null)
		return page(
			html`<p role="alert">The <code>CHANGELOG.md</code> installed with Nightjar could not be read.</p>`
		);
	let entries: ChangelogEntry[];
	try {
		entries = allEntries(
			typeof changelog === 'string' ? { log: changelog, entries: [] } : changelog
		);
	} catch (fault) {
		return page(
			html`<p role="alert">The Changelog installed with Nightjar is out of form, so its entries cannot be shown:</p><pre>${escape(why(fault))}</pre>`
		);
	}
	if (entries.length === 0) return page(html`<p>There are no entries yet.</p>`);
	const r = changelogRender(handbook);
	return page(
		joinHtml(
			byRelease(entries).map((release) => releaseHtml(release, r)),
			html`\n`
		)
	);
}
