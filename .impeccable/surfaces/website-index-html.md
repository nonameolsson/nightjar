---
version: 1
slug: "website-index-html"
primary_target: "website/index.html"
related_targets: ["website/style.css"]
---

# Surface brief: the showcase page

Scope: `website/`, one static page that shows Nightjar to people who have never heard of it. Mode: Persuade. Visitor: a developer with a backlog who has sat and watched a coding agent. Job: in one minute they know what Nightjar is, why it exists and how to install it, without the docs. Build path: code-led.

Voice: a developer telling another what it does, in whole sentences, with the factory left to the pictures. Nightjar's own terms (`GLOSSARY.md`: the Go, Feature, Ticket, Workflow) stay off the page: say label as ready, issue, task and setup, as a reader has never used Nightjar. The one label they must add is the exception: name it `factory-go` where the page says to add it, and never draw a label called "ready". Constraints: every claim comes from the README and the Articles. The demo night, the pull request and the panel of `nightjar ui` are sample data, and the page says so. It has its own visual world, apart from `DESIGN.md`, which is the `nightjar ui` page's; the docs share it (`docs-site.md`, ADR 0061). The brand stays a wordmark set in type.

Served at the root of the site, with the docs under `docs/` (ADR 0060).

## Direction contract

THESIS: A nightjar sits on the factory roof and keeps the night shift: the bird is awake so you need not be. Refuses the dark terminal hero.
OWN-WORLD: Flat, crisp SVG drawn in the page itself: no outlines round shapes, no textures, no image files: `nightjar ui` is a simplified HTML panel, as a screenshot would show Nightjar's own terms. Pink is the evening, oxblood the night, butter yellow the morning and every lit window; the factory and the buttons are blue. Red is only a failed or refused thing. Schibsted Grotesk, heavy, for everything read; Fragment Mono for commands alone.
STORY: You shouldn’t have to babysit a coding agent all evening; Nightjar works the night by your rules; a draft pull request waits, and the merge is yours. They copy the install command. The page tells the night twice at most, in the hero and in the demo: a third telling, the timeline "What happens overnight", was cut in December 2026. It says what happens when the tests stay red, and the last section lists everything a first build needs.
DIFFERENCE: The section after the opening argument answers "why not just prompt an agent?" with the prompts a person would type all night, set in the page's largest type on the factory's blue and struck out in butter yellow as they scroll by. Under each, one line says what Nightjar does instead, and two of them show it: the push refused, the test a reviewer added. It is the loudest part of the page, so no other section uses struck or display-size prompts.
FIRST VIEWPORT: The headline at the left, the pitch and the install command at the right, and under them a blue factory the width of the page with a large nightjar on its roof. One night plays from 18:10 to 07:30: the sky darkens, one window lights per Ticket, #44 turns red and is fixed, and a draft comes out of the hatch. One button pauses it, plays on and, at the end, plays it again. Reduced motion shows the morning, with no button.
DEMO: Under the reason to want it, one made-up evening is followed for about 45 seconds on the screens a person meets it on: Claude Code writes the issue, three issues are labelled, the terminal works through them, a morning list, and the draft pull request and its merge. It must show what the hero cannot: the queue goes on past a question, and a person spends minutes, not the evening. Its sample issues are the ones the rest of the page uses. The screens are simplified HTML in the page's own look, never a screenshot or a video file, and keep the names a person will really see (`/nightjar:feature`, `factory-go`, `nightjar --watch`). The ground goes from pink to oxblood to butter with the clock. It plays once when it comes into view, waits when out of view, and has a pause and a button per step. With reduced motion it waits for the reader; with no script it shows every step's words and the merged pull request.
FORM: The layout of the night train prototype in the door hanger's colors. The owner turned down the train and then a woven, pixelated bird: no weaving or pixel pictures. seed: none.
FINISH: No finish review by a second reader yet.
