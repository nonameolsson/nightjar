// The one door to Alertmanager (docs/adr/0028): reads an alertmanager Source's firing alert groups through Alertmanager's v2 API with a read-only token. A lint rule keeps every other module from calling it.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { why } from './say.js';

// One alert of a group, with what the Feature carries of it.
export interface Alert {
	readonly labels: Readonly<Record<string, string>>;
	readonly annotations: Readonly<Record<string, string>>;
	readonly startsAt: string;
	// the link to the rule that fired, as Prometheus or Grafana gives it; empty when the alert has none
	readonly generatorURL: string;
	readonly fingerprint: string;
}

// An alert group as Alertmanager's routing makes it: the receiver it goes to, the labels it is grouped by, and its alerts.
export interface AlertGroup {
	readonly receiver: string;
	readonly labels: Readonly<Record<string, string>>;
	readonly alerts: readonly Alert[];
}

// What an alertmanager Source reads with: its base URL, its token, and the filters it takes groups by.
export interface AlertmanagerReader {
	// the address the v2 API hangs off, directly or through Grafana's proxy
	readonly url: string;
	readonly token: string;
	// a pattern the receiver's name must match
	readonly receiver?: string;
	// Alertmanager label matchers, each passed as a `filter`
	readonly matchers?: readonly string[];
}

// What a call to Alertmanager answers, as fetch's Response does.
export interface AlertmanagerResponse {
	readonly status: number;
	readonly text: () => Promise<string>;
}

// What reaches Alertmanager: fetch, or a spec's FakeAlertmanager, which opens no port.
export type AlertmanagerFetch = (
	url: string,
	init: { readonly method: 'GET'; readonly headers: Readonly<Record<string, string>> }
) => Promise<AlertmanagerResponse>;

// how long a read may take before it counts as failed
const READ_TIMEOUT_MS = 30 * 1000;

export const fetchAlertmanager: AlertmanagerFetch = (url, init) =>
	fetch(url, { ...init, signal: AbortSignal.timeout(READ_TIMEOUT_MS) });

// The path every read takes, under the Source's base URL.
export const GROUPS_PATH = '/api/v2/alerts/groups';

// The address of the read: the firing groups that are neither silenced nor inhibited, through the Source's receiver and matchers.
export function groupsUrl(
	source: Pick<AlertmanagerReader, 'url' | 'receiver' | 'matchers'>
): string {
	const query = new URLSearchParams({ active: 'true', silenced: 'false', inhibited: 'false' });
	if (source.receiver !== undefined) query.append('receiver', source.receiver);
	for (const matcher of source.matchers ?? []) query.append('filter', matcher);
	return `${source.url.replace(/\/+$/, '')}${GROUPS_PATH}?${query.toString()}`;
}

const Labels = z.record(z.string(), z.string());

// What is kept of each group: what is left out here, such as silencedBy and updatedAt, never reaches the Feature.
const Groups = z.array(
	z.object({
		receiver: z.object({ name: z.string() }),
		labels: Labels,
		alerts: z.array(
			z.object({
				labels: Labels,
				annotations: Labels.default({}),
				startsAt: z.string(),
				generatorURL: z.string().default(''),
				fingerprint: z.string()
			})
		)
	})
);

export type GroupsRead =
	| { readonly ok: true; readonly groups: readonly AlertGroup[] }
	| { readonly ok: false; readonly why: string };

// What a status Alertmanager answers with means, for a person to act on.
function refused(status: number): string {
	if (status === 401 || status === 403) {
		return `Alertmanager refused the token (${String(status)}): check the token in the Source's tokenEnv, and that its account may read alerts (a Grafana service account with the Viewer role)`;
	}
	if (status === 404) {
		return `Alertmanager has no ${GROUPS_PATH} at the Source's url (404): check the url, which is the address /api/v2 hangs off`;
	}
	return `Alertmanager answered ${String(status)}`;
}

// A token a header can carry: visible ASCII only. fetch refuses a line break, carriage return or NUL with a message that quotes the whole header, token and all, so such a token is refused here first, in words that never say it.
const HEADER_SAFE = /^[\x21-\x7E]+$/;

// The Source's firing alert groups, or why they could not be read; it never throws. Neither the token nor the answer's text is in `why`.
export async function readAlertGroups(
	source: AlertmanagerReader,
	call: AlertmanagerFetch = fetchAlertmanager
): Promise<GroupsRead> {
	// fetch trims a header's ends itself, so a token read with a trailing line break still reads
	const token = source.token.trim();
	if (!HEADER_SAFE.test(token)) {
		return {
			ok: false,
			why: "the token in the Source's tokenEnv holds a space, a line break or another character a bearer token cannot; set the variable to the token alone"
		};
	}
	// a fault's words never carry the token, whatever quotes it
	const said = (fault: unknown) => why(fault).split(token).join('<token>');
	let status: number;
	let text: string;
	try {
		const res = await call(groupsUrl(source), {
			method: 'GET',
			headers: { accept: 'application/json', authorization: `Bearer ${token}` }
		});
		status = res.status;
		text = await res.text();
	} catch (fault) {
		const cause = fault instanceof Error && fault.cause instanceof Error ? fault.cause : null;
		return {
			ok: false,
			why: `could not reach Alertmanager: ${said(fault)}${cause === null ? '' : ` (${said(cause)})`}`
		};
	}
	if (status !== 200) return { ok: false, why: refused(status) };
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		return { ok: false, why: 'Alertmanager answered with what is not JSON' };
	}
	const parsed = Groups.safeParse(json);
	if (!parsed.success) {
		return { ok: false, why: 'Alertmanager answered JSON that is not a list of alert groups' };
	}
	return {
		ok: true,
		groups: parsed.data.map((g) => ({
			receiver: g.receiver.name,
			labels: g.labels,
			alerts: g.alerts
		}))
	};
}

// the most alerts of a group the Feature carries
export const ALERTS_KEPT = 10;

// characters a key may not carry into the hidden marker: control and invisible marks, and what could end the comment
const UNSAFE = /[\p{Cc}\p{Cf}]/gu;
const HTML: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

// The key of a group: its receiver's name, then its group labels sorted by name, as `critical|alertname=KubePodCrashLooping,namespace=shop`, on one line and with nothing that could end the Feature's hidden marker.
export function alertGroupKey(group: Pick<AlertGroup, 'receiver' | 'labels'>): string {
	const labels = Object.entries(group.labels)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([name, value]) => `${name}=${value}`)
		.join(',');
	return `${group.receiver}|${labels}`
		.replace(UNSAFE, ' ')
		.replace(/\s+/g, ' ')
		.replace(/[&<>]/g, (c) => HTML[c] ?? c);
}

// A group as `doctor` lists it: its labels sorted by name, as `alertname=KubePodCrashLooping, namespace=shop`, and its alert count, on one line. Alertmanager's text is cut to one line, as a key is.
export function alertGroupSummary(group: Pick<AlertGroup, 'labels' | 'alerts'>): string {
	const labels = Object.entries(group.labels)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([name, value]) => `${name}=${value}`)
		.join(', ');
	const count = group.alerts.length;
	return `${labels === '' ? '(no group labels)' : labels} (${String(count)} alert${count === 1 ? '' : 's'})`
		.replace(UNSAFE, ' ')
		.replace(/\s+/g, ' ');
}

// A short id of a group for intake's log, which holds nothing of the payload: the start of the key's SHA-256.
export const groupId = (key: string): string =>
	`group-${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;

// The payload of a group's Feature: its receiver, its labels, and its first ALERTS_KEPT alerts, with the count left out written before them, so a payload cut at 8 KB still says it.
export function alertGroupPayload(group: AlertGroup): {
	readonly receiver: string;
	readonly labels: Readonly<Record<string, string>>;
	readonly omitted: number;
	readonly alerts: readonly Alert[];
} {
	const kept = group.alerts.slice(0, ALERTS_KEPT).map((a) => ({
		labels: a.labels,
		annotations: a.annotations,
		startsAt: a.startsAt,
		generatorURL: a.generatorURL,
		fingerprint: a.fingerprint
	}));
	return {
		receiver: group.receiver,
		labels: group.labels,
		omitted: group.alerts.length - kept.length,
		alerts: kept
	};
}
