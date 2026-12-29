// The stylesheet a page of `nightjar ui` draws with, for the specs that read a page's rules: the one it links to, or none
import { PAGE_STYLE_LINK } from '../stylesheet.js';
import { STYLE } from '../ui-style.js';

export const styleOf = (page: string): string => (page.includes(PAGE_STYLE_LINK) ? STYLE : '');

// The page with its stylesheet in it, for a simulated DOM, which fetches nothing
export const withStyles = (page: string): string =>
	page.replace(PAGE_STYLE_LINK, () => `<style>${STYLE}</style>`);
