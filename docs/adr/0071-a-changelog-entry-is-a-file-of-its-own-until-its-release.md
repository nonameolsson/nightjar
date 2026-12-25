# A Changelog entry is a file of its own until its release

ADR 0057 had each Feature add its Changelog entry at the top of `CHANGELOG.md`, and expected two such branches not to conflict. They do: both add lines at the same place. Two open drafts with an entry conflicted as soon as one merged. Of 30 Conflict fixes in one machine's Logbooks, `CHANGELOG.md` was in 9 and was the only file in 5, and one pull request used all three of its Conflict fixes on it (#1482).

So each Feature writes its entry as a file of its own, `changelog/<n>.md`, named for the Feature's number. Two Features never write the same file. The entry keeps the form ADR 0057 gave it, and its links are written from the repo's root, as they read in `CHANGELOG.md`. This replaces the part of ADR 0057 that has a branch write into `CHANGELOG.md`; the rest of it stands.

- **Moved at release.** The release workflow moves each entry it ships from its file into `CHANGELOG.md`, newest first, with its `Version:` line, and deletes the file. An entry merged after the release's tag stays a file. A prerelease moves nothing.
- **One reader.** `src/changelog.ts` reads `CHANGELOG.md` and the files together, so the docs site, `nightjar ui` and the installed package show an entry that is only a file as Unreleased. Its anchor is its date and name, so it is the same after the move.
- **Only the release writes `CHANGELOG.md`.** The branch check refuses an entry a branch adds there. An open branch that has one moves it into a file once.
- **Only this repo.** The `changelog` Workflow template that other repos use is unchanged.

## Considered Options

- **Git's `union` merge driver** for `CHANGELOG.md`, set in `.gitattributes`. Rejected: it keeps both sides' lines without knowing where one entry ends, and a Code host's merge does not run it.
- **A new way for Nightjar to resolve this conflict.** Rejected: the pull request still shows as conflicting until someone or something pushes, and two files never conflict.

## Consequences

- A link from one entry to a file of the repo does not work on GitHub's view of `changelog/<n>.md`, since it is written from the root. It works on the docs site, in `nightjar ui`, in the release's notes and, after the move, in `CHANGELOG.md`.
- `CHANGELOG.md` on `main` lists what has been released, and the entries that stood there before this decision. What is newer is in `changelog/`.
