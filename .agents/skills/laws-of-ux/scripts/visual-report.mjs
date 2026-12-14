#!/usr/bin/env node
// Shoots a before and an after picture of each finding of a Laws of UX audit, and writes one
// self-contained HTML page where the person ticks the findings to apply.
//
//   node visual-report.mjs <findings.json> [--out <dir>]
//
// The "after" picture is a preview: the finding's `preview.css` and `preview.js` are injected
// into the live page, so the source is not touched. Needs Playwright with a Chromium
// (`require('playwright')` must resolve from the current directory or this script's).
// Set PLAYWRIGHT_CHROMIUM to a Chromium binary to use one other than Playwright's own.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith('--'));
const outFlag = args.indexOf('--out');
if (!input) {
	console.error('Usage: node visual-report.mjs <findings.json> [--out <dir>]');
	process.exit(2);
}
const out = resolve(outFlag >= 0 ? args[outFlag + 1] : join(dirname(resolve(input)), 'laws-of-ux-report'));

function loadPlaywright() {
	for (const base of [process.cwd(), import.meta.dirname]) {
		try {
			return createRequire(join(base, 'noop.js'))('playwright');
		} catch {
			// try the next base
		}
	}
	console.error('Playwright is not installed here. Run `npm install --no-save playwright` and `npx playwright install chromium`.');
	process.exit(2);
}

const audit = JSON.parse(await readFile(input, 'utf8'));
const findings = audit.findings ?? [];
await mkdir(out, { recursive: true });

const { chromium } = loadPlaywright();
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});

const HIGHLIGHT = 'outline: 3px solid #e5484d !important; outline-offset: 2px !important;';

async function shoot(finding, which) {
	const [width, height] = (finding.viewport ?? audit.viewport ?? '1280x800').split('x').map(Number);
	const context = await browser.newContext({
		viewport: { width, height },
		deviceScaleFactor: 2,
		colorScheme: finding.colorScheme ?? audit.colorScheme ?? 'light'
	});
	const page = await context.newPage();
	try {
		await page.goto(finding.url ?? audit.url, { waitUntil: 'networkidle' });
		if (finding.setup) await page.evaluate(finding.setup);
		if (which === 'after') {
			if (finding.preview?.css) await page.addStyleTag({ content: finding.preview.css });
			if (finding.preview?.js) await page.evaluate(finding.preview.js);
		}
		const target = finding.selector ? page.locator(finding.selector).first() : null;
		if (target) {
			await target.scrollIntoViewIfNeeded();
			await target.evaluate((el, style) => el.setAttribute('style', `${el.getAttribute('style') ?? ''};${style}`), HIGHLIGHT);
		}
		await page.waitForTimeout(250);
		const file = join(out, `${finding.id}-${which}.png`);
		const box = target ? await target.boundingBox() : null;
		if (box) {
			const pad = finding.pad ?? 48;
			const x = Math.max(0, box.x - pad);
			const y = Math.max(0, box.y - pad);
			await page.screenshot({
				path: file,
				clip: { x, y, width: Math.min(width - x, box.width + 2 * pad), height: Math.min(height - y, box.height + 2 * pad) }
			});
		} else {
			await page.screenshot({ path: file });
		}
		return file;
	} catch (error) {
		console.error(`Finding ${finding.id}, ${which}: ${error.message}`);
		return null;
	} finally {
		await context.close();
	}
}

const shots = [];
for (const finding of findings) {
	const before = finding.url || audit.url ? await shoot(finding, 'before') : null;
	const hasPreview = Boolean(finding.preview?.css || finding.preview?.js);
	const after = hasPreview ? await shoot(finding, 'after') : null;
	shots.push({ finding, before, after });
	console.log(`Finding ${finding.id}: ${before ? 'before' : 'no before'}, ${after ? 'after' : 'no after'}`);
}
await browser.close();

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const img = async (file, alt) =>
	file ? `<img alt="${esc(alt)}" src="data:image/png;base64,${(await readFile(file)).toString('base64')}">` : '';

const cards = [];
for (const { finding: f, before, after } of shots) {
	const beforeImg = await img(before, `Before: ${f.title}`);
	const afterImg = await img(after, `After: ${f.title}`);
	// a wide crop (a table row) is unreadable at half width, so its pair stacks
	const wide = before ? (await readFile(before)).readUInt32BE(16) / (await readFile(before)).readUInt32BE(20) > 4 : false;
	const afterCell = afterImg || `<p class="none">No preview picture: ${esc(f.noPreviewReason ?? 'this fix changes behaviour, not looks')}.</p>`;
	cards.push(`<article class="card sev-${esc((f.severity ?? '').toLowerCase())}">
  <header>
    <label><input type="checkbox" value="${esc(f.id)}" ${f.severity === 'High' ? 'checked' : ''}> Apply</label>
    <span class="sev">${esc(f.severity)}</span>
    <h2>${esc(f.id)}. ${esc(f.title)}</h2>
    <p class="meta">${f.lawUrl ? `<a href="${esc(f.lawUrl)}" target="_blank" rel="noopener">${esc(f.law)}</a>` : esc(f.law)} · <code>${esc(f.where)}</code></p>
  </header>
  <dl>
    <dt>What is wrong</dt><dd>${esc(f.wrong)}</dd>
    <dt>Expected</dt><dd>${esc(f.expected)}</dd>
  </dl>
  ${beforeImg || afterImg ? `<div class="pair${wide ? ' stack' : ''}"><figure><figcaption>Before</figcaption>${beforeImg}</figure><figure><figcaption>After (preview)</figcaption>${afterCell}</figure></div>` : ''}
</article>`);
}

const counts = ['High', 'Medium', 'Low'].map((s) => `${findings.filter((f) => f.severity === s).length} ${s}`).join(' · ');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Laws of UX audit: ${esc(audit.target)}</title>
<style>
  :root { color-scheme: light dark; --bg: #fbfaf8; --card: #fff; --ink: #222; --muted: #666; --line: #e4e2dd; --high: #c4373c; --medium: #9a6a00; --low: #5b6470; }
  @media (prefers-color-scheme: dark) { :root { --bg: #161615; --card: #1f1f1e; --ink: #e8e7e3; --muted: #a09f99; --line: #33332f; --high: #ff6b70; --medium: #e0a83a; --low: #9aa3ad; } }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 system-ui, sans-serif; }
  main { max-width: 1100px; margin: 0 auto; padding: 32px 24px 120px; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  .lede { color: var(--muted); margin: 0 0 24px; }
  .card { background: var(--card); border: 1px solid var(--line); border-left: 4px solid var(--low); border-radius: 8px; padding: 20px 24px; margin: 0 0 20px; }
  .card.sev-high { border-left-color: var(--high); } .card.sev-medium { border-left-color: var(--medium); }
  header { display: grid; grid-template-columns: auto auto 1fr; gap: 4px 12px; align-items: baseline; }
  header h2 { font-size: 17px; margin: 0; } header .meta { grid-column: 1 / -1; margin: 0; color: var(--muted); font-size: 13px; }
  header label { font-weight: 600; cursor: pointer; display: flex; gap: 6px; align-items: center; padding: 4px 0; }
  header input { width: 18px; height: 18px; }
  .sev { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--low); }
  .sev-high .sev { color: var(--high); } .sev-medium .sev { color: var(--medium); }
  dl { display: grid; grid-template-columns: 9em 1fr; gap: 6px 16px; margin: 16px 0; }
  dt { font-weight: 600; } dd { margin: 0; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .pair.stack { grid-template-columns: 1fr; }
  figure { margin: 0; } figcaption { font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 6px; text-transform: uppercase; letter-spacing: .04em; }
  figure img { max-width: 100%; border: 1px solid var(--line); border-radius: 6px; display: block; }
  .meta a { color: inherit; }
  .none { color: var(--muted); font-style: italic; }
  .bar { position: fixed; left: 0; right: 0; bottom: 0; background: var(--card); border-top: 1px solid var(--line); padding: 12px 24px; display: flex; gap: 16px; align-items: center; justify-content: center; }
  .bar button { font: inherit; font-weight: 600; padding: 10px 18px; border-radius: 6px; border: 0; background: #5753c6; color: #fff; cursor: pointer; }
  .bar output { color: var(--muted); }
  @media (max-width: 720px) { .pair { grid-template-columns: 1fr; } dl { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<main>
  <h1>Laws of UX audit: ${esc(audit.target)}</h1>
  <p class="lede">${esc(findings.length)} findings (${esc(counts)}). Tick the ones to apply, then copy your choice and paste it back to Claude. After pictures are previews made in the browser; the real fix goes into the code.</p>
  ${cards.join('\n  ')}
</main>
<div class="bar"><output id="sel"></output><button id="copy" type="button">Copy my choice</button></div>
<script>
  const boxes = [...document.querySelectorAll('input[type=checkbox]')];
  const sel = document.getElementById('sel');
  const choice = () => boxes.filter((b) => b.checked).map((b) => b.value);
  const text = () => choice().length ? 'Apply Laws of UX findings ' + choice().join(', ') : 'Apply none of the Laws of UX findings';
  const show = () => { sel.textContent = choice().length + ' of ' + boxes.length + ' chosen'; };
  boxes.forEach((b) => b.addEventListener('change', show)); show();
  document.getElementById('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text()); sel.textContent = 'Copied: ' + text(); }
    catch { prompt('Copy this and paste it back to Claude:', text()); }
  });
</script>
</body>
</html>
`;
const report = join(out, 'report.html');
await writeFile(report, html);
console.log(`Report: ${pathToFileURL(report).href}`);
