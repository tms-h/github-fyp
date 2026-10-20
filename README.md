# GitHub For You

A For You feed for GitHub. It learns what you're into from your stars, your own repos and the people you follow,
then surfaces useful, rising repos you probably haven't seen.

## Install
1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → pick this folder.
2. Visit github.com while logged in. Your username is picked up automatically and the first feed builds in ~15s.
3. Optional: click the toolbar icon → **Account** → paste a [fine-grained token](https://github.com/settings/personal-access-tokens/new)
   (public repos, read-only; add the *Starring* permission for the in-place Star button). This gives much bigger, fresher batches.

## Where it shows up
- **Toolbar icon → Reels**: full-screen, one repo per screen, built around the best visual from its README
  (demo GIF/video/screenshots, swipeable when there are several). Scroll or use the keyboard:
  `↑↓` next/prev, `←→` photos, `L` like (or double-click), `S` star, `N` not for me, `R` README, `O` open.
- **github.com dashboard**: a "For you" strip on Home, a **For you** item in the left nav for the full feed,
  and a collapse toggle for the left sidebar. Click a card's image to jump into Reels at that repo.
- **Grid & tune page**: the card feed plus the *Your taste* panel (mute topics, add interests, toggles).

## How it picks repos
- **Profile**: topics, languages and description keywords from your ~300 most recent stars (recent count more) and your repos.
  Mega-repos everyone stars and one-off topics are discounted.
- **Candidates** (refreshed every 4h): GitHub searches per interest (established gems + new risers), new repos in your
  languages, a keyword search, overall trending, and what a sample of people you follow have starred lately.
- **Ranking**: relevance + quality (stars, star velocity, recent activity, license/website) with penalties for
  huge well-known repos, awesome-lists, likely bought stars, spam and repos you've already been shown.
  Results are interleaved so one topic/owner/language can't dominate.
- **Feedback**: *Like* / *Star* boost a repo's topics, *Not for me* lowers them. In Reels, how long you watch counts too:
  lingering 9s+ is a small boost, flicking past in under 1.5s a small nudge down. Reels re-rank every few repos, so the
  feed adapts mid-session. Explicit reactions are undoable, and *Forget my reactions* resets everything.
- **Visuals** come from the raw README on `raw.githubusercontent.com` (no API quota), skipping badges, logos,
  avatars and store/award banners; cached for a week.

All state lives in `chrome.storage.local`; network traffic goes to `api.github.com` and `raw.githubusercontent.com`, plus whatever image hosts READMEs link to.

After editing the code, hit the reload icon on the extension in `chrome://extensions`.
