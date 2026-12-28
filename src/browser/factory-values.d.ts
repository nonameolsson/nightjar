// What the server writes ahead of the factory's script (`serverValues` in src/browser-script.ts).
declare function ago(ms: number): string;
declare function elapsed(ms: number): string;
// a time of day, as the page says when it last read the Tracker (src/ui-reads.ts)
declare function clock(iso: string): string;
declare const FEATURE_PATH: string;
// the tab's title and icon, as today's page sets them (src/ui-glance.ts)
declare function tabTitle(waiting: number, repo: string): string;
declare function tabIcon(ink: string, paper: string, ask: string, waiting: boolean): string;
// the words of a press and where it posts (FLEET_POST_SCRIPT in src/ui-fleet.ts)
declare const TAKE_BACK: Readonly<{ button: string; done: string; failed: string }>;
declare const FLEET_DONE: Readonly<Record<string, string | undefined>>;
declare const FLEET_FAILED: Readonly<Record<string, string | undefined>>;
declare const FLEET_BUTTON: Readonly<Record<string, string | undefined>>;
declare const FLEET_ASK: Readonly<Record<string, string | undefined>>;
declare const FLEET_AGAIN: Readonly<Record<string, string | undefined>>;
declare const FLEET_WORKING: Readonly<Record<string, string | undefined>>;
declare function unansweredWhy(status: number): string;
declare const ACTION_PATH: string;
