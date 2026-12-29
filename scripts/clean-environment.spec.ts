import { execFileSync, spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

// Set only on the run of this file that the last spec starts: where it writes what a spec sees there.
const REPORT = process.env.SPEC_ENVIRONMENT_REPORT;
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const Seen = z.object({
	home: z.string(),
	xdg: z.string(),
	gitconfig: z.string(),
	leaked: z.array(z.string()),
	signed: z.string()
});

// A commit as a spec makes one, with whatever git config the environment gives it; says whether git signed it.
function commit(): string {
	const repo = mkdtempSync(join(tmpdir(), 'nightjar-clean-repo-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	try {
		git('init', '-q');
		git(
			'-c',
			'user.name=t',
			'-c',
			'user.email=t@example.com',
			'commit',
			'-q',
			'--allow-empty',
			'-m',
			'one'
		);
		return git('log', '-1', '--format=%G?').trim();
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
}

describe('the environment of a spec', () => {
	it('has an empty home of its own, XDG_CONFIG_HOME inside it and an empty global git config', () => {
		const { HOME = '', XDG_CONFIG_HOME, GIT_CONFIG_GLOBAL = '' } = process.env;
		expect(dirname(dirname(HOME))).toBe(realpathSync(tmpdir()));
		expect(homedir()).toBe(HOME);
		expect(XDG_CONFIG_HOME).toBe(join(HOME, '.config'));
		expect(readdirSync(HOME)).toEqual(['.config']);
		expect(readdirSync(join(HOME, '.config'))).toEqual([]);
		expect(statSync(GIT_CONFIG_GLOBAL).size).toBe(0);
		expect(process.env.GIT_CONFIG_NOSYSTEM).toBe('1');
		expect(execFileSync('git', ['config', '--global', '--list'], { encoding: 'utf8' })).toBe('');
	});

	it.runIf(REPORT !== undefined)('writes what it sees for the run that started it', () => {
		const seen: z.infer<typeof Seen> = {
			home: process.env.HOME ?? '',
			xdg: process.env.XDG_CONFIG_HOME ?? '',
			gitconfig: process.env.GIT_CONFIG_GLOBAL ?? '',
			leaked: Object.keys(process.env).filter(
				(name) => name === 'CLAUDE_CONFIG_DIR' || name.startsWith('NIGHTJAR_')
			),
			signed: commit()
		};
		writeFileSync(REPORT ?? '', JSON.stringify(seen));
	});

	it.runIf(REPORT === undefined)(
		'keeps the settings of the machine from a spec, and removes its folders after the run',
		() => {
			const machine = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-own-settings-')));
			try {
				const temporary = join(machine, 'tmp');
				const config = join(machine, 'config');
				const gitconfig = join(machine, 'gitconfig');
				const report = join(machine, 'seen.json');
				mkdirSync(temporary);
				mkdirSync(join(config, 'nightjar'), { recursive: true });
				writeFileSync(
					join(config, 'nightjar', 'config.json'),
					JSON.stringify({ app: { id: 1234, keyFile: join(machine, 'app.pem') } })
				);
				writeFileSync(gitconfig, '[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = false\n');
				const env = {
					// without the outer run's own Vitest variables
					...Object.fromEntries(
						Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST'))
					),
					TMPDIR: temporary,
					HOME: machine,
					XDG_CONFIG_HOME: config,
					GIT_CONFIG_GLOBAL: gitconfig,
					CLAUDE_CONFIG_DIR: join(machine, 'claude'),
					NIGHTJAR_APP_ID: '1234',
					NIGHTJAR_APP_KEY_FILE: join(machine, 'app.pem'),
					NIGHTJAR_TICKET_CHECK: '1',
					SPEC_ENVIRONMENT_REPORT: report
				};
				const run = spawnSync(
					process.execPath,
					[
						join(ROOT, 'node_modules', 'vitest', 'vitest.mjs'),
						'run',
						'scripts/clean-environment.spec.ts'
					],
					{ cwd: ROOT, env, encoding: 'utf8', timeout: 110_000 }
				);
				expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);

				const seen = Seen.parse(JSON.parse(readFileSync(report, 'utf8')));
				expect(seen.leaked).toEqual([]);
				expect(seen.home.startsWith(join(temporary, 'nightjar-spec-'))).toBe(true);
				expect(seen.xdg).toBe(join(seen.home, '.config'));
				expect(seen.gitconfig).not.toBe(gitconfig);
				// git's word for a commit with no signature
				expect(seen.signed).toBe('N');
				expect(existsSync(seen.home)).toBe(false);
				expect(readdirSync(temporary).filter((name) => name.startsWith('nightjar-'))).toEqual([]);
			} finally {
				rmSync(machine, { recursive: true, force: true });
			}
		}
	);
});
