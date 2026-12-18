// The attachEvidence contract (docs/custom-adapters.md, docs/adr/0025): run over a Code host that has the optional `attachEvidence`.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CodeHost, EvidenceLink } from '../code-host.js';
import { has, type ContractCase } from './case.js';
import type { CodeHostHarness, CodeHostSubject, EvidenceBench } from './code-host.js';

type Attaching = Omit<CodeHostSubject, 'codeHost' | 'evidence'> & {
	readonly codeHost: CodeHost & {
		attachEvidence: (
			folder: string,
			branch: string,
			files: readonly string[]
		) => Promise<EvidenceLink[]>;
	};
	readonly evidence: EvidenceBench;
	// a Feature's branch, pushed from a worktree, with its draft pull request open; the folder it was pushed from
	readonly pushed: (branch: string) => Promise<string>;
	// writes each screenshot's text into the worktree's .factory/evidence, as the capture does; the files, in order
	readonly shoot: (folder: string, shots: readonly string[]) => Promise<string[]>;
};

const BRANCH = 'factory/1-a';

function evidenceCase(
	name: string,
	check: (subject: Attaching) => Promise<void>
): ContractCase<CodeHostHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness();
			try {
				const { codeHost, evidence } = subject;
				assert.ok(has(codeHost, 'attachEvidence'), 'the Code host has attachEvidence');
				assert.ok(evidence !== undefined, 'the harness gives an evidence bench');
				// a Code host that attaches to the pull request itself, as Azure Repos does, needs the draft open, as the build has it when it asks
				const pushed = async (branch: string) => {
					const made = await subject.commit();
					await codeHost.push(made.folder, branch);
					const { base } = subject;
					await codeHost.createDraft({ title: branch, head: branch, base, body: 'Evidence' });
					return made.folder;
				};
				const shoot = async (folder: string, shots: readonly string[]) => {
					const dir = join(folder, '.factory', 'evidence');
					await mkdir(dir, { recursive: true });
					const files: string[] = [];
					for (const [i, text] of shots.entries()) {
						const file = join(dir, `${String(i + 1)}-desktop.png`);
						await writeFile(file, text);
						files.push(file);
					}
					return files;
				};
				await check({
					...subject,
					codeHost,
					evidence,
					pushed,
					shoot
				});
			} finally {
				await subject.close?.();
			}
		}
	};
}

const urlOf = (links: readonly EvidenceLink[], file: string): string => {
	const link = links.find((l) => l.file === file);
	assert.ok(link !== undefined, `it answers for ${file}: ${JSON.stringify(links)}`);
	assert.ok('url' in link, `it attached ${file}: ${JSON.stringify(link)}`);
	return link.url;
};

// The cases a Code host with the optional `attachEvidence` meets (docs/adr/0025).
export const evidenceContract: readonly ContractCase<CodeHostHarness>[] = [
	evidenceCase(
		'attaches each screenshot, and gives a link that opens it',
		async ({ codeHost, evidence, pushed, shoot }) => {
			const folder = await pushed(BRANCH);
			const files = await shoot(folder, ['the / page at desktop', 'the /settings page']);
			const links = await codeHost.attachEvidence(folder, BRANCH, files);
			assert.equal(links.length, files.length, `one answer per file: ${JSON.stringify(links)}`);
			const urls = files.map((file) => urlOf(links, file));
			assert.notEqual(urls[0], urls[1]);
			assert.equal(await evidence.open(urls[0] ?? ''), 'the / page at desktop');
			assert.equal(await evidence.open(urls[1] ?? ''), 'the /settings page');
		}
	),

	evidenceCase(
		"leaves the Feature's branch, its index and its working tree as they were",
		async ({ codeHost, evidence, pushed, shoot, branch }) => {
			const folder = await pushed(BRANCH);
			const files = await shoot(folder, ['one', 'two']);
			const head = await branch(BRANCH);
			const before = await evidence.worktree(folder);
			await codeHost.attachEvidence(folder, BRANCH, files);
			assert.equal(await branch(BRANCH), head, "the Feature's branch on the host");
			assert.equal(await evidence.worktree(folder), before, 'the worktree');
		}
	),

	evidenceCase(
		"links a later build's screenshots to what that build took",
		async ({ codeHost, evidence, pushed, shoot }) => {
			const folder = await pushed(BRANCH);
			await codeHost.attachEvidence(folder, BRANCH, await shoot(folder, ['before']));
			const again = await shoot(folder, ['after']);
			const links = await codeHost.attachEvidence(folder, BRANCH, again);
			assert.equal(await evidence.open(urlOf(links, again[0] ?? '')), 'after');
		}
	),

	evidenceCase(
		"keeps one Feature's screenshots apart from another's",
		async ({ codeHost, evidence, pushed, shoot }) => {
			const one = await pushed(BRANCH);
			const first = await codeHost.attachEvidence(one, BRANCH, await shoot(one, ['of 1-a']));
			const two = await pushed('factory/2-b');
			await codeHost.attachEvidence(two, 'factory/2-b', await shoot(two, ['of 2-b']));
			assert.equal(await evidence.open(urlOf(first, first[0]?.file ?? '')), 'of 1-a');
		}
	),

	evidenceCase(
		'answers a file it could not attach with why, and throws nothing',
		async ({ codeHost, pushed, shoot }) => {
			const folder = await pushed(BRANCH);
			const [file = ''] = await shoot(folder, ['taken']);
			const gone = join(folder, '.factory', 'evidence', '9-desktop.png');
			const links = await codeHost.attachEvidence(folder, BRANCH, [file, gone]);
			const missing = links.find((l) => l.file === gone);
			assert.ok(
				missing === undefined || 'why' in missing,
				`no link to a missing file: ${JSON.stringify(missing)}`
			);
			if (missing !== undefined && 'why' in missing) assert.notEqual(missing.why.trim(), '');
			for (const link of links)
				assert.ok([file, gone].includes(link.file), `only the files given: ${link.file}`);
		}
	)
];
