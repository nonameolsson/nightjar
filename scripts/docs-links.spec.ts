import { describe, expect, it } from 'vitest';
import { markdownAnchors } from '../src/handbook/reader.js';
import { REFERENCE, referenceFiles } from './site/reference.js';
import {
	codeSpans,
	hrefFrom,
	linkFaults,
	linkPages,
	linkSurface,
	mentionOf,
	unlinkedMentions,
	type Target
} from './docs-links.js';

const surface = linkSurface();
const pages = linkPages();
const cli = (anchor: string): Target => ({ page: 'cli.md', anchor });
const key = (anchor: string): Target => ({ page: 'factory-json.md', anchor });
const GO: Target = { page: 'signals.md', anchor: 'factory-go' };
const NEEDS_INFO: Target = { page: 'signals.md', anchor: 'needs-info' };

describe('the docs link every mention of a command, flag, key, Signal or view to its Reference entry', () => {
	it('reads the pages: every Article outside the reference, the Ticket contract and the adapter guide', () => {
		expect(pages).toContain('docs/articles/run.md');
		expect(pages).toContain('docs/ticket-contract.md');
		expect(pages).toContain('docs/custom-adapters.md');
		expect(pages.filter((p) => p.startsWith(`${REFERENCE}/`))).toEqual([]);
	});

	it.each(pages)('%s links every mention', (page) => {
		expect(linkFaults(page, surface)).toEqual([]);
	});
});

describe('linkSurface', () => {
	it('reads commands, flags, keys, Signals and views from the code', () => {
		expect(surface.commands.get('build')).toEqual(cli('nightjar-build'));
		expect(surface.commands.get('repair-ledger')).toEqual(cli('nightjar-repair-ledger'));
		expect(surface.flags.get('--watch')).toEqual(cli('nightjar-build'));
		expect(surface.flags.get('--allow-host')).toEqual(cli('nightjar-ui'));
		expect(surface.flags.get('--version')).toEqual(cli('nightjar---help'));
		expect(surface.keys.get('limits.ticketUsd')).toEqual(key('limitsticketusd'));
		expect(surface.keys.get('workflows.<name>.steps[].point')).toEqual(
			key('workflowsnamestepspoint')
		);
		expect(surface.signals.get('factory-go')).toEqual(GO);
		expect(surface.views.get('/#fleet')).toEqual(cli('fleet'));
		expect(surface.views.get('/#today')).toEqual(cli('today'));
	});

	it('gives no flag that several commands have to any one of them', () => {
		for (const flag of ['--port', '--dry-run', '--create', '--use-api-key', '--profile'])
			expect(surface.flags.has(flag), flag).toBe(false);
	});

	it('points every target at an anchor the reference Article has', () => {
		const files = referenceFiles();
		const targets = [
			...surface.commands.values(),
			...surface.flags.values(),
			...surface.keys.values(),
			...surface.signals.values(),
			...surface.views.values()
		];
		for (const t of targets) {
			const text = files[`${REFERENCE}/${t.page}`];
			expect(text, t.page).toBeDefined();
			if (t.anchor !== '') expect(markdownAnchors(text ?? '').has(t.anchor), t.anchor).toBe(true);
		}
	});
});

describe('mentionOf', () => {
	const of = (code: string, before = '', after = '') => mentionOf(code, surface, before, after);

	it('reads a command with or without its arguments', () => {
		expect(of('nightjar doctor')).toEqual(cli('nightjar-doctor'));
		expect(of('nightjar logbook 42 --follow')).toEqual(cli('nightjar-logbook'));
		expect(of('nightjar --help')).toEqual(cli('nightjar---help'));
	});

	it("reads `nightjar` with a flag as the flag's command, and with a number as build", () => {
		expect(of('nightjar --watch')).toEqual(cli('nightjar-build'));
		expect(of('nightjar --watch --model opus')).toEqual(cli('nightjar-build'));
		expect(of('nightjar 42')).toEqual(cli('nightjar-build'));
	});

	it('leaves out `nightjar` alone, and what follows it that is no command', () => {
		expect(of('nightjar')).toBeNull();
		expect(of('nightjar FEATURE')).toBeNull();
		expect(of('nightjar-feature')).toBeNull();
		expect(of('npx nightjar build')).toBeNull();
	});

	it('reads a flag alone, with its value, only when one command has it', () => {
		expect(of('--watch')).toEqual(cli('nightjar-build'));
		expect(of('--parallel N')).toEqual(cli('nightjar-build'));
		expect(of('--poll=60')).toEqual(cli('nightjar-build'));
		expect(of('--port')).toBeNull();
		expect(of('--dry-run')).toBeNull();
		expect(of('--tracker-')).toBeNull();
		expect(of('--watch and more words')).toBeNull();
	});

	it('reads a Signal by its default name, but not the ledger event of that name', () => {
		expect(of('factory-go')).toEqual(GO);
		expect(of('needs-info', 'gets ', ' and a comment')).toEqual(NEEDS_INFO);
		expect(of('needs-info', 'on the ', ' event in the ledger')).toBeNull();
		expect(of('go')).toBeNull();
	});

	it('reads a view by its address, and nothing else that starts with /#', () => {
		expect(of('/#measures')).toEqual(cli('measures'));
		expect(of('/#nowhere')).toBeNull();
		expect(of('/#fleet?from=board')).toBeNull();
		expect(of('fleet')).toBeNull();
	});

	it('reads a key by its full path', () => {
		expect(of('limits.ticketUsd')).toEqual(key('limitsticketusd'));
		expect(of('codeHost.trustedChecks')).toEqual(key('codehosttrustedchecks'));
		expect(of('limits.ticketDollars')).toBeNull();
		expect(of('ticketUsd')).toBeNull();
	});

	it("reads a top-level key that is no ordinary word and no nested key's name", () => {
		expect(of('defaultWorkflow')).toEqual(key('defaultworkflow'));
		expect(of('$schema')).toEqual(key('schema'));
	});

	it("reads an ordinary word, or a nested key's name, as a key only right beside factory.json", () => {
		expect(of('check')).toBeNull();
		expect(of('check', 'run the ', ' before you push')).toBeNull();
		expect(of('trusted', "on `factory.json`'s ", ' list')).toEqual(key('trusted'));
		expect(of('trusted', "factory.json's ", ' list')).toEqual(key('trusted'));
		expect(of('sources', 'live under ', ' in `factory.json`:')).toEqual(key('sources'));
		expect(of('trusted', 'the logins of ', ' from factory.json')).toEqual(key('trusted'));
		// a Workflow's `allowedCommands`, and a Workflow's `effort` listed after its `model`
		expect(of('allowedCommands', "the Workflow's ", ' (`"allowedCommands"')).toBeNull();
		expect(of('allowedCommands', 'add it to ', ' in `factory.json`')).toEqual(
			key('allowedcommands')
		);
		expect(of('effort', "Workflow's `model` and ", ' in `factory.json`')).toBeNull();
		expect(of('effort', '`model`, ', ' in `factory.json`')).toBeNull();
	});

	it('leaves out anything else', () => {
		expect(of('factory.json')).toBeNull();
		expect(of('npm run check')).toBeNull();
		expect(of('"limits": { "ticketUsd": 25 }')).toBeNull();
	});
});

describe('codeSpans', () => {
	it('reads each span with its backticks, a longer run holding a backtick', () => {
		expect(codeSpans('a `b` and ``c ` d`` e')).toEqual([
			{ start: 2, end: 5, code: 'b' },
			{ start: 10, end: 19, code: 'c ` d' }
		]);
	});

	it('leaves a lone backtick alone', () => {
		expect(codeSpans('a ` b')).toEqual([]);
	});
});

describe('unlinkedMentions', () => {
	const found = (source: string) =>
		unlinkedMentions(source, surface).map((m) => `${String(m.line)} ${m.code}`);

	it('finds a mention in prose, in a list and in a table, every one of them', () => {
		expect(
			found(
				'Run `nightjar doctor`, then `nightjar doctor` again.\n\n- `--watch` waits.\n\n| `limits.ticketUsd` | 15 |\n'
			)
		).toEqual(['1 nightjar doctor', '1 nightjar doctor', '3 --watch', '5 limits.ticketUsd']);
	});

	it('skips one inside a link, a heading, a fenced block or an HTML comment', () => {
		expect(
			found(
				[
					'# Run `nightjar doctor`',
					'See [`nightjar doctor`](reference/cli.md#nightjar-doctor) and [run `nightjar ui`][ui].',
					'```bash',
					'nightjar `nightjar doctor`',
					'```',
					'<!-- `nightjar doctor`',
					'`nightjar ui` -->',
					'Then `nightjar ui`.'
				].join('\n')
			)
		).toEqual(['8 nightjar ui']);
	});

	it('reads a `]` inside code in a link label as part of the label', () => {
		expect(found('[the `a]` and `nightjar ui`](x.md) and `nightjar ui`')).toEqual([
			'1 nightjar ui'
		]);
	});
});

describe('linkFaults', () => {
	it('names the file, the line, the mention and the link it should have', () => {
		expect(
			linkFaults('docs/articles/a.md', surface, '# A\n\nRun `nightjar build --watch`.\n')
		).toEqual([
			'docs/articles/a.md:3: `nightjar build --watch` is not a link; write it as [`nightjar build --watch`](reference/cli.md#nightjar-build)'
		]);
	});

	it("writes the link from the page's own folder", () => {
		expect(hrefFrom('docs/ticket-contract.md', key('limitsticketusd'))).toBe(
			'articles/reference/factory-json.md#limitsticketusd'
		);
		expect(hrefFrom('docs/articles/run.md', GO)).toBe('reference/signals.md#factory-go');
	});

	it('passes a page whose mentions all link', () => {
		expect(
			linkFaults(
				'docs/articles/a.md',
				surface,
				'Run [`nightjar ui`](reference/cli.md#nightjar-ui) with [`--allow-host`](reference/cli.md#nightjar-ui).\n'
			)
		).toEqual([]);
	});
});
