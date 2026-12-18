// Answers about an open pull request kept from one poll to the next, so a pull request that has not changed costs no call. GitHub's secondary rate limit counts every call, a 304 to an ETag too, so the ETags in conditional.ts spare the hourly quota but not it.

// enough for every open pull request's answers; the one kept longest is forgotten first
const MAX_KEPT = 1000;

interface Answer {
	readonly stamp: string;
	readonly at: number;
	readonly value: unknown;
}

export interface KeptRead<T> {
	// how long the answer holds, in milliseconds, for one that can change while the stamp holds, such as a check re-run on the same commit
	readonly lasts?: number;
	// whether the answer may be kept; one still in the making, such as a pending check, is read again each time
	readonly keep?: (value: T) => boolean;
}

export class Kept {
	private readonly answers = new Map<string, Answer>();

	constructor(
		private readonly now: () => number,
		private readonly maxKept = MAX_KEPT
	) {}

	// Whether `get` under `key` and `stamp`, with no `lasts`, would answer without reading, so a caller can read many stale answers in one call and `put` them.
	holds(key: string, stamp: string): boolean {
		return this.answers.get(key)?.stamp === stamp;
	}

	// `value` kept under `key` as a `get` with no `lasts` and no `keep` that read it would keep it.
	put(key: string, stamp: string, value: unknown): void {
		this.answers.delete(key);
		this.answers.set(key, { stamp, at: this.now(), value });
		if (this.answers.size > this.maxKept) {
			const oldest = this.answers.keys().next().value;
			if (oldest !== undefined) this.answers.delete(oldest);
		}
	}

	// `read`'s answer under `key`, read again only once `stamp` changes or, with `lasts`, it ran out.
	async get<T>(
		key: string,
		stamp: string,
		read: () => Promise<T>,
		{ lasts, keep }: KeptRead<T> = {}
	): Promise<T> {
		const before = this.answers.get(key);
		const now = this.now();
		if (
			before !== undefined &&
			before.stamp === stamp &&
			(lasts === undefined || now - before.at < lasts)
		) {
			// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- an answer under `key` was kept by a `get<T>` with the same key, so it is a T
			return before.value as T;
		}
		const value = await read();
		this.answers.delete(key);
		if (keep?.(value) ?? true) {
			this.answers.set(key, { stamp, at: now, value });
			if (this.answers.size > this.maxKept) {
				const oldest = this.answers.keys().next().value;
				if (oldest !== undefined) this.answers.delete(oldest);
			}
		}
		return value;
	}
}
