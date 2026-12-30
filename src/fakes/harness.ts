// The in-memory fakes as the contract suites' harnesses: each world becomes a fresh fake.
import type { CodeHost, Pull } from '../code-host.js';
import type { CodeHostHarness, CodeHostSubject, Given } from '../contract/code-host.js';
import type { TrackerHarness } from '../contract/tracker.js';
import { FakeCodeHost } from './code-host.js';
import { FakeTracker } from './tracker.js';
import type { Tracker } from '../tracker.js';

// A harness's subject as the fake it is, checked rather than cast, for a spec that takes the fake apart.
export function asFakeTracker(tracker: Tracker): FakeTracker {
	if (!(tracker instanceof FakeTracker)) throw new Error('the harness gave no FakeTracker');
	return tracker;
}

export function asFakeCodeHost(codeHost: CodeHost): FakeCodeHost {
	if (!(codeHost instanceof FakeCodeHost)) throw new Error('the harness gave no FakeCodeHost');
	return codeHost;
}

export const fakeCodeHostHarness: CodeHostHarness = () =>
	Promise.resolve(fakeCodeHostSubject(new FakeCodeHost()));

// The fake keeps no commits, so each commit gets a folder of its own that names it; each is made on the ones before, so a push from its folder brings them all.
export function fakeCodeHostSubject(codeHost: FakeCodeHost): CodeHostSubject {
	const commits = new Map<string, string>();
	const messages: string[] = [];
	codeHost.commitAt = (folder) => commits.get(folder) ?? folder;
	codeHost.commitsAt = (folder) => {
		const made = [...commits.keys()].indexOf(folder);
		return made < 0 ? [] : messages.slice(0, made + 1);
	};
	const done = (act: () => void) => {
		act();
		return Promise.resolve();
	};
	return {
		codeHost,
		drafts: {
			checks: (pull, checks) => done(() => codeHost.setChecks(pull, checks)),
			passed: (pull) => done(() => codeHost.setChecks(pull, { pending: false, failed: [] })),
			annotated: (pull, { check, summary, annotations }) =>
				done(() => {
					const marks = annotations.map(
						(a) => `${a.path}:${String(a.line)}  ${a.title}\n${a.message}`
					);
					const logTail = [summary, ...marks].join('\n');
					codeHost.setChecks(pull, {
						pending: false,
						failed: [{ check, job: '', step: '', logTail }]
					});
				}),
			engage: (pull) => done(() => codeHost.engage(pull)),
			ready: (pull) => done(() => codeHost.markReady(pull)),
			closePull: (pull) => done(() => codeHost.close(pull)),
			merge: (pull) => done(() => codeHost.merge(pull)),
			fork: (pull) => done(() => codeHost.fork(pull)),
			behind: (pull) => done(() => codeHost.fallBehind(pull)),
			commitChecks: (commit, state) => done(() => codeHost.setCommitChecks(commit, state)),
			pushProtection: (state) => done(() => codeHost.setPushProtection(state))
		},
		base: 'main',
		commit: (message) => {
			const n = String(commits.size + 1);
			const made = { folder: `/work/${n}`, commit: `c${n}` };
			commits.set(made.folder, made.commit);
			messages.push(message ?? `change ${n}`);
			return Promise.resolve(made);
		},
		branch: (name) => {
			const last = codeHost.pushes.findLast((p) => p.branch === name);
			return Promise.resolve(last ? (commits.get(last.folder) ?? null) : null);
		},
		pull: (pull) => {
			const found = codeHost.pulls.find((p) => p.id === pull.id);
			if (found === undefined) throw new Error(`the fake Code host has no pull ${String(pull.id)}`);
			return Promise.resolve({
				title: found.title,
				head: found.head,
				base: found.base,
				body: found.body,
				draft: found.draft,
				references: found.references.map((r) => r.text),
				comments: found.comments
			});
		},
		bench: {
			give: (pull, given) => Promise.resolve(giveTo(codeHost, pull, given)),
			thread: (pull, id) =>
				Promise.resolve(
					codeHost.threads.filter((t) => t.pull === pull.id && t.id === id).map((t) => t.body)
				)
		},
		reviews: {
			diff: (pull, files) => done(() => codeHost.setDiff(pull, files)),
			reviews: (pull) =>
				Promise.resolve(
					codeHost.reviews
						.filter((r) => r.pull === pull.id)
						.map((r) => ({ url: r.url, body: r.body }))
				),
			threads: (pull) =>
				Promise.resolve(
					codeHost.lineThreads
						.filter((t) => t.pull === pull.id)
						.map((t) => ({
							// a thread is named by its first comment
							id: t.comments[0]?.id ?? '',
							path: t.path,
							line: t.line ?? 0,
							comments: t.comments.map((c) => ({ author: c.author, body: c.body })),
							resolved: t.resolved
						}))
				),
			reply: (pull, thread, said) => {
				const found = codeHost.lineThreads.find(
					(t) => t.pull === pull.id && t.comments[0]?.id === thread
				);
				if (found === undefined) {
					return Promise.reject(new Error(`the fake Code host has no thread ${thread}`));
				}
				return Promise.resolve(codeHost.replyInThread(pull, found, said));
			},
			// a Decision is a conversation comment of the signed-in account, as on GitHub
			decisions: (pull) =>
				Promise.resolve(
					(codeHost.pulls.find((p) => p.id === pull.id)?.comments ?? [])
						.filter((body) => body.startsWith('**Decision '))
						.map((body) => ({ body }))
				),
			decide: (pull, number, said) => {
				const note = said.note === '' ? '' : ` ${said.note}`;
				const body = `${String(number)}${said.letter}${note}`;
				return Promise.resolve(
					codeHost.give(pull, {
						kind: 'comment',
						author: said.author,
						body,
						trusted: said.trusted
					})
				);
			}
		}
	};
}

// The fake shows an empty approval, or a check that did not fail, as nothing, so it keeps neither.
function giveTo(codeHost: FakeCodeHost, pull: Pull, given: Given): string {
	if (given.kind === 'check') {
		if (given.conclusion !== 'failure' && given.conclusion !== 'timed_out') return 'check:0';
		return codeHost.giveCheck(pull, {
			name: given.name,
			output: given.output,
			author: given.trusted ? 'github-actions' : 'unknown-app',
			trusted: given.trusted
		});
	}
	if (given.kind === 'review') {
		return codeHost.give(
			pull,
			{ kind: 'review', author: given.author, body: given.body, trusted: given.trusted },
			given.changes === true
		);
	}
	const where = given.on;
	const place =
		where === undefined
			? {}
			: where.line === null
				? { path: where.path, outdated: true as const }
				: { path: where.path, line: where.line };
	return codeHost.give(pull, {
		kind: 'comment',
		author: given.author,
		body: given.body,
		trusted: given.trusted,
		...place
	});
}

export const fakeTrackerHarness: TrackerHarness = (world) => keyedTrackerHarness('')(world);

// The fake Tracker keyed as `prefix` says, so `PROJ-` gives PROJ-1, PROJ-2 and on.
export const keyedTrackerHarness =
	(prefix: string): TrackerHarness =>
	(world) => {
		const tracker = new FakeTracker(world.person, () => new Date(), prefix);
		tracker.trust(...world.trusted);
		const ids = new Map(world.items.map((item, i) => [item.key, `${prefix}${String(i + 1)}`]));
		const id = (key: string) => {
			const found = ids.get(key);
			if (found === undefined) throw new Error(`the world has no item ${key}`);
			return found;
		};
		for (const item of world.items) {
			tracker.add({
				id: id(item.key),
				title: item.title,
				body: item.body ?? '',
				open: item.open ?? true,
				assignees: item.assignees ?? [],
				signals: item.signals ?? [],
				children: (item.children ?? []).map(id),
				blockedBy: (item.blockedBy ?? []).map(id),
				labels: item.labels ?? [],
				...(item.author === undefined ? {} : { author: item.author }),
				...(item.milestone === undefined ? {} : { milestone: item.milestone })
			});
			for (const c of item.comments ?? []) {
				tracker.say(id(item.key), {
					author: c.author,
					body: c.body,
					trusted: world.trusted.includes(c.author)
				});
			}
		}
		return Promise.resolve({ tracker, id });
	};
