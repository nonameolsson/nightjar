// The one signed-in way to Azure DevOps; the request seam lets a spec answer from a fake Azure DevOps.
import type { z } from 'zod';
import type { AzureDevOpsSignIn } from './sign-in.js';
import { RateLimit } from '../rate-limit.js';
import { why } from '../say.js';

// An Azure DevOps call Nightjar cannot do without; its message names the call and the reason.
export class AzureDevOpsFailure extends Error {
	constructor(
		message: string,
		// the HTTP status Azure DevOps answered, when it answered one
		readonly status?: number
	) {
		super(message);
	}
}

export interface AzureDevOpsCall {
	readonly method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
	readonly headers: Readonly<Record<string, string>>;
	// JSON as text, or a file's bytes, such as a screenshot an attachment uploads
	readonly body?: string | Uint8Array;
}

export interface AzureDevOpsReply {
	readonly status: number;
	readonly text: string;
	// the Retry-After header, as Azure DevOps sent it, when it sent one
	readonly retryAfter?: string;
}

// One HTTP exchange; throws only when no answer came.
export type AzureDevOpsRequest = (url: string, call: AzureDevOpsCall) => Promise<AzureDevOpsReply>;

const WAIT_MS = 60_000;

export const fetchRequest: AzureDevOpsRequest = async (url, call) => {
	const reply = await fetch(url, { ...call, signal: AbortSignal.timeout(WAIT_MS) });
	const retryAfter = reply.headers.get('Retry-After');
	return {
		status: reply.status,
		text: await reply.text(),
		...(retryAfter === null ? {} : { retryAfter })
	};
};

const AZURE_DEVOPS_RATE_LIMIT = "Azure DevOps's rate limit";

// When a 429 lifts, from its Retry-After in seconds; undefined when it gave none we can read.
const resetOf = (retryAfter: string | undefined, now: number): number | undefined => {
	if (retryAfter === undefined || !/^\s*\d+\s*$/.test(retryAfter)) return undefined;
	return now + Number(retryAfter) * 1000;
};

export interface Sending {
	readonly method: AzureDevOpsCall['method'];
	// a whole address, from `at` or `identities`
	readonly url: string;
	// sent as JSON
	readonly body?: unknown;
	// sent as they are, in place of `body`, as application/octet-stream unless `contentType` names another
	readonly bytes?: Uint8Array;
	// JSON unless named, such as application/json-patch+json for a work item's fields
	readonly contentType?: string;
}

// what Azure DevOps answers a call it refuses with, as far as a message goes
const said = (text: string): string => {
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value === 'object' && value !== null && 'message' in value) {
			const { message } = value;
			if (typeof message === 'string') return message;
		}
	} catch {
		// not JSON: its first line says as much as anything
	}
	return text.trim().split('\n')[0] ?? '';
};

// Calls to one Azure DevOps organization's REST API, signed in through `signIn`: what the Azure Boards Tracker and the Azure Repos Code host call through.
export class AzureDevOpsApi {
	constructor(
		readonly organization: string,
		readonly signIn: AzureDevOpsSignIn,
		private readonly request: AzureDevOpsRequest = fetchRequest,
		// the clock a Retry-After counts from, injected so a spec can fix it
		private readonly now: () => number = Date.now
	) {}

	// An address on the organization's own host: `path` comes after dev.azure.com/<organization>/.
	at(path: string): string {
		return `https://dev.azure.com/${encodeURIComponent(this.organization)}/${path}`;
	}

	// An address on the organization's identity host, which answers who people are and their groups.
	identities(path: string): string {
		return `https://vssps.dev.azure.com/${encodeURIComponent(this.organization)}/${path}`;
	}

	// The JSON Azure DevOps answers, or null for an empty answer.
	async call(what: string, sending: Sending): Promise<unknown> {
		const text = await this.text(what, sending);
		if (text.trim() === '') return null;
		try {
			const answer: unknown = JSON.parse(text);
			return answer;
		} catch {
			throw new AzureDevOpsFailure(`Azure DevOps answered no JSON when asked to ${what}.`);
		}
	}

	// What Azure DevOps answers, as it sent it, such as a build log.
	async text(what: string, sending: Sending): Promise<string> {
		let reply = await this.send(what, sending);
		if (reply.status === 401) {
			await this.signIn.refresh();
			reply = await this.send(what, sending);
		}
		if (reply.status === 429) {
			throw new RateLimit(AZURE_DEVOPS_RATE_LIMIT, resetOf(reply.retryAfter, this.now()));
		}
		// 203 is the sign-in page Azure DevOps answers a token it does not take with
		if (reply.status === 401 || reply.status === 403 || reply.status === 203) {
			throw new AzureDevOpsFailure(
				`Azure DevOps refused ${await this.signIn.via()} when asked to ${what}: HTTP ${String(reply.status)}`,
				reply.status
			);
		}
		if (reply.status >= 400) {
			const reason = said(reply.text);
			throw new AzureDevOpsFailure(
				`Azure DevOps could not ${what}: HTTP ${String(reply.status)}${reason ? `: ${reason}` : ''}`,
				reply.status
			);
		}
		return reply.text;
	}

	async parse<T>(what: string, sending: Sending, schema: z.ZodType<T>): Promise<T> {
		const parsed = schema.safeParse(await this.call(what, sending));
		if (!parsed.success) {
			throw new AzureDevOpsFailure(`Azure DevOps answered ${what} in a shape not known.`);
		}
		return parsed.data;
	}

	private async send(what: string, sending: Sending): Promise<AzureDevOpsReply> {
		const headers: Record<string, string> = {
			Authorization: await this.signIn.authorization(),
			Accept: 'application/json'
		};
		const body =
			sending.bytes ?? (sending.body === undefined ? undefined : JSON.stringify(sending.body));
		if (sending.bytes !== undefined) {
			headers['Content-Type'] = sending.contentType ?? 'application/octet-stream';
		} else if (sending.body !== undefined) {
			headers['Content-Type'] = sending.contentType ?? 'application/json';
		}
		try {
			return await this.request(sending.url, {
				method: sending.method,
				headers,
				...(body === undefined ? {} : { body })
			});
		} catch (fault) {
			const reason = why(fault);
			throw new AzureDevOpsFailure(`Azure DevOps could not ${what}: ${reason}`);
		}
	}
}
