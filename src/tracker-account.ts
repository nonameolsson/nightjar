// The Tracker account a run is signed in as, which it writes to .factory/status.json for a client to compare with the person it shows (docs/adr/0015).
import type { Config } from './config.js';
import type { TrackerAccount } from './status-shape.js';
import type { Tracker } from './tracker.js';

const TRACKER_NAMES: Readonly<Record<Config['tracker']['type'], string>> = {
	github: 'GitHub',
	'azure-devops': 'Azure DevOps Boards',
	module: 'Tracker'
};

// The account by what it is, so it is never read as the Claude account beside it: "GitHub: ann". `type` is undefined where factory.json does not read.
export const trackerAccountWords = (
	type: Config['tracker']['type'] | undefined,
	name: string
): string => `${type === undefined ? 'Tracker' : TRACKER_NAMES[type]}: ${name}`;

// The Tracker's own `account()`; for a Tracker without it, `me()`'s name and no id. A read that fails, or a Tracker that answers no name, gives none: the run goes on without an account.
export async function readTrackerAccount(
	tracker: Pick<Tracker, 'me' | 'account'>
): Promise<TrackerAccount | undefined> {
	try {
		const { name, id } =
			tracker.account === undefined
				? { name: await tracker.me(), id: null }
				: await tracker.account();
		if (typeof name !== 'string' || name === '') return undefined;
		return { name, id: typeof id === 'string' ? id : null };
	} catch {
		return undefined;
	}
}
