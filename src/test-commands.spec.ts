import { describe, expect, it } from 'vitest';
import { narrowRunner } from './test-commands.js';

describe('a test runner an allowedCommands pattern allows only as written', () => {
	it.each([
		['npm test', 'npm test -- *'],
		['npm run test', 'npm run test -- *'],
		['pnpm test', 'pnpm test *'],
		['yarn test', 'yarn test *'],
		['npx vitest run', 'npx vitest *'],
		['pytest', 'pytest *'],
		['python -m pytest -q', 'python -m pytest *'],
		['go test ./...', 'go test *'],
		['cargo test', 'cargo test *'],
		['bundle exec rspec', 'bundle exec rspec *']
	])('%s suggests %s', (pattern, wider) => {
		expect(narrowRunner(pattern, [pattern])).toBe(wider);
	});

	it.each(['npm test *', 'npm test -- *', 'npm test:*', 'pytest *'])(
		'%s already takes arguments',
		(pattern) => {
			expect(narrowRunner(pattern, [pattern])).toBeNull();
		}
	);

	it.each([
		['npm test', 'npm test -- *'],
		['npm test', 'npm *'],
		['yarn test', 'yarn *'],
		['go test ./...', 'go test *'],
		['pytest', '*']
	])('%s is widened by %s beside it', (pattern, wider) => {
		expect(narrowRunner(pattern, [pattern, wider])).toBeNull();
	});

	it.each([
		'make check',
		'make test',
		'npm run check',
		'npm run format',
		'npm testing',
		'go build'
	])('%s is no test runner it knows', (pattern) => {
		expect(narrowRunner(pattern, [pattern])).toBeNull();
	});
});
