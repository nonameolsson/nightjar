# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues on `nonameolsson/nightjar`.

Use `gh api` (REST) for every operation, never `gh issue …` or `gh pr …`. Those
use GraphQL, which a Claude Code cloud session refuses (HTTP 403); `gh api` works
everywhere. `gh api` fills in `{owner}/{repo}` from the clone's `origin`. A body
with more than one line goes in through a heredoc into `-F body=@-`.

## Conventions

- **Create an issue**: `gh api -X POST repos/{owner}/{repo}/issues -f title='…' -F body=@- -f 'labels[]=…'`.
  The answer's `number` is the `#number`; its `id` is the **database id**, which
  the sub-issue and blocking calls take.
  A Feature that builds on work not yet merged links that work as a blocker (below). Before the person gives it the Go, read it again against `main`: every path, key and rule it names must still exist (`git ls-tree origin/main <dir>`, `git show origin/main:<path>`). #810 asked for a Workflow the schema refuses, and its Preflight stopped on it.
  Add `-F milestone=<number>`: every new issue goes in a milestone (`milestones.md`).
  Work for Nightjar to build starts from `docs/articles/write-a-feature.md`: a Feature
  file made with `nightjar create`, or a spec from `/to-spec` split by `/to-tickets`.
- **A Ticket's body** holds what `docs/ticket-contract.md` asks: an `Acceptance criteria` checklist, its blocking links set natively (below), optional `**Model:**` and `**Effort:**` lines, and the `ready-for-agent` label. A Feature gets no Signal: the person gives it the Go.
  Name each guarded file the work has to change, in the body: a change to one that neither the Feature nor a Ticket names is a Tripwire, which holds the Feature. The list is in [What trips one](../articles/pull-request.md#what-trips-one). This repo's usual ones are `package.json` and the `tsconfig` file of a page in `src/browser/` (a new page of `nightjar ui` needs its own, and a line in `package.json` that checks it).
  - Write the exact path or file name, such as `src/browser/tsconfig.notes.json` for a new page called notes. A path with a `*` in it names no file.
  - When the work is about the guarded words themselves (such as `.skip(`), name the spec files that will hold them as examples, new ones included.
  - Name a file only when the work needs it, as a named file trips nothing.
- **Read an issue**: `gh api repos/{owner}/{repo}/issues/<n>`, and its comments with
  `gh api repos/{owner}/{repo}/issues/<n>/comments`. Then read its state and the
  pull requests that name it: Nightjar may already have built it, or be building it.
  `gh api repos/{owner}/{repo}/issues/<n>/timeline --jq '.[] | select(.event=="cross-referenced") | .source.issue | select(.pull_request) | "#\(.number) \(.state) merged=\(.pull_request.merged_at != null) \(.title)"'`.
  For a Feature with a `factory/<id>-<slug>` branch, also compare the branch with
  `main` (`git merge-base`, and its merged or open pull requests): a branch cut
  long ago, or one whose draft already merged, builds on stale code. See
  `diagnosing-a-build.md`.
  Lead with what you find, and read it again before you act on the issue.
- **List issues**: `gh api 'repos/{owner}/{repo}/issues?state=open&labels=<label>' --jq '[.[] | select(.pull_request | not) | {number, title, labels: [.labels[].name]}]'`.
  This endpoint returns pull requests too; the `select` drops them.
- **Search issues**: `gh api -X GET search/issues -f q='repo:{owner}/{repo} is:issue is:open <terms>' --jq '.items[] | "#\(.number) \(.title)"'`.
  The query needs `is:issue` or `is:pull-request`, or GitHub answers HTTP 422; `{owner}/{repo}` is not filled in inside `q`, so write the repo out.
- **Make an issue a sub-issue of a parent**: `gh api -X POST repos/{owner}/{repo}/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`.
  List them, one line each, with `gh api repos/{owner}/{repo}/issues/<parent>/sub_issues --jq '.[] | "#\(.number) \(.state) \(.title)"'`;
  without `--jq` it returns every sub-issue's whole body.
  A sub-issue is its parent Feature's Ticket: it builds only with the parent's Go, never on its own (`docs/ticket-contract.md`). Link work that should build separately with a blocking link or a mention instead.
- **Blocking**: GitHub's native issue dependencies:
  `gh api -X POST repos/{owner}/{repo}/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`.
  Read them with `gh api repos/{owner}/{repo}/issues/<n>/dependencies/blocked_by`.
  A ticket is unblocked when every blocker is closed.
  Nightjar reads only a Ticket's blockers: a Feature blocked by another Feature still builds at once. To make a Feature wait on another, block the Ticket that needs that work.
- **Comment on an issue**: `gh api -X POST repos/{owner}/{repo}/issues/<n>/comments -F body=@-`.
- **Apply / remove labels**: `gh api -X POST repos/{owner}/{repo}/issues/<n>/labels -f 'labels[]=<label>'`;
  remove one with `gh api -X DELETE repos/{owner}/{repo}/issues/<n>/labels/<label>`.
- **The Go's label**: `factory-go` here, the default in `src/signals.ts`; `factory.json`'s `signals` renames it in a repo that sets one.
- **Assign**: `gh api -X POST repos/{owner}/{repo}/issues/<n>/assignees -f 'assignees[]=<login>'`.
- **A refused write**: in a cloud session, the auto-mode classifier may refuse a `gh api` write the person asked for (creating an issue, assigning, the Go). Tell the person, and retry once they confirm. Never add a permission rule to get past it: the Go is the person's to give, and a rule would let an agent give it unasked.
- **Close**: `gh api -X PATCH repos/{owner}/{repo}/issues/<n> -f state=closed -f state_reason=completed`
  (`not_planned` for one ruled out).

## Pull requests

- **Open**: `gh api -X POST repos/{owner}/{repo}/pulls -f title='…' -f head=<branch> -f base=main -F body=@- -F draft=true`.
- **Read**: `gh api repos/{owner}/{repo}/pulls/<n>`, the diff with
  `gh api repos/{owner}/{repo}/pulls/<n> -H 'Accept: application/vnd.github.diff'`.
- **Before saying what a pull request needs**, read it again: `gh api repos/{owner}/{repo}/pulls/<n> --jq '"\(.state) merged=\(.merged_at != null) draft=\(.draft)"'`. The person may have merged or closed it since.
- **Edit**: `gh api -X PATCH repos/{owner}/{repo}/pulls/<n> -F body=@-`.
- **Comment**: as on an issue, `repos/{owner}/{repo}/issues/<n>/comments`.
- **Mark ready for review**: GraphQL only on GitHub. In a cloud session use
  `gh api -X POST repos/{owner}/{repo}/pulls/<n>/ccr/ready_for_review`; on your own
  machine `gh pr ready <n>` works.
- A ticket is done when the pull request whose body says `Closes #<ticket>` is
  merged.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues:

- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: the issue calls above, with the PR's number.

GitHub shares one number space across issues and PRs, so a bare `#42` may be
either: `gh api repos/{owner}/{repo}/issues/42` answers for both, and carries a
`pull_request` key when it is one.

## When a skill says "publish to the issue tracker"

Create a GitHub issue, as **Create an issue** above. A spec is a Feature, so it
gets no Signal label, even where the skill says to apply `ready-for-agent`: the
person gives it the Go. Only its Tickets carry `ready-for-agent`.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body.
- **Child ticket**: a sub-issue of the map (see **Make an issue a sub-issue of a parent**), labelled `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's native issue dependencies, as **Blocking** above.
- **Frontier query**: the map's open sub-issues with no open blocker (`issue_dependencies_summary.blocked_by` is 0) and no assignee; first in map order wins.
- **Claim**: assign the ticket to yourself (**Assign** above), the session's first write.
- **Resolve**: comment the answer, close the issue, then append a context pointer (gist + link) to the map's Decisions-so-far.
