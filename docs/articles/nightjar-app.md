# The Nightjar App

Without setup, Nightjar makes every GitHub call through your own `gh` login, so its comments, labels and draft pull requests are yours. GitHub does not notify you of your own acts, and you cannot approve a pull request you opened. A **Nightjar App** fixes that: it is a GitHub App that you or your organization own, and Nightjar acts through it instead of your login. [`nightjar app`](reference/cli.md#nightjar-app) makes one for you ([Set it up on your laptop](#set-it-up-on-your-laptop)).

With the App set up, every GitHub read and write of a run goes through it: the Tracker, the Code host, [`nightjar ui`](reference/cli.md#nightjar-ui) and [`nightjar intake`](reference/cli.md#nightjar-intake). Nightjar uses a short-lived token for each repo, never your login. Without it, nothing changes. The App is for GitHub only; Azure DevOps is unchanged.

## What changes on GitHub

- Comments, labels and drafts read as the App's bot, such as `nightjar-ann[bot]`, not as you. Each comment still ends with Nightjar's footer.
- Your own comments and reviews on a draft now count as a person engaging, as anyone else's do, so Publish and the Pull-check fix leave that draft to you. Nightjar's are the bot's.
- You can approve the bot's draft, and your request for changes on it starts a Feedback round, as another trusted reviewer's does.
- GitHub notifies you, as the bot's acts are not yours. Nightjar asks you for a review when it opens a draft, and asks again when Publish takes the draft out of draft, which GitHub shows in your inbox and on GitHub Mobile. The comment it posts when a Feature waits on you opens with an `@` mention of you. The Status note never mentions anyone, as GitHub does not notify of an edit. A refused review request is said in the run's output and written to the Feature's Logbook, and the build goes on. Without the App, Nightjar acts as you and does neither: GitHub refuses a review request to a pull request's author.
- A Feature whose Status note Nightjar wrote as you before the App keeps its history. The App finds that note by its hidden marker and the footer, posts a note of its own that carries over its Earlier runs, and never edits yours. Each later write edits the App's note.
- You still give the Go: assign the Feature to yourself and add [`factory-go`](reference/signals.md#factory-go) ([The Go](the-go.md)). GitHub cannot assign an issue to an App.
- A run still builds one person's Features: `assignee` in your `config.json` ([Your own settings](settings.md)). With the App it is needed, as the bot is no person: without it a run, `doctor` and [`nightjar ui`](reference/cli.md#nightjar-ui) refuse and say to set it.
- Trust is unchanged: people with write access, or your `trusted` list. The App is never trusted as a person.
- Your commits keep your git name and signing key. The push goes through the App ([How the push signs in](#how-the-push-signs-in)).
- Your browser and Nightjar no longer share one rate limit.

## Set it up on your laptop

1. Run [`nightjar app`](reference/cli.md#nightjar-app). It serves a page on `http://127.0.0.1:4547` (`--port` picks another port), and says so. [`nightjar init`](reference/cli.md#nightjar-init) offers it at the end of a setup on GitHub.
2. Open the page, and choose **Create the App on GitHub**. The page sends GitHub the App's manifest: read and write on issues, pull requests and contents, read on checks, commit statuses, Actions and metadata, and no webhook.
3. GitHub shows the App before it makes it, under a name such as `nightjar-3fa2c1`. Change the name if you like, as each App's name is unique on GitHub, then choose **Create GitHub App**.
4. GitHub sends you back to the page. Nightjar fetches the App's private key, saves it in your Nightjar config folder as `app-<ID>.pem`, readable only by you, and writes the App to your `~/.config/nightjar/config.json` (it keeps your other settings):

   ```json not factory.json: your own settings, config.json
   {
   	"assignee": "ann",
   	"app": { "id": 123456, "keyFile": "/Users/ann/.config/nightjar/app-123456.pem" }
   }
   ```

5. The page and the terminal give you the App's install link. Open it, pick your account, and choose the repos Nightjar builds in.
6. If `config.json` has no `assignee`, add your GitHub login, as above. [`nightjar app`](reference/cli.md#nightjar-app) tells you when it is missing.
7. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor). Its App lines are below.

[`nightjar app`](reference/cli.md#nightjar-app) refuses when your `config.json` names an App already. To make a new one in its place, run [`nightjar app --replace`](reference/cli.md#nightjar-app). The old App stays on GitHub, and its key stays on disk; delete them yourself if you no longer want them.

The page takes GitHub's answer once. If something goes wrong, such as a link that was used already, or GitHub refusing to give the key, the page and the terminal say why, Nightjar writes nothing, and **Start again** makes a new try. If GitHub had already made the App by then, delete it under **Settings → Developer settings → GitHub Apps** first. Ctrl-C stops [`nightjar app`](reference/cli.md#nightjar-app) without making anything.

The App's ID and key never go in `factory.json` or the repo, so everyone who clones the repo keeps their own setup.

### Without `nightjar app`

You can make the App by hand, too. On GitHub, open **Settings → Developer settings → GitHub Apps → New GitHub App**. Under **Webhook**, clear **Active**. Under **Repository permissions**, set **Contents**, **Issues** and **Pull requests** to **Read and write**. Set **Actions**, **Checks** and **Commit statuses** to **Read-only**. Leave every other permission at **No access**. Create it, note its **App ID**, and choose **Generate a private key**. Save the key where only you can read it (`chmod 600`), install the App, and write `app` to `config.json` as above.

## Set it up on a company server

An organization makes one App for its server, so the whole company reads as one bot:

1. An admin of the organization runs [`nightjar app --org acme`](reference/cli.md#nightjar-app), which makes the App under the organization `acme` rather than their own account. To run it on the server itself, forward its port to your laptop first (`ssh -L 4547:127.0.0.1:4547 server`), then open `http://127.0.0.1:4547` in your laptop's browser. The page lives on `127.0.0.1` alone.
2. The key must end up on the server, readable only by the user that runs Nightjar (`chmod 600`). If you ran [`nightjar app`](reference/cli.md#nightjar-app) elsewhere, copy the key there, and leave no copy behind.
3. Install the App on the organization's repos that Nightjar builds in, from the link [`nightjar app`](reference/cli.md#nightjar-app) gives.
4. Give the service's environment the App, or keep the `app` that [`nightjar app`](reference/cli.md#nightjar-app) wrote in that user's `config.json`:

   ```sh
   NIGHTJAR_APP_ID=123456
   NIGHTJAR_APP_KEY_FILE=/srv/nightjar/app.pem
   ```

   These two win over `config.json`'s `app`, and go as a pair: one without the other is a fault that names the missing one. The service's `config.json` still needs `assignee`, the person whose Features the server builds.
5. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) as that user.

### The server's commits

Commits keep the git identity and signing key the server is given, not the App's. A Nightjar App makes no commits of its own: Nightjar commits as whoever `git config user.name` and `user.email` name on the server, and signs with the key `user.signingkey` names. For commits that GitHub ties to the App's bot, set `user.email` to the bot's noreply address, `<bot-id>+<slug>[bot]@users.noreply.github.com`. The `<bot-id>` is the bot user's own id, not the App ID. Read it with `gh api '/users/<slug>[bot]' --jq .id`.

If the repo's branch rules (a ruleset, or classic branch protection) require signed commits, set `commit.gpgsign` to `true` on the server, with a key GitHub knows, such as a GPG or SSH key added to the account whose address the commits carry. [`nightjar doctor`](reference/cli.md#nightjar-doctor) reads those rules from GitHub, and when they require signing it fails the `git signing` line if git here is not set to sign or cannot sign (a locked or missing key), so a build does not stop at its first commit. A repo that does not require signed commits gets no failing line, whatever git does. A rule that GitHub does not show the App's token is counted as none.

### One owner per run

A run on the server still builds one person's Features: the `assignee` in the service's `config.json`. Features assigned to anyone else are not built by it. Building many people's Features from one run or server is a separate piece of work, [#376](https://github.com/nonameolsson/nightjar/issues/376); this Article does not repeat it.

## How the push signs in

With the App set up, the push of a Feature's branch, and of the screenshots Nightjar shows in its draft, signs in with the repo's installation token, not with git's own credentials:

- The push goes to `https://github.com/<owner>/<repo>.git`, whatever `origin` is. An `origin` that is an SSH remote would ignore the token and push with your SSH key.
- git applies your `url.<base>.insteadOf` and `pushInsteadOf` rules to that address too, so a rule such as `insteadOf = https://github.com/` that sends GitHub to SSH would push with your key. Nightjar reads those rules first, and refuses to push while one sends the address anywhere else: the build fails with that reason, and pushes nothing. Remove the rule, or scope it to other hosts.
- The token rides in git's environment as an `http.https://github.com/.extraHeader` for `github.com` alone, as Nightjar's Azure Repos push does for Azure DevOps. It is never written into a remote URL or a git config file, so no file in the checkout, the worktree or `~/.gitconfig` holds it.
- No credential helper runs for the push. If GitHub refuses the token, git cannot ask your login instead.
- A refused token fails the push, and says that GitHub refused the App's token, and that the App needs to be installed on the repo with write access to its contents. Nightjar does not push again as you.
- With no App, the push is as it was: `git push -u origin` with the credentials git has on the machine.

The token comes from the same source as every other call, so one that cannot be had stops the build as a passing fault, as [below](#when-a-token-cannot-be-had).

## What doctor checks

With an App set up, `doctor` adds these lines, and a run refuses to start while any of them fails:

| Line | What it says |
| --- | --- |
| `Nightjar App` | The App's ID, and where it was set: `config.json` or the two variables |
| `App key` | The key file is there, holds a private key, and only you can read it |
| `App login` | The bot Nightjar acts as, and whose Features it builds |
| `App installation` | The App is installed on each repo the run reaches; it fails a repo without it, with the link to install it |
| `App token` | GitHub gave a token for each repo, and until when |
| `App permissions` | Only a warning, and only when the App lacks a permission Nightjar needs: which ones, and where to add them |

The `Tracker` line then says `the Nightjar App as nightjar-ann[bot] on acme/widgets`.

## Add a permission the App lacks

An App keeps the permissions it was made with. When a newer Nightjar needs one more, [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns on its `App permissions` line. Without **Checks**, for example, Nightjar still builds, but it cannot read or fix the checks on its drafts.

1. Open the link in the warning. It is the App's **Permissions & events** page.
2. Under **Repository permissions**, set each one the warning names, then save.
3. GitHub asks you to approve the change for the App's installation, by email and under **Settings → Applications → Installed GitHub Apps**. Approve it.
4. Start Nightjar again, so it gets a token with the new permission.

## When a token cannot be had

Nightjar never falls back to your `gh` login while the App is set up. At the start, a run refuses and says why: the key is missing or unreadable, the App is not installed on the repo, or GitHub refused. In the middle of a run, a token GitHub refuses stops the build as a passing fault: the Go goes back on, and the run tries the Feature again later, by which time the App may work again ([Troubleshooting](troubleshooting.md)).

Each token lasts an hour, and Nightjar renews it 10 minutes before it expires, so a long build never uses an old one.

Next: [Workflows](workflows.md)
