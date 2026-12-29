import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		globalSetup: ['scripts/require-node.ts'],
		setupFiles: ['scripts/clean-environment.ts'],
		// one limit for every spec: on a busy machine a run of git and tsx takes a minute; a spec spawning nightjar caps it at 110 s, under this
		testTimeout: 120_000,
		// a hook's git setup or removal of a test repo is as slow on a busy machine
		hookTimeout: 120_000,
		include: ['src/**/*.spec.ts', 'plugin/**/*.spec.ts', 'scripts/**/*.spec.ts']
	}
});
