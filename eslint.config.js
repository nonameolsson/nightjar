import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig(
	{ ignores: ['dist/', 'node_modules/', '.factory/', '.agents/', '.claude/', 'site-dist/'] },
	js.configs.recommended,
	...ts.configs.strictTypeChecked,
	prettier,
	{
		languageOptions: {
			parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }
		},
		rules: {
			'@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: false }],
			'@typescript-eslint/no-confusing-void-expression': 'off',
			// no cast: a value is narrowed by a check, parsed through a schema, or typed where it is made (CODING_STANDARDS.md, "A cast is answered, not quieted"); the few kept say why beside them
			'@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
			]
		}
	},
	{
		// only the GitHub adapters call gh (ticket N1); a spec, or the stand-in machine, may name its stand-in
		files: ['src/**/*.ts'],
		ignores: ['src/github/**', 'src/**/*.spec.ts', 'src/fakes/machine.ts'],
		rules: {
			'no-restricted-syntax': [
				'error',
				{
					selector: "Literal[value='gh']",
					message: 'Only the GitHub adapters in src/github/ call gh.'
				}
			]
		}
	},
	{
		// src/fakes/ and src/contract/ are packed into dist for an Adapter's own suite, which installs none of our devDependencies; src/fakes/login.ts, a vitest helper only specs import, is left out of the build
		files: ['src/fakes/**/*.ts', 'src/contract/**/*.ts'],
		ignores: ['src/**/*.spec.ts', 'src/fakes/login.ts'],
		rules: {
			'@typescript-eslint/no-restricted-imports': [
				'error',
				{
					paths: ['vitest', 'happy-dom', '@total-typescript/shoehorn'].map((name) => ({
						name,
						allowTypeImports: true,
						message:
							'src/fakes/ and src/contract/ are packed into dist, where devDependencies are not installed.'
					}))
				}
			]
		}
	},
	{
		// the status plugin runs from its folder with no node_modules: Node's own modules, and types alone from a package
		files: ['plugin/nightjar-status/**/*.ts'],
		ignores: ['plugin/**/*.spec.ts'],
		rules: {
			'@typescript-eslint/no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							regex: '^(?!node:|\\.)',
							allowTypeImports: true,
							message: 'The status plugin loads no packages: it runs where none are installed.'
						}
					]
				}
			]
		}
	},
	{
		// a client's entry point, @nonameolsson/nightjar/run, loads no Adapter (docs/adr/0015); src/run.spec.ts follows its imports all the way down
		files: ['src/run.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							regex: '(^|/)(github|azure-devops)/|^\\./(index|adapters)\\.js$',
							message:
								'@nonameolsson/nightjar/run loads no Tracker or Code host Adapter (docs/adr/0015).'
						}
					]
				}
			]
		}
	},
	{
		// a client's check of Tickets, @nonameolsson/nightjar/tickets, loads no Adapter (docs/adr/0016); src/tickets.spec.ts follows its imports all the way down
		files: ['src/tickets.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							regex: '(^|/)(github|azure-devops)/|^\\./(index|adapters)\\.js$',
							message:
								'@nonameolsson/nightjar/tickets loads no Tracker or Code host Adapter (docs/adr/0016).'
						}
					]
				}
			]
		}
	},
	{
		// the page's scripts are classic scripts: what one declares at the top another page script may use, a stand-in element in a spec may lack what the page's own have (so the scripts check), and local storage may refuse (so its calls are wrapped in an empty catch)
		files: ['src/browser/**/*.ts'],
		languageOptions: { sourceType: 'script' },
		rules: {
			'@typescript-eslint/no-unnecessary-condition': 'off',
			'no-empty': ['error', { allowEmptyCatch: true }],
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ vars: 'local', argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
			]
		}
	},
	{
		// a spec never times the code with the wall clock: Vitest does not time out a slow synchronous spec, so such a check is flaky (CODING_STANDARDS.md, "Specs read no host state")
		files: ['**/*.spec.ts'],
		rules: {
			'no-restricted-properties': [
				'error',
				{
					object: 'performance',
					property: 'now',
					message:
						'A spec does not time the code. Give it the input that hung the old code, in a worker under the spec timeout.'
				},
				{
					object: 'process',
					property: 'hrtime',
					message:
						'A spec does not time the code. Give it the input that hung the old code, in a worker under the spec timeout.'
				}
			]
		}
	},
	{
		files: ['**/*.js'],
		...ts.configs.disableTypeChecked
	}
);
