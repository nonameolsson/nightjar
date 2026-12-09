// A leftover of the Session that built the sidebar (#762), which could not delete a file it had made: delete this file. src/ui-sidebar.spec.ts holds the sidebar's specs.
import { expect, it } from 'vitest';
import { noSessionPage } from './ui.js';

it('draws the sidebar on the no-Session page', () => {
	expect(noSessionPage('s-1')).toContain('<nav class="side" aria-label="nightjar">');
});
