// The contrast check of the docs site's text (`npm run site:test`, scripts/site/site-test.ts): WCAG's contrast ratio of each piece of text against the background it sits on, which must reach AA, 4.5:1, or 3:1 for large text. The page is sampled in the browser by `SAMPLE`, a plain script since scripts/ is checked without the DOM; the sums are here, so the specs check them with no browser.
import { z } from 'zod';

// a colour in sRGB, 0 to 255, with its alpha, 0 to 1
export type Rgba = readonly [number, number, number, number];

const rgba = z.tuple([z.number(), z.number(), z.number(), z.number()]);

// One element's own text as the browser shows it: its colour, the backgrounds under it from its own outward, the last opaque, and its font.
export const Sample = z.object({
	// where it is, such as `main.article > p`, and the start of its text, for the report
	where: z.string(),
	text: z.string(),
	color: rgba,
	layers: z.array(rgba),
	size: z.number(),
	weight: z.number()
});
export type Sample = z.infer<typeof Sample>;

export const Samples = z.array(Sample);

// `top` painted over `bottom`
export function over(top: Rgba, bottom: Rgba): Rgba {
	const [r, g, b, a] = top;
	const [r0, g0, b0, a0] = bottom;
	const alpha = a + a0 * (1 - a);
	if (alpha === 0) return [0, 0, 0, 0];
	const mix = (c: number, c0: number) => (c * a + c0 * a0 * (1 - a)) / alpha;
	return [mix(r, r0), mix(g, g0), mix(b, b0), alpha];
}

// WCAG's relative luminance of an opaque colour
export function luminance([r, g, b]: Rgba): number {
	const channel = (c: number) => {
		const s = c / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

// WCAG's contrast ratio of two opaque colours, 1 to 21
export function ratio(a: Rgba, b: Rgba): number {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

// AA's least ratio for text of this size in CSS pixels and weight: large text, 24px or 18.66px bold (14pt), needs 3:1
export const needed = (size: number, weight: number): number =>
	size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;

// The background a sample's text sits on, its layers painted from the outermost in.
export const background = (layers: readonly Rgba[]): Rgba =>
	layers.reduceRight<Rgba>((under, layer) => over(layer, under), [0, 0, 0, 0]);

// Each sample whose text falls short of AA, said with its ratio and the ratio it needs.
export function shortfalls(samples: readonly Sample[]): string[] {
	return samples.flatMap((s) => {
		const bg = background(s.layers);
		if (bg[3] < 1) return [`${s.where} "${s.text}": no opaque background under it`];
		const got = ratio(over(s.color, bg), bg);
		const want = needed(s.size, s.weight);
		return got >= want
			? []
			: [`${s.where} "${s.text}": ${got.toFixed(2)}:1, under the ${String(want)}:1 AA needs`];
	});
}

// The page's script that samples every element with text of its own that shows: its colour and backgrounds read back from a 1-pixel canvas, so any CSS colour (a `color-mix`, an `oklab`) comes back as sRGB. Where nothing under it is opaque, the canvas's own colour, white or black by the scheme, is the last layer.
export const SAMPLE = `(() => {
	var canvas = document.createElement('canvas');
	canvas.width = 1;
	canvas.height = 1;
	var ctx = canvas.getContext('2d', { willReadFrequently: true });
	function rgba(css) {
		ctx.clearRect(0, 0, 1, 1);
		ctx.fillStyle = 'transparent';
		ctx.fillStyle = css;
		ctx.fillRect(0, 0, 1, 1);
		var d = ctx.getImageData(0, 0, 1, 1).data;
		return [d[0], d[1], d[2], d[3] / 255];
	}
	function where(el) {
		var parts = [];
		for (var n = el; n && n !== document.body && parts.length < 3; n = n.parentElement) {
			parts.unshift(n.tagName.toLowerCase() + (n.classList.length > 0 ? '.' + Array.from(n.classList).join('.') : ''));
		}
		return parts.join(' > ');
	}
	var dark = matchMedia('(prefers-color-scheme: dark)').matches;
	var out = [];
	document.body.querySelectorAll('*').forEach(function (el) {
		var own = Array.from(el.childNodes).filter(function (n) { return n.nodeType === 3 && n.textContent.trim() !== ''; });
		if (own.length === 0 || el.getClientRects().length === 0) return;
		if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return;
		var style = getComputedStyle(el);
		var layers = [];
		for (var n = el; n; n = n.parentElement) {
			var layer = rgba(getComputedStyle(n).backgroundColor);
			if (layer[3] > 0) layers.push(layer);
			if (layer[3] === 1) break;
		}
		if (layers.length === 0 || layers[layers.length - 1][3] < 1) layers.push(dark ? [0, 0, 0, 1] : [255, 255, 255, 1]);
		out.push({
			where: where(el),
			text: own.map(function (n) { return n.textContent.trim(); }).join(' ').slice(0, 60),
			color: rgba(style.color),
			layers: layers,
			size: parseFloat(style.fontSize),
			weight: Number(style.fontWeight)
		});
	});
	return out;
})()`;
