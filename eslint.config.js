import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig(
	{ ignores: ['dist/', 'node_modules/', '.factory/', '.agents/', '.claude/'] },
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
		files: ['**/*.js'],
		...ts.configs.disableTypeChecked
	}
);
