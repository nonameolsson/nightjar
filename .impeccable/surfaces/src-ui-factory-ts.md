---
version: 1
slug: "src-ui-factory-ts"
primary_target: "src/ui-factory.ts"
related_targets: ["src/ui-wall.ts", "src/browser/factory.ts", "src/browser/factory-acts.ts", "src/browser/factory-session.ts"]
---

# Surface brief: the factory

Scope: the factory page of `nightjar ui` (`/factory`; src/ui-factory.ts over the pure model in src/ui-wall.ts; styles in src/styles/factory.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a person who wants to know at once whether a Feature waits on them, and to open it. Build path: code-led; the shipped CSS is the source of truth. It is a second structure beside today's page, made to replace it (ADR 0072).

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md), save one: the factory wears Dusk 2 whichever look the person chose, so it is looked at in that look alone, in light and dark, at 1440, 960 and 390 pixels (`npm run ui:dev wall` holds 60 Features).

## Direction contract

THESIS: The whole factory at a glance: one window to a Feature, and the lit ones are yours.
OWN-WORLD: Dusk 2: the sky, the blue wall, butter windows and the nightjar on the roof. Butter is Your move's alone.
STORY: The person reads the headline, sees the butter windows, and reads the first one that waits, open under them with what it asks as its heading. They give the Go there, the next one opens with a line saying what was done, and after the last the page says that nothing waits.
FIRST VIEWPORT: The top bar (whose factory, Today's page, the other pages), the headline with the run's words and the bird, then the wall: Your move, Building, Pull request, Queue, Shelf, Merged, each a name, a count and its windows. On Paper under the wall, one list at the left (the search, then Your move by Cause family) and the open Feature at the right. Pressing a group's name lists that group and leaves the open Feature open. The open Feature's steps are settled where they stand: Choices picked and sent, a guarded change read over Keep and Undo, Give the Go last.
THE RECORD: The open Feature has tabs under its heading: Your move while it asks something, then Summary, Map, Entries and Details as the Logbook page has them. A Session opens where the tabs are, under a row that stays in sight: the way back, how it stands, Before and After.
ON A PHONE: The wall and the list are the first screen, and a pressed window or row opens its Feature on a second one. Its tabs are one row that scrolls inside itself. A Session is a third screen, and Back leads from it to its tab, then to the list. Pull request, Queue, Shelf and Merged are a name and a count there, with no windows; a press on the name lists the group. Back to the list, or the phone's own Back, leads to the same place in the list. The pages stand behind one Menu button.
FORM: One wall, then one list beside one Feature.
SIGNATURE: A building Feature's window that fills from its sill as its Tickets are built.
FINISH: DESIGN.md's section on the factory changes with the shipped CSS.
