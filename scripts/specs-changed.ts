// Fails a branch that adds or changes a module under src/ with behaviour and leaves the *.spec.ts beside it as it was (CODING_STANDARDS.md, "Specs beside code"). `specs-beside.spec.ts` holds that each module has a spec; this holds that they change together.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { branchSince, runAsScript, tryGit, type Verdict } from './branch-base.js';
import { GRANDFATHERED, hasBehaviour, isSource, specOf } from './specs-beside.js';

const ENTRIES = 'scripts/specs-beside.ts';

const parse = (text: string) =>
	ts.createSourceFile(
		'module.ts',
		text,
		{ languageVersion: ts.ScriptTarget.Latest, jsDocParsingMode: ts.JSDocParsingMode.ParseNone },
		true
	);

// The entries of NO_SPEC_CHANGE in `text`, read rather than imported, so the base's copy reads the same way.
function noSpecChange(text: string): ReadonlyMap<string, string> {
	const file = parse(text);
	const object = file.statements
		.filter(ts.isVariableStatement)
		.flatMap((statement) => [...statement.declarationList.declarations])
		.find((one) => one.name.getText(file) === 'NO_SPEC_CHANGE')?.initializer;
	if (object === undefined || !ts.isObjectLiteralExpression(object)) return new Map();
	return new Map(
		object.properties
			.filter(ts.isPropertyAssignment)
			.map(({ name, initializer }) => [
				ts.isStringLiteralLike(name) ? name.text : name.getText(file),
				ts.isStringLiteralLike(initializer) ? initializer.text : initializer.getText(file)
			])
	);
}

// What a module says with its comments and layout left out: its syntax tree, with the text of each token. A scanner alone would take part of a regex or of a template for a comment, and not see where a line break ends a statement.
function code(text: string): string {
	const file = parse(text);
	const read = (node: ts.Node): unknown => {
		const children = node.getChildren(file);
		return [node.kind, children.length === 0 ? node.getText(file) : children.map(read)];
	};
	return JSON.stringify(read(file));
}

// The base is the merge base of HEAD with origin/main, or with the branch SPECS_BASE names; the diff runs from it to the working tree, so a change not yet committed counts.
export function specsChanged(cwd: string, against = 'origin/main'): Verdict {
	const pass = (message: string): Verdict => ({ ok: true, message: `specs check: ${message}` });
	const branch = branchSince(cwd, against);
	if ('nothing' in branch) return pass(branch.nothing);
	const { base } = branch;
	// every path the branch touched, a deleted one included: a spec that was deleted changed
	const touched = new Set(branch.changed);
	const now = (path: string) =>
		existsSync(join(cwd, path)) ? readFileSync(join(cwd, path), 'utf8') : '';
	const before = (path: string) => tryGit(cwd, ['show', `${base}:${path}`]);
	// an entry is for the change it was written for, so one that reads the same at the base exempts nothing
	const held = noSpecChange(before(ENTRIES) ?? '');
	const exempt = new Set(
		[...noSpecChange(now(ENTRIES))]
			.filter(([path, why]) => held.get(path) !== why)
			.map(([path]) => path)
	);
	const changesCode = (path: string) => {
		const was = before(path);
		return was === null || code(was) !== code(now(path));
	};
	const missing = [...touched]
		.filter((path) => isSource(path) && !GRANDFATHERED.has(path) && !exempt.has(path))
		.filter((path) => existsSync(join(cwd, path)))
		.filter((path) => hasBehaviour(now(path)))
		.filter((path) => !touched.has(specOf(path)))
		.filter(changesCode)
		.sort();
	if (missing.length === 0) {
		return pass('every module this branch changes has its spec changed beside it.');
	}
	const lines = [
		`specs check: this branch changes ${missing.length === 1 ? 'a module' : 'modules'} under src/ since ${base.slice(0, 7)} (its merge base with ${against}) and not the spec beside ${missing.length === 1 ? 'it' : 'each'}:`,
		''
	];
	for (const path of missing) {
		lines.push(
			`  ${path}`,
			`    expects ${specOf(path)}${existsSync(join(cwd, specOf(path))) ? '' : ' (it does not exist yet)'}`
		);
	}
	lines.push(
		'',
		'Pay for it in one of two ways:',
		'  1. Add or change a spec in the *.spec.ts beside the module, for the behaviour the change adds or alters.',
		`  2. Or, when the change cannot alter what the spec holds, add the module to NO_SPEC_CHANGE in ${ENTRIES} with the reason, or reword the entry it has: one from before this branch exempts nothing.`
	);
	return { ok: false, message: lines.join('\n') };
}

if (import.meta.filename === process.argv[1]) runAsScript(specsChanged, 'SPECS_BASE');
