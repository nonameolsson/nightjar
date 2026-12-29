import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const adrs = readdirSync('docs/adr').filter((f) => f.endsWith('.md'));
const number = (file: string) => file.slice(0, 4);

// a number below this was taken in sequence; from it on, an ADR has its issue's number
const firstIssueNumber = 1000;

const repeated = (files: string[]) => files.map(number).filter((n, i, all) => all.indexOf(n) !== i);

// the numbers missing from the sequential records
const gaps = (files: string[]) => {
	const taken = new Set(files.map(number).map(Number));
	const last = Math.max(0, ...[...taken].filter((n) => n < firstIssueNumber));
	return Array.from({ length: last }, (_, i) => i + 1).filter((n) => !taken.has(n));
};

const repoFiles = () =>
	execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
		encoding: 'utf8'
	})
		.split('\0')
		.filter((p) => /\.(md|ts)$/.test(p) && !p.startsWith('.agents/'));

describe('docs/adr', () => {
	it('numbers each ADR once', () => {
		expect(repeated(adrs)).toEqual([]);
		expect(repeated(['1476-a.md', '1476-b.md'])).toEqual(['1476']);
	});

	it('has no gap among the records numbered in sequence', () => {
		expect(gaps(adrs)).toEqual([]);
		expect(gaps(['0001-a.md', '0003-b.md'])).toEqual([2]);
	});

	it("takes an ADR numbered by its issue, far above the sequence's last", () => {
		expect(gaps(['0001-a.md', '0002-b.md', '1476-c.md'])).toEqual([]);
	});

	it("is numbered by its issue, as domain.md says, over ADR-FORMAT.md's sequence", () => {
		const domain = readFileSync('docs/agents/domain.md', 'utf8');
		expect(domain).toContain("A new ADR takes the number of the Feature's issue");
		expect(domain).toMatch(/replaces the sequential numbering .*`ADR-FORMAT\.md`/);
		expect(domain).not.toContain('one past the highest');
	});

	it('is linked, wherever it is named, by a file that exists', () => {
		const dead: string[] = [];
		for (const path of repoFiles()) {
			if (path.startsWith('docs/adr/') || path === 'scripts/adr.spec.ts') continue;
			for (const [, name] of readFileSync(path, 'utf8').matchAll(/adr\/(\d{4}-[\w-]+\.md)/g))
				if (!adrs.includes(name ?? '')) dead.push(`${path}: ${name}`);
		}
		expect(dead).toEqual([]);
	});

	it('is named by a number, wherever it is named, that an ADR has', () => {
		const numbers = new Set(adrs.map(number));
		const dead: string[] = [];
		for (const path of repoFiles()) {
			if (path === 'scripts/adr.spec.ts') continue;
			// as `ADR 0021` in prose, and as `docs/adr/0021` in a code comment
			for (const [, n] of readFileSync(path, 'utf8').matchAll(
				/\b(?:ADR[ -]|docs\/adr\/)(\d{4})\b/g
			))
				if (!numbers.has(n ?? '')) dead.push(`${path}: ADR ${n ?? ''}`);
		}
		expect(dead).toEqual([]);
	});

	it('is cited by its own number in the revisit-pass paragraph of architecture.md', () => {
		const pullChecks = adrs.find((f) => f.includes('fixes-pull-checks'));
		expect(pullChecks && number(pullChecks)).toBe('0004');
		const line = readFileSync('docs/architecture.md', 'utf8')
			.split('\n')
			.find((l) => l.includes('revisit pass'));
		expect(line).toContain('ADR 0004');
		expect(line).not.toContain('ADR 0003');
	});

	it('records the sandbox as ADR 0005', () => {
		expect(adrs.find((f) => number(f) === '0005')).toMatch(/sandbox/);
	});
});
