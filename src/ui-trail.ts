// The trail in the head of a Logbook, Session or Workflow page: the way back to where the person came from, now that the sidebar holds the views and the pages hold no "Back to the Board". It starts at the view a link named in `?from=` (the Board when none, or one the page does not have), goes through the Feature's Logbook, and ends at the page itself, as text.
import { escape, html, joinHtml, type Html } from './html.js';
import { sessionFeatureLink, sessionLogbookLink } from './ui-session-head.js';
import { featureHref, namedId, sessionHref, type Links } from './ui-links.js';
import { TRAIL_START, viewWord, type View } from './ui-views.js';
import type { SessionWhere } from './session-where.js';
import { TEMPLATES_HREF, WORKFLOWS_PATH } from './ui-workflows.js';

// One part of a trail: its words and where it goes; no `href` is the page itself
interface Crumb {
	readonly text: string;
	readonly href?: Html;
	// the place the part opens, whose icon and hue lead it (src/ui-style.ts, `a[data-place]`)
	readonly place?: View | 'workflows';
	// the page one step up, which a phone's bar shows alone as its way back (src/styles/app.css)
	readonly up?: true;
}

// A labelled `nav`: each part but the last a link, the last the page itself with `aria-current`, so a screen reader hears where it is
function trail(parts: readonly Crumb[]): Html {
	const items = parts.map((part) =>
		part.href === undefined
			? html`<li><span aria-current="page">${escape(part.text)}</span></li>`
			: html`<li${part.up === true ? html` data-up` : ''}><a href="${part.href}"${part.place === undefined ? '' : html` data-place="${part.place}"`}>${escape(part.text)}</a></li>`
	);
	return html`<nav class="trail" aria-label="Breadcrumb"><ol>${joinHtml(items)}</ol></nav>`;
}

// The view the person came from, as the sidebar lists it; its own URL is the view's
const start = (from: View | undefined): Crumb => {
	const view = from ?? TRAIL_START;
	return { text: viewWord(view), href: html`/#${view}`, place: view };
};

const up = (crumb: Crumb): Crumb => ({ ...crumb, up: true });

// The Feature, by its id and its title where the page knows one
const featureText = (feature: string, title: string | undefined, links: Links) =>
	title === undefined ? namedId(feature, links) : `${namedId(feature, links)} ${title}`;

// A Feature's Logbook: `Today › #264 SSO › Logbook`. `repo` names another repo the run builds in, whose Logbook it is.
export function logbookTrail(
	feature: string,
	title: string | undefined,
	links: Links,
	repo?: string
): Html {
	// `back` is the way back to a page that is no view, which stands where the view would
	const { from, back } = links;
	return trail([
		up(back === undefined ? start(from) : { text: back.text, href: escape(back.href) }),
		{ text: featureText(feature, title, links), href: featureHref(feature, repo, from) },
		{ text: 'Logbook' }
	]);
}

// A Session goes through its Feature's Logbook, at the Build it belongs to: `Board › #264 SSO › Logbook › Session`. A Session of no Feature has none to go through.
export function sessionTrail(
	where: SessionWhere | null,
	title: string | undefined,
	links: Links
): Html {
	const { from } = links;
	const feature = where?.feature ?? null;
	if (feature === null) return trail([up(start(from)), { text: 'Session' }]);
	return trail([
		start(from),
		{ text: featureText(feature, title, links), href: sessionFeatureLink(feature, where, from) },
		up({ text: 'Logbook', href: sessionLogbookLink(feature, where, from) }),
		{ text: 'Session' }
	]);
}

// Two tries compared go through the first one's page: `Board › #264 SSO › Logbook › Session › Compare`, its Session the way back to the try the person compared from.
export function compareTrail(
	where: SessionWhere | null,
	title: string | undefined,
	links: Links,
	session: string
): Html {
	const { from } = links;
	const feature = where?.feature ?? null;
	const own = up({ text: 'Session', href: sessionHref(session, from) });
	if (feature === null) return trail([start(from), own, { text: 'Compare' }]);
	return trail([
		start(from),
		{ text: featureText(feature, title, links), href: sessionFeatureLink(feature, where, from) },
		{ text: 'Logbook', href: sessionLogbookLink(feature, where, from) },
		own,
		{ text: 'Compare' }
	]);
}

// One Workflow's page: `Workflows › design-review`
export const workflowTrail = (name: string): Html =>
	trail([
		up({ text: 'Workflows', href: escape(WORKFLOWS_PATH), place: 'workflows' }),
		{ text: name }
	]);

// A shipped Workflow template's page: `Workflows › Templates › qa`
export const templateTrail = (name: string): Html =>
	trail([
		{ text: 'Workflows', href: escape(WORKFLOWS_PATH), place: 'workflows' },
		up({ text: 'Templates', href: escape(TEMPLATES_HREF) }),
		{ text: name }
	]);
