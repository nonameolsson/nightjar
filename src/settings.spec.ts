import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
	NOTES_FOLDER,
	buildSettings,
	noteSettings,
	preflightSettings,
	reviewSettings,
	staysDenied,
	verifierSettings
} from './settings.js';

const Permissions = z.object({
	permissions: z.object({ allow: z.array(z.string()), deny: z.array(z.string()) })
});
const permissions = (s: object) => Permissions.parse(s).permissions;

const FIXED_DENY = [
	'Bash(git commit *)',
	'Bash(git push *)',
	'Bash(git checkout *)',
	'Bash(git switch *)',
	'Bash(gh *)',
	'Bash(curl *)',
	'WebFetch',
	'WebSearch'
];

// the sandbox of a Session with no network: on, auto-allowing nothing, and never run around
const SEALED = {
	enabled: true,
	failIfUnavailable: true,
	allowUnsandboxedCommands: false,
	autoAllowBashIfSandboxed: false,
	network: { allowedDomains: [] }
};

// every path whose contents are a credential, kept out of the sandbox and out of the Read tool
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
	'~/.claude*'
];

// each kind of Session that runs git, the one place its settings come from
const gitSessions: [string, object][] = [
	['a build Session', buildSettings([])],
	['a Step with a local network', buildSettings([], { localNetwork: true })],
	[
		'a Step with extras',
		buildSettings(['make test'], { allowedCommands: ['npm install'], allowedTools: ['mcp__pw'] })
	],
	['the review', reviewSettings()],
	['a note Workflow Session', noteSettings()]
];

// and the ones that run no command at all
const everySession: [string, object][] = [
	...gitSessions,
	['the Preflight', preflightSettings()],
	['the Verifier', verifierSettings()]
];

const Sandbox = z.object({
	sandbox: z.object({
		filesystem: z.object({ denyRead: z.array(z.string()).optional() }).optional()
	})
});

describe.each(everySession)('credential paths in %s', (_name, settings) => {
	it('cannot be read by a sandboxed command', () => {
		expect(Sandbox.parse(settings).sandbox.filesystem?.denyRead).toEqual(
			expect.arrayContaining(CREDENTIAL_PATHS)
		);
	});

	it('cannot be read by the Read tool, itself or below it', () => {
		const deny = permissions(settings).deny;
		for (const path of CREDENTIAL_PATHS) {
			expect(deny).toEqual(expect.arrayContaining([`Read(${path})`, `Read(${path}/**)`]));
		}
	});

	it('keeps the rest of the home folder readable, so toolchains under it still run', () => {
		const denied = Sandbox.parse(settings).sandbox.filesystem?.denyRead ?? [];
		for (const toolchain of ['~', '~/.nvm', '~/.cargo', '~/.pyenv', '~/.local/share/mise']) {
			expect(denied).not.toContain(toolchain);
		}
		expect(permissions(settings).deny).not.toContain('Read');
	});

	it('are not listed again for a write: a Session writes the worktree and the temp folder only', () => {
		const text = JSON.stringify(settings);
		expect(text).not.toContain('allowWrite');
		expect(text).not.toContain('additionalDirectories');
	});
});

describe.each(gitSessions)('the read-only git list in %s', (_name, settings) => {
	it('allows git ls-tree and not git grep, which can run a command with -O', () => {
		const { allow } = permissions(settings);
		expect(allow).toContain('Bash(git ls-tree *)');
		expect(allow.filter((rule) => rule.includes('git grep'))).toEqual([]);
	});

	it('leaves the fixed deny rules in place, so no allow reaches git push, gh or curl', () => {
		const { allow, deny } = permissions(settings);
		expect(deny).toEqual(expect.arrayContaining(FIXED_DENY));
		for (const rule of ['Bash(git push *)', 'Bash(gh *)', 'Bash(curl *)']) {
			expect(allow).not.toContain(rule);
		}
	});
});

// the Sessions that run git are the ones that may run Bash
describe.each(gitSessions)('the output shown in %s', (_name, settings) => {
	it('is up to 100,000 characters, as the file a longer one is saved to cannot be read', () => {
		expect(settings).toMatchObject({ bashOutputMaxChars: 100_000 });
		for (const path of CREDENTIAL_PATHS) {
			expect(permissions(settings).deny).toEqual(
				expect.arrayContaining([`Read(${path})`, `Read(${path}/**)`])
			);
		}
	});
});

describe('the deny rules only grow', () => {
	it('keeps the Read rules the first sandbox shipped with', () => {
		expect(permissions(buildSettings([])).deny).toEqual(
			expect.arrayContaining(['Read(~/.ssh/**)', 'Read(~/.config/**)', 'Read(~/.aws/**)'])
		);
	});

	it('gives the review everything the build denies, and more', () => {
		expect(permissions(reviewSettings()).deny).toEqual(
			expect.arrayContaining(permissions(buildSettings([])).deny)
		);
	});
});

describe('buildSettings', () => {
	it('allows the configured commands in Bash', () => {
		expect(permissions(buildSettings(['make test', 'cargo build *'])).allow).toEqual(
			expect.arrayContaining(['Bash(make test)', 'Bash(cargo build *)'])
		);
	});

	it('keeps every deny rule, whatever the allowed commands say', () => {
		const loosened = buildSettings(['git push *', 'gh *', 'git commit *', 'curl *']);
		expect(permissions(loosened).deny).toEqual(expect.arrayContaining(FIXED_DENY));
		expect(permissions(buildSettings([])).deny).toEqual(permissions(loosened).deny);
	});

	it('refuses anything not allowed, as nobody is there to approve it', () => {
		expect(buildSettings([])).toMatchObject({ permissions: { defaultMode: 'dontAsk' } });
	});

	it('sandboxes every Session with no network, failing closed and running no hooks', () => {
		for (const settings of [buildSettings([]), buildSettings([], { localNetwork: false })]) {
			expect(settings).toMatchObject({ disableAllHooks: true, sandbox: SEALED });
		}
	});

	it('lets no Workflow extra open the network or turn the sandbox off', () => {
		const settings = buildSettings(['curl *'], {
			allowedCommands: ['npm install', 'curl *'],
			allowedTools: ['WebFetch', 'mcp__pw']
		});
		expect(settings).toMatchObject({ disableAllHooks: true, sandbox: SEALED });
	});

	it('fails closed under localNetwork: no Step runs unsandboxed, by start or by retry', () => {
		expect(buildSettings([], { localNetwork: true })).toMatchObject({
			disableAllHooks: true,
			sandbox: {
				...SEALED,
				network: { allowedDomains: ['localhost', '127.0.0.1'] }
			}
		});
	});
});

const escape = (text: string) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

// A rule's pattern as a regex: in a path, `**` is any folders and `*` stays within one; in a command, `*` is anything.
const patternOf = (pattern: string, path: boolean) =>
	new RegExp(
		`^${pattern
			.split('**')
			.map((part) =>
				part
					.split('*')
					.map(escape)
					.join(path ? '[^/]*' : '.*')
			)
			.join('.*')}$`
	);

// Claude Code's call on one tool use under dontAsk: a deny rule wins, then an allow rule, and the rest is refused.
// `target` is the file, from the worktree's root, or the Bash command.
function decide(settings: object, tool: string, target: string): 'allowed' | 'refused' {
	const { allow, deny } = permissions(settings);
	const matches = (rule: string) => {
		const m = /^(\w+)(?:\((.*)\))?$/.exec(rule);
		if (m?.[1] !== tool) return false;
		return m[2] === undefined || patternOf(m[2], tool !== 'Bash').test(target);
	};
	if (deny.some(matches)) return 'refused';
	return allow.some(matches) ? 'allowed' : 'refused';
}

describe('noteSettings', () => {
	it('refuses a Session that tries to write src/x.ts, which a build Session may', () => {
		const note = noteSettings();
		expect(decide(note, 'Write', 'src/x.ts')).toBe('refused');
		expect(decide(note, 'Edit', 'src/x.ts')).toBe('refused');
		expect(decide(buildSettings([]), 'Write', 'src/x.ts')).toBe('allowed');
	});

	it(`lets it write and edit only under ${NOTES_FOLDER}/`, () => {
		const note = noteSettings();
		expect(decide(note, 'Write', 'docs/research/203-why.md')).toBe('allowed');
		expect(decide(note, 'Edit', 'docs/research/deep/a.md')).toBe('allowed');
		expect(decide(note, 'Write', 'docs/x.md')).toBe('refused');
		expect(decide(note, 'Write', 'docs/research-x/a.md')).toBe('refused');
		expect(decide(note, 'Read', 'src/x.ts')).toBe('allowed');
	});

	it("runs none of the repo's commands, as they can write anywhere, and only git's read commands", () => {
		const note = noteSettings();
		expect(decide(note, 'Bash', 'npm run format')).toBe('refused');
		expect(decide(note, 'Bash', 'git log --oneline')).toBe('allowed');
		expect(decide(note, 'Bash', 'git commit -m x')).toBe('refused');
	});

	it("refuses git's read commands that write a file, as --output does", () => {
		const note = noteSettings();
		expect(decide(note, 'Bash', 'git diff HEAD~1')).toBe('allowed');
		expect(decide(note, 'Bash', 'git diff --output=src/x.ts')).toBe('refused');
		expect(decide(note, 'Bash', 'git log --output src/x.ts')).toBe('refused');
		expect(decide(note, 'Bash', 'git show --stat --output=src/x.ts HEAD')).toBe('refused');
	});

	it('brings no skill or subagent, whose own tools the write limit does not cover', () => {
		const note = noteSettings();
		expect(decide(note, 'Skill', 'any')).toBe('refused');
		expect(decide(note, 'Agent', 'any')).toBe('refused');
	});

	it('keeps every deny rule the build has and refuses anything not allowed', () => {
		expect(permissions(noteSettings()).deny).toEqual(
			expect.arrayContaining(permissions(buildSettings([])).deny)
		);
		expect(noteSettings()).toMatchObject({ permissions: { defaultMode: 'dontAsk' } });
	});

	it('sandboxes a note Session with no network and runs no hooks, as every Session', () => {
		expect(noteSettings()).toMatchObject({ disableAllHooks: true, sandbox: SEALED });
		const whole = z.object({ sandbox: z.unknown() });
		expect(whole.parse(noteSettings())).toEqual(whole.parse(reviewSettings()));
	});

	it(`allows writes under ${NOTES_FOLDER}/, git's read commands and reading, and nothing more`, () => {
		expect(permissions(noteSettings()).allow).toEqual([
			'Read',
			'Glob',
			'Grep',
			'TodoWrite',
			`Edit(${NOTES_FOLDER}/**)`,
			`Write(${NOTES_FOLDER}/**)`,
			'Bash(git status)',
			'Bash(git status *)',
			'Bash(git diff)',
			'Bash(git diff *)',
			'Bash(git log *)',
			'Bash(git show *)',
			'Bash(git ls-tree *)'
		]);
	});
});

describe('reviewSettings', () => {
	it('lets the review only read', () => {
		const deny = permissions(reviewSettings()).deny;
		expect(deny).toEqual(expect.arrayContaining([...FIXED_DENY, 'Edit', 'Write']));
	});

	it('sandboxes the review with no network, as every Session', () => {
		expect(reviewSettings()).toMatchObject({ disableAllHooks: true, sandbox: SEALED });
	});
});

describe('verifierSettings', () => {
	it('lets the Verifier only read, with every fixed deny rule kept', () => {
		const deny = permissions(verifierSettings()).deny;
		expect(deny).toEqual(expect.arrayContaining([...FIXED_DENY, 'Bash', 'Edit', 'Write']));
		expect(deny).toEqual(expect.arrayContaining(permissions(buildSettings([])).deny));
	});

	it('sandboxes the Verifier with no network, as every Session', () => {
		expect(verifierSettings()).toMatchObject({ disableAllHooks: true, sandbox: SEALED });
	});
});

describe('staysDenied', () => {
	it('names why a refused call stays refused whatever allowedCommands lists, from the deny rules', () => {
		expect(staysDenied('Bash: git push')).toBe('git');
		expect(staysDenied('Bash: git commit -m "x"')).toBe('git');
		expect(staysDenied('Bash: curl https://registry.example.com/pkg')).toBe('network');
		expect(staysDenied('Bash: gh pr list')).toBe('network');
		expect(staysDenied('WebFetch: https://example.com')).toBe('network');
		expect(staysDenied('Read: /home/u/.ssh/id_rsa')).toBe('tool');
		expect(staysDenied('Edit')).toBe('tool');
	});

	it('leaves a command allowedCommands could allow, a part of a chain that is denied keeping the chain denied', () => {
		expect(staysDenied('Bash: npm run e2e')).toBeNull();
		expect(staysDenied('Bash: docker compose up -d')).toBeNull();
		// git's read commands and a word that only begins like a denied one are not held
		expect(staysDenied('Bash: git status')).toBeNull();
		expect(staysDenied('Bash: curlie x')).toBeNull();
		expect(staysDenied('Bash: cd web && curl https://x')).toBe('network');
		expect(staysDenied('Bash: npm test | tee out; git push')).toBe('git');
	});

	it('holds a command that writes its output to a file, whatever the list says of the command', () => {
		expect(staysDenied('Bash: npm test -- a.spec.ts > .factory/notes/a.log 2>&1')).toBe('redirect');
		expect(staysDenied('Bash: npm run quick > $TMPDIR/quick.txt 2>&1')).toBe('redirect');
		expect(staysDenied('Bash: npm test >>"$TMPDIR/a b.log"')).toBe('redirect');
		expect(staysDenied('Bash: npm test &> out.log')).toBe('redirect');
		expect(staysDenied('Bash: git push > out.log')).toBe('git');
	});

	it('takes no stream joined to another, /dev/null, /tmp or quoted `>` for a file written', () => {
		expect(staysDenied('Bash: npm test 2>&1')).toBeNull();
		expect(staysDenied('Bash: npm test > /dev/null 2>&1')).toBeNull();
		expect(staysDenied('Bash: npm test &>/dev/null')).toBeNull();
		expect(staysDenied('Bash: npm test > /tmp/a.log')).toBeNull();
		expect(staysDenied(`Bash: npm test -- -t "a > b" -t 'c => d'`)).toBeNull();
	});
});
