---
name: laws-of-ux
description: Hold a UI to the Laws of UX (lawsofux.com), law by law. Use to audit a page, component, flow or screenshot for UX problems (optionally with before and after screenshots of each finding), and before writing or changing UI so the new UI follows the laws.
---

# Laws of UX

The 30 laws collected at [lawsofux.com](https://lawsofux.com), each turned into a checklist in `laws/`. Every law file has the same parts: **Apply** (rules for building), **Look for** (the evidence of a violation, in the rendered UI and in code), **Severity**, **Fix**, **Not a violation** (the false positives to drop), and **Further reading** (the law's page on lawsofux.com, and a standard behind it where one applies).

The skill has two modes. Pick by the request:

- **Audit**: the person asks you to review, audit or critique a UI they already have. You report findings, each with what is wrong and what is expected. With **visual** (the person asks for screenshots or before and after), each finding also gets a before and an after picture, on one page where the person picks which findings to apply.
- **Apply**: you are about to write or change UI. You build to the laws, then check your own work.

## Severity

Every finding carries one of three levels, the same for every law:

- **High**: a person fails the task, picks the wrong thing, loses work, or is misled about state.
- **Medium**: a person is slowed, has to think twice, or must remember something the UI could show.
- **Low**: polish. The task succeeds at the same speed, but the UI is less clear or less pleasant than it could be.

A law file's Severity section says what each level means for that law. When a finding could be two levels, pick the lower and say why it could be higher.

## The laws

Grouped by what they govern. The "Check on" column says which surfaces each law bears on most.

| Group | Law | File | Check on |
| --- | --- | --- | --- |
| Targets and timing | [Fitts's Law](https://lawsofux.com/fittss-law/) | [fittss-law.md](laws/fittss-law.md) | buttons, links, icon buttons, menus, touch |
| | [Doherty Threshold](https://lawsofux.com/doherty-threshold/) | [doherty-threshold.md](laws/doherty-threshold.md) | loading, saving, any action that waits on the network |
| | [Postel's Law](https://lawsofux.com/postels-law/) | [postels-law.md](laws/postels-law.md) | forms, inputs, search, pasted or imported data |
| Choices | [Hick's Law](https://lawsofux.com/hicks-law/) | [hicks-law.md](laws/hicks-law.md) | menus, toolbars, settings, any screen with many actions |
| | [Choice Overload](https://lawsofux.com/choice-overload/) | [choice-overload.md](laws/choice-overload.md) | pickers, plans, filters, catalogues |
| | [Pareto Principle](https://lawsofux.com/pareto-principle/) | [pareto-principle.md](laws/pareto-principle.md) | navigation, toolbars, what gets the prominent spot |
| | [Occam's Razor](https://lawsofux.com/occams-razor/) | [occams-razor.md](laws/occams-razor.md) | every screen: elements that earn no place |
| | [Tesler's Law](https://lawsofux.com/teslers-law/) | [teslers-law.md](laws/teslers-law.md) | settings, configuration, forms that ask what the system knows |
| Memory and attention | [Cognitive Load](https://lawsofux.com/cognitive-load/) | [cognitive-load.md](laws/cognitive-load.md) | dense screens, dashboards, long forms |
| | [Working Memory](https://lawsofux.com/working-memory/) | [working-memory.md](laws/working-memory.md) | multi-step flows, comparisons, codes to copy |
| | [Miller's Law](https://lawsofux.com/millers-law/) | [millers-law.md](laws/millers-law.md) | long lists, long strings, flat menus |
| | [Chunking](https://lawsofux.com/chunking/) | [chunking.md](laws/chunking.md) | long text, long forms, numbers and ids |
| | [Selective Attention](https://lawsofux.com/selective-attention/) | [selective-attention.md](laws/selective-attention.md) | alerts, banners, status changes, notices |
| | [Serial Position Effect](https://lawsofux.com/serial-position-effect/) | [serial-position-effect.md](laws/serial-position-effect.md) | navigation order, list order, the order of a form |
| | [Von Restorff Effect](https://lawsofux.com/von-restorff-effect/) | [von-restorff-effect.md](laws/von-restorff-effect.md) | primary actions, warnings, the one thing that must stand out |
| | [Zeigarnik Effect](https://lawsofux.com/zeigarnik-effect/) | [zeigarnik-effect.md](laws/zeigarnik-effect.md) | onboarding, drafts, multi-step tasks, unfinished work |
| Grouping (Gestalt) | [Law of Proximity](https://lawsofux.com/law-of-proximity/) | [law-of-proximity.md](laws/law-of-proximity.md) | spacing between labels, fields, groups and actions |
| | [Law of Common Region](https://lawsofux.com/law-of-common-region/) | [law-of-common-region.md](laws/law-of-common-region.md) | cards, panels, bordered and shaded groups |
| | [Law of Similarity](https://lawsofux.com/law-of-similarity/) | [law-of-similarity.md](laws/law-of-similarity.md) | consistent styling of links, buttons, states and tags |
| | [Law of Uniform Connectedness](https://lawsofux.com/law-of-uniform-connectedness/) | [law-of-uniform-connectedness.md](laws/law-of-uniform-connectedness.md) | steppers, timelines, connected controls |
| | [Law of Prägnanz](https://lawsofux.com/law-of-pr%C3%A4gnanz/) | [law-of-pragnanz.md](laws/law-of-pragnanz.md) | icons, layout shapes, visual noise |
| Expectations | [Jakob's Law](https://lawsofux.com/jakobs-law/) | [jakobs-law.md](laws/jakobs-law.md) | conventions: placement, icons, shortcuts, controls |
| | [Mental Model](https://lawsofux.com/mental-model/) | [mental-model.md](laws/mental-model.md) | labels, metaphors, what an action does to state |
| | [Paradox of the Active User](https://lawsofux.com/paradox-of-the-active-user/) | [paradox-of-the-active-user.md](laws/paradox-of-the-active-user.md) | onboarding, empty states, help |
| | [Aesthetic-Usability Effect](https://lawsofux.com/aesthetic-usability-effect/) | [aesthetic-usability-effect.md](laws/aesthetic-usability-effect.md) | visual polish, and how much to trust praise from tests |
| Experience over time | [Goal-Gradient Effect](https://lawsofux.com/goal-gradient-effect/) | [goal-gradient-effect.md](laws/goal-gradient-effect.md) | progress indicators, multi-step flows |
| | [Peak-End Rule](https://lawsofux.com/peak-end-rule/) | [peak-end-rule.md](laws/peak-end-rule.md) | errors, success states, the last screen of a flow |
| | [Flow](https://lawsofux.com/flow/) | [flow.md](laws/flow.md) | interruptions, modals, keyboard paths for repeat work |
| | [Parkinson's Law](https://lawsofux.com/parkinsons-law/) | [parkinsons-law.md](laws/parkinsons-law.md) | time-boxed tasks, long forms, autofill |
| | [Cognitive Bias](https://lawsofux.com/cognitive-bias/) | [cognitive-bias.md](laws/cognitive-bias.md) | defaults, framing, consent, dark patterns |

## Audit

1. **Name the target and look at it.** Say what you are auditing: a route, a component, a flow, or a screenshot. Look at the rendered UI when you can: open it in a browser or a screenshot tool, in each theme and at a narrow and a wide viewport. Read the code behind it too (markup, styles, event handlers, loading states), because several laws are only visible there: target sizes, response times, input parsing. Measure in the browser rather than by eye: element boxes for sizes and gaps, computed styles for spacing and wrapping. Open the same data in each view that shows it, since a state shown in one view and missing from another is a finding. When you only have a screenshot, say which laws you could not check from it.
2. **Read every law file.** All 30, in the order of the table. A law whose Check on column misses the target still gets a line in the report.
3. **Collect findings.** For each law, walk its Look for list over the target. A finding needs evidence: a measurement (a target is 18 by 18 px), a count (14 top-level menu items), a quote of the copy, or a `file:line`. Drop anything the law's Not a violation section rules out. One problem that breaks two laws is one finding, filed under the law that best explains the fix, with the other law named.
4. **Report.** Use the format below. The audit is done when every one of the 30 laws appears in the report, either with findings or with "No finding" or "Not applicable" and a reason of a few words.
5. **When the person asked for pictures**, go on to [Visual audit](#visual-audit).

### Report format

Lead with a summary table, then one block per finding. Each block says, in plain words, what is wrong and what the person should see instead: write **What is wrong** as the problem a person meets, with its evidence, and **Expected** as the result to aim for, concrete enough to check (a size, a place, a wording), not a vague goal.

```markdown
# Laws of UX audit: <target>

Looked at: <routes, viewports, themes, files>. Could not check: <laws and why, if any>.

| # | Severity | Law | Finding |
| - | -------- | --- | ------- |
| 1 | High | Fitts's Law | Close button is tiny and sits next to Delete |
| 2 | Medium | Hick's Law | Seven equal buttons in the toolbar |

## 1. Close button is tiny and sits next to Delete

**High** · [Fitts's Law](https://lawsofux.com/fittss-law/) · `src/toolbar.ts:42`

**What is wrong:** The close button's hit area is 16×16 px, and Delete is 4 px to its left, so a slightly missed click deletes the item.

**Expected:** A close button of at least 24×24 px, with Delete moved to the far side of the toolbar, 16 px or more away.

## 2. ...

## Law by law

- **[Fitts's Law](https://lawsofux.com/fittss-law/)**: finding 1.
- **[Hick's Law](https://lawsofux.com/hicks-law/)**: finding 2.
- **[Parkinson's Law](https://lawsofux.com/parkinsons-law/)**: Not applicable. No timed or long task on this page.
...
```

Sort the findings by severity, High first, and number them in that order; the numbers are how the person picks which to apply. Keep What is wrong and Expected to one or two sentences each. Write the title as the problem, in a few words. Link each law's name to its page, from the Further reading of its law file, so the person can read why it matters; link a standard from there too when the finding rests on it (a WCAG size, a response-time limit).

When the person asks you to fix the findings, fix only the ones they name (all, if they say all), High first, and re-check each fixed law the same way.

## Visual audit

Run this when the person asks for screenshots, pictures, before and after, or a visual audit. It adds a before and an after picture to every finding and gives the person one page where they tick the findings to apply. It needs the UI running at a URL, and Playwright with Chromium.

1. **Write the findings as JSON** in a scratch folder outside the repo (or in a folder the repo ignores), in this shape:

   ```json
   {
     "target": "Settings page",
     "url": "http://localhost:3000/settings",
     "viewport": "1280x800",
     "colorScheme": "light",
     "findings": [
       {
         "id": 1,
         "severity": "High",
         "law": "Fitts's Law",
         "lawUrl": "https://lawsofux.com/fittss-law/",
         "title": "Close button is tiny and sits next to Delete",
         "where": "src/toolbar.ts:42",
         "wrong": "The close button's hit area is 16×16 px, 4 px from Delete.",
         "expected": "A 24×24 px close button, 16 px or more from Delete.",
         "selector": ".toolbar",
         "preview": { "css": ".toolbar .close { padding: 4px; } .toolbar .delete { margin-left: auto; }" }
       }
     ]
   }
   ```

   `lawUrl` is the law's page, from its law file's Further reading; the page links the law's name to it. `url`, `viewport` and `colorScheme` can be set per finding too. `selector` names the element to crop to and outline; leave it out for a whole-viewport picture. `setup` is a JavaScript expression run before the picture (open a menu, fill a field). The script crops to the first visible match, so hidden copies of an element are skipped, and it waits at most 3 s for the network to go quiet, so a page that keeps a stream open still gets shot.

2. **Write each preview.** `preview.css` and `preview.js` are injected into the live page to show the expected result, without touching the source. Keep each preview to the fix the finding proposes. When a fix cannot be shown in a picture (a timing, parsing or keyboard fix), leave `preview` out and set `noPreviewReason`, in a few words. Every finding gets a picture or a stated reason: when a shot fails, the page says why in place of the picture.
3. **Shoot and build the page:** `node <this skill's folder>/scripts/visual-report.mjs <findings.json> --out <folder>`. Set `PLAYWRIGHT_CHROMIUM` to a Chromium binary when Playwright's own browser is not installed. It writes `<id>-before.png` and `<id>-after.png` for each finding and `report.html`, one self-contained page with the pictures inlined. Look at every pair yourself before you hand the page over. If a crop misses the problem, or the after picture does not show the fix, change `selector`, `pad` or the preview and run it again. If the before picture shows the problem is not there, drop the finding.
4. **Hand over the page.** Give the person `report.html` (publish it or attach it where your environment can, so they can open it). On it they tick the findings they want (none start ticked) and press "Copy my choice", which copies a line like "Apply Laws of UX findings 1, 3, 4" to paste back to you.
5. **Apply only what they chose**, then shoot the chosen findings again against the changed code, with no preview, to show the real result.

## Apply

1. **Pick the laws.** From the table, take every law whose Check on column matches what you are building. A form takes Postel's Law, Tesler's Law, Chunking, Proximity and Doherty Threshold at least; a navigation takes Jakob's Law, Hick's Law, Serial Position and Fitts's Law. When unsure, include the law.
2. **Read their Apply sections** before you write the UI, and build to them.
3. **Check your work.** When the UI is written, walk each picked law's Look for list over it, as an Audit of those laws alone. Fix any High or Medium finding before you hand the work back.
4. **Say which laws you applied** in one line when you report the change, and name any law you chose to break and why (for example, a dense table that trades Cognitive Load for comparison).

## Using this with a design system

The laws are general; a project's own design rules are specific. Where a project's design document (a `DESIGN.md`, a design system, a style guide) sets a value, follow it, and report a law violation it causes as a finding against the document, not the page.
