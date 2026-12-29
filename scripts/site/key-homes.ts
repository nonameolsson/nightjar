// Where the idea behind each `factory.json` key is explained, so its Reference entry links there (`site.md`, "every entry links to Learn").
// A home says how to set the key. The idea behind it, where Learn teaches it, is in KEY_IDEAS.
// A key with no home of its own takes its nearest parent's: `limits.ticketUsd` takes `limits`'s. Every top-level key needs one (`key-homes.spec.ts`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slug } from '../../src/handbook/reader.js';

// A key's full path, as factory-json.md heads it, to an Article in docs/articles/ and, after `#`, the anchor of its section; no anchor for the whole page.
export const KEY_HOMES: Readonly<Record<string, string>> = {
	$schema: 'configure.md#factoryjson',
	nightjar: 'configure.md#nightjar-the-version-the-file-needs',
	tracker: 'configure.md#tracker-and-codehost',
	'tracker.reach': 'many-repos.md#one-run-for-every-repo-of-an-owner-github',
	codeHost: 'configure.md#tracker-and-codehost',
	check: 'configure.md#check-is-the-work-good',
	quickCheck: 'configure.md#quickcheck-a-fast-check-first',
	gate: 'red-check.md',
	tests: 'proof.md',
	tripwires: 'configure.md#tripwires-guard-more-of-your-files',
	allowedCommands: 'configure.md#allowedcommands-what-the-agent-may-run',
	rules: 'configure.md#rules-and-plugins-more-for-the-agent',
	plugins: 'configure.md#rules-and-plugins-more-for-the-agent',
	model: 'configure.md#model-and-effort-how-hard-the-agent-works',
	effort: 'configure.md#model-and-effort-how-hard-the-agent-works',
	review: 'configure.md#review',
	limits: 'limits.md#every-limit-its-default-and-its-key',
	preflight: 'preflight.md',
	verifier: 'configure.md#verifier-test-each-acceptance-criterion',
	survey: 'survey.md',
	explore: 'explore.md#what-it-costs',
	signals: 'configure.md#signals-rename-the-labels',
	mark: 'configure.md#mark-the-nightjar-mark',
	issueStatus: 'configure.md#issuestatus-show-the-standing-on-the-issue',
	workflows: 'workflows.md#write-your-own',
	'workflows.<name>.description': 'workflows.md#a-workflows-description',
	'workflows.<name>.prompt': 'workflows.md#a-workflows-own-prompt',
	'workflows.<name>.output': 'workflows.md#findings-not-code-output-note',
	'workflows.<name>.serve': 'running-app.md#serve-the-app-and-reach-localhost',
	'workflows.<name>.localNetwork': 'running-app.md#serve-the-app-and-reach-localhost',
	'workflows.<name>.takes': 'workflows.md#build-every-ticket-more-than-once',
	'workflows.<name>.model': 'workflows.md#a-workflows-model-and-effort',
	'workflows.<name>.effort': 'workflows.md#a-workflows-model-and-effort',
	'workflows.<name>.capture': 'running-app.md#screenshots-as-evidence-capture',
	sources: 'sources.md',
	'sources.<name>.cron': 'sources.md#schedules',
	'sources.<name>.branchPrefixes': 'dependency-bots.md',
	'sources.<name>.url': 'alertmanager.md',
	'sources.<name>.tokenEnv': 'alertmanager.md',
	'sources.<name>.receiver': 'alertmanager.md#choose-the-alerts-a-repo-takes',
	'sources.<name>.matchers': 'alertmanager.md#choose-the-alerts-a-repo-takes',
	'sources.<name>.key': 'sources.md#a-webhook',
	'sources.<name>.secretEnv': 'sources.md#a-webhook',
	'sources.<name>.template': 'sources.md#write-a-template',
	'sources.<name>.maxPerDay': 'sources.md#limit-what-a-source-makes',
	'sources.<name>.go': 'sources.md#a-standing-go',
	'sources.<name>.owner': 'sources.md#a-standing-go',
	defaultWorkflow: 'workflows.md#the-idea',
	trusted: 'configure.md#trusted-whose-comments-and-go-count',
	branchPrefix: 'configure.md#branchprefix-name-nightjars-branches',
	serveReadySeconds: 'configure.md#ports-reserve-ports-for-a-run',
	setup: 'configure.md#setup-install-what-the-build-needs',
	ports: 'configure.md#ports-reserve-ports-for-a-run',
	pullChecks: 'configure.md#pullchecks-fix-red-ci-on-the-drafts',
	conflicts: 'learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in',
	publish: 'configure.md#publish-take-ready-drafts-out-of-draft'
};

// What each top-level key sets, in a few words: its row in the table that opens factory-json.md. Its entry there has the rest, from the schema.
export const KEY_SUMMARIES: Readonly<Record<string, string>> = {
	$schema: 'Completion and errors in your editor',
	nightjar: 'The oldest Nightjar that may read the file',
	tracker: 'Where the Features and Tickets live',
	codeHost: 'Where the pull requests open',
	check: 'The command that says the work is good',
	quickCheck: 'A fast command to run before the check',
	gate: 'What the agent is told about a red check',
	tests: 'Your test files, to prove that new tests can fail',
	tripwires: 'More files to guard',
	allowedCommands: 'What the agent may run',
	rules: 'One more text file for the agent to read',
	plugins: 'Plugin folders every Session loads',
	model: 'The model every Session starts from',
	effort: 'How hard that model thinks',
	review: 'The review of the whole change, before the draft opens',
	limits: 'What a Ticket may spend, and how many rounds it gets',
	preflight: 'A look at the Feature before its first Ticket',
	verifier: 'A test of each acceptance criterion',
	survey: 'Which files the Survey counts as source and tests',
	explore: 'What an Exploration may spend, and the app it may use',
	signals: 'Your own names for the labels',
	mark: "The label that marks Nightjar's work",
	issueStatus: 'Whether the issue shows its progress as a status',
	workflows: 'Work you add to a build',
	sources: 'What makes Features besides a person',
	defaultWorkflow: 'The Workflow of a Feature that names none',
	trusted: 'Whose comments and Go count',
	branchPrefix: "How Nightjar's branches start",
	serveReadySeconds: 'How long your app may take to start',
	setup: 'The command that installs what a build needs',
	ports: 'Ports kept for each run',
	pullChecks: 'Fixes for red CI on the drafts',
	conflicts: 'Fixes for drafts that conflict with their base',
	publish: 'Whether a ready draft is taken out of draft'
};

// The Learn section that teaches the idea behind a top-level key, which its entry links to after its home. A key no Learn section teaches has none, and a nested key leaves it to its parent.
export const KEY_IDEAS: Readonly<Record<string, string>> = {
	tracker: 'learn/features-and-tickets.md#where-the-work-lives-the-tracker-and-the-code-host',
	codeHost: 'learn/features-and-tickets.md#where-the-work-lives-the-tracker-and-the-code-host',
	check: 'learn/one-build.md#the-check-done-means-green',
	quickCheck: 'learn/one-build.md#fix-rounds-and-quick-rounds',
	tests: 'learn/trusting-the-check.md#a-proof-run-does-the-new-test-fail-without-the-change',
	tripwires: 'learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it',
	allowedCommands: 'learn/one-build.md#the-sandbox-what-the-agent-can-reach',
	setup: 'learn/one-build.md#the-sandbox-what-the-agent-can-reach',
	model: 'learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from',
	effort: 'learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from',
	review: 'learn/the-review.md',
	limits: 'learn/spending-and-waiting.md#the-caps-on-a-ticket-what-one-ticket-may-spend',
	signals: 'learn/signals-and-the-go.md#signals-marks-on-your-tracker',
	issueStatus: 'learn/watching.md#standing-where-each-feature-stands',
	workflows: 'learn/shape-the-build.md#a-workflow-your-own-work-picked-per-feature',
	defaultWorkflow: 'learn/shape-the-build.md#a-workflow-your-own-work-picked-per-feature',
	trusted: 'learn/signals-and-the-go.md#trusted-comments-whose-answer-reaches-the-agent',
	pullChecks: 'learn/talk-back.md#a-pull-check-fix-nightjar-mends-its-own-red-draft',
	publish: 'learn/talk-back.md#publish-out-of-draft'
};

// The parent of a key's path: `limits.ticketUsd` to `limits`, `tests[]` to `tests`; '' for a top-level key.
export const parentOf = (path: string): string => {
	const parent = path.replace(/(?:\[\]|\.[^.]+)$/, '');
	return parent === path ? '' : parent;
};

// The home of a key: its own, else its nearest parent's; null when none has one.
export function homeOf(path: string): string | null {
	for (let p = path; p !== ''; p = parentOf(p)) {
		const home = KEY_HOMES[p];
		if (home !== undefined) return home;
	}
	return null;
}

// A Markdown file's headings outside code fences, each with its anchor as GitHub numbers them (a repeat gets -1, -2), as `markdownAnchors` reads them.
export function headingsOf(text: string): { level: number; anchor: string; text: string }[] {
	const prose = text.replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1/gm, '');
	const seen = new Map<string, number>();
	return [...prose.matchAll(/^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/gm)].map((m) => {
		const words = m[2] ?? '';
		const base = slug(words);
		const n = seen.get(base) ?? 0;
		seen.set(base, n + 1);
		return {
			level: (m[1] ?? '').length,
			anchor: n === 0 ? base : `${base}-${String(n)}`,
			text: words
		};
	});
}

// The line a key's Reference entry ends with: a link to its home, from the reference folder, with the page's title after a section, as a section's heading alone ("The idea") may not say where it is. `lead` is the words before the link. Throws when the page or the heading is not there, naming both.
export function homeLine(home: string, articles = 'docs/articles', lead = 'More in'): string {
	const [file = '', anchor = ''] = home.split('#');
	const headings = headingsOf(readFileSync(join(articles, file), 'utf8'));
	const page = headings.find((h) => h.level === 1);
	if (page === undefined) throw new Error(`key-homes: ${file} has no title`);
	if (anchor === '') return `${lead} [${page.text}](../${home}).`;
	const section = headings.find((h) => h.anchor === anchor);
	if (section === undefined) throw new Error(`key-homes: ${file} has no heading #${anchor}`);
	return `${lead} [${section.text}](../${home}), in ${page.text}${/[.?!]$/.test(page.text) ? '' : '.'}`;
}
