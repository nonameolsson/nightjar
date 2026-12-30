# The Settings page

The **Settings** page of [`nightjar ui`](reference/cli.md#nightjar-ui) (`/settings`) shows what Nightjar runs with here, and lets you change it.

![The Settings page of nightjar ui, open on Your settings](https://nonameolsson.github.io/nightjar/pictures/settings.png)

It has three tabs:

| Tab | Whom a change is for | How you change it |
| --- | --- | --- |
| **Your settings** | Only you, in every repo | **Save** writes your own file at once |
| **Repo settings** | Everyone in this repo | **Save** opens [a draft pull request](#change-repo-settings) |
| **Notifications** | Only this device | [One button](#turn-on-notifications), at once |

Each tab says where its settings are kept, and when a change counts. A tab says **not saved** while it holds a change you have not saved.

## Change your settings

**Your settings** lists every key of [your own settings](settings.md), with its value, its default and what it does. To change them:

1. Change the fields you want. Clear a field to go back to its default.
2. Read the list of changes beside **Save**, such as "Daily limit $60 → $80".
3. Press **Save**. Nothing is saved before that.
4. Press **Undo** to put back the values from before. The page offers it until you save again or leave.

A running Nightjar picks up some keys by itself, and needs a restart for others ([When a change counts](settings.md#when-a-change-counts)). If the run uses another value than the page shows, a note beside the setting says why. Either the run needs a restart, or it was started with a flag that wins, such as [`--parallel 3`](reference/cli.md#nightjar-build).

### If you cannot save your settings


- **A value is not allowed.** What the setting needs shows under its field.
- **The file changed since the page was drawn.** Press **Reload**, then make your change again.
- **The file does not load.** The page shows what is wrong in place of the fields.
- **You are on your phone.** Only limits and pace have fields there ([What your phone can change](phone.md#what-your-phone-can-change)).
- **It is `app`.** Change it with [`nightjar app`](reference/cli.md#nightjar-app). When `NIGHTJAR_APP_ID` and `NIGHTJAR_APP_KEY_FILE` are set, they win.

## Change Repo settings

The **Repo settings** tab holds what your [`factory.json`](configure.md) sets for everyone who works in the repo. The page saves a change as a draft pull request, so your team can review it like any code.

1. Change the fields you want. Clear a field to take the key out of the file.
2. Read the list of changes beside **Save as a draft pull request**. To drop them all, press **Discard changes**.
3. Press **Save as a draft pull request**. The page then links to the pull request, which lists each key with its old and new value.
4. Review the pull request and merge it.
5. Pull in the checkout Nightjar runs in, and restart a running Nightjar.

Your checkout does not change. Nightjar makes the change on a new branch, whose name starts with `nightjar-settings/`. It never fixes, publishes or builds on that pull request.

### While the pull request is open

To change more, use the same fields:

- The fields show the pull request's values. One that it changes says "changed in #7", with your base branch's value beside it.
- The button reads **Save to pull request #7**. Each save adds one commit to that pull request.
- The pull request's description lists every key that differs from your base branch. What you wrote around that list stays.

### After the merge

The page says "Merged, not in use here yet", with the two steps left for you:

1. Pull in the checkout Nightjar runs in.
2. Restart a running Nightjar. It reads `factory.json` only when it starts.

The note goes away once you have done both.

If you close the pull request without merging it, your next save opens a new one.

### What has a field

You can change these on the page:

- [`check`](reference/factory-json.md#check), [`quickCheck`](reference/factory-json.md#quickcheck), [`setup`](reference/factory-json.md#setup) and [`allowedCommands`](reference/factory-json.md#allowedcommands), one command on each line
- [`model`](reference/factory-json.md#model) and [`effort`](reference/factory-json.md#effort)
- each key of [`limits`](reference/factory-json.md#limits)
- a switch for [`review`](reference/factory-json.md#review), [`preflight`](reference/factory-json.md#preflight), [`verifier`](reference/factory-json.md#verifier), [`pullChecks`](reference/factory-json.md#pullchecks), [`conflicts`](reference/factory-json.md#conflicts) and [`publish`](reference/factory-json.md#publish), which keeps their other keys

The other keys your file sets are listed under **Read-only here**, each linked to what it does. To change one, edit the file and commit it.

### If you cannot save Repo settings


- **Someone else pushed to the settings pull request.** Nightjar never writes over their work, so the page has no fields. Go on in the pull request, or merge or close it first.
- **The page cannot read the pull request's branch.** It shows what git said. Reload the page to try again.
- **The Code host does not answer.** The page says so, and shows the pull request as it last read it. Reload the page to try again.
- **A value is not allowed.** The reason shows under its field.
- **The base branch has another value than the page.** Pull first and press **Reload**, which drops the changes you had not saved. Then make your change again.
- **The open pull request has another value than the page.** Press **Reload**, then make your change again.
- **The push or the pull request is refused.** The page shows what git or your Code host said. If the branch was pushed first, the page names it, so you can open the pull request yourself.
- **You are on your phone.** Repo settings are read-only there, as they hold the commands Nightjar runs ([What your phone can change](phone.md#what-your-phone-can-change)).

## Turn on Notifications

A **Notification** is a short message Nightjar sends to your phone or computer, also while the page is closed. Turn it on once on each device you want it on:

1. Open **Settings** on that device and pick the **Notifications** tab.
2. Press **Notify me on this device**, and allow it when your browser asks. It asks only after you press.
3. Press **Send a test**. A Notification arrives in a few seconds.
4. Tap it to open the page.

The tab then says that Notifications are on for this device. That holds after a reload, and after you start [`nightjar ui`](reference/cli.md#nightjar-ui) again. You can turn on up to 10 devices.

Nightjar sends straight to the push service of your browser: Apple's, Google's, Mozilla's or Microsoft's. Each Notification is encrypted for your device, so that service cannot read it.

Nightjar keeps your devices, and the key it signs with, in `devices.json` beside [your own settings](settings.md). Only your own user can read that file. If you delete it, turn each device on again.

### If you cannot turn it on, or no test arrives

- **Your browser refuses Notifications.** Allow them for this page in the browser's own settings, then press the button again.
- **The browser cannot turn them on from this page.** On another device than the one Nightjar runs on, the page needs a secure address ([Open the page on your phone](phone.md)). On an iPhone, add the page to your Home Screen and open it from there.
- **The test was not sent.** The reason stands under the button: the push service refused it, or could not be reached.
- **The push service no longer knows this device.** Nightjar takes the device off its list. Press **Notify me on this device** again.
- **The test was sent, but nothing shows.** Check that your phone or computer lets the browser show Notifications, and that no Focus or Do Not Disturb is on.

Next: [Your own settings](settings.md)
