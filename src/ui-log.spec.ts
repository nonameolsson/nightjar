import { describe, expect, it } from 'vitest';
import { failureLog, looksLikeError, reasonLine, reasonWhole, tailHtml } from './ui-log.js';

describe('a raw log on the page', () => {
	it.each([
		'TypeError: x is undefined',
		' FAIL  src/a.spec.ts > a',
		'src/a.ts(3,1): error TS2322: no',
		'java.lang.IllegalStateException: closed',
		'0 errors, but 2 tests failed',
		'Traceback (most recent call last):'
	])('takes "%s" for an error', (line) => {
		expect(looksLikeError(line)).toBe(true);
	});

	it.each(['0 failed, 12 passed', '0 errors', 'errorHandler ran', '    at run (a.js:1:1)'])(
		'does not take "%s" for one',
		(line) => {
			expect(looksLikeError(line)).toBe(false);
		}
	);

	it('marks the errors, mutes the frames and passes, and sets Nightjar\u2019s headings apart', () => {
		const drawn = failureLog(
			'Red: unit\n\nThe output, 4 of its 90 lines cut from the middle:\n \u2713 a.spec.ts\nError: <no>\n    at a (b.js:1)\nplain'
		);
		expect(drawn).toContain('<pre class="log-box"><b>Red: unit</b>\n\n<b>The output, 4 of its');
		expect(drawn).toContain('<span class="log-noise"> \u2713 a.spec.ts</span>');
		expect(drawn).toContain('looks like an error: </span>Error: &#60;no&#62;</span>');
		expect(drawn).toContain('<span class="log-noise">    at a (b.js:1)</span>\nplain</pre>');
	});

	it('draws a reason of several lines as a log and of one as the sentence it is', () => {
		expect(reasonWhole('a\nb')).toBe('<pre class="log-box">a\nb</pre>');
		expect(reasonWhole('It failed.')).toBe('<p>It failed.</p>');
		expect(reasonLine('\n git failed: \nmore')).toBe('git failed:');
	});

	it('tells the Tool calls from the words in the end of a Transcript', () => {
		expect(tailHtml([])).toBe('');
		expect(tailHtml(['Note: <x>', 'Bash: npm test', 'TodoWrite'])).toBe(
			'<pre class="log-tail"><span class="log-said">Note: &#60;x&#62;</span>\n<b>Bash</b>: npm test\n<b>TodoWrite</b></pre>'
		);
	});
});
