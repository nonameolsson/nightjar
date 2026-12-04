// What the pre-commit hook (.husky/pre-commit) runs on the staged files; the typecheck and the other specs stay with `npm run check` and CI.
export default {
	'*': 'prettier --check --ignore-unknown',
	'*.{ts,mts,cts,js,mjs,cjs}': 'eslint --no-warn-ignored',
	// a module added or removed, or its spec, can leave the specs-beside list stale; a function takes no file names, so it runs that one spec
	'src/**/*.ts': () => 'vitest run scripts/specs-beside.spec.ts'
};
