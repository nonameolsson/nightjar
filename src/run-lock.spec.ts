// The run lock (docs/adr/0022): the file under ~/.nightjar/, and a run over the machine of stand-ins that finds it held.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar } from './main.js';
import { lockRefusal, runLockPath, takeRunLock } from './run-lock.js';

// a pid some other run holds the lock under, and one of a run that is gone
const OTHER = 4242;
const GONE = 4343;
const alive = (pid: number) => pid === OTHER;

const leave = (home: string, held: { pid: number; repo: string } | string) => {
	mkdirSync(dirname(runLockPath(home)), { recursive: true });
	writeFileSync(runLockPath(home), typeof held === 'string' ? held : JSON.stringify(held));
};

describe('taking the run lock', () => {
	let home: string;
	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), 'nightjar-lock-'));
	});
	afterEach(() => rmSync(home, { recursive: true, force: true }));

	it('writes the run’s pid and Home repo, and gives the file back once', () => {
		const lock = takeRunLock(home, { pid: 1, repo: 'o/app' }, alive);
		expect(lock.kind).toBe('taken');
		expect(JSON.parse(readFileSync(runLockPath(home), 'utf8'))).toEqual({ pid: 1, repo: 'o/app' });
		if (lock.kind === 'taken') {
			lock.release();
			expect(existsSync(runLockPath(home))).toBe(false);
			// a second release leaves the next run’s lock alone
			leave(home, { pid: OTHER, repo: 'o/next' });
			lock.release();
			expect(existsSync(runLockPath(home))).toBe(true);
		}
	});

	it('is refused while the run that holds it is alive, naming that run', () => {
		leave(home, { pid: OTHER, repo: 'o/other' });
		expect(takeRunLock(home, { pid: 1, repo: 'o/app' }, alive)).toEqual({
			kind: 'held',
			holder: { pid: OTHER, repo: 'o/other' }
		});
		expect(JSON.parse(readFileSync(runLockPath(home), 'utf8'))).toEqual({
			pid: OTHER,
			repo: 'o/other'
		});
	});

	it('is taken over when the pid that holds it is not alive', () => {
		leave(home, { pid: GONE, repo: 'o/dead' });
		const lock = takeRunLock(home, { pid: 1, repo: 'o/app' }, alive);
		expect(lock.kind).toBe('taken');
		expect(JSON.parse(readFileSync(runLockPath(home), 'utf8'))).toEqual({ pid: 1, repo: 'o/app' });
	});

	it('is taken over when the file does not read, or names this very process', () => {
		leave(home, 'not json');
		expect(takeRunLock(home, { pid: 1, repo: 'o/app' }, alive).kind).toBe('taken');
		leave(home, { pid: 1, repo: 'o/before' });
		expect(takeRunLock(home, { pid: 1, repo: 'o/app' }, () => true).kind).toBe('taken');
	});

	it('words the refusal with the Go for a named Feature only', () => {
		const holder = { pid: OTHER, repo: 'o/other' };
		expect(lockRefusal(holder, undefined)).toMatch(/o\/other.*4242/);
		expect(lockRefusal(holder, undefined)).not.toContain('the Go');
		expect(lockRefusal(holder, '7')).toMatch(/o\/other.*4242.*Give #7 the Go/);
	});
});

describe('a run, beside another', () => {
	// a Feature that names a repo of another project: a run skips it, and builds nothing
	const ELSEWHERE = '**Repo:** Tailspin/other-app';
	let err: string[];
	let m: Machine;
	let ado: FakeAzureDevOps;
	beforeEach(() => {
		err = [];
		vi.spyOn(console, 'log').mockImplementation(() => undefined);
		vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
		m = machine();
		m.writeConfig({
			tracker: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				featureType: 'Product Backlog Item'
			},
			codeHost: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				repo: 'fabrikam-app'
			},
			check: 'make check',
			allowedCommands: ['make check']
		});
		ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		ado.repository('fabrikam-app');
		const feature = ado.workItem({
			type: 'Product Backlog Item',
			title: 'One escape',
			description: ELSEWHERE,
			assignedTo: 'ann@contoso.com',
			tags: ['factory-go']
		});
		ado.addChild(
			feature,
			ado.workItem({
				type: 'Task',
				title: 'Share the escape',
				description: '### Acceptance criteria\n\n- [ ] it works\n',
				tags: ['ready-for-agent']
			})
		);
	});
	afterEach(() => {
		vi.restoreAllMocks();
		m.remove();
	});

	const home = () => m.env.HOME ?? '';
	const run = (argv: string[], live: (pid: number) => boolean) =>
		runNightjar(argv, {
			os: { platform: 'linux', kernel: '' },
			cwd: m.root,
			env: m.env,
			request: ado.request,
			alive: live
		});
	const writes = () =>
		ado.asked.filter((c) => c.method !== 'GET' && !/wiql|workitemsbatch/i.test(c.url));

	it.each([['--once'], ['--watch'], ['1']])(
		'refuses `nightjar %s` with exit 2 while another run is alive, and claims nothing',
		async (mode) => {
			leave(home(), { pid: OTHER, repo: 'o/other' });
			expect(await run([mode], alive)).toBe(2);
			const said = err.join('\n');
			expect(said).toMatch(/another run is building.*o\/other.*4242/);
			expect(said.includes('Give #1 the Go')).toBe(mode === '1');
			expect(writes()).toEqual([]);
			expect(JSON.parse(readFileSync(runLockPath(home()), 'utf8'))).toEqual({
				pid: OTHER,
				repo: 'o/other'
			});
		}
	);

	it('goes on past a lock whose pid is dead, and gives the lock back when the run ends', async () => {
		leave(home(), { pid: GONE, repo: 'o/dead' });
		expect(await run(['--once'], alive)).toBe(0);
		expect(err.join('\n')).not.toContain('another run is building');
		expect(existsSync(runLockPath(home()))).toBe(false);
	});

	it('gives the lock back when a refused build of a named Feature ends in a refusal of its own', async () => {
		expect(await run(['1'], alive)).toBe(2);
		expect(err.join('\n')).toContain(`names \`Tailspin/other-app\``);
		expect(existsSync(runLockPath(home()))).toBe(false);
	});

	it('runs doctor and sweep beside a live run, as neither builds', async () => {
		leave(home(), { pid: OTHER, repo: 'o/other' });
		expect(await run(['doctor'], alive)).toBe(0);
		await run(['sweep', '1'], alive);
		expect(err.join('\n')).not.toContain('another run is building');
	});
});
