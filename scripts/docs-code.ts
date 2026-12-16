// The docs' `js` programs, held to the package's types: every `js` block of an Article that imports the package is a whole program, and it type-checks against the entry points it imports, as a client's checked JavaScript would.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { codeBlocks } from './docs-examples.js';
import { entryPoints } from './site/package-exports.js';

// A block that imports the package: a whole program, not a fragment of one.
const IMPORTS_PACKAGE = /^\s*import\s[^;]*?from\s+'@nonameolsson\/nightjar(\/[a-z-]+)?'/m;

export interface Program {
	// where it is: the page and the line of its opening fence
	readonly at: string;
	readonly text: string;
}

// The `js` blocks of one Markdown file that import the package.
export function programsOf(file: string, source: string = readFileSync(file, 'utf8')): Program[] {
	return codeBlocks(source)
		.filter((b) => b.lang === 'js' && IMPORTS_PACKAGE.test(b.text))
		.map((b) => ({ at: `${file}:${String(b.line)}`, text: b.text }));
}

// What is wrong with each program, as lines that name the page, the line in it and the compiler's message; none when every one type-checks. Each is checked as its own `.mjs` module, with the package resolved to its source under src/.
export function programFaults(programs: readonly Program[]): string[] {
	if (programs.length === 0) return [];
	const root = resolve('.');
	const files = new Map(
		programs.map((p, i) => [join(root, `.docs-program-${String(i)}.mjs`), p] as const)
	);
	const options: ts.CompilerOptions = {
		target: ts.ScriptTarget.ES2024,
		module: ts.ModuleKind.NodeNext,
		moduleResolution: ts.ModuleResolutionKind.NodeNext,
		allowJs: true,
		checkJs: true,
		strict: true,
		noEmit: true,
		skipLibCheck: true,
		types: ['node'],
		paths: Object.fromEntries(
			entryPoints().map((e) => [e.specifier, [join(root, e.source)]] as const)
		)
	};
	// the compiler's own host, with each program as a file beside the repo's root that is not on disk
	const disk = ts.createCompilerHost(options);
	const host: ts.CompilerHost = {
		...disk,
		fileExists: (name) => files.has(name) || disk.fileExists(name),
		readFile: (name) => files.get(name)?.text ?? disk.readFile(name),
		getSourceFile: (name, version, ...rest) => {
			const program = files.get(name);
			return program === undefined
				? disk.getSourceFile(name, version, ...rest)
				: ts.createSourceFile(name, program.text, version, true);
		}
	};
	const program = ts.createProgram([...files.keys()], options, host);
	return ts.getPreEmitDiagnostics(program).flatMap((d) => {
		const source = d.file === undefined ? undefined : files.get(d.file.fileName);
		if (source === undefined || d.file === undefined || d.start === undefined) return [];
		const { line } = d.file.getLineAndCharacterOfPosition(d.start);
		const [page = '', fence = '0'] = source.at.split(/:(?=\d+$)/);
		const message = ts.flattenDiagnosticMessageText(d.messageText, ' ');
		return [`${page}:${String(Number(fence) + line + 1)}: ${message}`];
	});
}
