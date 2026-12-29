import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { holds } from './fakes/property.js';
import { FakeTracker } from './fakes/tracker.js';
import { readLogbook } from './logbook-reader.js';
import { fileLogbook } from './logbook.js';
import { readFactory } from './status-reader.js';
import { NO_LINKS } from './ui-links.js';
import { pullsPath, pullsView, type PullsCache } from './ui-pulls.js';
import { readUpcoming } from './ui-tracker.js';
import { logbookMain, renderPanels } from './ui.js';

ownLogin();

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const url = (id: number) => `https://github.com/o/app/pull/${String(id)}`;

// the Feature's open pull request, if it has one: red or not, with its age where the Code host says
const open = fc.option(
	fc.record({
		id: fc.constantFrom(7, 8),
		red: fc.boolean(),
		// whether its Feature was on the person's lists when the page saw it open
		mine: fc.boolean(),
		openedAt: fc.option(fc.constant('2026-11-09T09:00:00.000Z'), { nil: undefined })
	}),
	{ nil: undefined }
);
// the pull requests this machine's Logbook shows opened, oldest first: none where another machine built it, and an earlier one where the latest was built elsewhere
const logged = fc.array(fc.constantFrom(7, 8), { maxLength: 3 });

const failedList = (html: string) => /<section class="dfailed">[^]*?<\/section>/.exec(html)?.[0];

describe('the failed Pull checks', () => {
	it('are listed the same by the drawer and the Feature page', async () => {
		const tracker = new FakeTracker('ann', () => at).add({
			id: '1',
			title: 'Reports',
			assignees: ['ann']
		});
		const lists = {
			last: await readUpcoming({ tracker, person: 'ann' }, () => at),
			fault: null
		};
		await holds(
			fc.property(open, logged, (pull, opened) => {
				const root = mkdtempSync(join(tmpdir(), 'nightjar-ui-property-'));
				try {
					for (const [n, id] of opened.entries())
						fileLogbook(root).write({
							at: new Date(at.getTime() + n * 1000).toISOString(),
							feature: '1',
							kind: 'pullOpened',
							url: url(id),
							created: true
						});
					const cache: PullsCache = {
						readAt: at.toISOString(),
						open:
							pull === undefined
								? []
								: [
										{
											url: url(pull.id),
											id: pull.id,
											feature: '1',
											...(pull.mine ? { mine: true as const } : {}),
											draft: true,
											...(pull.openedAt === undefined ? {} : { openedAt: pull.openedAt }),
											...(pull.red
												? {
														checks: 'red' as const,
														failed: [{ check: 'lint', job: '', step: '' }]
													}
												: { checks: 'green' as const })
										}
									],
						unsettled: [],
						settled: {}
					};
					mkdirSync(dirname(pullsPath(root)), { recursive: true });
					writeFileSync(pullsPath(root), JSON.stringify(cache));
					const view = readFactory(root, { now: () => at, alive: () => true });
					const code = pullsView(root, { reader: 'full', fault: null }, at);
					const drawer = renderPanels(root, view, NO_LINKS, lists, false, undefined, code)
						.split('<div class="drawers" hidden>')[1]
						?.split('<div data-drawer="1">')[1]
						?.split('<div data-drawer=')[0];
					const page = String(
						logbookMain(
							readLogbook(root, '1'),
							view,
							NO_LINKS,
							undefined,
							undefined,
							undefined,
							code
						)
					);
					expect(drawer).toBeDefined();
					expect(failedList(page)).toBe(failedList(drawer ?? ''));
					// listed for a red pull request of the person's: one seen on their lists, or the last this machine opened
					expect(failedList(page) !== undefined).toBe(
						pull?.red === true && (pull.mine || opened.at(-1) === pull.id)
					);
				} finally {
					rmSync(root, { recursive: true, force: true });
				}
			}),
			500
		);
	});
});
