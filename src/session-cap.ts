// What a Session of each step of a Slot may cost, as the build loop sets it: the repo's factory.json, else the defaults. The Fleet reads it to see a Build near its cap.
import { conflictFixLimits, LIMITS, pullFixLimits } from './build.js';
import { DEFAULT_PREFLIGHT, loadConfig, type Config } from './config.js';
import type { Building } from './status.js';

// The cap of a Session in `step`; null for a step that starts no Session, and for a Workflow's Step, whose own budget the Slot does not say.
function capOf(step: Building['step'], config: Config | null): number | null {
	switch (step) {
		case 'setup':
		case 'rerun':
		case 'step':
			return null;
		case 'preflight':
			return config?.preflight?.usd ?? DEFAULT_PREFLIGHT.usd;
		case 'review':
			return LIMITS.reviewUsd;
		case 'pullChecks':
			return pullFixLimits(config?.pullChecks).pullFixUsd;
		case 'conflicts':
			return conflictFixLimits(config?.conflicts).conflictFixUsd;
		case 'build':
		case 'quick':
		case 'fix':
		case 'proof':
		case 'feedback':
		case 'reviewRound':
			return LIMITS.ticketUsd;
	}
}

// The caps of the repo at `root`, read from its factory.json when first asked, else the defaults (a factory.json that does not read leaves the defaults).
export function capsOf(root: string): (step: Building['step']) => number | null {
	let config: Config | null | undefined;
	return (step) => {
		if (config === undefined) {
			try {
				config = loadConfig(root);
			} catch {
				config = null;
			}
		}
		return capOf(step, config);
	};
}
