// Where the page sends a click: a Feature or Ticket on the Tracker, the pull requests on the Code host.
import { createHash } from 'node:crypto';
import { loadConfig } from './config.js';
import { endedInText, type EndedIn } from './ended-in.js';
import { repoFromRemote } from './github/api.js';
import { escape, html, type Html } from './html.js';
import { repoOfItem } from './repo-line.js';
import { DEFAULT_SIGNAL_NAMES, type SignalNames } from './signals.js';
import type { View } from './ui-views.js';
import { idText } from './view-text.js';

export interface Links {
	// "GitHub" or "Azure DevOps"; null for a Tracker the page cannot link to
	readonly tracker: string | null;
	// the Feature or Ticket on the Tracker; null for an id the Tracker has no page for
	readonly issue: (id: string) => string | null;
	readonly issues: string | null;
	// how the page writes a Feature's or Ticket's id where its lists span repos (GitHub with `tracker.reach` "owner", docs/adr/0026), read through `namedId`: every id names its repo the same way, the Home repo's too; left out where one repo's items are all it lists
	readonly named?: (id: string) => string;
	// the open issues assigned to a person on the Tracker, where its address can say so; else all its issues; null with no Tracker page
	readonly assigned: (person: string) => string | null;
	readonly pulls: string | null;
	// a branch's compare view on the Code host, against `base` (the Code host's own default branch when null); null with no Code host page
	readonly compare: (branch: string, base: string | null) => string | null;
	// a commit on the Code host; null with no Code host page
	readonly commit: (sha: string) => string | null;
	readonly signals: SignalNames;
	// the view these links are drawn in, which a link to a Logbook or a Session names (`inView`); left out, a link names none and the page it opens starts its trail at the Board
	readonly from?: View;
	// where a Logbook page's trail starts, for a page that is no view; it stands for `from`
	readonly back?: { readonly text: string; readonly href: string };
	// whether the page can give the Feature the Go where it is drawn (`goOffers`, src/ui-fleet-actions.ts); left out on a page that writes nothing to the Tracker, whose Give the Go is a link there
	readonly canGo?: (id: string) => boolean;
	// whether the page can take back the Go it gave the Feature: it gave it since it started, and the Feature still waits in the Queue; left out where it writes nothing
	readonly canTakeBack?: (id: string) => boolean;
	// the page takes a person's call on a Tripwire where the Feature is drawn, Keep this change or Undo it (docs/adr/0066); left out on a page that writes nothing
	readonly canCall?: boolean;
	// whether a Conflict fix may take the merge conflict of the pull request at `url`, once its Feature waits on nobody (docs/adr/0011); left out where the page cannot tell
	readonly fixesConflict?: (url: string) => boolean;
	// the page is of another repo, whose files do not say whether the run that builds in it is on
	readonly otherRun?: boolean;
}

export const NO_LINKS: Links = {
	tracker: null,
	issue: () => null,
	issues: null,
	assigned: () => null,
	pulls: null,
	compare: () => null,
	commit: () => null,
	signals: DEFAULT_SIGNAL_NAMES
};

// Which of `fixable`, the pull requests of the repo at `root` with a conflict a Conflict fix may still take, by url, it does take: none where its factory.json leaves `conflicts` off or cannot be read
export function conflictFixes(root: string, fixable: readonly string[]): (url: string) => boolean {
	const on = () => {
		try {
			return loadConfig(root).conflicts?.enabled === true;
		} catch {
			return false;
		}
	};
	const taken = new Set(fixable.length > 0 && on() ? fixable : []);
	return (url) => taken.has(url);
}

// a link that opens elsewhere, in a new tab that cannot reach back to the page
export const EXTERNAL = html`target="_blank" rel="noreferrer noopener"`;

// a javascript: link in a pull request url would run on click
export const safeUrl = (url: string) => /^https?:\/\//.test(url);

// The query of a link to a Logbook or a Session: another repo's Logbook (`repo`), and the view the link came from (`from`), which the page it opens starts its trail at
export const queryOf = (repo?: string, from?: View) => {
	const pairs = [
		...(repo === undefined ? [] : [`repo=${encodeURIComponent(repo)}`]),
		...(from === undefined ? [] : [`from=${from}`])
	];
	return pairs.length === 0 ? '' : `?${pairs.join('&')}`;
};

// A Feature's Logbook page, its id made safe as one part of the path; `repo` names another repo the person's run builds in, whose Logbook the page reads from that repo's recorded root; `from` is the view the link is in
export const featureHref = (id: string, repo?: string, from?: View) =>
	escape(`/features/${encodeURIComponent(id)}${queryOf(repo, from)}`);

// A Session's own page; `from` is the view the link is in, which the Logbook it came from keeps
export const sessionHref = (id: string, from?: View) =>
	escape(`/sessions/${encodeURIComponent(id)}${queryOf(undefined, from)}`);

// Where a Failed or Handed back Build ended, as one link: its sentence (`endedInText`) opens the Session that ended it at that Session's last unrecovered Tool call (`/sessions/<id>#call-<n>`), or at the Session alone where it has none, the sentence then saying why. `from` is the view the link is in.
export function endedInHtml(e: EndedIn, from?: View): Html {
	const call = e.call.kind === 'call' ? html`#call-${e.call.n}` : html``;
	const at = e.call.kind === 'call' ? html` at Tool call ${e.call.n}` : html``;
	return html`<a class="endat" href="${sessionHref(e.session, from)}${call}" title="Open Session ${escape(e.session)}${at}">${escape(endedInText(e))}</a>`;
}

// One file's change on a pull request, where the Code host's address of it says how to reach a file: GitHub's Files tab at the file (its anchor the SHA-256 of the path), Azure DevOps's Files tab with the path; else the pull request itself. Null for an address that is no web page.
export function fileDiffHref(pullUrl: string, file: string): string | null {
	if (!/^https:\/\//.test(pullUrl)) return null;
	const url = pullUrl.replace(/\/+$/, '');
	if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/.test(url))
		return `${url}/files#diff-${createHash('sha256').update(file).digest('hex')}`;
	if (/\/pullrequest\/\d+$/.test(url))
		return `${url}?_a=files&path=${encodeURIComponent(`/${file}`)}`;
	return url;
}

// The same links, for the page of one view: the Logbook and Session links they draw name that view
export const inView = (links: Links, from: View): Links => ({ ...links, from });

// An id as the page writes it: `#42`, or `app#42` on a page that spans repos, whichever repo it lives in
export const namedId = (id: string, links: Links): string => links.named?.(id) ?? idText(id);

// A Ticket's id beside its Feature, which names the repo already: its number alone, unless it lives in another repo than the Feature
export const ticketId = (id: string, feature: string, links: Links): string =>
	links.named !== undefined && repoOfItem(id) === repoOfItem(feature)
		? `#${id.slice(id.indexOf('#') + 1)}`
		: namedId(id, links);

// An id, as a link to its page on the Tracker when the page knows one
export const idHtml = (id: string, links: Links = NO_LINKS): Html =>
	idLinked(id, namedId(id, links), links);

export const ticketIdHtml = (id: string, feature: string, links: Links, kind?: 'Ticket'): Html => {
	const words = ticketId(id, feature, links);
	return idLinked(id, kind === undefined ? words : `${kind} ${words}`, links);
};

const idLinked = (id: string, words: string, links: Links): Html => {
	const text = escape(words);
	const href = links.issue(id);
	return href === null
		? text
		: html`<a class="ext" href="${escape(href)}" ${EXTERNAL} title="Open ${text} on ${escape(links.tracker ?? 'the Tracker')}">${text}</a>`;
};

// What stands beside an id while the page has not read its Feature's title: words, never the id again
export const UNTITLED = 'title not read yet';

const part = (text: string) => text.split('/').map(encodeURIComponent).join('/');
const azure = (organization: string, project: string) =>
	`https://dev.azure.com/${part(organization)}/${part(project)}`;

// How a page whose lists span the repos of the owner of `home` writes an id: the repo's short name and the number, `app#42`, for an issue of `home` (a number alone) as for any other's. A repo of another owner keeps its full name, as two owners may each have an `app`.
export const namedIn =
	(home: string) =>
	(id: string): string => {
		const repo = /^\d+$/.test(id) ? home : repoOfItem(id);
		if (repo === null) return idText(id);
		const [owner, name = repo] = repo.split('/');
		const same = owner?.toLowerCase() === home.split('/')[0]?.toLowerCase();
		return `${same ? name : repo}#${id.slice(id.indexOf('#') + 1)}`;
	};

// Links from the repo's factory.json; `origin` names the GitHub repo when factory.json leaves it out. A repo that cannot be read gets none.
export function linksFor(root: string, origin: string | null): Links {
	let config: ReturnType<typeof loadConfig>;
	try {
		config = loadConfig(root);
	} catch {
		return NO_LINKS;
	}
	const fromOrigin = origin === null ? null : repoFromRemote(origin);
	const { tracker, codeHost } = config;
	const numeric = (id: string) => /^\d+$/.test(id);

	let issue: Links['issue'] = () => null;
	let issues: string | null = null;
	let assigned: Links['assigned'] = () => null;
	let name: string | null = null;
	let named: Links['named'];
	if (tracker.type === 'github') {
		const repo = tracker.repo ?? fromOrigin;
		if (repo !== null) {
			name = 'GitHub';
			if (tracker.reach === 'owner') named = namedIn(repo);
			issues = `https://github.com/${part(repo)}/issues`;
			issue = (id) => {
				if (numeric(id)) return `${issues ?? ''}/${id}`;
				// an issue of another repo of the owner, `owner/name#N` (docs/adr/0026)
				const other = repoOfItem(id);
				return other === null
					? null
					: `https://github.com/${part(other)}/issues/${id.split('#')[1] ?? ''}`;
			};
			assigned = (person) =>
				`${issues ?? ''}?q=${encodeURIComponent(`is:issue is:open assignee:${person}`)}`;
		}
	} else if (tracker.type === 'azure-devops') {
		name = 'Azure DevOps';
		const base = `${azure(tracker.organization, tracker.project)}/_workitems`;
		issues = base;
		issue = (id) => (numeric(id) ? `${base}/edit/${id}` : null);
		// its work item pages take no assignee in the address
		assigned = () => base;
	}

	let pulls: string | null = null;
	let compare: Links['compare'] = () => null;
	let commit: Links['commit'] = () => null;
	if (codeHost.type === 'github') {
		const repo = codeHost.repo ?? fromOrigin;
		if (repo !== null) {
			const site = `https://github.com/${part(repo)}`;
			pulls = `${site}/pulls`;
			compare = (branch, base) =>
				`${site}/compare/${base === null ? '' : `${part(base)}...`}${part(branch)}`;
			commit = (sha) => `${site}/commit/${encodeURIComponent(sha)}`;
		}
	} else if (codeHost.type === 'azure-devops') {
		const site = `${azure(codeHost.organization, codeHost.project)}/_git/${part(codeHost.repo)}`;
		pulls = `${site}/pullrequests`;
		compare = (branch, base) =>
			`${site}/branchCompare?${base === null ? '' : `baseVersion=GB${encodeURIComponent(base)}&`}targetVersion=GB${encodeURIComponent(branch)}`;
		commit = (sha) => `${site}/commit/${encodeURIComponent(sha)}`;
	}

	return {
		tracker: name,
		issue,
		issues,
		...(named === undefined ? {} : { named }),
		assigned,
		pulls,
		compare,
		commit,
		signals: config.signals
	};
}
