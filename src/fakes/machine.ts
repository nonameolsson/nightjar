// Stand-ins for gh, az, claude, bwrap and socat on a PATH that holds nothing else, so no spec reaches the real ones.
// A stand-in may use shell builtins only: sed, grep, awk and the rest are not on that PATH.
import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// gh for a spec that runs the command as a process, which a Host cannot reach; an in-process spec passes a FakeGitHub.
// Every issue it opens is #7, so a Feature made with `nightjar create` or `nightjar retro --create` is #7 and so is each of its Tickets.
const GH = String.raw`#!/bin/bash
echo "$*" >> "$FAKE_GH_CALLS"
issue() { printf '{"number":%s,"title":"%s","body":"## Acceptance criteria\\n- [ ] It works","state":"open","labels":[{"name":"ready-for-agent"}],"assignees":[{"login":"ann"}],"user":{"login":"ann"}%s}' "$1" "$2" "$3"; }
feature() { printf '{"number":1,"title":"One escape","body":"%s","state":"open","labels":[{"name":"%s"}],"assignees":[{"login":"%s"}],"user":{"login":"ann"},"created_at":"2026-10-30T08:00:00Z","sub_issues_summary":{"total":1}}' "@{FAKE_GH_FEATURE_BODY}" "@{FAKE_GH_FEATURE_LABEL:-factory-go}" "@{FAKE_GH_FEATURE_ASSIGNEE:-ann}"; }
for a in "$@"; do case "$a" in
  user) echo '{"login":"ann"}'; exit 0 ;;
  repos/o/r) echo '{"full_name":"o/r"}'; exit 0 ;;
  repos/o/r/labels) echo '{}'; exit 0 ;;
  repos/o/r/issues\?*) echo "[$(feature)]"; exit 0 ;;
  repos/o/r/issues/1) feature; exit 0 ;;
  repos/o/r/issues/1/sub_issues*)
    [ -n "$FAKE_GH_FAIL_TICKETS" ] && { echo "gh: Bad Gateway (HTTP 502)" >&2; exit 1; }
    echo "[$(issue 2 'Share the escape' '')]"; exit 0 ;;
  repos/o/r/issues/*/dependencies/*) echo '[]'; exit 0 ;;
  repos/o/r/issues/*/comments*) echo '[]'; exit 0 ;;
  repos/o/r/issues/*/labels*) echo '[]'; exit 0 ;;
  repos/o/r/pulls\?*) echo '[]'; exit 0 ;;
  repos/o/r/pulls|repos/o/r/pulls/9) echo '{"number":9,"html_url":"https://github.com/o/r/pull/9","body":"","head":{"sha":"abc123"}}'; exit 0 ;;
  repos/o/r/pulls/9/files*) echo '[]'; exit 0 ;;
  repos/o/r/pulls/9/reviews\?*) echo '[]'; exit 0 ;;
  graphql) echo '{"data":{"viewer":{"login":"ann"},"repository":{"pullRequest":{"reviewThreads":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}}}}}'; exit 0 ;;
  repos/o/r/pulls/9/reviews) echo '{"id":1,"html_url":"https://github.com/o/r/pull/9#pullrequestreview-1"}'; exit 0 ;;
  repos/o/r/issues|repos/o/r/issues/7) echo '{"id":1007,"number":7,"title":"t","body":"","state":"open","labels":[],"user":{"login":"ann"}}'; exit 0 ;;
  repos/o/r/issues/7/sub_issues) echo '{}'; exit 0 ;;
esac; done
echo "gh: Not Found (HTTP 404)" >&2; exit 1`;

// az: FAKE_AZ_SIGNED_OUT makes it refuse a token as a signed-out az does
const AZ = String.raw`#!/bin/bash
echo "$*" >> "$FAKE_AZ_CALLS"
if [ -n "$FAKE_AZ_SIGNED_OUT" ]; then
  echo "ERROR: Please run 'az login' to setup account." >&2; exit 1
fi
echo '{"accessToken":"fake-azure-devops"}'`;

// The one claude of every spec. FAKE_CLAUDE_SIGNED_OUT makes `claude auth status --json` exit 1 as a signed-out claude
// does, and each call notes the CLAUDE_CONFIG_DIR and CLAUDE_CODE_OAUTH_TOKEN it ran with. Signed in, it names ann@work.example of Globex
// for a folder called .claude-work and ann@x.io of Acme for any other, unless `addProfile` says otherwise for the folder, and, as claude does, no account at all while a token is set.
// A headless session prints its init line with the skills of FAKE_CLAUDE_SKILLS (comma separated).
// A session Nightjar starts for a Ticket (it has a session id) adds a line to built.txt, so a second Ticket on the branch changes a file too and its check
// is not skipped (docs/adr/0070), writes port.txt and login.txt in its folder and answers built, at a cost of $0.50, or with FAKE_CLAUDE_QUESTIONS asks one question and builds nothing, or with FAKE_CLAUDE_LIMIT (an epoch second)
// prints a rejected rate_limit_event of the five-hour window that resets then and ends with no result (only on a login whose config folder FAKE_CLAUDE_LIMIT_DIR, a pattern, is found in, when it is set), or with FAKE_CLAUDE_OVERAGE (an epoch second)
// prints an allowed one that moves the login into paid overage until then and goes on (only on a login FAKE_CLAUDE_OVERAGE_DIR picks in the same way), once the file FAKE_CLAUDE_HOLD names, if any, is gone, or with FAKE_CLAUDE_WARNING (an epoch second)
// prints an allowed_warning one of the five-hour window that resets then and goes on; the review session approves. A Feedback round's session (its schema
// asks for a feedbackId) writes answered.txt and answers the first feedback id its prompt names, as do its fix rounds.
// A Survey's session (its schema asks for candidates) writes nothing and ranks one candidate on README.md, with a Feature file of one Ticket, or with FAKE_CLAUDE_RETRO_NOTHING
// proposes nothing. A Shortlist's session (its schema names doubled) reads no file, ranks issue 1 and proposes to close issue 2. A Retro's session (its schema asks for a featureFile) writes nothing and answers with a Feature file of one Ticket, its ref F1 labelled navigation
// and a For Nightjar text, or with FAKE_CLAUDE_RETRO_NOTHING proposes nothing and labels F1 none. A Preflight's session (its schema names buildable) writes nothing and says buildable, or with
// FAKE_CLAUDE_OUT_OF_REACH says out of reach. A session Nightjar starts in a folder whose path holds FAKE_CLAUDE_LIMITED_IN
// meets the plan's usage limit, which resets at FAKE_CLAUDE_RESETS_AT (epoch seconds), and does nothing. With FAKE_CLAUDE_REFUSED, a
// session's result line lists one refused Bash call, of that command (plain text: no quote or backslash), in its permission_denials. With FAKE_CLAUDE_EXPIRED, every session's login has expired (or only one FAKE_CLAUDE_EXPIRED_DIR picks, as FAKE_CLAUDE_LIMIT_DIR does): it says so on stderr, as Claude Code
// does, and ends with an error result that names no reason. Where a spec made the folder projects/p in its config folder, it keeps each session there as Claude Code does
// (the file holds the folder the session started in), and refuses to resume one that is not there, or not at the path given, or was started in another folder.
const CLAUDE = String.raw`#!/bin/bash
echo "$* [dir=$CLAUDE_CONFIG_DIR token=$CLAUDE_CODE_OAUTH_TOKEN]" >> "$FAKE_CLAUDE_CALLS"
case "$*" in
  "--version") echo "2.1.314 (Claude Code)" ;;
  "auth status --json")
    if [ -n "$FAKE_CLAUDE_SIGNED_OUT" ]; then echo '{"loggedIn": false}'; exit 1; fi
    folder="@{CLAUDE_CONFIG_DIR:-$HOME/.claude}"
    if [ -n "$CLAUDE_CODE_OAUTH_TOKEN" ]; then
      echo "{\"loggedIn\":true,\"authMethod\":\"oauth_token\",\"configDirectory\":\"$folder\"}"; exit 0
    fi
    if [ -f "$folder/fake-auth.sh" ]; then . "$folder/fake-auth.sh"; fi
    case "$folder" in
      */.claude-work) who='"email":"ann@work.example","orgName":"Globex"' ;;
      *) who='"email":"ann@x.io","orgName":"Acme"' ;;
    esac
    echo "{\"loggedIn\":true,$who,\"subscriptionType\":\"max\",\"authMethod\":\"claude.ai\",\"configDirectory\":\"$folder\"}" ;;
  "-p "*)
    skills=""
    if [ -n "$FAKE_CLAUDE_SKILLS" ]; then skills="\"@{FAKE_CLAUDE_SKILLS//,/\",\"}\""; fi
    echo "{\"type\":\"system\",\"subtype\":\"init\",\"apiKeySource\":\"none\",\"skills\":[$skills]}"
    case "$*" in
      *--session-id*|*--resume*)
        if [ -n "$FAKE_CLAUDE_EXPIRED" ] && [[ "$CLAUDE_CONFIG_DIR" =~ @{FAKE_CLAUDE_EXPIRED_DIR:-.*} ]]; then
          kept="@{CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects/p"
          before=""
          for a in "$@"; do
            if [ -d "$kept" ] && [ "$before" = "--session-id" ]; then echo "$PWD" > "$kept/$a.jsonl"; fi
            before="$a"
          done
          echo 'Failed to authenticate: this login reached its time limit and cannot be renewed. Run claude auth login to sign in again' >&2
          echo '{"type":"result","subtype":"success","is_error":true,"total_cost_usd":0}'
          exit 1
        fi
        kept="@{CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects/p"
        if [ -d "$kept" ]; then
          before=""
          for a in "$@"; do
            case "$before $a" in
              "--session-id "*) echo "$PWD" > "$kept/$a.jsonl"; break ;;
              "--resume "*)
                file="$kept/$a.jsonl"
                if [[ "$a" == /* ]]; then file="$a"; fi
                if [ ! -f "$file" ] || [ "$(<"$file")" != "$PWD" ]; then
                  echo "No conversation found with session ID: $a" >&2; exit 1
                fi
                break ;;
            esac
            before="$a"
          done
        fi
        if [ -n "$FAKE_CLAUDE_LIMITED_IN" ] &&[[ "$PWD" == *"$FAKE_CLAUDE_LIMITED_IN"* ]]; then
          echo "{\"type\":\"rate_limit_event\",\"rate_limit_info\":{\"status\":\"rejected\",\"resetsAt\":@{FAKE_CLAUDE_RESETS_AT:-0}}}"
          exit 0
        fi
        case "$*" in
          *'"buildable"'*)
            if [ -n "$FAKE_CLAUDE_OUT_OF_REACH" ]; then
              out='{"answer":"out of reach","questions":[],"reason":"left-pad is not installed."}'
            else
              out='{"answer":"buildable","questions":[],"reason":""}'
            fi ;;
          *'"doubled"'*)
            out='{"summary":"What failed most.","next":[{"issue":"1","reason":"It is next."}],"close":[{"issue":"2","as":"done","why":"It is built."}]}' ;;
          *'"candidates"'*)
            if [ -n "$FAKE_CLAUDE_RETRO_NOTHING" ]; then
              out='{"outcome":"nothing","summary":"The code is sound.","candidates":[]}'
            else
              out='{"outcome":"proposed","summary":"The README holds the whole guide.","candidates":[{"title":"Split the README","kind":"large file","files":["README.md"],"why":"It is the largest file.","adr":null,"featureFile":"# Split the README\n\nIt is the largest file.\n\n## Ticket 1: Move the install steps out of the README\n\n### Acceptance criteria\n\n- [ ] the README links to the install steps\n"}]}'
            fi ;;
          *featureFile*)
            if [ -n "$FAKE_CLAUDE_RETRO_NOTHING" ]; then
              out='{"outcome":"nothing","summary":"Each failure was a network fault.","featureFile":"","evidence":[{"ref":"F1","category":"none"}],"proposals":[],"forNightjar":""}'
            else
              out='{"outcome":"proposed","summary":"Name the check in CLAUDE.md.","featureFile":"# Name the check in CLAUDE.md\n\nThe Sessions could not find the check.\n\n## Ticket 1: Name the check in CLAUDE.md\n\n### Acceptance criteria\n\n- [ ] CLAUDE.md names the check\n","evidence":[{"ref":"F1","category":"navigation"}],"proposals":[{"title":"Name the check in CLAUDE.md","category":"navigation","severity":"high","evidence":["F1"]}],"forNightjar":"The skill asks for no criterion on the check (F1)."}'
            fi ;;
          *feedbackId*)
            echo answered > answered.txt
            id=""
            if [[ "$*" =~ (comment|review|check):[0-9]+ ]]; then id="@{BASH_REMATCH[0]}"; fi
            out="{\"outcome\":\"answered\",\"summary\":\"Answered it.\",\"items\":[{\"feedbackId\":\"$id\",\"answered\":true,\"note\":\"Changed it.\"}],\"blocker\":\"\"}" ;;
          *'"agent","person"'*) out='{"summary":"Reads well.","issues":[]}' ;;
          *)
            if [ -n "$FAKE_CLAUDE_LIMIT" ] && [[ "$CLAUDE_CONFIG_DIR" =~ @{FAKE_CLAUDE_LIMIT_DIR:-.*} ]]; then
              echo "{\"type\":\"rate_limit_event\",\"rate_limit_info\":{\"status\":\"rejected\",\"rateLimitType\":\"five_hour\",\"utilization\":1,\"resetsAt\":$FAKE_CLAUDE_LIMIT}}"
              exit 0
            fi
            if [ -n "$FAKE_CLAUDE_OVERAGE" ] && [[ "$CLAUDE_CONFIG_DIR" =~ @{FAKE_CLAUDE_OVERAGE_DIR:-.*} ]]; then
              while [ -n "$FAKE_CLAUDE_HOLD" ] && [ -e "$FAKE_CLAUDE_HOLD" ]; do :; done
              echo "{\"type\":\"rate_limit_event\",\"rate_limit_info\":{\"status\":\"allowed\",\"isUsingOverage\":true,\"rateLimitType\":\"five_hour\",\"utilization\":1,\"resetsAt\":$FAKE_CLAUDE_OVERAGE}}"
            fi
            if [ -n "$FAKE_CLAUDE_WARNING" ]; then
              echo "{\"type\":\"rate_limit_event\",\"rate_limit_info\":{\"status\":\"allowed_warning\",\"rateLimitType\":\"five_hour\",\"utilization\":0.9,\"resetsAt\":$FAKE_CLAUDE_WARNING}}"
            fi
            if [ -n "$FAKE_CLAUDE_QUESTIONS" ]; then
              echo "{\"type\":\"result\",\"subtype\":\"success\",\"is_error\":false,\"total_cost_usd\":0.5,\"structured_output\":{\"outcome\":\"questions\",\"summary\":\"\",\"questions\":[{\"question\":\"Which README?\",\"recommendation\":\"README.md\"}]}}"
              exit 0
            fi
            echo work >> built.txt
            echo "@{WEB_PORT:-none}" > port.txt
            echo "@{CLAUDE_CONFIG_DIR:-none} @{CLAUDE_CODE_OAUTH_TOKEN:-notoken}" > login.txt
            out='{"outcome":"built","summary":"Shared it.","questions":[]}' ;;
        esac
        denials=""
        if [ -n "$FAKE_CLAUDE_REFUSED" ]; then denials=",\"permission_denials\":[{\"tool_name\":\"Bash\",\"tool_use_id\":\"toolu_1\",\"tool_input\":{\"command\":\"$FAKE_CLAUDE_REFUSED\"}}]"; fi
        echo "{\"type\":\"result\",\"subtype\":\"success\",\"is_error\":false,\"total_cost_usd\":0.5$denials,\"structured_output\":$out}" ;;
    esac ;;
esac`;

export type Tool = 'gh' | 'az' | 'claude';

export const STAND_INS: Record<Tool, string> = { gh: GH, az: AZ, claude: CLAUDE };

// What Claude Code's sandbox needs on Linux. FAKE_BWRAP_BLOCKED plays a kernel that refuses bwrap a user namespace, as AppArmor does.
export type SandboxTool = 'bwrap' | 'socat';
const SANDBOX_STAND_INS: Record<SandboxTool, string> = {
	bwrap: String.raw`#!/bin/bash
case "$*" in
  *--unshare*)
    if [ -n "$FAKE_BWRAP_BLOCKED" ]; then echo "bwrap: setting up uid map: Permission denied" >&2; exit 1; fi ;;
esac
exit 0`,
	socat: '#!/bin/bash\nexit 0'
};

export interface Machine {
	// the folder that holds the whole machine: its checkout, its home and its stand-ins
	readonly base: string;
	// the checkout, with origin at git@github.com:o/r.git
	readonly root: string;
	readonly env: Record<string, string>;
	// the calls a stand-in was asked, one per line
	calls(tool: Tool): string;
	writeConfig(config: Record<string, unknown>): void;
	readConfig(): unknown;
	remove(): void;
}

// `@{` stands for a shell's own brace expansion, which a template literal cannot hold
function script(dir: string, name: string, body: string) {
	const path = join(dir, name);
	writeFileSync(path, `${body.replaceAll('@{', '$' + '{')}\n`);
	chmodSync(path, 0o755);
}

// `without` leaves a tool off the PATH altogether, as a machine that never installed it.
export function machine(without: readonly (Tool | SandboxTool)[] = []): Machine {
	const base = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-machine-')));
	const bin = join(base, 'bin');
	mkdirSync(bin);
	const git = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
	symlinkSync(realpathSync(git), join(bin, 'git'));
	for (const [tool, body] of [...Object.entries(STAND_INS), ...Object.entries(SANDBOX_STAND_INS)]) {
		if (!without.some((left) => left === tool)) script(bin, tool, body);
	}
	const gitconfig = join(base, 'gitconfig');
	writeFileSync(gitconfig, '');
	const root = join(base, 'app');
	mkdirSync(root);
	const env: Record<string, string> = {
		PATH: bin,
		HOME: join(base, 'home'),
		TMPDIR: base,
		GIT_CONFIG_GLOBAL: gitconfig,
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_TERMINAL_PROMPT: '0',
		FAKE_GH_CALLS: join(base, 'gh-calls.txt'),
		FAKE_AZ_CALLS: join(base, 'az-calls.txt'),
		FAKE_CLAUDE_CALLS: join(base, 'claude-calls.txt')
	};
	for (const calls of [env.FAKE_GH_CALLS, env.FAKE_AZ_CALLS, env.FAKE_CLAUDE_CALLS]) {
		writeFileSync(calls ?? '', '');
	}
	const inRoot = (...args: string[]) =>
		spawnSync('git', args, { cwd: root, env, encoding: 'utf8' });
	inRoot('init', '-q', '-b', 'main');
	inRoot('remote', 'add', 'origin', 'git@github.com:o/r.git');
	const file = join(root, 'factory.json');
	return {
		base,
		root,
		env,
		calls: (tool) => readFileSync(env[`FAKE_${tool.toUpperCase()}_CALLS`] ?? '', 'utf8'),
		writeConfig: (config) => writeFileSync(file, JSON.stringify(config, null, '\t')),
		readConfig: (): unknown => JSON.parse(readFileSync(file, 'utf8')),
		remove: () => rmSync(base, { recursive: true, force: true })
	};
}

// What the stand-in claude does when a profile is asked `auth status --json`: names an account, says it is signed out, fails, or never answers.
export type ProfileLogin =
	{ readonly email: string; readonly organization: string } | 'signed out' | 'fails' | 'hangs';

const authScript = (login: ProfileLogin): string => {
	switch (login) {
		case 'signed out':
			return `echo '{"loggedIn": false}'; exit 1`;
		case 'fails':
			return `echo 'claude: cannot read the config' >&2; exit 3`;
		case 'hangs':
			// nothing is ever written to its stdin, and nothing closes it
			return 'read -r _; exit 0';
		default:
			return `echo '${JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: login.email, orgName: login.organization })}'; exit 0`;
	}
};

// Adds a profile Claude was started with to the machine's home: ~/.claude for `default`, whose .claude.json Claude keeps beside it, else ~/.claude-NAME. Gives its folder.
export function addProfile(m: Machine, name: string, login: ProfileLogin): string {
	const home = m.env.HOME ?? '';
	const folder = join(home, name === 'default' ? '.claude' : `.claude-${name}`);
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(name === 'default' ? home : folder, '.claude.json'), '{}');
	writeFileSync(join(folder, 'fake-auth.sh'), `${authScript(login)}\n`);
	return folder;
}

// The https address a Nightjar App's push of o/r goes to (src/github/code-host.ts).
const APP_PUSH_URL = 'https://github.com/o/r.git';

// Wraps the machine's git to note each push, with the header git's environment carries for it, and to send a push to o/r's https address to `origin` instead, so a run with a Nightjar App pushes to the machine's own bare repo. A git url rewrite would do that too, but Nightjar refuses a push whose address git rewrites. Gives the pushes noted so far, one per line.
export function recordPushes(m: Machine, origin: string): () => string[] {
	const bin = join(m.base, 'bin');
	const real = readlinkSync(join(bin, 'git'));
	// the symlink goes first, as writing through it would overwrite the real git
	rmSync(join(bin, 'git'));
	const pushes = join(m.base, 'git-pushes.txt');
	writeFileSync(pushes, '');
	script(
		bin,
		'git',
		String.raw`#!/bin/bash
if [ "$1" != push ]; then exec ${real} "$@"; fi
echo "$* | $GIT_CONFIG_KEY_0=$GIT_CONFIG_VALUE_0 | $GIT_CONFIG_KEY_1=$GIT_CONFIG_VALUE_1" >> "${pushes}"
args=()
for a in "$@"; do
  if [ "$a" = "${APP_PUSH_URL}" ]; then args+=("${origin}"); else args+=("$a"); fi
done
exec ${real} "@{args[@]}"`
	);
	return () => readFileSync(pushes, 'utf8').trim().split('\n');
}

// GitHub's App endpoints for a process run on the machine, which has no `request` seam: a module for node's `--import` that answers them, and passes every other fetch on. The App is `nightjar-ann`, installed on o/r as installation 42, and its token `ghs_cli` expires in 2100, long after any run, so no clock of the machine matters. Gives the `NODE_OPTIONS` that load it.
export function fakeGitHubApp(m: Machine): string {
	const preload = join(m.base, 'github-app.mjs');
	writeFileSync(
		preload,
		[
			'const real = globalThis.fetch;',
			'globalThis.fetch = async (url, init) => {',
			'  const { host, pathname } = new URL(String(url));',
			'  if (host !== "api.github.com") return real(url, init);',
			'  const json = (status, body) => new Response(JSON.stringify(body), { status });',
			'  if (pathname === "/app") return json(200, { slug: "nightjar-ann" });',
			'  if (pathname === "/repos/o/r/installation") return json(200, { id: 42 });',
			'  if (pathname === "/app/installations/42/access_tokens") {',
			'    return json(201, { token: "ghs_cli", expires_at: "2100-01-01T00:00:00Z" });',
			'  }',
			'  return json(404, { message: "Not Found" });',
			'};'
		].join('\n')
	);
	return `--import ${preload}`;
}
