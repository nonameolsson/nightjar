// Where the page sends a click: a Feature or Ticket on the Tracker, the pull requests on the Code host.
import { loadConfig } from './config.js';
import { repoFromRemote } from './github/api.js';
import { html, type Html } from './html.js';
import { escapeHtml } from './markdown.js';
import { DEFAULT_SIGNAL_NAMES, type SignalNames } from './signals.js';
import { idText } from './view-text.js';

export interface Links {
	// "GitHub" or "Azure DevOps"; null for a Tracker the page cannot link to
	readonly tracker: string | null;
	// the Feature or Ticket on the Tracker; null for an id the Tracker has no page for
	readonly issue: (id: string) => string | null;
	readonly issues: string | null;
	// the open issues assigned to a person on the Tracker, where its address can say so; else all its issues; null with no Tracker page
	readonly assigned: (person: string) => string | null;
	readonly pulls: string | null;
	// a branch's compare view on the Code host, against `base` (the Code host's own default branch when null); null with no Code host page
	readonly compare: (branch: string, base: string | null) => string | null;
	// a commit on the Code host; null with no Code host page
	readonly commit: (sha: string) => string | null;
	readonly signals: SignalNames;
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

// a link that opens elsewhere, in a new tab that cannot reach back to the page
export const EXTERNAL = html`target="_blank" rel="noreferrer noopener"`;

// a javascript: link in a pull request url would run on click
export const safeUrl = (url: string) => /^https?:\/\//.test(url);

// A Feature's Logbook page, its id made safe as one part of the path; `repo` names another repo the person's run builds in, whose Logbook the page reads from that repo's recorded root
export const featureHref = (id: string, repo?: string) =>
	escapeHtml(
		`/features/${encodeURIComponent(id)}${repo === undefined ? '' : `?repo=${encodeURIComponent(repo)}`}`
	);

// An id, as a link to its page on the Tracker when the page knows one
export const idHtml = (id: string, links: Links = NO_LINKS): Html => {
	const text = escapeHtml(idText(id));
	const href = links.issue(id);
	return href === null
		? text
		: html`<a class="ext" href="${escapeHtml(href)}" ${EXTERNAL} title="Open ${text} on ${escapeHtml(links.tracker ?? 'the Tracker')}">${text}</a>`;
};

const part = (text: string) => text.split('/').map(encodeURIComponent).join('/');
const azure = (organization: string, project: string) =>
	`https://dev.azure.com/${part(organization)}/${part(project)}`;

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
	if (tracker.type === 'github') {
		const repo = tracker.repo ?? fromOrigin;
		if (repo !== null) {
			name = 'GitHub';
			issues = `https://github.com/${part(repo)}/issues`;
			issue = (id) => (numeric(id) ? `${issues ?? ''}/${id}` : null);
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
		assigned,
		pulls,
		compare,
		commit,
		signals: config.signals
	};
}
