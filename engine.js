// Interest profile, candidate discovery and ranking.
// No chrome.* in here so it can run (and be tested) under plain node too.

const API = 'https://api.github.com';
const DAY = 864e5;

const GENERIC_TOPIC = /^(hacktoberfest\d*|awesome|github|open-?source|free|opensource-project|good-first-issue|resources|lists?|first-timers?|beginner-friendly|hacktoberfest-accepted|project|projects|template|example|demo|test|personal-website)$/;
const SPAM = /\b(crack(ed)?|keygen|cheats?|aimbot|wallhack|spoofer|executor|nulled|activator|unlocker|mod-?menu|free[\s-]?(robux|v-?bucks|download|premium)|license[\s-]?key|account[\s-]?generator|followers?[\s-]?bot|star[\s-]?bot)\b/i;
const LISTY = /^awesome|curated list|list of |collection of (awesome|resources|links)|interview questions|roadmap to/i;
// Topics so broad they say little about taste; they still count, just less.
const BROAD = new Set(`python javascript typescript react reactjs nodejs node java go golang rust cpp c csharp html css php ruby kotlin swift
api ai machine-learning deep-learning llm linux windows macos web webapp website frontend backend fullstack cli library framework
docker hacktoberfest open-source developer-tools tools programming coding software app npm pip`.split(/\s+/));
const CJK = /[぀-ヿ㐀-鿿가-힯]/g;
const STOP = new Set(`a an the and or for of to in on with by from your you yours is are be as at it its this that these those into via using use used uses
based simple simply fast faster modern written build builds built tool tools library lib framework app apps application project projects open source
self hosted free easy easily lightweight powerful small tiny new more most all any some can will just like also make makes made which when what how
other own my our we us not no very way get set one two support supports allows allow around about over under than then them their there here
code repo repository collection list awesome best official unofficial alternative version web using`.split(/\s+/));

export class RateLimitError extends Error {
  constructor(reset) { super('GitHub rate limit reached'); this.reset = reset; }
}

export function makeClient(token) {
  const rate = {};
  async function call(method, path, accept = 'application/vnd.github+json') {
    const headers = { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(API + path, { method, headers });
    const bucket = res.headers.get('x-ratelimit-resource');
    if (bucket) rate[bucket] = { remaining: +res.headers.get('x-ratelimit-remaining'), reset: +res.headers.get('x-ratelimit-reset') * 1000 };
    if ((res.status === 403 || res.status === 429) && (res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0')) {
      throw new RateLimitError(+res.headers.get('x-ratelimit-reset') * 1000);
    }
    if (!res.ok) { const e = new Error(`GitHub ${res.status} on ${path}`); e.status = res.status; throw e; }
    if (res.status === 204) return null;
    return accept.includes('html') ? res.text() : res.json();
  }
  return {
    rate,
    authed: !!token,
    get: (path, accept) => call('GET', path, accept),
    put: path => call('PUT', path),
  };
}

export function lite(r) {
  return {
    id: r.id,
    full: r.full_name,
    name: r.name,
    owner: r.owner.login,
    avatar: r.owner.avatar_url,
    desc: (r.description || '').trim(),
    topics: r.topics || [],
    lang: r.language || null,
    stars: r.stargazers_count,
    forks: r.forks_count,
    created: Date.parse(r.created_at),
    pushed: Date.parse(r.pushed_at),
    homepage: r.homepage || '',
    license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : null,
    archived: !!r.archived,
    fork: !!r.fork,
    branch: r.default_branch || 'main',
  };
}

export function keywords(text) {
  const words = (text || '').toLowerCase().match(/[a-z][a-z0-9+#-]{2,23}/g) || [];
  return [...new Set(words.map(w => w.replace(/-+$/, '')))].filter(w => w.length > 2 && !STOP.has(w));
}

const bump = (m, k, w) => { if (k) m[k] = (m[k] || 0) + w; };

function normalize(m, keep) {
  const top = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, keep);
  const max = top[0]?.[1] || 1;
  return Object.fromEntries(top.map(([k, v]) => [k, +(v / max).toFixed(3)]));
}

// Learns what you're into from your stars (recent ones count more) and your own repos.
export async function buildProfile(client, login) {
  const topics = {}, support = {}, langs = {}, words = {}, known = new Set();
  let following = [];
  const absorb = (r, w) => {
    if (known.has(r.id)) return;
    known.add(r.id);
    // Repos nearly everyone stars say little about personal taste.
    if (r.stargazers_count > 100000) w *= 0.35;
    const ts = (r.topics || []).filter(t => !GENERIC_TOPIC.test(t));
    // Split a repo's weight across its topics so one repo tagged with 20 topics can't flood the profile.
    for (const t of ts) { bump(topics, t, w / Math.sqrt(ts.length)); bump(support, t, 1); }
    bump(langs, r.language, w);
    for (const k of keywords(r.description)) bump(words, k, w);
  };

  if (login) {
    const u = encodeURIComponent(login);
    const first = await client.get(`/users/${u}/starred?per_page=100`);
    const pages = [first];
    if (first.length === 100) {
      const more = await Promise.allSettled([2, 3].map(p => client.get(`/users/${u}/starred?per_page=100&page=${p}`)));
      for (const p of more) if (p.status === 'fulfilled') pages.push(p.value);
    }
    let i = 0;
    for (const page of pages) for (const r of page) absorb(r, 1 / (1 + i++ / 80));

    const [own, fol] = await Promise.allSettled([
      client.get(`/users/${u}/repos?type=owner&sort=pushed&per_page=60`),
      client.get(`/users/${u}/following?per_page=100`),
    ]);
    if (own.status === 'fulfilled') for (const r of own.value) r.fork ? known.add(r.id) : absorb(r, 0.8);
    if (fol.status === 'fulfilled') following = fol.value.map(f => f.login);
  }

  // With enough history, a topic only counts once it shows up across at least two repos.
  if (known.size >= 15) for (const t of Object.keys(topics)) if (support[t] < 2) delete topics[t];
  const T = normalize(topics, 80);
  // Description words are a fallback signal for the many repos without topics; drop ones topics already cover.
  for (const t of Object.keys(T)) for (const part of t.split('-')) delete words[part];
  return {
    login: login || null,
    builtAt: Date.now(),
    topics: T,
    langs: normalize(langs, 12),
    words: normalize(Object.fromEntries(Object.entries(words).filter(([, v]) => v >= 1.2)), 40),
    known: [...known],
    following,
    stars: known.size,
  };
}

export function topicWeights(profile, prefs, adj) {
  const w = { ...(profile?.topics || {}) };
  for (const [t, d] of Object.entries(adj?.topics || {})) w[t] = (w[t] || 0) + d;
  for (const t of prefs.interests || []) w[t] = Math.max(w[t] || 0, 1);
  for (const t of prefs.muted || []) w[t] = -3;
  return w;
}

function langWeights(profile, adj) {
  const w = { ...(profile?.langs || {}) };
  for (const [l, d] of Object.entries(adj?.langs || {})) w[l] = (w[l] || 0) + d;
  return w;
}

// Efraimidis-Spirakis weighted sampling without replacement: favours strong interests but still explores.
function sample(entries, k) {
  return entries
    .map(([key, w]) => [key, Math.random() ** (1 / Math.max(w, 0.01))])
    .sort((a, b) => b[1] - a[1])
    .slice(0, k)
    .map(([key]) => key);
}

const isoDaysAgo = n => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

export function planQueries(profile, prefs, adj, authed) {
  const T = topicWeights(profile, prefs, adj);
  const L = langWeights(profile, adj);
  const positive = Object.entries(T).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 30);
  const qs = [];
  const add = (q, tag, page = 1) => qs.push({ q, tag, page });

  const pinned = (prefs.interests || []).filter(t => T[t] > 0);
  const topics = [...new Set([...sample(pinned.map(t => [t, 1]), authed ? 2 : 1), ...sample(positive, authed ? 6 : 3)])].slice(0, authed ? 6 : 3);
  for (const t of topics) {
    add(`topic:${t} stars:60..25000 pushed:>${isoDaysAgo(120)} archived:false`, { kind: 'topic', topic: t }, 1 + Math.floor(Math.random() * 3));
    add(`topic:${t} created:>${isoDaysAgo(150)} stars:>8 archived:false`, { kind: 'rising', topic: t });
  }
  const langs = sample(Object.entries(L).filter(([, w]) => w > 0.15), authed ? 2 : 1);
  for (const l of langs) add(`language:"${l}" created:>${isoDaysAgo(60)} stars:>30 archived:false`, { kind: 'lang', lang: l });

  const word = sample(Object.entries(profile?.words || {}).filter(([w]) => w.length > 3), 1)[0];
  if (word) add(`${word} in:name,description,topics stars:>80 pushed:>${isoDaysAgo(180)} archived:false`, { kind: 'word', word });

  add(`created:>${isoDaysAgo(21)} stars:>120 archived:false`, { kind: 'trending' });
  return qs.slice(0, authed ? 16 : 8);
}

async function pool(items, limit, fn) {
  const out = [];
  let i = 0;
  const worker = async () => { while (i < items.length) { const it = items[i++]; out.push(await fn(it)); } };
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

// Gathers fresh candidates: topic/language searches plus what people you follow have starred lately.
export async function discover(client, profile, prefs, adj) {
  const found = new Map();
  const errors = [];
  let rateLimited = null;
  const take = (r, src) => {
    if (!r || r.private) return;
    const prev = found.get(r.id);
    const entry = prev || { ...lite(r), src: [], friends: [] };
    if (src.friend) { if (!entry.friends.includes(src.friend)) entry.friends.push(src.friend); }
    else if (!entry.src.some(s => s.kind === src.kind && s.topic === src.topic)) entry.src.push(src);
    found.set(r.id, entry);
  };

  const queries = planQueries(profile, prefs, adj, client.authed);
  await pool(queries, 3, async ({ q, tag, page }) => {
    if (rateLimited) return;
    try {
      const res = await client.get(`/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=50&page=${page}`);
      for (const r of res.items || []) take(r, tag);
    } catch (e) {
      if (e instanceof RateLimitError) rateLimited = e.reset; else errors.push(e.message);
    }
  });

  const friends = sample((profile?.following || []).map(f => [f, 1]), client.authed ? 10 : 4);
  await pool(friends, 3, async f => {
    if (rateLimited) return;
    try {
      const repos = await client.get(`/users/${encodeURIComponent(f)}/starred?per_page=40`);
      for (const r of repos) take(r, { friend: f });
    } catch (e) {
      if (e instanceof RateLimitError) rateLimited = e.reset; else errors.push(e.message);
    }
  });

  return { repos: [...found.values()], errors, rateLimited, queries: queries.length };
}

export function mergePool(old, fresh, now = Date.now()) {
  const byId = new Map();
  for (const r of old || []) if (now - (r.found || 0) < 10 * DAY) byId.set(r.id, r);
  for (const r of fresh) {
    const prev = byId.get(r.id);
    if (prev) {
      r.src = [...prev.src, ...r.src.filter(s => !prev.src.some(p => p.kind === s.kind && p.topic === s.topic))].slice(-6);
      r.friends = [...new Set([...prev.friends, ...r.friends])];
    }
    byId.set(r.id, { ...r, found: now });
  }
  return [...byId.values()].sort((a, b) => b.found - a.found).slice(0, 2500);
}

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

export function score(r, ctx) {
  const { T, L, W, prefs, seen, now, hasSignal } = ctx;
  if (r.archived || r.fork || !r.desc || SPAM.test(`${r.name} ${r.desc}`)) return null;

  let pos = 1, neg = 0;
  const matched = [];
  for (const t of r.topics) {
    const w = T[t];
    if (!w) continue;
    const sw = BROAD.has(t) ? w * 0.45 : w;
    if (w > 0) { pos *= 1 - 0.75 * Math.min(sw, 1); matched.push([t, sw]); } else neg -= w;
  }
  let kw = 1;
  const matchedWords = [];
  for (const k of keywords(r.desc)) if (W[k]) { kw *= 1 - 0.3 * W[k]; matchedWords.push(k); }
  const langW = L[r.lang] || 0;
  let rel = (1 - pos) + 0.35 * clamp(langW, -1, 1) + 0.45 * (1 - kw) + 0.2 * Math.min(r.friends.length, 2);
  if (!hasSignal) rel = 0.3;
  rel -= neg;
  if (rel <= 0) return null;

  const age = Math.max((now - r.created) / DAY, 1);
  const vel = r.stars / Math.max(age, 14);
  const sincePush = (now - r.pushed) / DAY;
  const quality =
    0.32 * clamp(Math.log10(r.stars + 1) / 4.3) +
    0.3 * clamp(Math.log10(1 + vel * 5) / 2.4) +
    0.22 * (sincePush < 30 ? 1 : sincePush < 120 ? 0.7 : sincePush < 365 ? 0.35 : 0.05) +
    0.16 * ((r.homepage ? 0.35 : 0) + (r.license ? 0.35 : 0) + (r.topics.length ? 0.3 : 0));

  let f = 1;
  if (!prefs.mainstream) f *= r.stars > 60000 ? 0.45 : r.stars > 25000 ? 0.7 : 1;
  if (!prefs.lists && (LISTY.test(r.name) || LISTY.test(r.desc) || r.topics.includes('awesome-list'))) f *= 0.3;
  if (prefs.english !== false) {
    const cjk = (r.desc.match(CJK) || []).length;
    if (cjk / r.desc.length > 0.12) f *= 0.35;
  }
  if (hasSignal && rel < 0.12) f *= 0.5;
  // Bought stars: lots of stars, almost nobody forking, or throwaway-looking owner names.
  if ((r.stars > 300 && r.forks < r.stars * 0.012) || /\d{6,}/.test(r.owner)) f *= 0.35;
  f *= 0.7 ** (seen[r.id]?.n || 0);

  const s = (0.62 * Math.min(rel, 1.4) + 0.38 * quality) * f * (0.94 + Math.random() * 0.12);
  matched.sort((a, b) => b[1] - a[1]);
  return { s, rel, quality, vel, age, matched: matched.map(m => m[0]), matchedWords, langMatch: langW > 0.3 };
}

function explain(r, sc) {
  const badges = [];
  if (sc.age < 30) badges.push('New');
  if (sc.vel >= 4 && sc.age < 200) badges.push('Rising');
  if (r.stars < 1500 && sc.quality > 0.5) badges.push('Hidden gem');

  let why;
  if (r.friends.length) {
    const names = r.friends.slice(0, 2).map(f => '@' + f).join(' and ');
    why = `Starred by ${names}${r.friends.length > 2 ? ` +${r.friends.length - 2}` : ''}`;
  } else if (sc.matched.length) {
    why = `Because you're into ${sc.matched.slice(0, 2).map(t => '#' + t).join(', ')}`;
  } else if (sc.matchedWords.length) {
    why = `Related to ${sc.matchedWords.slice(0, 2).join(', ')} stuff you star`;
  } else if (sc.langMatch && r.lang) {
    why = `Picking up steam in ${r.lang}`;
  } else {
    why = 'Trending on GitHub';
  }
  return { why, badges };
}

// Returns the full ordered feed, interleaved so one topic/owner/language doesn't dominate.
export function rank({ pool, profile, prefs, adj, seen = {}, acted = {}, now = Date.now() }) {
  const known = new Set(profile?.known || []);
  const T = topicWeights(profile, prefs, adj);
  const ctx = {
    T,
    L: langWeights(profile, adj),
    W: profile?.words || {},
    prefs,
    seen,
    now,
    hasSignal: Object.values(T).some(w => w > 0),
  };

  const scored = [];
  for (const r of pool) {
    if (known.has(r.id) || acted[r.id]) continue;
    const sc = score(r, ctx);
    if (!sc) continue;
    const primary = sc.matched[0] || r.topics[0] || r.lang || '?';
    scored.push({ r, sc, primary });
  }
  scored.sort((a, b) => b.sc.s - a.sc.s);

  const cand = scored.slice(0, 500);
  const out = [];
  const used = { topic: {}, owner: {}, lang: {} };
  while (cand.length) {
    let best = 0, bestS = -1;
    for (let i = 0; i < Math.min(cand.length, 50); i++) {
      const c = cand[i];
      const s = c.sc.s * 0.8 ** (used.topic[c.primary] || 0) * 0.35 ** (used.owner[c.r.owner] || 0) * 0.93 ** (used.lang[c.r.lang] || 0);
      if (s > bestS) { bestS = s; best = i; }
    }
    const [c] = cand.splice(best, 1);
    bump(used.topic, c.primary, 1);
    bump(used.owner, c.r.owner, 1);
    bump(used.lang, c.r.lang, 1);
    out.push({ ...c.r, ...explain(c.r, c.sc), matched: c.sc.matched, vel: c.sc.vel, score: +c.sc.s.toFixed(3) });
  }
  return out;
}

// How a reaction nudges your interests. Returned so it can be undone exactly.
export function feedbackDelta(repo, kind) {
  // dwell/skip are implicit: lingering on a reel vs flicking straight past it.
  const k = { like: [0.3, 0.12], star: [0.4, 0.15], open: [0.06, 0.02], dwell: [0.08, 0.03], skip: [-0.04, -0.01], dislike: [-0.3, -0.04] }[kind];
  if (!k) return null;
  const topics = {}, langs = {};
  for (const t of repo.topics || []) topics[t] = k[0];
  if (repo.lang) langs[repo.lang] = k[1];
  return { topics, langs };
}

export function applyDelta(adj, delta, sign = 1) {
  const next = { topics: { ...adj.topics }, langs: { ...adj.langs } };
  for (const key of ['topics', 'langs']) {
    for (const [k, d] of Object.entries(delta?.[key] || {})) {
      const v = +((next[key][k] || 0) + sign * d).toFixed(3);
      if (Math.abs(v) < 0.001) delete next[key][k]; else next[key][k] = clamp(v, -2, 2);
    }
  }
  return next;
}

// ---- README media: find the visuals worth showing (demo gifs/videos/screenshots), skipping badges and logos.

const BADGE = /shields\.io|badgen|badge|travis-ci|codecov|coveralls|circleci|\/workflows\/|buymeacoffee|ko-fi|sponsor|patreon|opencollective|liberapay|paypal|discord(app)?\.com\/api|star-history|starchart|contrib\.rocks|repobeats|komarev|visitor|hits\.|wakatime|forthebadge|deepwiki|trendshift|producthunt|vercel\.com\/button|deploy|gitpod|colab|readme-typing|capsule-render|skillicons|github-readme-stats|streak-stats|api\.star|repography|gstatic\.com\/images\/icons|flat-square|for-the-badge|skills\.sh\/b\/|contrib\.|contributors|avatars\.githubusercontent|^https:\/\/github\.com\/[^/]+\.png|gh-light-mode-only|allcontributors|all-contributors/i;
const VIDEO_EXT = /\.(mp4|webm|mov)(\?|#|$)/i;

export function extractMedia(md, repo) {
  md = (md || '').slice(0, 80000).replace(/<!--[\s\S]*?-->/g, '');
  const rawBase = `https://raw.githubusercontent.com/${repo.full}/${repo.branch}/`;
  const resolve = u => {
    u = (u || '').trim().replace(/^<|>$/g, '');
    if (!u || /^(data:|#|mailto:)/i.test(u)) return null;
    if (u.startsWith('//')) u = 'https:' + u;
    if (!/^https?:/i.test(u)) { try { return new URL(u.replace(/^\.?\//, ''), rawBase).href; } catch { return null; } }
    const m = u.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\/([^?#]+)/);
    if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}`;
    return u.replace(/^http:/i, 'https:');
  };
  const attr = (attrs, name) => attrs.match(new RegExp(`\\b${name}\\s*=\\s*["']?([^"'\\s>]+)`, 'i'))?.[1] || '';

  const found = new Map();
  const add = (url, kind, alt, pos, attrs = '') => {
    const u = resolve(url);
    if (!u || found.has(u) || BADGE.test(u) || BADGE.test(alt)) return;
    const w = +attr(attrs, 'width') || 0, ht = +attr(attrs, 'height') || 0;
    if ((w && w < 120) || (ht && ht < 60)) return;
    if (VIDEO_EXT.test(u)) kind = 'video';
    const text = `${u} ${alt}`;
    let s = 0;
    if (kind === 'video') s += 4;
    else if (/\.gif(\?|#|$)/i.test(u)) s += 3;
    if (/demo|screen|preview|showcase|example|usage|overview|record|cast|terminal|ui[-_.]|dashboard/i.test(text)) s += 2;
    if (/user-attachments|user-images\.githubusercontent|github\.com\/[^/]+\/[^/]+\/assets\//.test(u)) s += 1;
    if (/img\.youtube\.com|ytimg/.test(u)) s -= 0.5;
    if (/logo|icon|avatar|favicon|emoji|sponsor|banner/i.test(text)) s -= 2.5;
    if (/award|get-?it|download-on|app-?store|play-?store|google-play|microsoft-?store|store-badge|available-on|flathub|winget|snapcraft/i.test(text)) s -= 3;
    if (/\.svg(\?|#|$)/i.test(u)) s -= 1.5;
    s -= (pos / Math.max(md.length, 1)) * 2; // earlier in the README = more likely the hero shot
    found.set(u, { url: u, kind, s });
  };

  for (const m of md.matchAll(/!\[([^\]]*)\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+["'][^)]*["'])?\s*\)/g)) add(m[2], 'image', m[1], m.index);
  for (const m of md.matchAll(/<img\b([^>]*)>/gi)) add(attr(m[1], 'src'), 'image', attr(m[1], 'alt'), m.index, m[1]);
  for (const m of md.matchAll(/<video\b([^>]*)>([\s\S]*?)<\/video>/gi)) {
    const src = attr(m[1], 'src') || attr(m[2].match(/<source\b([^>]*)>/i)?.[1] || '', 'src');
    add(src, 'video', '', m.index);
  }
  // Videos dropped into a README are usually a bare user-attachments URL on its own line.
  for (const m of md.matchAll(/^[ \t]*(https:\/\/github\.com\/user-attachments\/assets\/[\w-]+|https:\/\/user-images\.githubusercontent\.com\/\S+\.(?:mp4|mov|webm))[ \t]*$/gm)) add(m[1], 'video', '', m.index);
  for (const m of md.matchAll(/^\.\. (?:image|figure):: (\S+)/gm)) add(m[1], 'image', '', m.index);

  // Same logo shipped in light + dark variants: keep the dark one (the reels UI is dark).
  for (const u of found.keys()) if (/light/i.test(u) && found.has(u.replace(/light/gi, 'dark'))) found.delete(u);
  return [...found.values()].sort((a, b) => b.s - a.s).slice(0, 5).map(({ url, kind, s }) => ({ url, kind, logo: s < -1 }));
}
