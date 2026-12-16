// What tells the repo's check that it runs on a Ticket's work, not on a whole Feature.
import type { Env } from './git.js';

// Set (to `1`) in the environment of the check Nightjar runs on a Ticket's work: the Ticket's build, its fix rounds, and a Step that follows it; and on a Step after all Tickets that runs before its Workflow's `changelog` Step (`beforeChangelog`, src/workflow.ts). The Changelog entry is written by a Step after all Tickets, so `npm run changelog:check` leaves its missing-entry fault until then and holds every other (docs/agents/changelog.md).
export const TICKET_CHECK = 'NIGHTJAR_TICKET_CHECK';

// The environment the check runs in: the run's, and for a Ticket's work (`forTicket`) `TICKET_CHECK` besides.
export const checkEnv = (env: Env, forTicket: boolean): Env =>
	forTicket ? { ...env, [TICKET_CHECK]: '1' } : env;

// Whether `env` says the check runs on a Ticket's work.
export const onTicket = (env: Env): boolean => env[TICKET_CHECK] === '1';
