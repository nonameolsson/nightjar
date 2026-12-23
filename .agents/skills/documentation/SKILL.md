---
name: documentation
description: Write or revise an Article in docs/articles/, or any user-facing doc in this repo. Use when a change needs its docs, when a page reads as dense or noisy, or when auditing or restructuring the docs site as a whole.
---

# Writing an Article

An Article is read by a person who wants to get something done. They skim the headings, read the first sentence under the one they need, and stop when they have it. Write for that reader.

To audit or restructure the docs site as a whole (which pages exist, where each fact lives, what a check should hold), read [`site.md`](site.md) first: it is the target the whole site is measured against.

## Before you write

1. **Name the reader's task.** One line: "The reader wants to ...". If the change does not help that task, it does not go in this Article.
2. **Pick the kind of page** and keep to it. Each kind owns one kind of fact:
   - _Quick start_ (`first-feature.md`): the shortest path from install to a working result, for one way of using Nightjar. It teaches nothing: it links each idea to its Learn section and each command or key to its Reference entry.
   - _Learn_: what one idea is and why it exists, for a user. It runs the problem-first arc: the problem in the reader's words, the idea that solves it (by its `GLOSSARY.md` term), the idea working, and what it unlocks. Ideas come in the order a reader needs them, never mentioned before their own section.
   - _How-to_ (`run.md`, `the-go.md`): the steps for one task, and what the reader sees. Title it the way a person searches for the task.
   - _Reference_ (`docs/articles/reference/`): every key, flag, Signal and view. It is generated (`npm run reference`); do not repeat it by hand. Each `factory.json` key's entry links to the section that explains it (`scripts/site/key-homes.ts`), so renaming one of those headings means updating that map and running `npm run reference`.
   - _Troubleshooting_ (`troubleshooting.md`): a symptom, its cause, the fix.
   - _Decision_ (an ADR): why it was built this way, for a contributor.

   An edge case belongs in Reference or Troubleshooting, with a link from the how-to. A how-to describes the common path, and links to Learn for the ideas it relies on.
3. **Find the section that already covers it.** Each fact has one home. Rewrite that section so it still reads as one piece. Do not add a sentence to the end of a paragraph that was already long enough.

## How to write it

- **Open each section with what the reader does or gets**, in one short sentence. Rules and exceptions come after, if at all.
- **One idea per sentence. Aim for 20 words; split anything over 30.** A sentence with a semicolon, two colons or more than one "unless", "except" or "when" is two or three sentences.
- **Paragraphs of at most four sentences. List items of at most two.** A list item that needs a paragraph is a section.
- **Say "you", use verbs, and name the thing.** "Comment on the draft, then give the Go again", not "Feedback on that draft pull request is answered in a Feedback round".
- **Show before you explain.** A command, its output or a picture first, then one line on what it means.
- **Leave out what the reader cannot act on.** Internal field names, how Nightjar counts a resumed Session's cost, what a ledger written by an older version holds: link to Reference, a Troubleshooting entry or the ADR instead.
- **Use `GLOSSARY.md`'s terms exactly**, and no more of them than the sentence needs. Link a term the first time a page uses it if the reader may not know it.
- **Write each fact once** (`CODING_STANDARDS.md`). Link to its home, with at most a one-line gloss.
- **Link every mention of a command, flag, `factory.json` key, Signal or view address (`/#fleet`)** in inline code to its entry in `docs/articles/reference/`: every mention, not only the first. `scripts/docs-links.spec.ts` holds this, and its fault gives the link to write. It reads a key that is one ordinary word (`check`, `model`) as a key only right beside `factory.json` ("`factory.json`'s `trusted`"), so link those yourself.
- **Give every code block its language**: `bash` for a command, `json` for `factory.json`, `text` for output. A `factory.json` block holds keys and values the schema accepts. Show a nested key under its parent (`"sources": { "deps": { ... } }`), not on its own. A `json` block that is another file says so after its language, with why: ```` ```json not factory.json: your own settings, config.json ````. `scripts/docs-examples.spec.ts` holds all of this. A number the code defines (a limit, a port, a default) is pinned by `scripts/guide-values.spec.ts`; add it there when you quote a new one.

## Phrases that make a page read as machine-written

Cut or rewrite these when you see them:

- Chains of qualifiers: "..., or ..., and ..., whether ... or ..., and whether ...".
- Parentheses inside parentheses, or more than one aside per sentence.
- "the same way", "as above", "as before", "in either case", "that holds while ... too": say the thing, or link.
- A sentence that lists every place a rule applies ("whether the build, a Feedback round, a Review round, a Pull-check fix or a Conflict fix pushes"). Say the rule once: "every push".
- Two sections that describe the same thing for different readers. Keep one; link from the other.

## Example

Before (the start of one list item in `run.md`):

> **Answers to feedback** on that draft pull request. When the Feature gets the Go again, Nightjar runs one **Feedback round** before the review. It runs if the pull request is still open and has trusted feedback that no commit has answered. Feedback is a review comment (on a line or in the conversation), a review with a body, or a failed check on the head commit. Trust follows the Tracker's rule: ...

After:

> Comment on the draft as you would for a colleague, then give the Feature the Go again. Nightjar answers your comments in one commit and replies to each one.
>
> It only reads comments from trusted people (see [`trusted`](reference/factory-json.md#trusted)). If it cannot answer a comment, it says so on the Feature.

The rest (failed checks, the side branch, the trailers) goes in Reference or Troubleshooting.

## Check before you finish

1. Read only the headings and each section's first sentence. Do they tell the reader what the page does?
2. No sentence is over 35 words, and few are over 25. `scripts/long-sentences.spec.ts` fails a page with more than `docs/long-sentences.json` counts for it. After you shorten a page, run `npm run sentences` to lower its count.
3. `npm run site` builds, and `npx vitest run scripts/` passes (links, pictures, the default values the guide quotes).
4. Grep the docs for the old name or behaviour and update every hit (`CLAUDE.md`, "Keeping docs current").
5. Every inline mention of a command, flag, key, Signal or view address (`/#fleet`) on the pages you changed links to its Reference entry.
