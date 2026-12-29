// --restricted keeps the person's own settings out, and dontAsk refuses what is not allowed here: nobody is there to approve it.

export const BUILD_TOOLS = [
	'Read',
	'Edit',
	'Write',
	'Glob',
	'Grep',
	'Bash',
	'Skill',
	'Agent',
	'TodoWrite'
];

// The reviewer only reads: no Edit, no Write, and Bash only for git's read commands.
export const REVIEW_TOOLS = ['Read', 'Glob', 'Grep', 'Bash'];

// The Preflight reads and nothing more: no Bash, no Edit, no Write.
export const PREFLIGHT_TOOLS = ['Read', 'Glob', 'Grep'];

// The Verifier reads and nothing more, as the Preflight does: it answers each spec's text, and Nightjar writes and runs it.
export const VERIFIER_TOOLS = ['Read', 'Glob', 'Grep'];

// Credentials, denied to sandboxed commands and the Read tool alike; the rest of home stays readable for nvm, mise, pyenv or ~/.cargo.
const CREDENTIAL_PATHS = [
	'~/.ssh',
	'~/.aws',
	'~/.azure',
	'~/.config',
	'~/.gnupg',
	'~/.docker',
	'~/.kube',
	'~/.netrc',
	'~/.npmrc',
	'~/.pypirc',
	'~/.git-credentials',
	// another Session's Transcripts and the login; Claude Code reads its own outside the sandbox
	'~/.claude*'
];

// Deny wins over any allow in Claude Code, so no config can loosen these.
const DENY = [
	'Bash(git commit *)',
	'Bash(git push *)',
	'Bash(git pull *)',
	'Bash(git fetch *)',
	'Bash(git clone *)',
	'Bash(git reset *)',
	'Bash(git checkout *)',
	'Bash(git switch *)',
	'Bash(git rebase *)',
	'Bash(git merge *)',
	'Bash(git stash *)',
	'Bash(git clean *)',
	'Bash(git branch *)',
	'Bash(git worktree *)',
	'Bash(git remote *)',
	'Bash(git config *)',
	'Bash(gh *)',
	'Bash(curl *)',
	'Bash(wget *)',
	'Bash(ssh *)',
	'Bash(scp *)',
	'Bash(nc *)',
	...CREDENTIAL_PATHS.flatMap((path) => [`Read(${path})`, `Read(${path}/**)`]),
	'WebFetch',
	'WebSearch'
];

const READ_GIT = [
	'Bash(git status)',
	'Bash(git status *)',
	'Bash(git diff)',
	'Bash(git diff *)',
	'Bash(git log *)',
	'Bash(git show *)',
	'Bash(git ls-tree *)'
];

// Why a refused tool call stays refused whatever factory.json's allowedCommands lists: a git command DENY holds (`git`), one that reaches the network (`network`: gh, curl, WebFetch and the like), a tool that is not a command at all (`tool`), which allowedCommands cannot name, or a command that writes its output to a file (`redirect`).
export type StaysDenied = 'git' | 'network' | 'tool' | 'redirect';

// The commands DENY holds, as the words they begin with (`git push`, `curl`).
const DENIED_COMMANDS = DENY.flatMap((rule) => {
	const found = /^Bash\((.+) \*\)$/.exec(rule);
	return found?.[1] === undefined ? [] : [found[1]];
});

// Whether a command writes its output to a file with `>` or `>>`. Claude Code holds the file such a command writes to its own rule, whatever pattern allows the command, and refuses it. It lets `2>&1`, /dev/null and a path under /tmp through, so none of those is why a call was refused; a `>` in quotes is no redirect.
const writesToFile = (command: string): boolean =>
	/>/.test(
		command
			.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, (quoted) => quoted.replaceAll('>', ''))
			.replace(/\d*>&\d+|(?:\d*|&)>>?\s*(?:\/dev\/null(?![\w/.-])|\/tmp\/)/g, '')
	);

// Why a refused call, one line as the ledger keeps it (`Bash: git push`, `WebFetch: https://…`), stays refused whatever allowedCommands lists; null for a command listing it there would allow. A command chained with `&&`, `||`, `;` or `|` stays refused when any of its parts does.
export function staysDenied(call: string): StaysDenied | null {
	const at = call.indexOf(': ');
	const tool = at === -1 ? call : call.slice(0, at);
	if (tool !== 'Bash') return DENY.includes(tool) ? 'network' : 'tool';
	const command = call.slice(at + 2);
	const parts = command.split(/&&|\|\||;|\|/).map((part) => part.trim());
	let found: StaysDenied | null = null;
	for (const part of parts) {
		const words = DENIED_COMMANDS.find((c) => part === c || part.startsWith(`${c} `));
		if (words === undefined) continue;
		if (!words.startsWith('git ')) return 'network';
		found = 'git';
	}
	return found ?? (writesToFile(command) ? 'redirect' : null);
}

// What a Workflow adds for its Steps; the deny rules stay as they are.
export interface StepExtras {
	readonly allowedCommands?: readonly string[];
	readonly allowedTools?: readonly string[];
	readonly localNetwork?: boolean;
}

// Every Session's commands run in it: no network, nothing auto-allowed so the allow list decides, and like DENY no Workflow loosens it.
const SANDBOX = {
	enabled: true,
	// else Claude Code runs commands unsandboxed where the sandbox cannot start
	failIfUnavailable: true,
	// else Claude Code may retry a failed command outside the sandbox
	allowUnsandboxedCommands: false,
	autoAllowBashIfSandboxed: false,
	network: { allowedDomains: new Array<string>() },
	// No allowWrite: Claude Code lets a sandboxed command write the worktree and the temp folder, and nothing else.
	filesystem: { denyRead: CREDENTIAL_PATHS }
};

// A localNetwork Step's commands reach localhost and nothing else.
const LOCAL_ONLY = {
	...SANDBOX,
	network: { allowedDomains: ['localhost', '127.0.0.1'], allowLocalBinding: true }
};

// How many characters of a command's output Claude Code shows before it saves the output to a file under `~/.claude*`, which CREDENTIAL_PATHS keeps a Session from reading. Held by every Session that may run Bash; Claude Code 2.1.261 or later reads it, up to 128,000.
export const SHOWN_OUTPUT = { bashOutputMaxChars: 100_000 };

// The one place every Session's settings come from; hooks run outside the sandbox, so none run.
const sessionSettings = (permissions: object, sandbox: typeof SANDBOX): object => ({
	permissions,
	sandbox,
	disableAllHooks: true
});

export const stepTools = (extras: StepExtras) => [...BUILD_TOOLS, ...(extras.allowedTools ?? [])];

// `allowed` are factory.json's allowedCommands, as Bash permission patterns.
export function buildSettings(allowed: readonly string[], extras: StepExtras = {}): object {
	return {
		...sessionSettings(
			{
				defaultMode: 'dontAsk',
				allow: [
					'Read',
					'Edit',
					'Write',
					'Glob',
					'Grep',
					'Skill',
					'Agent',
					'TodoWrite',
					...(extras.allowedTools ?? []),
					...[...allowed, ...(extras.allowedCommands ?? [])].map((command) => `Bash(${command})`),
					...READ_GIT
				],
				deny: DENY
			},
			extras.localNetwork === true ? LOCAL_ONLY : SANDBOX
		),
		...SHOWN_OUTPUT
	};
}

// Where the Session of a Workflow with `output: "note"` writes its note, from the worktree's root.
export const NOTES_FOLDER = 'docs/research';

// git's read commands take --output, which writes the diff to any file; a note Session may not use it
const NOTE_DENY = 'Bash(git * --output*)';

// A note Workflow's Session writes its note and nothing else: Edit and Write only under NOTES_FOLDER, and Bash only for git's
// read commands, as the repo's allowedCommands can write anywhere. dontAsk refuses every other write; the fixed deny rules stay, with NOTE_DENY beside them.
export function noteSettings(): object {
	return {
		...sessionSettings(
			{
				defaultMode: 'dontAsk',
				allow: [
					'Read',
					'Glob',
					'Grep',
					'TodoWrite',
					`Edit(${NOTES_FOLDER}/**)`,
					`Write(${NOTES_FOLDER}/**)`,
					...READ_GIT
				],
				deny: [...DENY, NOTE_DENY]
			},
			SANDBOX
		),
		...SHOWN_OUTPUT
	};
}

// The Preflight's settings take no argument, so nothing of a Workflow or factory.json can reach them: Read, Glob and Grep, in the sandbox every Session runs in.
export function preflightSettings(): object {
	return sessionSettings(
		{
			defaultMode: 'dontAsk',
			allow: ['Read', 'Glob', 'Grep'],
			deny: [...DENY, 'Bash', 'Edit', 'Write']
		},
		SANDBOX
	);
}

// The Verifier's settings take no argument either: Read, Glob and Grep in the sandbox, with Bash, Edit and Write denied, so no Workflow or factory.json reaches them.
export function verifierSettings(): object {
	return sessionSettings(
		{
			defaultMode: 'dontAsk',
			allow: ['Read', 'Glob', 'Grep'],
			deny: [...DENY, 'Bash', 'Edit', 'Write']
		},
		SANDBOX
	);
}

// What a Session's sandbox lets it do, read from the same constants its settings are made of, for the Preflight's prompt to judge a Feature against.
export interface SandboxFacts {
	// the hosts its commands may reach; none for the sealed sandbox
	readonly hosts: readonly string[];
	// the paths it may not read
	readonly unreadable: readonly string[];
	// the Bash permission patterns it may run, besides git's read commands
	readonly commands: readonly string[];
	// the tools a Workflow adds
	readonly tools: readonly string[];
}

// The sandbox of a Session with `buildSettings(allowed, extras)`; with no `extras`, a Ticket's.
export function sandboxFacts(allowed: readonly string[], extras: StepExtras = {}): SandboxFacts {
	const sandbox = extras.localNetwork === true ? LOCAL_ONLY : SANDBOX;
	return {
		hosts: sandbox.network.allowedDomains,
		unreadable: sandbox.filesystem.denyRead,
		commands: [...allowed, ...(extras.allowedCommands ?? [])],
		tools: extras.allowedTools ?? []
	};
}

export function reviewSettings(): object {
	return {
		...sessionSettings(
			{
				defaultMode: 'dontAsk',
				allow: ['Read', 'Glob', 'Grep', ...READ_GIT],
				deny: [...DENY, 'Edit', 'Write']
			},
			SANDBOX
		),
		...SHOWN_OUTPUT
	};
}
