---
version: 1
slug: "docs-site"
primary_target: "scripts/site/build.ts"
related_targets: ["scripts/site/style.css", "scripts/site/drawings.ts", "scripts/site/page-script.ts"]
---

# Surface brief: the docs site

Scope: every page under `docs/` on the site, and its 404 page. Mode: Read. Visitor: someone setting Nightjar up, or stopped by something it did. Job: find the page for their situation, follow it, and go back to work. The words come from `docs/articles/` and are not changed here. Build path: code-led, from a prototype the owner chose.

It shares the showcase page's world (`website-index-html.md`, ADR 0061), apart from `DESIGN.md`, which is the `nightjar ui` page's.

## Direction contract

THESIS: The guide to the factory, in the factory's own colors: loud at the door, quiet at the desk.
OWN-WORLD: The showcase page's colors, faces and flat drawings. A group's sky says which part of the night it belongs to. Butter yellow is always a lit window: the page you are on, the page to read next, a page of Get started. Numbered steps are stops on the showcase page's line.
FIRST VIEWPORT: On the start page, the title, what Nightjar does and a search field, over the factory with the nightjar asleep. On an Article, its group, title and opening sentence under its sky, with the text starting inside the first screen of a desktop.
FORM: The sidebar's groups fold, with the open page's group unfolded. The nightjar's eye keeps pace with the reader beside "On this page".
CONSTRAINTS: Everything is there with JavaScript off. No request leaves the site. Text passes WCAG AA in light and dark, and no page scrolls sideways at 390px (`npm run site:test`).
