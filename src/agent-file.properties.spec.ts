import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	planSectionUpdate,
	renderAgentSection,
	SECTION_END,
	writeSectionUpdate,
	type AgentSectionSettings
} from './agent-file.js';
import { holds } from './fakes/property.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';

let root: string;
beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-agent-file-properties-'));
});
afterAll(() => {
	rmSync(root, { recursive: true, force: true });
});

const file = () => join(root, 'AGENTS.md');
// a CLI outside the repo: a global install
const CLI = '/elsewhere/dist/cli.js';

// a Signal name as a Tracker takes one: a line that is not blank
const signal = fc.oneof(
	fc.string({ unit: 'grapheme', minLength: 1, maxLength: 50 }).filter((s) => /^.*\S.*$/.test(s)),
	fc.constantFrom('$&', '$1', '{{ go }}', '`', '-->')
);
const settings: fc.Arbitrary<AgentSectionSettings> = fc.record({
	tracker: fc.constantFrom<AgentSectionSettings['tracker'][]>(
		{ type: 'github' },
		{ type: 'azure-devops', organization: 'o', project: 'app', featureType: 'Feature' },
		{
			type: 'azure-devops',
			organization: 'o',
			project: 'app',
			featureType: 'Feature',
			ticketType: 'Task'
		}
	),
	signals: fc.record({ ready: signal, go: signal }).map((s) => ({ ...DEFAULT_SIGNAL_NAMES, ...s }))
});

// what a person writes around the section: any text without a begin marker of its own
const around = fc
	.array(
		fc.oneof(
			fc.string({ unit: 'grapheme', maxLength: 40 }),
			fc.constantFrom('\n', '\r\n', '\n\n', '## Nightjar\n', '$&', SECTION_END, '<!-- note -->')
		),
		{ maxLength: 6 }
	)
	.map((parts) => parts.join(''))
	.filter((text) => !text.includes('<!-- nightjar:begin'));

const lf = (text: string) => text.replaceAll('\r\n', '\n');
const olderRelease = fc.nat({ max: 999 }).map((n) => `0.0.${String(n)}`);

function upgrade(now: AgentSectionSettings): void {
	const update = planSectionUpdate(root, now, CLI);
	if (update.kind === 'rewrite') writeSectionUpdate(root, update);
}

describe('the agent section an older release wrote', () => {
	it('is brought up to date with every byte around it kept, and then has nothing left to do', async () => {
		await holds(
			fc.property(
				settings,
				settings,
				olderRelease,
				around,
				around,
				fc.boolean(),
				(then, now, release, before, after, crlf) => {
					const old = renderAgentSection(then, release).trimEnd();
					const section = crlf ? old.replaceAll('\n', '\r\n') : old;
					writeFileSync(file(), `${before}${section}${after}`);
					upgrade(now);
					const upgraded = readFileSync(file(), 'utf8');
					expect(upgraded.startsWith(before)).toBe(true);
					expect(upgraded.endsWith(after)).toBe(true);
					expect(lf(upgraded.slice(before.length, upgraded.length - after.length))).toBe(
						renderAgentSection(now).trimEnd()
					);
					expect(planSectionUpdate(root, now, CLI)).toEqual({ kind: 'none' });
				}
			)
		);
	});

	it('is never rewritten once the text between its markers was changed', async () => {
		const insert = fc.oneof(
			fc.string({ unit: 'grapheme', maxLength: 30 }),
			fc.constantFrom('', ' ', '\n', '\r', '\r\n', '\u2028', '\uFEFF', SECTION_END)
		);
		await holds(
			fc.property(
				settings,
				olderRelease,
				fc.oneof(fc.nat(), fc.constantFrom(0, Number.MAX_SAFE_INTEGER)),
				fc.oneof(fc.constant(0), fc.nat({ max: 40 })),
				insert,
				fc.boolean(),
				(then, release, at, cut, added, crlf) => {
					const written = renderAgentSection(then, release);
					const start = written.indexOf('\n') + 1;
					const stop = written.indexOf(SECTION_END);
					const body = written.slice(start, stop);
					// by whole characters: a file cannot hold half of one
					const chars = Array.from(body);
					const from = at === Number.MAX_SAFE_INTEGER ? chars.length : at % (chars.length + 1);
					chars.splice(from, cut, added);
					const edited = chars.join('');
					// an end marker typed into the section ends it there
					const end = edited.indexOf(SECTION_END);
					fc.pre(lf(end === -1 ? edited : edited.slice(0, end)) !== body);
					const whole = `${written.slice(0, start)}${edited}${written.slice(stop)}`;
					const text = crlf ? whole.replaceAll('\n', '\r\n') : whole;
					writeFileSync(file(), text);
					upgrade(then);
					expect(readFileSync(file(), 'utf8')).toBe(text);
				}
			)
		);
	});
});
