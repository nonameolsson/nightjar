// The Case file's cleaning, its cap and how it opens; the command over files and git is src/diagnose-command.spec.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { capLines, cleanText, gatherCaseFile, renderCaseFile, SECTION_BYTES } from './case-file.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { StatusFile } from './status.js';

describe('cleanText', () => {
	it('writes the home folder as ~, and leaves a folder that only starts with its name', () => {
		expect(cleanText('/home/ann/app and /home/ann and /home/anna/x', '/home/ann/')).toBe(
			'~/app and ~ and /home/anna/x'
		);
	});

	it('replaces each token shape and keeps the words around it', () => {
		const text = [
			`gho_${'Z'.repeat(36)} ghs_${'Y'.repeat(36)}`,
			'curl -H "Authorization: token abc123def456" https://ann:s3cret@example.com/x',
			'Bearer eyJhbGciOiJIUzI1NiJ9.e30.sig'
		].join('\n');

		expect(cleanText(text, null)).toBe(
			[
				'[redacted] [redacted]',
				'curl -H "Authorization: token [redacted]" https://[redacted]@example.com/x',
				'Bearer [redacted]'
			].join('\n')
		);
	});

	it('leaves a URL without credentials as it is', () => {
		expect(cleanText('see https://example.com/a@b and git@example.com:o/app', null)).toBe(
			'see https://example.com/a@b and git@example.com:o/app'
		);
	});
});

describe('capLines', () => {
	const lines = ['aaaa', 'bbbb', 'cccc', 'dddd'];

	it('keeps lines that fit whole', () => {
		expect(capLines(lines, 100, 'start')).toEqual({ lines, cutLines: 0, cutBytes: 0 });
	});

	it('keeps the start or the end, and counts what it cut', () => {
		expect(capLines(lines, 10, 'start')).toEqual({
			lines: ['aaaa', 'bbbb'],
			cutLines: 2,
			cutBytes: 10
		});
		expect(capLines(lines, 10, 'end').lines).toEqual(['cccc', 'dddd']);
	});

	it('cuts a line too long alone to fit', () => {
		const got = capLines(['x'.repeat(50)], 11, 'end');
		expect(got.lines).toEqual([`…${'x'.repeat(7)}`]);
		expect(got.cutLines).toBe(1);
	});

	it('gives the sections about 60 KB in all', () => {
		const total = Object.values(SECTION_BYTES).reduce((sum, n) => sum + n, 0);
		expect(total).toBeGreaterThan(55 * 1024);
		expect(total).toBeLessThanOrEqual(60 * 1024);
	});
});

describe('renderCaseFile', () => {
	it('says what the build in a Slot waits for', async () => {
		const root = mkdtempSync(join(tmpdir(), 'nightjar-case-'));
		try {
			const status = new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: fileSpend(ledgerPath(root)),
				now: () => new Date(2026, 9, 30),
				pid: 42,
				dailyUsd: 8
			});
			const startedAt = new Date(2026, 9, 30).toISOString();
			status.doing({
				kind: 'building',
				feature: '1',
				title: 'One',
				ticket: '2',
				step: 'fix',
				round: 1,
				rounds: 3,
				session: null,
				startedAt,
				featureStartedAt: startedAt
			});
			status.waiting('1', { run: 'check', on: 'turn', ahead: 2 });

			const found = await gatherCaseFile({
				root,
				feature: '1',
				env: { PATH: process.env.PATH, HOME: root },
				alive: () => true,
				remote: {
					kind: 'hosts',
					tracker: new FakeTracker('ann').add({ id: '1', title: 'One' }),
					codeHost: new FakeCodeHost()
				}
			});
			if (found === null) throw new Error('no Case file was gathered');

			expect(renderCaseFile(found)).toMatch(
				/- In a Slot now: fix, .*\. Waiting to run the check, 2 ahead\./
			);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});

	it('opens Where it stands with the Feature closed and its pull request merged', async () => {
		const root = mkdtempSync(join(tmpdir(), 'nightjar-case-'));
		try {
			fileLogbook(root).write({
				at: new Date(2026, 9, 30).toISOString(),
				feature: '1',
				kind: 'buildStarted',
				by: 'go',
				branch: 'factory/1-one',
				base: 'main',
				workflow: null
			});
			const tracker = new FakeTracker('ann').add({ id: '1', title: 'One' }).close('1');
			const codeHost = new FakeCodeHost();
			codeHost.merge(
				await codeHost.createDraft({ title: 'One', head: 'factory/1-one', base: 'main', body: '' })
			);

			const found = await gatherCaseFile({
				root,
				feature: '1',
				env: { PATH: process.env.PATH, HOME: root },
				alive: () => false,
				remote: { kind: 'hosts', tracker, codeHost }
			});
			if (found === null) throw new Error('no Case file was gathered');

			expect(renderCaseFile(found)).toContain(
				'## Where it stands\n\n- On the Tracker: the Feature is closed.\n- On the Code host: a pull request of its branch merged (see Branch).\n'
			);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});
