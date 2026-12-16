// The package's entry points and what each exports, read with the TypeScript compiler from `package.json`'s `exports` and the code under src/: what the Reference's package pages list (scripts/site/reference.ts), and what their spec holds them to.
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// One entry point: its specifier, as a client imports it, and its source file.
export interface EntryPoint {
	// the subpath in `package.json`'s `exports`: `.`, `./run`
	readonly subpath: string;
	// what a client imports: `@nonameolsson/nightjar/run`
	readonly specifier: string;
	readonly source: string;
}

export type ExportKind = 'function' | 'class' | 'contract' | 'constant' | 'type';

// One export of an entry point: its name, what kind of thing it is, its signature as TypeScript, and its doc comment.
export interface PackageExport {
	readonly name: string;
	readonly kind: ExportKind;
	readonly signature: string;
	// the comment above its declaration, its `//` marks dropped; '' when it has none
	readonly description: string;
	// the file that declares it, from the repo's root
	readonly file: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

// The entry points `package.json` publishes as code, each with the file under src/ its `dist/` file is built from; a JSON file it publishes is no entry point.
export function entryPoints(packageJson = 'package.json'): EntryPoint[] {
	const pkg: unknown = JSON.parse(readFileSync(packageJson, 'utf8'));
	const name = isRecord(pkg) && typeof pkg['name'] === 'string' ? pkg['name'] : '';
	const exports = isRecord(pkg) && isRecord(pkg['exports']) ? pkg['exports'] : {};
	return Object.entries(exports).flatMap(([subpath, target]) => {
		const file = isRecord(target) ? target['default'] : target;
		if (typeof file !== 'string' || !file.endsWith('.js')) return [];
		return [
			{
				subpath,
				specifier: subpath === '.' ? name : `${name}/${subpath.slice(2)}`,
				source: file.replace(/^\.\/dist\//, 'src/').replace(/\.js$/, '.ts')
			}
		];
	});
}

const OPTIONS: ts.CompilerOptions = {
	target: ts.ScriptTarget.ES2024,
	module: ts.ModuleKind.NodeNext,
	moduleResolution: ts.ModuleResolutionKind.NodeNext,
	strict: true,
	skipLibCheck: true,
	noEmit: true,
	types: ['node']
};

// The statement a declaration sits in, where its comment is: a variable's statement, not the variable.
function statementOf(node: ts.Node): ts.Node {
	let at = node;
	while (!ts.isSourceFile(at.parent) && !ts.isModuleBlock(at.parent)) at = at.parent;
	return at;
}

// The comment right above a statement: the last run of comments with no blank line between them and it. A lint directive is no description.
export function commentAbove(text: string, pos: number, start: number): string {
	const ranges = ts.getLeadingCommentRanges(text, pos) ?? [];
	const lines: string[] = [];
	let next = start;
	for (const range of [...ranges].reverse()) {
		if (/\n[ \t]*\n/.test(text.slice(range.end, next))) break;
		next = range.pos;
		const raw = text.slice(range.pos, range.end);
		const words =
			range.kind === ts.SyntaxKind.SingleLineCommentTrivia
				? raw.replace(/^\/\/\s?/, '')
				: raw
						.replace(/^\/\*\*?|\*\/$/g, '')
						.split('\n')
						.map((l) => l.replace(/^\s*\*\s?/, ''))
						.join(' ');
		if (/^\s*(eslint-|@ts-|prettier-ignore)/.test(words)) continue;
		lines.unshift(words.trim());
	}
	return lines.filter((l) => l !== '').join(' ');
}

const dropExport = (text: string): string => text.replace(/^export\s+(default\s+)?/, '');

// A function's header, without its body.
function functionSignature(d: ts.FunctionDeclaration, sf: ts.SourceFile): string {
	const end = d.body === undefined ? d.end : d.body.getStart(sf);
	return dropExport(sf.text.slice(d.getStart(sf), end).trim().replace(/;$/, ''));
}

// A class's declaration line and its constructor, without bodies: what a client makes one with.
function classSignature(d: ts.ClassDeclaration, sf: ts.SourceFile): string {
	const head = dropExport(
		sf.text.slice(d.getStart(sf), d.members.pos).trim().replace(/\{$/, '').trim()
	);
	const ctor = d.members.find(ts.isConstructorDeclaration);
	if (ctor === undefined) return `${head} {}`;
	const end = ctor.body === undefined ? ctor.end : ctor.body.getStart(sf);
	const text = sf.text.slice(ctor.getStart(sf), end).trim().replace(/;$/, '');
	return `${head} {\n\t${text}\n}`;
}

const LONG = 120;

// A variable's name and type: its written type, else the type the compiler infers, cut short where it runs long.
function variableSignature(
	d: ts.VariableDeclaration,
	sf: ts.SourceFile,
	checker: ts.TypeChecker
): string {
	const keyword = ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const ? 'const' : 'let';
	const type = d.type?.getText(sf) ?? checker.typeToString(checker.getTypeAtLocation(d.name), d);
	// an inferred type past a line, such as a zod schema's, is its outer name
	const short =
		type.length > LONG && type.includes('<') ? `${type.slice(0, type.indexOf('<'))}<…>` : type;
	return `${keyword} ${d.name.getText(sf)}: ${short}`;
}

function describe(
	d: ts.Declaration,
	name: string,
	checker: ts.TypeChecker
): Omit<PackageExport, 'name' | 'description' | 'file'> | null {
	const sf = d.getSourceFile();
	if (ts.isFunctionDeclaration(d)) return { kind: 'function', signature: functionSignature(d, sf) };
	if (ts.isClassDeclaration(d)) return { kind: 'class', signature: classSignature(d, sf) };
	if (ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d))
		return { kind: 'type', signature: dropExport(d.getText(sf)) };
	if (ts.isVariableDeclaration(d))
		return {
			kind: name.endsWith('Contract')
				? 'contract'
				: d.initializer !== undefined &&
					  (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))
					? 'function'
					: 'constant',
			signature: variableSignature(d, sf, checker)
		};
	return null;
}

let program: ts.Program | undefined;

// Every export of each entry point, in the order of `entries`, each entry's sorted by name. Built once per process: the compiler reads all of src/.
export function packageExports(
	entries: readonly EntryPoint[] = entryPoints()
): Map<string, PackageExport[]> {
	program ??= ts.createProgram(
		entries.map((e) => e.source),
		OPTIONS
	);
	const checker = program.getTypeChecker();
	const root = `${process.cwd()}/`;
	const out = new Map<string, PackageExport[]>();
	for (const entry of entries) {
		const sf = program.getSourceFile(entry.source);
		const module = sf === undefined ? undefined : checker.getSymbolAtLocation(sf);
		if (module === undefined) throw new Error(`${entry.source}: not a module the compiler read`);
		const found: PackageExport[] = [];
		for (const symbol of checker.getExportsOfModule(module)) {
			const target =
				symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
			const declarations = target.declarations ?? [];
			// a function with overloads has a declaration per overload; each is part of its signature
			const described = declarations
				.map((d) => ({ d, what: describe(d, symbol.name, checker) }))
				.filter((x) => x.what !== null);
			const first = described[0];
			if (first?.what == null)
				throw new Error(`${entry.source}: ${symbol.name}: a kind of export this does not read`);
			const decl = first.d;
			const file = decl.getSourceFile();
			const statement = statementOf(decl);
			found.push({
				name: symbol.name,
				kind: first.what.kind,
				signature: described.map((x) => x.what?.signature ?? '').join('\n'),
				description: commentAbove(file.text, statement.pos, statement.getStart(file)),
				file: file.fileName.replace(root, '')
			});
		}
		found.sort((a, b) => a.name.localeCompare(b.name, 'en'));
		out.set(entry.subpath, found);
	}
	return out;
}
