// What the server writes ahead of What's new (`serverValues` in src/browser-script.ts, from VERSION_FUNCTIONS in src/version.ts): the server's own version comparison, run here as written.
declare function releaseOf(version: string): string | null;
declare function versionParts(version: string): number[] | null;
declare function isOlder(running: string, needed: string): boolean;
