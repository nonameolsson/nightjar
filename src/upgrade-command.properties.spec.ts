// `nightjar upgrade` through runNightjar, for any copies a git checkout may hold.
import { spawnSync } from 'node:child_process';
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderAgentSection, SECTION_END } from './agent-file.js';
import { holds } from './fakes/property.js';
import { runNightjar } from './main.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { copyName, renderSkill, SKILLS, skillLines } from './skill-copies.js';
import { hashOf } from './stamp.js';

let dir: string;
let out: string[];
beforeAll(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-upgrade-properties-')));
	spawnSync('git', ['init', '-q'], { cwd: dir });
});
afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
});

async function upgrade(...argv: string[]): Promise<string[]> {
	out = [];
	const code = await runNightjar(['upgrade', ...argv], {
		os: { platform: 'linux', kernel: '' },
		env: { PATH: process.env.PATH },
		cwd: dir
	});
	expect(code).toBe(0);
	return out;
}

const put = (file: string, text: string) => {
	mkdirSync(dirname(join(dir, file)), { recursive: true });
	writeFileSync(join(dir, file), text);
};
const clear = () => {
	for (const name of ['AGENTS.md', 'factory.json', '.claude'])
		rmSync(join(dir, name), { recursive: true, force: true });
};
// every file and folder of the checkout but git's own, with what each file holds
const tree = (): Record<string, string> =>
	Object.fromEntries(
		readdirSync(dir, { recursive: true, encoding: 'utf8' })
			.filter((path) => path !== '.git' && !path.startsWith('.git/'))
			.sort()
			.map((path) => {
				const at = join(dir, path);
				return [path, statSync(at).isDirectory() ? '' : readFileSync(at, 'utf8')];
			})
	);
const changed = (before: Record<string, string>, after: Record<string, string>) =>
	Object.keys({ ...before, ...after }).filter((path) => before[path] !== after[path]);

const copy = (folder: (typeof SKILLS)[number]) => `.claude/skills/${copyName(folder)}/SKILL.md`;
const FACTORY = JSON.stringify({
	tracker: { type: 'github' },
	codeHost: { type: 'github' },
	check: 'true',
	allowedCommands: []
});

// the record of `text` set to hash it, as the release that wrote these words would have
const stamped = (text: string) =>
	text.replace(
		/hash=[0-9a-f]{12}/,
		`hash=${hashOf(text.replace(/^<!-- nightjar:skill .*\n/m, ''))}`
	);

const STATES = [
	'absent',
	'older',
	'older, edited',
	'unrecorded',
	'current',
	'current, edited',
	'newer',
	'newer, edited'
] as const;
type State = (typeof STATES)[number];
const state = fc.constantFrom(...STATES);
// the agent section may also have lost its end marker
const sectionState = fc.constantFrom<(State | 'no end')[]>(...STATES, 'no end');
const releaseIn = (s: State) =>
	s.startsWith('older') ? '0.0.1' : s.startsWith('newer') ? '99.0.0' : undefined;
// whether a person is told of a copy they have to update themselves
const byHand = (s: State | 'no end') =>
	s === 'older, edited' || s === 'unrecorded' || s === 'no end';

function skillText(folder: (typeof SKILLS)[number], s: Exclude<State, 'absent'>): string {
	if (s === 'unrecorded') return `---\nname: ${copyName(folder)}\ndescription: Old.\n---\n\nOld.\n`;
	const rendered = renderSkill(folder, releaseIn(s));
	// an older release's skill had other words
	const text = s.startsWith('older') ? stamped(`${rendered}Older words.\n`) : rendered;
	return s.endsWith('edited') ? `${text}Mine.\n` : text;
}

function sectionText(s: State | 'no end'): string {
	if (s === 'absent') return '';
	if (s === 'unrecorded') return `<!-- nightjar:begin -->\nOld.\n${SECTION_END}\n`;
	// an older release's section had other words
	const then = s.startsWith('older') || s === 'no end' ? 'nj-go' : DEFAULT_SIGNAL_NAMES.go;
	const text = renderAgentSection(
		{ tracker: { type: 'github' }, signals: { ...DEFAULT_SIGNAL_NAMES, go: then } },
		s === 'no end' ? '0.0.1' : releaseIn(s)
	);
	if (s === 'no end') return text.replace(SECTION_END, '');
	return s.endsWith('edited') ? text.replace('Never add', 'Do not add') : text;
}

describe('nightjar upgrade, for any mix of copies', () => {
	it('changes only the untouched older ones its dry run named, says a line for each it leaves, adds nothing, and then changes nothing more', async () => {
		await holds(
			fc.property(
				sectionState,
				fc.tuple(state, state, state),
				fc.boolean(),
				fc.boolean(),
				async (section, skills, factory, crlf) => {
					clear();
					const ends = (text: string) => (crlf ? text.replaceAll('\n', '\r\n') : text);
					if (factory) put('factory.json', FACTORY);
					put('AGENTS.md', ends(`# Mine\n\n${sectionText(section)}`));
					const copies = SKILLS.map((folder, i) => ({ folder, s: skills[i] ?? 'absent' }));
					for (const { folder, s } of copies)
						if (s !== 'absent') put(copy(folder), ends(skillText(folder, s)));

					const rewritten = copies.filter((c) => c.s === 'older').map((c) => copy(c.folder));
					if (section === 'older' && factory) rewritten.push('AGENTS.md');
					const left = copies.filter((c) => byHand(c.s)).map((c) => copy(c.folder));
					// with no factory.json the section cannot be filled, which is said instead
					if (byHand(section) || (section === 'older' && !factory)) left.push('AGENTS.md');
					// doctor warns of the same skills
					expect(skillLines(dir).map((l) => l.name)).toEqual(
						copies
							.filter((c) => c.s === 'older' || byHand(c.s))
							.map((c) => `skill ${copyName(c.folder)}`)
					);

					const before = tree();
					const planned = await upgrade('--dry-run');
					expect(tree()).toEqual(before);
					const said = await upgrade();
					const after = tree();
					expect(changed(before, after).sort()).toEqual([...rewritten].sort());
					expect(Object.keys(after)).toEqual(Object.keys(before));
					for (const name of ['AGENTS.md', ...SKILLS.map(copy)]) {
						const lines = (all: string[]) =>
							all.filter((l) => !l.startsWith('  ') && l.includes(name));
						const would = lines(planned).filter((l) => l.includes('would update'));
						expect(would).toHaveLength(rewritten.includes(name) ? 1 : 0);
						// a rewrite says that it starts and that it is done
						const count = rewritten.includes(name) ? 2 : left.includes(name) ? 1 : 0;
						expect(lines(said)).toHaveLength(count);
					}

					await upgrade();
					expect(tree()).toEqual(after);
				}
			),
			// each input runs git three times
			500
		);
	});

	it('prints every line that goes and every line that comes before it rewrites a skill', async () => {
		// an older release's words: today's with some lines gone, added or other
		const edit = fc.record({
			at: fc.nat(),
			cut: fc.nat({ max: 5 }),
			add: fc.array(
				fc.oneof(
					fc.string({ unit: 'grapheme', maxLength: 30 }).filter((l) => !l.includes('\n')),
					fc.constantFrom('', '…', '- a', '+ b', '# First use of Nightjar')
				),
				{ maxLength: 5 }
			),
			times: fc.constantFrom(1, 1, 1, 200)
		});
		const bag = (lines: readonly string[]) => [...lines].sort();
		await holds(
			fc.property(
				fc.constantFrom(...SKILLS),
				fc.array(edit, { maxLength: 6 }),
				async (folder, edits) => {
					clear();
					const now = renderSkill(folder);
					const lines = renderSkill(folder, '0.0.1').split('\n').slice(0, -1);
					// below the frontmatter and the record
					const top = lines.findIndex((l) => l.startsWith('<!-- nightjar:skill ')) + 1;
					for (const { at, cut, add, times } of edits)
						lines.splice(
							top + (at % (lines.length - top + 1)),
							cut,
							...Array.from({ length: times }, () => add).flat()
						);
					const old = stamped(`${lines.join('\n')}\n`);
					put(copy(folder), old);
					const said = await upgrade('--dry-run');
					const marked = (mark: string) =>
						said.filter((l) => l.startsWith(`  ${mark} `)).map((l) => l.slice(4));
					const gone = marked('-');
					const rest = old.split('\n').slice(0, -1);
					for (const line of gone) {
						expect(rest).toContain(line);
						rest.splice(rest.indexOf(line), 1);
					}
					expect(bag([...rest, ...marked('+')])).toEqual(bag(now.split('\n').slice(0, -1)));
				}
			),
			// each input runs git once and may match up two long texts
			1_000
		);
	});
});
