// What a draft pull request body says a green check passed on: the flaky tests and the Base failures. A build writes the sections, and a revisit pass's pushed fix adds to them.
import type { BaseFailures } from './base-run.js';
import { costStart } from './build-cost.js';
import { withIncompleteMark } from './publish.js';
import type { ItemId } from './tracker.js';

// The tests a check showed red that its re-run did not, by the Ticket whose check it was; null for a check of no one Ticket.
export interface FlakyTests {
	readonly ticket: ItemId | null;
	readonly tests: readonly string[];
}

// What a revisit pass's fix passed its check on; neither for a check that passed cleanly.
export interface PassedOn {
	readonly flaky?: readonly string[];
	readonly base?: BaseFailures;
}

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

function flakeLines(flaky: readonly FlakyTests[], ref: (id: ItemId) => string): string {
	const lines = flaky.flatMap((f) => {
		const after = f.ticket === null ? '' : `after ${ref(f.ticket)}, `;
		return [`- ${after}${plural(f.tests.length, 'test')}:`, ...f.tests.map((t) => `  - ${t}`)];
	});
	return lines.join('\n');
}

export function flakeSection(
	check: string,
	flaky: readonly FlakyTests[],
	ref: (id: ItemId) => string
): string {
	return `## The check had a flake\n\n\`${check}\` was red on failing tests in files this Feature did not change, and green when it ran again on the same commit, so no fix round was spent on them:\n\n${flakeLines(flaky, ref)}`;
}

// The draft's list of Base failures (docs/adr/0029): why it is not complete though every Ticket is built.
export function redOnBaseSection(check: string, onBase: readonly BaseFailures[]): string {
	const lists = onBase.map(
		(b) =>
			`On the base commit \`${b.commit}\`, ${plural(b.tests.length, 'test')}:\n\n${b.tests.map((t) => `- ${t}`).join('\n')}`
	);
	return `## Red on the base too\n\n\`${check}\` fails these tests on the base commit this branch holds as well as on the branch, so no fix round was spent on them. The draft is not complete while they fail: it waits for a base that runs green.\n\n${lists.join('\n\n')}`;
}

// What the section on a failing check says of the failing tests the base fails too, in files the Feature changed (docs/adr/0070): an old failure, told from a new one.
export const ownOnBaseText = (own: BaseFailures): string =>
	`These failing tests are red on the base too, at \`${own.commit}\`, so the failure is older than this Feature. They are still its to fix, as they are in files it changed or their names give no file:\n\n${own.tests.map((t) => `- ${t}`).join('\n')}`;

// A flake section as written, through the last line of its list. The check command it quotes may be of several lines.
const FLAKE =
	/## The check had a flake\n\n`[\s\S]*?` was red on failing tests [^\n]*\n\n(?:- [^\n]*(?:\n {2}- [^\n]*)*(?:\n(?=- ))?)+/;

// One base commit's list in the Base failures' section, and the section through the last of them.
const BASE_LIST = 'On the base commit `[^`\\n]*`, \\d+ tests?:\\n\\n- [^\\n]*(?:\\n- [^\\n]*)*';
const ON_BASE = new RegExp(
	`## Red on the base too\\n\\n\`[\\s\\S]*?\` fails these tests [^\\n]*\\n\\n${BASE_LIST}(?:\\n\\n${BASE_LIST})*`
);

// The base commits' lists a Base failures' section holds.
function listsOf(section: string): BaseFailures[] {
	return [...section.matchAll(new RegExp(BASE_LIST, 'g'))].map(([list]) => {
		const [head = '', , ...tests] = list.split('\n');
		return { commit: head.split('`')[1] ?? '', tests: tests.map((t) => t.slice('- '.length)) };
	});
}

// `section` put before the first of `before` that the body has, else at its end.
function inserted(body: string, section: string, before: readonly number[]): string {
	const at = before.find((i) => i >= 0);
	return at === undefined
		? `${body}\n\n${section}`
		: `${body.slice(0, at)}\n\n${section}${body.slice(at)}`;
}

function withFlaky(body: string, check: string, tests: readonly string[]): string {
	const flaky = [{ ticket: null, tests }];
	// no Ticket is named, so nothing is referred to
	const ref = (id: ItemId) => id;
	if (FLAKE.test(body)) return body.replace(FLAKE, (had) => `${had}\n${flakeLines(flaky, ref)}`);
	// a build lists the flaky tests ahead of the Base failures
	return inserted(body, flakeSection(check, flaky, ref), [
		body.indexOf('\n\n## Red on the base too\n'),
		costStart(body)
	]);
}

function withOnBase(body: string, check: string, base: BaseFailures): string {
	const had = ON_BASE.exec(body)?.[0];
	const lists = new Map<string, Set<string>>();
	for (const { commit, tests } of [...listsOf(had ?? ''), base]) {
		lists.set(commit, new Set([...(lists.get(commit) ?? []), ...tests]));
	}
	const section = redOnBaseSection(
		check,
		[...lists].map(([commit, tests]) => ({ commit, tests: [...tests] }))
	);
	return had === undefined
		? inserted(body, section, [costStart(body)])
		: body.replace(had, () => section);
}

// The body with what a pushed fix's check passed on added to its sections, each made before the Cost section when the body has none yet. Base failures also mark the pull request not complete; a check that passed cleanly leaves the body as it is.
export function withPassedOn(body: string, check: string, passed: PassedOn): string {
	if (passed.flaky === undefined && passed.base === undefined) return body;
	// a body a person saved on the Code host's page has CRLF line ends, which no section is found in
	const lf = body.replaceAll('\r\n', '\n');
	const flaky = passed.flaky === undefined ? lf : withFlaky(lf, check, passed.flaky);
	return passed.base === undefined
		? flaky
		: withIncompleteMark(withOnBase(flaky, check, passed.base));
}
