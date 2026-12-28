import { describe, expect, it } from 'vitest';
import { installedByCheck, installs } from './install-commands.js';

describe('the stacks a check installs for itself', () => {
	it.each([
		['npm ci && npm test', ['node']],
		['yarn && yarn test', ['node']],
		['CI=1 pnpm install; pnpm test', ['node']],
		['uv run pytest', ['python']],
		['pip3 install -r requirements.txt && pytest', ['python']],
		['python -m pip install -e . && pytest', ['python']],
		['(npm ci) && poetry install && make check', ['node', 'python']],
		['npm test && pytest', []],
		['OPTS="--a --b" npm ci && npm test', ['node']],
		['git commit -m "a && uv sync && b"', []],
		['go mod download && go test ./...', []]
	])('%s', (check, stacks) => {
		expect([...installedByCheck(check)]).toEqual(stacks);
	});
});

describe('an allowedCommands pattern that installs packages', () => {
	it.each([
		'npm install',
		'npm install *',
		'npm install:*',
		'npm ci',
		'pnpm install --frozen-lockfile',
		'pip install -r requirements.txt',
		'uv sync',
		'go mod download',
		'yarn',
		'yarn install',
		'yarn install --immutable',
		'yarn --frozen-lockfile'
	])('%s installs', (pattern) => {
		expect(installs(pattern)).toBe(true);
	});

	it.each([
		'npm test',
		'npm run check',
		'npm',
		'go test ./...',
		'yarn test',
		'yarn run build',
		'yarn --version',
		'yarn -v',
		'yarn --help',
		'yarn -h',
		'cargo build'
	])('%s does not', (pattern) => {
		expect(installs(pattern)).toBe(false);
	});
});
