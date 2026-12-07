// What the server writes ahead of a Session page's actions script (`serverValues` in src/browser-script.ts, from SESSION_ACTIONS_SCRIPT in src/ui-session-actions.ts): each action's words, and where a press posts.
declare const SACT_DONE: Readonly<Record<string, string>>;
declare const SACT_FAILED: Readonly<Record<string, string>>;
declare const SACT_BUTTON: Readonly<Record<string, string>>;
declare const ACTION_PATH: string;
