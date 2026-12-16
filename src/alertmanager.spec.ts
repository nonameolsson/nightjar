// Reading an alertmanager Source's firing alert groups: the one GET, its filters and token, what is kept of each group, and each failure in words a person reads.
import { beforeEach, describe, expect, it } from 'vitest';
import {
	ALERTS_KEPT,
	alertGroupKey,
	alertGroupPayload,
	alertGroupSummary,
	readAlertGroups,
	type AlertGroup,
	type AlertmanagerReader
} from './alertmanager.js';
import {
	ALERTMANAGER_TOKEN,
	ALERTMANAGER_URL,
	crashLoopGroup,
	FakeAlertmanager
} from './fakes/alertmanager.js';

let am: FakeAlertmanager;
beforeEach(() => {
	am = new FakeAlertmanager();
});

const SOURCE: AlertmanagerReader = {
	url: ALERTMANAGER_URL,
	token: ALERTMANAGER_TOKEN,
	receiver: 'critical',
	matchers: ['namespace="shop"', 'namespace!~"preview-.*"']
};

const read = (source: AlertmanagerReader = SOURCE) => readAlertGroups(source, am.alertmanager);

describe('readAlertGroups', () => {
	it('sends one GET for the active groups, neither silenced nor inhibited, with the receiver, each matcher as a filter, and the bearer token', async () => {
		await read();
		expect(am.asked).toHaveLength(1);
		const [asked] = am.asked;
		expect(`${asked?.url.origin ?? ''}${asked?.url.pathname ?? ''}`).toBe(
			`${ALERTMANAGER_URL}/api/v2/alerts/groups`
		);
		const query = asked?.url.searchParams;
		expect(query?.get('active')).toBe('true');
		expect(query?.get('silenced')).toBe('false');
		expect(query?.get('inhibited')).toBe('false');
		expect(query?.get('receiver')).toBe('critical');
		expect(query?.getAll('filter')).toEqual(['namespace="shop"', 'namespace!~"preview-.*"']);
		expect(asked?.headers.authorization).toBe(`Bearer ${ALERTMANAGER_TOKEN}`);
	});

	it('sends no receiver when the Source names none, and no filter when it names no matchers', async () => {
		await read({ url: `${ALERTMANAGER_URL}/`, token: ALERTMANAGER_TOKEN, receiver: 'critical' });
		await read({ url: ALERTMANAGER_URL, token: ALERTMANAGER_TOKEN, matchers: ['severity="page"'] });
		const [first, second] = am.asked;
		expect(first?.url.pathname).toBe('/api/alertmanager/abc123/api/v2/alerts/groups');
		expect(first?.url.searchParams.getAll('filter')).toEqual([]);
		expect(second?.url.searchParams.has('receiver')).toBe(false);
		expect(second?.url.searchParams.getAll('filter')).toEqual(['severity="page"']);
	});

	it('reads each group with its receiver, its labels and its alerts, leaving out what Nightjar does not carry', async () => {
		am.fire(crashLoopGroup(['shop-api-1', 'shop-api-2']));
		const got = await read();
		expect(got.ok).toBe(true);
		if (!got.ok) return;
		const [group] = got.groups;
		expect(group?.receiver).toBe('critical');
		expect(group?.labels).toEqual({ namespace: 'shop', alertname: 'KubePodCrashLooping' });
		expect(group?.alerts.map((a) => a.labels.pod)).toEqual(['shop-api-1', 'shop-api-2']);
		expect(Object.keys(group?.alerts[0] ?? {}).sort()).toEqual([
			'annotations',
			'fingerprint',
			'generatorURL',
			'labels',
			'startsAt'
		]);
	});

	it('reads no groups when nothing fires', async () => {
		expect(await read()).toEqual({ ok: true, groups: [] });
	});

	it.each([
		['refused', /^could not reach Alertmanager: fetch failed \(connect ECONNREFUSED /],
		['unreachable', /^could not reach Alertmanager: fetch failed \(getaddrinfo ENOTFOUND /],
		['unauthorized', /^Alertmanager refused the token \(401\): .*Viewer role/],
		['bad json', /^Alertmanager answered with what is not JSON$/]
	] as const)('says why when the read fails: %s', async (failure, said) => {
		am.failure = failure;
		am.fire(crashLoopGroup(['shop-api-1']));
		const got = await read();
		expect(got.ok).toBe(false);
		if (got.ok) return;
		expect(got.why).toMatch(said);
		expect(got.why).not.toContain(ALERTMANAGER_TOKEN);
	});

	it('says the token is refused when it is wrong, and never says the token', async () => {
		const got = await read({ ...SOURCE, token: 'a-wrong-token' });
		expect(got.ok).toBe(false);
		expect(got.ok ? '' : got.why).toContain('refused the token (401)');
		expect(JSON.stringify(got)).not.toContain('a-wrong-token');
	});

	it.each([
		['a line break', 'glsa_abc\ndef'],
		['a carriage return', 'glsa_abc\rdef'],
		['a NUL', 'glsa_abc\0def'],
		['a space', 'glsa_abc def']
	])(
		'refuses a token with %s inside it before it sends anything, and never says the token',
		async (_, token) => {
			const got = await read({ ...SOURCE, token });
			expect(got.ok).toBe(false);
			expect(got.ok ? '' : got.why).toContain("the token in the Source's tokenEnv holds");
			expect(JSON.stringify(got)).not.toContain('glsa_abc');
			expect(am.asked).toEqual([]);
		}
	);

	it('reads with a token whose only line break ends it, as fetch trims a header', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		const got = await read({ ...SOURCE, token: `${ALERTMANAGER_TOKEN}\n` });
		expect(got.ok).toBe(true);
		expect(am.asked[0]?.headers.authorization).toBe(`Bearer ${ALERTMANAGER_TOKEN}`);
	});

	it('keeps the token out of why when the fault that ends the read quotes it', async () => {
		const got = await readAlertGroups(SOURCE, () =>
			Promise.reject(
				new TypeError('fetch failed', {
					cause: new Error(`"Bearer ${ALERTMANAGER_TOKEN}" is an invalid header value`)
				})
			)
		);
		expect(got).toEqual({
			ok: false,
			why: 'could not reach Alertmanager: fetch failed ("Bearer <token>" is an invalid header value)'
		});
	});

	it('says the url is wrong when Alertmanager has no groups there', async () => {
		const got = await readAlertGroups(SOURCE, () =>
			Promise.resolve({ status: 404, text: () => Promise.resolve('') })
		);
		expect(got.ok).toBe(false);
		expect(got.ok ? '' : got.why).toContain('check the url');
	});

	it('says an answer that is JSON but no list of groups is not one', async () => {
		const got = await readAlertGroups(SOURCE, () =>
			Promise.resolve({ status: 200, text: () => Promise.resolve('{"groups":[]}') })
		);
		expect(got).toEqual({
			ok: false,
			why: 'Alertmanager answered JSON that is not a list of alert groups'
		});
	});
});

const group = (over: Partial<AlertGroup> = {}): AlertGroup => ({
	receiver: 'critical',
	labels: { namespace: 'shop', alertname: 'KubePodCrashLooping' },
	alerts: [],
	...over
});

describe('alertGroupSummary', () => {
	it('lists the group labels sorted by name, with the alert count', () => {
		expect(alertGroupSummary(group())).toBe(
			'alertname=KubePodCrashLooping, namespace=shop (0 alerts)'
		);
	});

	it('says so for a group with no labels, and keeps a label value to one line', () => {
		expect(alertGroupSummary(group({ labels: {} }))).toBe('(no group labels) (0 alerts)');
		expect(alertGroupSummary(group({ labels: { alertname: 'a\nb' } }))).toBe(
			'alertname=a b (0 alerts)'
		);
	});
});

describe('alertGroupKey', () => {
	it('is the receiver, then the group labels sorted by name', () => {
		expect(alertGroupKey(group())).toBe('critical|alertname=KubePodCrashLooping,namespace=shop');
	});

	it('is the same whatever order Alertmanager writes the labels in', () => {
		const flipped = group({ labels: { alertname: 'KubePodCrashLooping', namespace: 'shop' } });
		expect(alertGroupKey(flipped)).toBe(alertGroupKey(group()));
	});

	it('is one line with nothing that could end the hidden marker', () => {
		const key = alertGroupKey(group({ labels: { alertname: 'x -->\n<b>y</b>' } }));
		expect(key).toBe('critical|alertname=x --&gt; &lt;b&gt;y&lt;/b&gt;');
	});
});

describe('alertGroupPayload', () => {
	it(`carries the first ${String(ALERTS_KEPT)} alerts and counts the rest as omitted`, () => {
		const alerts = Array.from({ length: 12 }, (_, i) => ({
			labels: { pod: `shop-api-${String(i)}` },
			annotations: {},
			startsAt: '2026-11-03T10:15:00.000Z',
			generatorURL: '',
			fingerprint: String(i)
		}));
		const payload = alertGroupPayload(group({ alerts }));
		expect(payload.alerts).toHaveLength(ALERTS_KEPT);
		expect(payload.omitted).toBe(2);
		expect(payload.receiver).toBe('critical');
		expect(payload.labels).toEqual(group().labels);
	});
});
