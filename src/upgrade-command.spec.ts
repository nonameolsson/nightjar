// `nightjar upgrade` through runNightjar, over a git checkout holding what an older release copied into it: no Tracker, no login.
import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderAgentSection } from './agent-file.js';
import { USAGE } from './args.js';
import { runNightjar } from './main.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { copyName, renderSkill, SKILLS } from './skill-copies.js';
import { hashOf, runningRelease } from './stamp.js';

let dir: string;
let out: string[];
let err: string[];
beforeEach(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-upgrade-')));
	spawnSync('git', ['init', '-q'], { cwd: dir });
	out = [];
	err = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	rmSync(dir, { recursive: true, force: true });
});

// no login, no PATH beyond git's
const upgrade = (...argv: string[]) =>
	runNightjar(['upgrade', ...argv], {
		os: { platform: 'linux', kernel: '' },
		env: { PATH: process.env.PATH },
		cwd: dir
	});

const put = (file: string, text: string) => {
	mkdirSync(dirname(join(dir, file)), { recursive: true });
	writeFileSync(join(dir, file), text);
};
const read = (file: string) => readFileSync(join(dir, file), 'utf8');

// built from the name: scripts/plugins.spec.ts refuses a file that spells out the plugin's old skill folder
const copy = (folder: (typeof SKILLS)[number]) => `.claude/skills/${copyName(folder)}/SKILL.md`;
const SETUP = copy('setup');
const FEATURE = copy('feature');
const DIAGNOSE = copy('diagnose');
const FACTORY = JSON.stringify({
	tracker: { type: 'github' },
	codeHost: { type: 'github' },
	check: 'true',
	allowedCommands: []
});

const section = (release?: string) =>
	renderAgentSection(
		// the section an older release wrote had another text
		{ tracker: { type: 'github' }, signals: { ...DEFAULT_SIGNAL_NAMES, go: 'nj-go' } },
		release
	);
const current = () =>
	renderAgentSection({ tracker: { type: 'github' }, signals: DEFAULT_SIGNAL_NAMES });
const agentFile = (text: string) => `# Mine\n\n${text}\nMore of mine.\n`;
// an older release's skill, whose words differ from today's
const oldSkill = (folder: 'setup' | 'feature' | 'diagnose') =>
	renderSkill(folder, '0.0.1').replace(/^# .*$/m, '# An older heading');

// The record of `text` set to hash it, as the release that wrote the older words would have.
function stamped(text: string): string {
	const hash = hashOf(text.replace(/^<!-- nightjar:skill .*\n/m, ''));
	return text.replace(/hash=[0-9a-f]{12}/, `hash=${hash}`);
}

// every copy the repo holds, by its path
const all = () => ['AGENTS.md', SETUP, FEATURE].map(read);

describe('nightjar upgrade', () => {
	beforeEach(() => {
		put('factory.json', FACTORY);
		put('AGENTS.md', agentFile(section('0.0.1')));
		put(SETUP, stamped(oldSkill('setup')));
		// unstamped, as an earlier release copied it
		put(FEATURE, '---\nname: nightjar-feature\ndescription: Old.\n---\n\nOld words.\n');
	});

	it('is listed by nightjar --help', () => {
		expect(USAGE).toContain('nightjar upgrade [--dry-run]');
	});

	it('prints each diff with --dry-run, and writes nothing', async () => {
		const before = all();
		expect(await upgrade('--dry-run')).toBe(0);
		const said = out.join('\n');
		expect(said).toContain('would update the Nightjar section in AGENTS.md');
		expect(said).toMatch(/^ {2}- .*`nj-go`/m);
		expect(said).toMatch(/^ {2}\+ .*`factory-go`/m);
		expect(said).toContain(`would update ${SETUP}`);
		expect(said).toContain('  - # An older heading');
		expect(said).toContain('  + # First use of Nightjar');
		expect(said).toContain(`would leave ${FEATURE} as it is`);
		expect(said).not.toContain('updated ');
		expect(all()).toEqual(before);
	});

	it('rewrites the untouched section and stamped skill, leaves the unstamped one with one line, and adds nothing', async () => {
		const unstamped = read(FEATURE);
		expect(await upgrade()).toBe(0);
		expect(read('AGENTS.md')).toBe(agentFile(current()));
		expect(read(SETUP)).toBe(renderSkill('setup'));
		expect(read(FEATURE)).toBe(unstamped);
		expect(existsSync(join(dir, DIAGNOSE))).toBe(false);
		expect(existsSync(join(dir, 'CLAUDE.md'))).toBe(false);
		// the diff comes before the write
		const said = out.join('\n');
		expect(said.indexOf('  - # An older heading')).toBeLessThan(said.indexOf(`updated ${SETUP}`));
		expect(said).toContain(`updated ${SETUP} to release ${runningRelease()}`);
		const about = out.filter((l) => l.includes(FEATURE));
		expect(about).toHaveLength(1);
		expect(about[0]).toContain('records no release or hash');
		expect(about[0]).toContain('to update it by hand');
	});

	it('leaves edited copies and an unstamped section unchanged, with one line for each', async () => {
		put('AGENTS.md', agentFile(section('0.0.1').replace('Never add', 'Do not add')));
		put(SETUP, `${oldSkill('setup')}Mine.\n`);
		const before = all();
		expect(await upgrade()).toBe(0);
		expect(all()).toEqual(before);
		for (const name of ['AGENTS.md', SETUP, FEATURE]) {
			const about = out.filter((l) => l.includes(`left ${name} as it is`));
			expect(about).toHaveLength(1);
			expect(about[0]).toContain('to update it by hand');
		}

		out = [];
		put('AGENTS.md', agentFile('<!-- nightjar:begin -->\nold\n<!-- nightjar:end -->\n'));
		expect(await upgrade()).toBe(0);
		expect(out.join('\n')).toContain('left AGENTS.md as it is: its Nightjar section records no');
	});

	it('leaves the copies a newer release wrote', async () => {
		put('AGENTS.md', agentFile(section('99.0.0')));
		put(SETUP, stamped(oldSkill('setup').replace('release=0.0.1', 'release=99.0.0')));
		put(FEATURE, renderSkill('feature', '99.0.0'));
		const before = all();
		expect(await upgrade()).toBe(0);
		expect(all()).toEqual(before);
		expect(out.join('\n')).toContain('nothing to upgrade');
	});

	it('adds no section and no skill to a repo with neither', async () => {
		rmSync(join(dir, '.claude'), { recursive: true });
		put('AGENTS.md', '# Mine\n');
		expect(await upgrade()).toBe(0);
		expect(read('AGENTS.md')).toBe('# Mine\n');
		expect(existsSync(join(dir, '.claude'))).toBe(false);
		expect(out.join('\n')).toContain('nothing to upgrade');
	});

	it('upgrades the skills of a repo with no factory.json, and says why the section stays', async () => {
		rmSync(join(dir, 'factory.json'));
		const before = read('AGENTS.md');
		expect(await upgrade()).toBe(0);
		expect(read('AGENTS.md')).toBe(before);
		expect(read(SETUP)).toBe(renderSkill('setup'));
		expect(out.join('\n')).toContain('there is no factory.json');
	});

	it('writes nothing when factory.json cannot be read', async () => {
		put('factory.json', '{');
		const before = all();
		expect(await upgrade()).toBe(2);
		expect(all()).toEqual(before);
		expect(err.join('\n')).toContain('factory.json is not JSON');
	});

	it('refuses an unknown argument', async () => {
		expect(await upgrade('--force')).toBe(2);
		expect(err.join('\n')).toContain('unknown argument --force');
	});
});
