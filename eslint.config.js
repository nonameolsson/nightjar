import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import ts from 'typescript-eslint';

// only the GitHub adapters call gh (ticket N1)
const GH = {
	selector: "Literal[value='gh']",
	message: 'Only the GitHub adapters in src/github/ call gh.'
};

// only src/alertmanager.ts calls Alertmanager (docs/adr/0028): its API's path is named nowhere else. esquery's regex takes no slash, so a dot stands for each.
const ALERTMANAGER = [
	{ selector: 'Literal[value=/api.v2.alerts/]' },
	{ selector: 'TemplateElement[value.raw=/api.v2.alerts/]' }
].map((s) => ({
	...s,
	message: 'Only src/alertmanager.ts calls Alertmanager: read alert groups through readAlertGroups.'
}));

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
	// One block for each mix of the two doors, as a later block's no-restricted-syntax replaces an earlier one's: a spec, the stand-in machine and the stand-in Alertmanager may name what they stand in for.
	{
		files: ['src/**/*.ts'],
		ignores: [
			'src/github/**',
			'src/**/*.spec.ts',
			'src/fakes/machine.ts',
			'src/alertmanager.ts',
			'src/fakes/alertmanager.ts'
		],
		rules: { 'no-restricted-syntax': ['error', GH, ...ALERTMANAGER] }
	},
	{
		files: ['src/github/**/*.ts', 'src/fakes/machine.ts'],
		ignores: ['src/**/*.spec.ts'],
		rules: { 'no-restricted-syntax': ['error', ...ALERTMANAGER] }
	},
	{
		files: ['src/alertmanager.ts', 'src/fakes/alertmanager.ts'],
		rules: { 'no-restricted-syntax': ['error', GH] }
	},
	{
		// src/fakes/ and src/contract/ are packed into dist for an Adapter's own suite, which installs none of our devDependencies; src/fakes/login.ts and src/fakes/property.ts, helpers only specs import, are left out of the build
		files: ['src/fakes/**/*.ts', 'src/contract/**/*.ts'],
		ignores: ['src/**/*.spec.ts', 'src/fakes/login.ts', 'src/fakes/property.ts'],
		rules: {
			'@typescript-eslint/no-restricted-imports': [
				'error',
				{
					paths: ['vitest', 'happy-dom', 'fast-check', '@total-typescript/shoehorn'].map(
						(name) => ({
							name,
							allowTypeImports: true,
							message:
								'src/fakes/ and src/contract/ are packed into dist, where devDependencies are not installed.'
						})
					)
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
