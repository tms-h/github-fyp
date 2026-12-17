import * as E from './engine.js';

const HOUR = 36e5;
const PROFILE_TTL = 24 * HOUR;
const POOL_TTL = 4 * HOUR;
const SEEN_COOLDOWN = 30 * 60e3;

// Interests seeded once into a new install (tracked by settings.seeded), so removing one in the tune panel sticks.
// Empty on purpose: the profile comes from the user's own stars, repos and follows, and anything else is
// added from the tune page. A hard-coded list here pins someone else's taste on every new install.
const STARTER_INTERESTS = [];

const DEFAULTS = {
  settings: { token: '', login: '', interests: [], muted: [], mainstream: false, lists: false, english: true, dashboard: true },
  adj: { topics: {}, langs: {} },
  seen: {},
  acted: {},
  pool: [],
  poolAt: 0,
  profile: null,
  feed: [],
  status: {},
};

const get = async keys => {
  const got = await chrome.storage.local.get(keys);
  for (const k of keys) if (got[k] === undefined) got[k] = structuredClone(DEFAULTS[k]);
  got.settings &&= { ...DEFAULTS.settings, ...got.settings };
  return got;
};
const set = obj => chrome.storage.local.set(obj);

let building = null;
let followUp = null;

// Rebuild profile and/or candidate pool when stale. Single-flight so the dashboard and feed page share one build.
// A build reads its inputs (login, token, interests) when it starts, so a running build only answers plain
// staleness checks. A forced or top-up request that arrives mid-build may carry newer inputs, so it runs once
// more after the current build instead of being answered by it (requests that pile up meanwhile share that run).
function refresh(opts = {}) {
  if (!building) {
    building = build(opts).finally(() => { building = null; });
    return building;
  }
  if (!opts.force && !opts.topUp) return building;
  if (!followUp) {
    const o = { force: false, topUp: false };
    followUp = { o, run: building.then(() => { followUp = null; return refresh(o); }) };
  }
  followUp.o.force ||= !!opts.force;
  followUp.o.topUp ||= !!opts.topUp;
  return followUp.run;
}

async function build({ force = false, topUp = false }) {
  const { settings, profile, pool, poolAt, adj } = await get(['settings', 'profile', 'pool', 'poolAt', 'adj']);
  const client = E.makeClient(settings.token);
  const status = { at: Date.now() };
  let prof = profile;
  try {
    if (force || !prof || prof.login !== (settings.login || null) || Date.now() - prof.builtAt > PROFILE_TTL) {
      prof = await E.buildProfile(client, settings.login);
      await set({ profile: prof });
    }
    if (force || topUp || !pool.length || Date.now() - poolAt > POOL_TTL) {
      const d = await E.discover(client, prof, settings, adj);
      await set({ pool: E.mergePool(pool, d.repos), poolAt: Date.now() });
      if (d.rateLimited) status.rateLimited = d.rateLimited;
      if (d.errors.length) status.error = d.errors[0];
    }
    await rerank();
  } catch (e) {
    if (e instanceof E.RateLimitError) status.rateLimited = e.reset;
    else status.error = e.status === 404 ? `GitHub user "${settings.login}" not found` : e.status === 401 ? 'That token was rejected by GitHub' : e.message;
  }
  status.rate = client.rate;
  await set({ status });
}

async function rerank() {
  const s = await get(['settings', 'profile', 'pool', 'adj', 'seen', 'acted']);
  const feed = E.rank({ pool: s.pool, profile: s.profile, prefs: s.settings, adj: s.adj, seen: s.seen, acted: s.acted });
  await set({ feed, feedAt: Date.now() });
  return feed;
}

function summary(profile, settings, adj) {
  const T = E.topicWeights(profile, settings, adj);
  return {
    login: settings.login,
    hasToken: !!settings.token,
    stars: profile?.stars || 0,
    following: profile?.following?.length || 0,
    topics: Object.entries(T).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 24).map(([t]) => t),
    interests: settings.interests,
    muted: settings.muted,
    langs: Object.keys(profile?.langs || {}).slice(0, 6),
  };
}

const IMPLICIT = new Set(['open', 'dwell', 'skip']);

// README visuals, fetched from raw.githubusercontent.com (no API quota) and cached.
let mediaCache = null;
let mediaSave = null;
async function mediaFor(repo) {
  mediaCache ??= (await chrome.storage.local.get('media')).media || {};
  const hit = mediaCache[repo.id];
  if (hit && Date.now() - hit.at < 7 * 24 * HOUR) return hit.m;
  let m = [];
  for (const name of ['README.md', 'readme.md', 'README.MD', 'Readme.md', 'README.rst', 'README']) {
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${repo.full}/${repo.branch}/${name}`);
      if (res.ok) { m = E.extractMedia(await res.text(), repo); break; }
      if (res.status !== 404) break;
    } catch { break; }
  }
  mediaCache[repo.id] = { m, at: Date.now() };
  clearTimeout(mediaSave);
  mediaSave = setTimeout(() => {
    const entries = Object.entries(mediaCache).sort((a, b) => b[1].at - a[1].at).slice(0, 1500);
    mediaCache = Object.fromEntries(entries);
    set({ media: mediaCache });
  }, 1000);
  return m;
}

async function withMedia(repos, limit = 6) {
  const queue = [...repos];
  const worker = async () => { while (queue.length) { const r = queue.shift(); r.media = await mediaFor(r); } };
  await Promise.all(Array.from({ length: limit }, worker));
  return repos;
}

const handlers = {
  async feed({ offset = 0, limit = 10, reshuffle = false }) {
    let { feed, profile, poolAt } = await get(['feed', 'profile', 'poolAt']);
    const stale = !profile || !feed.length || Date.now() - poolAt > POOL_TTL;
    if (stale) await refresh();
    else if (reshuffle && offset === 0) await rerank();
    const s = await get(['feed', 'profile', 'settings', 'adj', 'status']);
    return { items: s.feed.slice(offset, offset + limit), total: s.feed.length, profile: summary(s.profile, s.settings, s.adj), status: s.status };
  },

  // Reels: re-ranks on every batch so reactions from a few seconds ago already shape what comes next.
  async next({ exclude = [], limit = 6, first = null }) {
    const s0 = await get(['profile', 'pool', 'poolAt']);
    if (!s0.profile || !s0.pool.length || Date.now() - s0.poolAt > POOL_TTL) await refresh();
    const feed = await rerank();
    const ex = new Set(exclude);
    const fresh = feed.filter(r => !ex.has(r.id));
    if (fresh.length < 40 && !building) refresh({ topUp: true });

    const cand = fresh.slice(0, limit * 2);
    if (first && !ex.has(first)) {
      const { pool } = await get(['pool']);
      const pick = feed.find(r => r.id === first) || pool.find(r => r.id === first);
      if (pick) cand.unshift({ ...pick, why: pick.why || 'From your feed', badges: pick.badges || [] });
    }
    await withMedia(cand);
    // Keep rank order, but let repos with something to look at go first in each batch.
    const [head, ...rest] = cand;
    const ordered = first ? [head, ...rest.filter(r => r.media.length), ...rest.filter(r => !r.media.length)] : [...cand.filter(r => r.media.length), ...cand.filter(r => !r.media.length)];
    const items = ordered.filter((r, i, a) => a.findIndex(x => x.id === r.id) === i).slice(0, limit);
    const st = await get(['profile', 'settings', 'adj', 'status']);
    return { items, remaining: fresh.length, profile: summary(st.profile, st.settings, st.adj), status: st.status };
  },

  async media({ id }) {
    const { feed, pool } = await get(['feed', 'pool']);
    const repo = feed.find(r => r.id === id) || pool.find(r => r.id === id);
    return repo ? { media: await mediaFor(repo) } : { media: [] };
  },

  async topUp() {
    await refresh({ topUp: true });
    return { ok: true };
  },

  async openReels({ start } = {}) {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`reels.html${start ? `?start=${start}` : ''}`) });
  },

  async seen({ ids }) {
    const { seen } = await get(['seen']);
    const now = Date.now();
    for (const id of ids) {
      const prev = seen[id];
      if (prev && now - prev.at < SEEN_COOLDOWN) continue;
      seen[id] = { n: (prev?.n || 0) + 1, at: now };
    }
    // Forget old impressions so the store doesn't grow forever.
    for (const [id, v] of Object.entries(seen)) if (now - v.at > 30 * 24 * HOUR) delete seen[id];
    await set({ seen });
  },

  async act({ id, kind }) {
    const s = await get(['feed', 'pool', 'acted', 'adj', 'settings']);
    const repo = s.feed.find(r => r.id === id) || s.pool.find(r => r.id === id) || s.acted[id]?.repo;
    if (!repo) return { ok: false };

    if (kind === 'undo') {
      const prev = s.acted[id];
      if (!prev) return { ok: true };
      delete s.acted[id];
      await set({ acted: s.acted, adj: E.applyDelta(s.adj, prev.delta, -1) });
      return { ok: true };
    }

    let starred = false;
    if (kind === 'star' && s.settings.token) {
      try { await E.makeClient(s.settings.token).put(`/user/starred/${repo.full}`); starred = true; } catch {}
    }
    const delta = E.feedbackDelta(repo, kind);
    const adj = delta ? E.applyDelta(s.adj, delta) : s.adj;
    // Implicit signals only nudge interests; they shouldn't pull the repo out of the feed.
    if (!IMPLICIT.has(kind)) s.acted[id] = { kind, at: Date.now(), delta, repo };
    await set({ acted: s.acted, adj });
    return { ok: true, starred };
  },

  async liked() {
    const { acted } = await get(['acted']);
    return Object.values(acted).filter(a => a.kind === 'like' || a.kind === 'star').sort((a, b) => b.at - a.at).map(a => ({ ...a.repo, why: a.kind === 'star' ? 'Starred from your feed' : 'You liked this' }));
  },

  async readme({ full }) {
    const { settings } = await get(['settings']);
    try {
      return { html: await E.makeClient(settings.token).get(`/repos/${full}/readme`, 'application/vnd.github.html+json') };
    } catch (e) {
      return { error: e instanceof E.RateLimitError ? 'Rate limited — add a token in settings' : 'No README' };
    }
  },

  async settings() {
    const { settings, profile, adj, status } = await get(['settings', 'profile', 'adj', 'status']);
    return { settings, profile: summary(profile, settings, adj), status };
  },

  async saveSettings({ patch }) {
    await updateSettings(s => ({ ...s, ...patch }));
    const rebuild = 'token' in patch || 'login' in patch;
    if (rebuild) { await set({ profile: null, poolAt: 0 }); await refresh({ force: true }); }
    else if ('interests' in patch) await refresh({ topUp: true }); // new interests need their own searches now
    else await rerank();
    return handlers.settings();
  },

  async rebuild() {
    await refresh({ force: true });
    return handlers.settings();
  },

  async reset() {
    await chrome.storage.local.remove(['adj', 'seen', 'acted', 'feed']);
    await rerank();
    return { ok: true };
  },

  async hello({ login }) {
    let adopted = false;
    const settings = await updateSettings(s => {
      if (!login || s.login) return s;
      adopted = true;
      return { ...s, login };
    });
    if (adopted) refresh({ force: true });
    return { dashboard: settings.dashboard };
  },

  async openFeed() {
    await chrome.tabs.create({ url: chrome.runtime.getURL('fyp.html') });
  },
};

// Handlers that read-modify-write storage run one at a time, so quick clicks can't overwrite each other.
const SERIAL = new Set(['act', 'seen', 'reset']);
let queue = Promise.resolve();
const serial = fn => (queue = queue.then(fn, fn));

// Every settings write is a read-modify-write of one object, so they share the same queue: otherwise the
// install seeding, the login picked up from github.com and a save from the tune page can overwrite each other.
const updateSettings = fn => serial(async () => {
  const { settings } = await get(['settings']);
  const next = fn(settings);
  if (next !== settings) await set({ settings: next });
  return next;
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const h = handlers[msg?.type];
  if (!h) return;
  const run = () => h(msg, sender);
  (SERIAL.has(msg.type) ? serial(run) : run()).then(reply, e => reply({ error: String(e?.message || e) }));
  return true;
});

chrome.action.onClicked.addListener(() => handlers.openReels());

async function seedInterests() {
  await updateSettings(s => {
    if (s.seeded) return s;
    const interests = [...new Set([...s.interests, ...STARTER_INTERESTS])].filter(t => !s.muted.includes(t));
    return { ...s, interests, seeded: true };
  });
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  chrome.alarms.create('refresh', { periodInMinutes: 240 });
  await seedInterests();
  if (reason === 'install') handlers.openFeed();
});
chrome.runtime.onStartup.addListener(() => chrome.alarms.create('refresh', { periodInMinutes: 240 }));
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'refresh') refresh(); });
