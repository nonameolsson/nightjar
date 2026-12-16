// An Alertmanager for specs, answered through the `alertmanager` seam with no port: it serves /api/v2/alerts/groups shaped as Alertmanager 0.27+ answers it, with placeholder names, can change what fires between ticks, can fail, and records each request.
import type { AlertmanagerFetch, AlertmanagerResponse } from '../alertmanager.js';

// the token this fake takes; any other is answered 401
export const ALERTMANAGER_TOKEN = 'a-read-only-token-for-specs';

// a base URL through Grafana's proxy, with a placeholder host and data source uid
export const ALERTMANAGER_URL = 'https://grafana.example.com/api/alertmanager/abc123';

// How the fake fails a read: the connection refused, a 401, a host that is not found, or an answer that is not JSON.
export type AlertmanagerFailure = 'refused' | 'unauthorized' | 'unreachable' | 'bad json';

export interface FakeAlert {
	readonly labels: Readonly<Record<string, string>>;
	readonly annotations?: Readonly<Record<string, string>>;
	readonly startsAt?: string;
	readonly generatorURL?: string;
	readonly fingerprint?: string;
}

export interface FakeAlertGroup {
	readonly receiver: string;
	readonly labels: Readonly<Record<string, string>>;
	readonly alerts: readonly FakeAlert[];
}

// One request the fake got.
export interface AlertmanagerAsked {
	readonly url: URL;
	readonly headers: Readonly<Record<string, string>>;
}

// A crash-looping Deployment's pod alert, as kube-prometheus-stack's rule gives it, in the namespace `shop`.
export function crashLooping(pod: string, namespace = 'shop'): FakeAlert {
	return {
		labels: {
			alertname: 'KubePodCrashLooping',
			namespace,
			pod,
			container: 'api',
			severity: 'warning'
		},
		annotations: {
			summary: 'Pod is crash looping.',
			description: `Pod ${namespace}/${pod} (api) is in waiting state (reason: "CrashLoopBackOff").`,
			runbook_url: 'https://runbooks.example.com/kubernetes/kubepodcrashlooping'
		},
		startsAt: '2026-11-03T10:15:00.000Z',
		generatorURL: 'https://prometheus.example.com/graph?g0.expr=kube_pod_container_status_waiting',
		fingerprint: `f${pod
			.replace(/[^a-z0-9]/g, '')
			.slice(-15)
			.padStart(15, '0')}`
	};
}

// A group of alerts by `alertname` and `namespace`, as kube-prometheus-stack groups them.
export function crashLoopGroup(
	pods: readonly string[],
	o: { readonly receiver?: string; readonly namespace?: string } = {}
): FakeAlertGroup {
	const namespace = o.namespace ?? 'shop';
	return {
		receiver: o.receiver ?? 'critical',
		labels: { namespace, alertname: 'KubePodCrashLooping' },
		alerts: pods.map((pod) => crashLooping(pod, namespace))
	};
}

// A group as Alertmanager's v2 API writes it, with the fields Nightjar leaves out.
function written(group: FakeAlertGroup): unknown {
	return {
		labels: group.labels,
		receiver: { name: group.receiver },
		alerts: group.alerts.map((a) => ({
			annotations: a.annotations ?? {},
			endsAt: '2026-11-03T12:30:00.000Z',
			fingerprint: a.fingerprint ?? '0000000000000000',
			receivers: [{ name: group.receiver }],
			startsAt: a.startsAt ?? '2026-11-03T10:15:00.000Z',
			status: { inhibitedBy: [], silencedBy: [], state: 'active' },
			updatedAt: '2026-11-03T12:25:00.000Z',
			generatorURL: a.generatorURL ?? '',
			labels: a.labels
		}))
	};
}

const answer = (status: number, text: string): AlertmanagerResponse => ({
	status,
	text: () => Promise.resolve(text)
});

// fetch's own failure: a TypeError with the network's fault as its cause
function networkFault(code: string, message: string): Error {
	const cause = Object.assign(new Error(message), { code });
	return new TypeError('fetch failed', { cause });
}

export class FakeAlertmanager {
	// what fires now; a spec changes it between ticks
	firing: readonly FakeAlertGroup[] = [];
	// how each read fails until a spec sets it back to null
	failure: AlertmanagerFailure | null = null;
	readonly asked: AlertmanagerAsked[] = [];

	// What fires from now on.
	fire(...groups: readonly FakeAlertGroup[]): void {
		this.firing = groups;
	}

	readonly alertmanager: AlertmanagerFetch = (url, init) => {
		const at = new URL(url);
		this.asked.push({ url: at, headers: init.headers });
		if (this.failure === 'refused') {
			return Promise.reject(networkFault('ECONNREFUSED', `connect ECONNREFUSED ${at.host}`));
		}
		if (this.failure === 'unreachable') {
			return Promise.reject(networkFault('ENOTFOUND', `getaddrinfo ENOTFOUND ${at.hostname}`));
		}
		if (
			this.failure === 'unauthorized' ||
			init.headers.authorization !== `Bearer ${ALERTMANAGER_TOKEN}`
		) {
			return Promise.resolve(answer(401, '{"message":"Unauthorized"}'));
		}
		if (!at.pathname.endsWith('/api/v2/alerts/groups')) return Promise.resolve(answer(404, ''));
		if (this.failure === 'bad json') {
			return Promise.resolve(answer(200, '<html><body>Bad gateway</body></html>'));
		}
		return Promise.resolve(answer(200, JSON.stringify(this.firing.map(written))));
	};
}
