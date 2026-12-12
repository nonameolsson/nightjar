import { describe, expect, it } from 'vitest';
import { PassingFault } from './passing-fault.js';

describe('PassingFault', () => {
	it('keeps its message and the fault it was made from, under a name of its own', () => {
		const cause = new Error('HTTP 403');
		const fault = new PassingFault('the Nightjar App got no token for o/app', { cause });
		expect(fault).toBeInstanceOf(Error);
		expect(fault.name).toBe('PassingFault');
		expect(fault.message).toBe('the Nightjar App got no token for o/app');
		expect(fault.cause).toBe(cause);
	});
});
