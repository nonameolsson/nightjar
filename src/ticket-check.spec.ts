import { describe, expect, it } from 'vitest';
import { checkEnv, onTicket, TICKET_CHECK } from './ticket-check.js';

describe('the mark of a check on a Ticket', () => {
	it("adds the mark to a Ticket's check and keeps the rest of the environment", () => {
		const env = checkEnv({ PATH: '/bin', WEB_PORT: '4500' }, true);
		expect(env).toEqual({ PATH: '/bin', WEB_PORT: '4500', [TICKET_CHECK]: '1' });
		expect(onTicket(env)).toBe(true);
	});

	it('leaves any other check as the run has it', () => {
		const env = { PATH: '/bin' };
		expect(checkEnv(env, false)).toBe(env);
		expect(onTicket(env)).toBe(false);
	});

	it('reads only a 1 as the mark', () => {
		expect(onTicket({ [TICKET_CHECK]: '' })).toBe(false);
		expect(onTicket({ [TICKET_CHECK]: '0' })).toBe(false);
		expect(onTicket({ [TICKET_CHECK]: '1' })).toBe(true);
	});
});
