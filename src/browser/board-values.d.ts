// What the server writes ahead of the Board's scripts, from its own modules (`serverValues` in src/browser-script.ts): the functions run here as written, the rest as JSON.
declare function two(n: number): string;
declare function countdown(ms: number): string;
declare function elapsed(ms: number): string;
declare function ago(ms: number): string;
declare const VIEWS: readonly string[];
declare const FIRST_VIEW: string;
declare const WINDOWS: readonly string[];
declare const DEFAULT_WINDOW: string;
declare const OUTCOMES: readonly string[];
declare const STARTS_FOLDED: string;
// the Fleet's (src/ui-fleet.ts)
declare const FLEET_STATES: readonly string[];
declare const FLEET_RANGES: Readonly<Record<string, number>>;
declare const TAKE_BACK: Readonly<{ button: string; done: string; failed: string }>;
declare const FLEET_DONE: Readonly<Record<string, string>>;
declare const FLEET_FAILED: Readonly<Record<string, string>>;
declare const FLEET_BUTTON: Readonly<Record<string, string>>;
declare const FLEET_ASK: Readonly<Record<string, string | undefined>>;
declare const FLEET_AGAIN: Readonly<Record<string, string | undefined>>;
declare const FLEET_WORKING: Readonly<Record<string, string | undefined>>;
declare const FLEET_ALL: { readonly show: string; readonly hide: string };
declare function unansweredWhy(status: number): string;
declare const ACTION_PATH: string;
// the Survey tab's (src/ui-survey.ts)
declare const SURVEY_MAKE_PATH: string;
declare const SURVEY_WORDS: {
	readonly button: string;
	readonly again: string;
	readonly made: string;
	readonly making: string;
	readonly failed: string;
};
// the Shortlist tab's (src/ui-shortlist.ts)
declare const SHORTLIST_CLOSE_PATH: string;
declare const CLOSE_WORDS: {
	readonly closing: string;
	readonly closed: string;
	readonly failed: string;
	readonly empty: string;
	readonly lost: string;
};
// the drawer's (src/ui-feature.ts)
declare const FEATURE_PATH: string;
// the glance's (src/ui-glance.ts)
declare function windowStart(kept: unknown, now: number): number;
declare function sinceText(since: number, now: number): string;
declare function doneText(opened: number, merged: number, yours?: number): string;
declare function tabTitle(waiting: number, repo: string): string;
declare function tabIcon(ink: string, paper: string, ask: string, waiting: boolean): string;
declare const DONE_SHOWN: number;
