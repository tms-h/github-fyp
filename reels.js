const { h, icon, send, readmeNode, fmt, ago, LANG_COLORS } = globalThis.FYPUI;
const $ = id => document.getElementById(id);
const feedEl = $('reels');

const shown = [];
const reels = [];
let active = -1;
let loading = false;
let startId = +new URLSearchParams(location.search).get('start') || null;

// ---- "discovered today" counter (per-viewer convenience only)
const today = () => new Date().toISOString().slice(0, 10);
function bumpCount() {
  let c = { d: today(), n: 0 };
  try { const s = JSON.parse(localStorage.getItem('fyp-today')); if (s?.d === c.d) c = s; } catch {}
  c.n++;
  try { localStorage.setItem('fyp-today', JSON.stringify(c)); } catch {}
  $('count').textContent = `${c.n} discovered today`;
}

function toast(text, undo) {
  const t = $('toast');
  t.replaceChildren(h('span', {}, text), undo ? h('button', { type: 'button', onclick: () => { undo(); t.hidden = true; } }, 'Undo') : null);
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 4000);
}

// ---- one reel
function slideFor(m, r) {
  const slide = h('div', { class: `r-slide ${m.logo ? 'is-logo' : ''}` });
  const el = m.kind === 'video'
    ? h('video', { src: m.url, muted: true, loop: true, playsinline: true, preload: 'metadata' })
    : h('img', { src: m.url, alt: '', draggable: 'false', referrerpolicy: 'no-referrer', decoding: 'async' });
  if (m.kind === 'video') el.muted = true;
  el.addEventListener('error', () => slide.dispatchEvent(new CustomEvent('broken', { bubbles: true })), { once: true });
  slide.append(el);
  return slide;
}

function titleCard(r) {
  return h('div', { class: 'r-slide' }, h('div', { class: 'r-og' }, h('div', {},
    h('div', { class: 'r-og-owner' }, r.owner),
    h('div', { class: 'r-og-name' }, r.name),
    r.desc ? h('div', { class: 'r-og-desc' }, r.desc) : null)));
}

function reel(r) {
  const state = { r, liked: false, starred: false, interacted: false, since: 0 };
  const repoUrl = `https://github.com/${r.full}`;
  const media = r.media || [];
  const matched = new Set(r.matched || []);

  const track = h('div', { class: 'r-track' }, media.length ? media.map(m => slideFor(m, r)) : titleCard(r));
  const dots = h('div', { class: 'r-dots' });
  const syncDots = () => {
    const n = track.children.length;
    dots.hidden = n < 2;
    const i = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
    dots.replaceChildren(...Array.from({ length: n }, (_, k) => h('span', { class: k === i ? 'on' : '' })));
  };
  track.addEventListener('scroll', () => requestAnimationFrame(syncDots), { passive: true });
  track.addEventListener('broken', e => {
    e.target.remove();
    if (!track.children.length) track.append(titleCard(r));
    syncDots();
  });
  const go = d => { state.interacted = true; track.scrollBy({ left: d * track.clientWidth }); };
  const mediaBox = h('div', { class: 'r-media' }, track, dots,
    h('button', { type: 'button', class: 'r-nav prev', 'aria-label': 'Previous image', onclick: () => go(-1) }, icon('chevronLeft')),
    h('button', { type: 'button', class: 'r-nav next', 'aria-label': 'Next image', onclick: () => go(1) }, icon('chevronRight')));
  mediaBox.addEventListener('dblclick', () => like(true, true));

  const firstImage = media.find(m => m.kind === 'image' && !m.logo) || media.find(m => m.kind === 'image');
  const bg = firstImage
    ? h('img', { class: 'r-bg', src: firstImage.url, alt: '', 'aria-hidden': 'true', referrerpolicy: 'no-referrer' })
    : h('div', { class: 'r-bg-fallback', style: `--tint:${(LANG_COLORS[r.lang] || '#8250df')}66` });

  const act = (cls, ic, label, onclick, extra = {}) =>
    h(extra.href ? 'a' : 'button', { type: extra.href ? null : 'button', class: `r-act ${cls}`, onclick, ...extra }, h('span', { class: 'r-ico' }, icon(ic)), h('span', { class: 'r-lbl' }, label));

  const likeBtn = act('like', 'heart', 'Like', () => like(!state.liked));
  const starBtn = act('star', 'star', 'Star', () => star());
  const nopeBtn = act('nope', 'x', 'Nope', () => nope());
  const readBtn = act('read', 'book', 'README', () => openReadme(r));
  const openBtn = act('open', 'external', 'Open', () => { state.interacted = true; send('act', { id: r.id, kind: 'open' }); }, { href: repoUrl, target: '_blank', rel: 'noopener' });

  function burst() {
    const b = h('div', { class: 'r-burst' }, icon('heart'));
    mediaBox.append(b);
    setTimeout(() => b.remove(), 900);
  }
  async function like(on, fromTap = false) {
    state.interacted = true;
    if (fromTap) burst();
    if (on === state.liked) return;
    state.liked = on;
    likeBtn.classList.toggle('on', on);
    likeBtn.querySelector('.r-lbl').textContent = on ? 'Liked' : 'Like';
    await send('act', { id: r.id, kind: on ? 'like' : 'undo' });
  }
  async function star() {
    state.interacted = true;
    if (state.starred) return;
    const res = await send('act', { id: r.id, kind: 'star' });
    if (res?.starred) { state.starred = true; starBtn.classList.add('on'); starBtn.querySelector('.r-lbl').textContent = 'Starred'; }
    else window.open(repoUrl, '_blank', 'noopener');
  }
  async function nope() {
    state.interacted = true;
    await send('act', { id: r.id, kind: 'dislike' });
    el.classList.add('is-gone');
    toast(`Fewer like ${r.name} from now on`, async () => { await send('act', { id: r.id, kind: 'undo' }); el.classList.remove('is-gone'); el.scrollIntoView({ behavior: 'smooth' }); });
    setTimeout(() => step(1), 250);
  }

  const badgeCls = b => (b === 'Hidden gem' ? 'gem' : b);
  const desc = h('p', { class: 'r-desc', onclick: () => desc.classList.toggle('open') }, r.desc);
  const info = h('div', { class: 'r-info' },
    h('div', { class: 'r-why' }, icon(r.friends?.length ? 'people' : 'spark'), h('span', {}, r.why),
      ...(r.badges || []).map(b => h('span', { class: `r-badge ${badgeCls(b)}` }, b))),
    h('div', { class: 'r-title' },
      h('img', { src: `${r.avatar}${r.avatar.includes('?') ? '&' : '?'}s=64`, width: 32, height: 32, alt: '' }),
      h('a', { href: repoUrl, target: '_blank', rel: 'noopener', onclick: () => send('act', { id: r.id, kind: 'open' }) },
        h('span', { class: 'o' }, `${r.owner} / `), h('span', { class: 'n' }, r.name))),
    r.desc ? desc : null,
    r.topics?.length ? h('div', { class: 'r-topics' }, [...r.topics].sort((a, b) => matched.has(b) - matched.has(a)).slice(0, 6)
      .map(t => h('a', { class: matched.has(t) ? 'm' : '', href: `https://github.com/topics/${t}`, target: '_blank' }, `#${t}`))) : null,
    h('div', { class: 'r-meta' },
      r.lang ? h('span', {}, h('span', { class: 'r-dot', style: `background:${LANG_COLORS[r.lang] || '#8b949e'}` }), r.lang) : null,
      h('span', {}, icon('star'), fmt(r.stars)),
      r.vel >= 1 ? h('span', { class: 'r-vel' }, `+${fmt(Math.round(r.vel))} stars/day`) : null,
      h('span', {}, `updated ${ago(r.pushed)}`)));

  const el = h('section', { class: 'reel', 'data-id': r.id }, bg,
    h('div', { class: 'r-stage' }, mediaBox, info, h('div', { class: 'r-rail' }, likeBtn, starBtn, nopeBtn, readBtn, openBtn)));
  state.el = el;
  state.like = () => like(!state.liked);
  state.star = star;
  state.nope = nope;
  state.carousel = go;
  state.videos = () => el.querySelectorAll('video');
  requestAnimationFrame(syncDots);
  return state;
}

// ---- feed mechanics
async function more() {
  if (loading) return;
  loading = true;
  const res = await send('next', { exclude: shown, limit: 6, first: startId }).catch(e => ({ error: String(e) }));
  startId = null;
  loading = false;
  feedEl.querySelector('.r-loading')?.remove();
  if (res?.error || !res) { feedEl.append(endCard(`Couldn't load: ${res?.error || 'no response'}`)); return; }
  if (!res.items.length) { if (!feedEl.querySelector('.r-end')) feedEl.append(endCard()); return; }
  feedEl.querySelector('.r-end')?.remove();
  for (const r of res.items) {
    if (shown.includes(r.id)) continue;
    shown.push(r.id);
    const s = reel(r);
    reels.push(s);
    feedEl.append(s.el);
    io.observe(s.el);
  }
}

function endCard(msg) {
  const btn = h('button', { type: 'button', onclick: async () => {
    btn.disabled = true;
    btn.textContent = 'Digging…';
    await send('topUp');
    end.remove();
    more();
  } }, 'Find more');
  const end = h('section', { class: 'reel r-end' }, h('div', {},
    h('h2', {}, msg ? 'Hmm.' : "You're all caught up"),
    h('p', {}, msg || "That's everything in your feed right now. I can go dig up a fresh batch."),
    btn));
  return end;
}

// The reel that's mostly on screen is "active": play its videos and time how long you stay.
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting || e.intersectionRatio < 0.6) continue;
    const i = reels.findIndex(s => s.el === e.target);
    if (i !== -1 && i !== active) activate(i);
  }
}, { root: feedEl, threshold: [0.6] });

function activate(i) {
  const prev = reels[active];
  if (prev) {
    prev.videos().forEach(v => v.pause());
    const dt = Date.now() - prev.since;
    // Implicit feedback: flicking past in under 1.5s reads as "meh", lingering 9s+ as interest.
    if (!prev.interacted && dt > 300) {
      if (dt < 1500) send('act', { id: prev.r.id, kind: 'skip' });
      else if (dt > 9000) send('act', { id: prev.r.id, kind: 'dwell' });
    }
  }
  active = i;
  const cur = reels[i];
  cur.since = Date.now();
  cur.videos().forEach(v => { v.muted = true; v.play().catch(() => {}); });
  setTimeout(() => {
    if (reels[active] === cur && !cur.counted) { cur.counted = true; send('seen', { ids: [cur.r.id] }); bumpCount(); }
  }, 1000);
  if (reels.length - i <= 3) more();
  if (i >= 2) $('keys').classList.add('faded');
}

function step(d) {
  const target = reels[Math.max(0, Math.min(reels.length - 1, active + d))];
  if (target) target.el.scrollIntoView({ behavior: 'smooth' });
  else if (d > 0) feedEl.querySelector('.r-end')?.scrollIntoView({ behavior: 'smooth' });
}

// ---- README sheet
async function openReadme(r) {
  const cur = reels.find(s => s.r.id === r.id);
  if (cur) cur.interacted = true;
  $('sheet-title').textContent = r.full;
  $('sheet-title').href = `https://github.com/${r.full}`;
  $('sheet-body').replaceChildren(h('div', { class: 'r-spinner' }));
  $('sheet').classList.add('open');
  $('sheet').setAttribute('aria-hidden', 'false');
  const res = await send('readme', { full: r.full });
  $('sheet-body').replaceChildren(res?.html ? readmeNode(res.html, r) : h('p', {}, res?.error || 'No README'));
}
function closeReadme() {
  $('sheet').classList.remove('open');
  $('sheet').setAttribute('aria-hidden', 'true');
}
$('sheet-close').addEventListener('click', closeReadme);

// ---- keyboard
addEventListener('keydown', e => {
  if (e.target.closest?.('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const cur = reels[active];
  const sheetOpen = $('sheet').classList.contains('open');
  const k = e.key.toLowerCase();
  if (k === 'escape') { closeReadme(); return; }
  if (sheetOpen && !['r'].includes(k)) return;
  const map = {
    arrowdown: () => step(1), j: () => step(1), ' ': () => step(1), pagedown: () => step(1),
    arrowup: () => step(-1), k: () => step(-1), pageup: () => step(-1),
    arrowright: () => cur?.carousel(1), arrowleft: () => cur?.carousel(-1),
    l: () => cur?.like(), s: () => cur?.star(), n: () => cur?.nope(), x: () => cur?.nope(),
    r: () => (sheetOpen ? closeReadme() : cur && openReadme(cur.r)),
    o: () => cur && window.open(`https://github.com/${cur.r.full}`, '_blank', 'noopener'),
    enter: () => cur && window.open(`https://github.com/${cur.r.full}`, '_blank', 'noopener'),
  };
  if (map[k]) { e.preventDefault(); map[k](); }
});

feedEl.append(h('div', { class: 'r-loading' }, h('div', { class: 'r-spinner' }), h('div', {}, 'Tuning your feed…')));
try { const s = JSON.parse(localStorage.getItem('fyp-today')); if (s?.d === today()) $('count').textContent = `${s.n} discovered today`; } catch {}
feedEl.focus();
more();
