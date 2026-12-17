# GitHub For You

A Chrome extension that gives GitHub a For You feed. It learns what you're into from the repos you star, the repos you own and the people you follow, then shows useful, rising repos you probably haven't seen. You can browse them as a card grid or as full-screen Reels.

![The feed and the "Your taste" panel](docs/feed.png)

![Reels: one repo per screen, built around the best visual from its README](docs/reels.jpg)

## Install

It isn't on the Chrome Web Store, so you load it as an unpacked extension. This works in Chrome, Chromium, Edge and Brave.

1. Download this repo: **Code → Download ZIP** and unzip it, or `git clone https://github.com/tms-h/github-fyp`.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the folder that contains `manifest.json`.
4. A **GitHub For You** tab opens. Visit [github.com](https://github.com) while logged in: your username is picked up automatically and the first feed builds in about 15 seconds.

If you'd rather not visit github.com, type your username into **Account → GitHub username** on the feed page and click **Save**.

### Optional: add a token (recommended)

Without a token, GitHub allows about 60 API requests an hour, so each batch is small. With one you get bigger, fresher batches, and the **Star** button stars in place.

1. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new).
   - **Repository access:** *Public repositories*.
   - **Account permissions → Starring:** *Read and write*. This is only needed for the in-place Star button.
2. Open the feed page (toolbar icon → **Grid & tune**), paste the token under **Account → Access token**, then click **Save**.

The token is kept in this browser's local extension storage. It isn't synced, it's only sent to `api.github.com`, and the page never shows it again after you save it. **Remove token** deletes it.

## Where it shows up

- **Toolbar icon → Reels**: full screen, one repo at a time. Scroll, or use the keys: `↑` `↓` next and previous, `←` `→` photos, `L` like (or double-click), `S` star, `N` not for me, `R` README, `O` open.
- **Grid & tune** (top right of Reels): the card feed, plus the *Your taste* panel. Mute a topic with ×, add interests, and set the account and feed options.
- **github.com dashboard**: a "For you" strip on Home, a **For you** item in the left menu for the full feed, and a button to collapse the left sidebar. You can turn this off with *Show on the github.com dashboard*.

## How it picks repos

- **Profile:** topics, languages and description keywords from your ~300 most recent stars (recent ones count more) and your own repos. Mega-repos everyone stars and one-off topics count less.
- **Candidates** (refreshed every 4 hours): GitHub searches for each interest (established gems and new risers), new repos in your languages, a keyword search, overall trending, and what a sample of people you follow starred lately.
- **Ranking:** relevance plus quality (stars, star velocity, recent activity, license, website), with penalties for huge well-known repos, awesome-lists, likely bought stars, spam, and repos you've already been shown. Results are interleaved so no single topic, owner or language takes over.
- **Feedback:** *Like* and *Star* boost a repo's topics, and *Not for me* lowers them. In Reels, staying on a repo for 9 s or more is a small boost, and flicking past in under 1.5 s is a small nudge down. Reactions can be undone, and *Forget my reactions* resets them all.
- **Visuals** come from the raw README on `raw.githubusercontent.com`, which uses no API quota. Badges, logos and avatars are skipped, and the result is cached for a week.

## Permissions

| Permission | Why |
|---|---|
| `storage` | Your settings, profile, candidate pool and reactions, all in `chrome.storage.local` |
| `alarms` | Refreshes the candidate pool every 4 hours |
| `api.github.com` | Your stars, repos and follows, plus the searches |
| `raw.githubusercontent.com` | README text, to find each repo's demo images |
| Content script on `github.com` | The "For you" strip and menu item on your dashboard |

Nothing is sent anywhere else, apart from loading the images that READMEs link to.

## Development

There's no build step. Edit the files, then click the reload icon on the extension in `chrome://extensions`. `engine.js` (profile, discovery, ranking) has no `chrome.*` calls, so you can import it and test it under plain Node.
