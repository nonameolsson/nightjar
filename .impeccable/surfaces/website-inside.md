---
version: 1
slug: "website-inside"
primary_target: "website/inside/index.html"
related_targets: ["website/inside/style.css"]
---

# Surface brief: how Nightjar works inside

Scope: `website/inside/`, one static page at `inside/` on the site. Mode: Explain. Visitor: a developer new to Nightjar who wants to know how it works before they trust it. Job: see how a Feature moves through the factory in about three minutes, then open the parts they have questions about.

It shares the showcase page's world (`website-index-html.md`), in light and dark. Unlike the showcase page it uses Nightjar's own terms (`GLOSSARY.md`), each explained where it first appears.

## Direction contract

OWN-WORLD: The colors say who works. Oxblood is the agent in its sandbox, blue is Nightjar's own code, and what is outside the factory is the person. Butter yellow is the station or the box that is picked.
STORY: Seven stations, and four stories to step through: everything passes, a test fails, the agent has a question, the Claude plan runs out. Then what the agent may do, how a build stops, the default limits and the technical map.
FORM: Below 640px the factory turns on its side, and the story card stays in view above it. The map scrolls sideways in its own box.
CONSTRAINTS: It shows only what Nightjar does today, and says where a feature is off by default. The sample Feature is the docs' own. Its limits and its links to code, ADRs and Articles are held by `scripts/site/inside.spec.ts`, and `scripts/inside-check.ts` asks for a look at it when a build or the module map changes. No request leaves the site.
