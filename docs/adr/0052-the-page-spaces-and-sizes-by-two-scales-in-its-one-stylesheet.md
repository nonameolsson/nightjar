# The page spaces and sizes by two scales in its one stylesheet

`nightjar ui` has one stylesheet. It was one string in `src/ui-style.ts`, about 2,250 lines, inlined into every page under a Content-Security-Policy that allows inline styles and nothing from elsewhere (ADR 0032). Its colours were tokens on `:root`, held to `DESIGN.md` by a spec, but its spacing and its type sizes were bare pixels. Over time they drifted: paddings, margins and gaps used 25 different values, with 3, 5, 7, 9 and 13px between the 4px steps, and font sizes used nine, three of them half pixels. `DESIGN.md` listed five spacing steps the stylesheet no longer kept to. Each new rule picked a number by eye.

The question was whether a utility framework (Tailwind), or a component library built on one (shadcn), would make the page better or new work easier. Neither changes what a person sees: the browser gets CSS either way. What Tailwind does give is a scale every rule has to pick from. The page can have that without a framework.

So the page keeps one hand-written stylesheet, and spaces and sizes by two scales on `:root`:

- **`--space-N` is N × 4px**, as Tailwind counts its steps: `--space-0_5` (2px), `--space-1` (4px), `--space-1_5` (6px), `--space-2` (8px), `--space-2_5` (10px), `--space-3` (12px), `--space-3_5` (14px), `--space-4` (16px), `--space-5` (20px), `--space-6` (24px), `--space-8` (32px) and `--space-10` (40px). A negative step is `calc(-1 * var(--space-N))`, as `--gut`'s already is. The gutter stays `--gut`, which changes with the page's width.
- **`--text-*` is the type ramp:** `2xs` 11.5px, `xs` 12px, `sm` 12.5px, `base` 13px, `md` 13.5px, `lg` 14px, `xl` 16px, `2xl` 20px and `3xl` 32px. A `font` shorthand names its size by the same token.
- **A spec holds the stylesheet to them** (`src/ui-style.spec.ts`). A padding, margin or gap in pixels that a step holds is a fault: it must name the step. Font sizes are only `--text` steps. A Hairline (1px), and a 3px nudge that sets a mark on a line, stay literal. The values off the scale that the page held when the scales came in (5px, 18px, 22px, 70px and the rest) are counted, and each count may only fall: a rule that moves onto a step lowers it, and a new value off the scale fails.
- **`DESIGN.md` lists both scales** in its frontmatter (`spacing:` and `type-scale:`), and the same spec holds them equal to `:root`, as it holds the colours.

The one stylesheet is also no longer one string. It is CSS files in `src/styles/`, one a part of the page (`sidebar.css`, `board.css`, `measures.css`, `session.css`, `fleet.css` and the rest), and `SHEETS` in `src/ui-style.ts` joins them into `STYLE` in the cascade's order, as the string held them. A file is what an editor, a diff and a person read as CSS, and a rule's place says which part of the page it draws. The rules each size of window adds stay in files of their own (`wide.css`, `touch.css`, `phone.css`, and `reduced-motion.css` last), as they come after every part's rules, which their order lets them outrank. `npm run build` copies the files to `dist/styles/`, and the module reads them beside itself, as the browser scripts are read (ADR 0032). The page inlines them through `styleElement`, as `PAGE_STYLESHEET`, a `Stylesheet` `src/stylesheet.ts` makes from the files Nightjar ships. Prettier leaves them alone (`.prettierignore`): the page's rules keep one rule a line, which the specs read.

Bringing the scales in, and the split, moved no pixel: each value that a step held became that step, and the stylesheet with its tokens resolved is the one it was.

## Considered Options

- **Tailwind.** Rejected. It adds a build that scans the source for class names to the page's build and its dev loop. Most of the page's look hangs on state, through about 350 `aria-*` and `data-*` selectors, mask icons and `color-mix()`; as utilities those become long arbitrary variants repeated at each place that draws one. The specs read the page as a string, so utility classes in the markup would rewrite hundreds of them. And the checks that hold the stylesheet to `DESIGN.md` read one stylesheet, not classes spread through the markup. Its one gain for the page, a scale to pick from, is what the two token scales give.
- **shadcn.** Rejected. It is a set of React components on Radix and Tailwind, so it brings the component framework and the UI library ADR 0032 rejected: a browser build, a bundle, a second way to draw what the server draws, and a look that would fight `DESIGN.md`. It would also drop the `Html` type that keeps a Tracker's text from reaching the markup unescaped.
- **Split the size-of-window rules into each part's file.** Deferred. A phone's rule for the Board would then come before the Fleet's own rules, and the order a rule meets another in is what decides between them. Each move wants its own check.
- **Fold every value onto the scale now.** Deferred. 5px to 4 or 6, 13.5px to 13 or 14 and the like each move what a person sees, and want the `nightjar ui` pictures in light and dark to judge. The counted values make that work visible and keep it from growing; each fold is its own change.
- **Name each step by its pixels (`--space-6: 6px`).** Rejected. A name that says its value invites a new name for each new value. Tailwind's count is one coding agents and contributors already know, and it keeps a half step (`1_5`, `2_5`, `3_5`) visibly off the 4px grid.

## Consequences

- A new rule picks a step. A padding of 8px is `var(--space-2)`, and a value off the scale fails the spec until it is a step, a Hairline, or a nudge of 3px.
- The specs that assert a rule of the stylesheet write its tokens, as the stylesheet does.
- Folding the counted values, and the three half-pixel type sizes, onto fewer steps is open work for a design change checked against the pictures.
- A new rule goes in the file for the part of the page it draws; a new file takes its place in `SHEETS`, and a spec holds `SHEETS` to the files. A size of window's rules for a part of the page stay in that size's file, where their order keeps them outranking the part's own rules.
- A selector whose class, id or attribute no code under `src/` draws fails a spec (`src/ui-style.spec.ts`): a rule nothing draws goes with the markup that drew it. It reads a class built from a template (`tk-${kind}`) or set through `dataset` as drawn, so it misses a dead rule whose name a template could still make; it does not check element names.
- A CSS linter is a separate change.
