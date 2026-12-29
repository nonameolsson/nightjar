# The Nightjar App

Give Nightjar its own name on GitHub, so that you get notified of its work and can approve its pull requests.

Without the App, Nightjar uses your own `gh` login, so GitHub sees its comments and draft pull requests as yours. GitHub does not notify you of your own work, and you can't approve a pull request you opened.

A **Nightjar App** fixes that. It is a GitHub App that you or your organization own, and Nightjar uses it instead of your login. [`nightjar app`](reference/cli.md#nightjar-app) makes one for you ([Set it up on your laptop](#set-it-up-on-your-laptop)).

> [!NOTE]
> You don't have to use the App. It works on GitHub only, not on Azure DevOps.

## What changes on GitHub

- **Nightjar has its own name.** Its comments, labels and drafts come from the App's bot, such as `nightjar-ann[bot]`.
- **GitHub notifies you.** Nightjar asks for your review when it opens a draft, and again when the draft becomes ready for review. When a Feature waits on you, Nightjar's comment mentions you with an `@`.
- **You can approve the draft, or request changes on it.** A request for changes starts a [Feedback round](learn/talk-back.md), in which Nightjar answers your review.
- **Your comments stop automatic changes.** After you comment on a draft or review it, Nightjar no longer fixes its red checks or publishes it by itself. It leaves that draft to you.
- **You and Nightjar no longer share a rate limit.** Nightjar's calls to GitHub don't use up yours.

### What stays the same

- **You still give the Go.** Assign the Feature to yourself and add [`factory-go`](reference/signals.md#factory-go) ([The Go](the-go.md)). GitHub can't assign an issue to an App.
- **A run still builds one person's Features.** With the App you must say whose: set `assignee` in your `config.json` ([Your own settings](settings.md)). Nightjar refuses to start without it.
- **Nightjar trusts the same people**: those with write access, or your `trusted` list.
- **Your commits keep your git name and signing key.** Only the push goes through the App ([How the push signs in](#how-the-push-signs-in)).
- **A Feature keeps its history.** The Status note is the comment where Nightjar tells you how a Feature is going. The App can't edit one that Nightjar wrote under your name, so it posts a new note and copies the earlier runs into it.

## Set it up on your laptop

1. Run [`nightjar app`](reference/cli.md#nightjar-app). It prints the address of a page on your own machine, `http://127.0.0.1:4547`.

   To use another port, add `--port`.
2. Open the page and choose **Create the App on GitHub**.
3. On GitHub, pick the App's name, then choose **Create GitHub App**. Nightjar's comments appear under this name, and it must be unique on GitHub.
4. GitHub sends you back to the page, and Nightjar saves the App's private key in your Nightjar config folder, where only you can read it. It also adds the App to `~/.config/nightjar/config.json`:

   ```json not factory.json: your own settings, config.json
   {
   	"assignee": "ann",
   	"app": { "id": 123456, "keyFile": "/Users/ann/.config/nightjar/app-123456.pem" }
   }
   ```

5. Open the install link that the page shows. Pick your account, then the repos that Nightjar builds in.
6. Give the App [Nightjar's logo](#give-it-nightjars-logo), if you like. The page has it ready to download.
7. If `config.json` has no `assignee`, add your GitHub login there. [`nightjar app`](reference/cli.md#nightjar-app) tells you when it is missing.
8. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) to check it all ([What doctor checks](#what-doctor-checks)).

The App can read and write issues, pull requests and your code (GitHub calls it contents). It can read checks, commit statuses, Actions and metadata. It uses no webhook.

The App's ID and key never go in `factory.json` or the repo. Everyone who clones the repo has their own setup.

### If something goes wrong

- **The page shows an error.** Nightjar has saved nothing, so choose **Start again**. If GitHub had already made the App, delete it first, under **Settings → Developer settings → GitHub Apps**.
- **You want to stop.** Press Ctrl-C in the terminal. The page closes.
- **Nightjar says you have an App already.** To replace it, run [`nightjar app --replace`](reference/cli.md#nightjar-app). The old App stays on GitHub and its key stays on your disk, so delete both yourself.

### Without `nightjar app`

You can make the App by hand, too.

1. On GitHub, open **Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Under **Webhook**, clear **Active**.
3. Under **Repository permissions**, set **Contents**, **Issues** and **Pull requests** to **Read and write**.
4. Set **Actions**, **Checks** and **Commit statuses** to **Read-only**. Leave every other permission at **No access**.
5. Create the App and note its **App ID**.
6. Choose **Generate a private key**. Save the key where only you can read it (`chmod 600`).
7. Install the App on the repos that Nightjar builds in.
8. Add `app` and `assignee` to your `config.json`, as in the example above.

## Set it up on a company server

An organization makes one App for its server, so the whole company shares one bot.

1. Have an admin of the organization run [`nightjar app --org acme`](reference/cli.md#nightjar-app), with your organization's name in place of `acme`.

   To run it on the server itself, first forward the page's port to your laptop with `ssh -L 4547:127.0.0.1:4547 server`. Then open `http://127.0.0.1:4547` in your laptop's browser.

2. Open the install link that the page shows, and install the App on the repos that Nightjar builds in.
3. Put the key on the server, where only the user that runs Nightjar can read it (`chmod 600`). If you copied it from another machine, delete the copy there.
4. Tell Nightjar about the App. Use the `app` key in that user's `config.json`, or set these two variables for the service:

   ```sh
   NIGHTJAR_APP_ID=123456
   NIGHTJAR_APP_KEY_FILE=/srv/nightjar/app.pem
   ```

   Set both or neither. They win over `config.json`.

5. Set `assignee` in that user's `config.json`: the person whose Features the server builds.
6. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) as that user.

### The server's commits

The App does not write the commits. Nightjar commits with the server's own git settings: `user.name`, `user.email` and `user.signingkey`.

**To show the bot as the author**, set `user.email` to `<bot-id>+<slug>[bot]@users.noreply.github.com`. The `<bot-id>` is not the App ID. Look it up:

```bash
gh api '/users/<slug>[bot]' --jq .id
```

**If your repo requires signed commits**, set `commit.gpgsign` to `true` on the server. Use a GPG or SSH key that you have added to the GitHub account with the commits' email address. [`nightjar doctor`](reference/cli.md#nightjar-doctor) fails its `git signing` line when the repo requires signing and git can't sign. It can only see the rules that GitHub shows to the App.

### One owner per run

A run on the server builds one person's Features: those of the `assignee` in `config.json`. It leaves everyone else's alone. Building many people's Features from one server is planned in [#376](https://github.com/nonameolsson/nightjar/issues/376).

## Change how it looks on GitHub

Your App's settings are on GitHub, under **Settings → Developer settings → GitHub Apps**. For an organization's App, start from the organization's own **Settings**. Choose **Edit** next to the App.

### Give it Nightjar's logo

Without a logo, GitHub shows the owner's picture beside the App's comments, so they are easy to mistake for the owner's own. [`nightjar app`](reference/cli.md#nightjar-app) can't set the logo for you, because GitHub only takes it by hand.

1. Save [Nightjar's logo](https://nonameolsson.github.io/nightjar/nightjar-logo.png) to your computer, or use a picture of your own.
2. In the App's settings, find **Display information** and choose **Upload a logo**.
3. Choose **Set new avatar**.

### Rename it

Stop Nightjar before you rename the App. Nightjar reads the App's name when it starts, and uses it to recognize its own comments. If it keeps running, it can take them for a person's.

1. Stop every run, and [`nightjar ui`](reference/cli.md#nightjar-ui) if it is open.
2. In the App's settings, change **GitHub App name** and choose **Save changes**.
3. If your server's commits [show the bot as the author](#the-servers-commits), change `<slug>` in `user.email` there.
4. Start Nightjar again.

You don't have to change `config.json`. It holds the App's ID, which stays the same.

## How the push signs in

With the App set up, Nightjar pushes with the App's token, not with your git credentials. If GitHub refuses the token, the push fails. Nightjar never tries again as you.

- **Your `origin` does not matter.** Nightjar always pushes to `https://github.com/<owner>/<repo>.git`, even when `origin` uses SSH.
- **A git rule can block the push.** An `insteadOf` or `pushInsteadOf` rule in your git config can send GitHub addresses to SSH, which would use your key. Nightjar then refuses to push, and the build fails with that reason.

  Remove the rule, or limit it to other hosts.
- **The token is never saved.** Nightjar passes it to git for that one push. It is in no remote URL and no git config file.
- **When GitHub refuses the token**, check that the App is installed on the repo with write access to its contents.

Without the App, Nightjar pushes to `origin` with your own git credentials.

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

Nightjar signs in to GitHub with a token that lasts an hour, and renews it 10 minutes before it expires. If it can't get one, it never uses your `gh` login instead.

- **At the start of a run**, Nightjar refuses to start and says why: the key is missing or unreadable, the App is not installed on the repo, or GitHub refused.
- **In the middle of a run**, the build stops, and the Go goes back on the Feature. The run tries the Feature again later ([Troubleshooting](troubleshooting.md)).

Next: [Workflows](workflows.md)
