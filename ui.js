// Shared feed renderer: loaded as a content script on github.com and as a plain script in fyp.html.
(() => {
  const send = (type, data = {}) => chrome.runtime.sendMessage({ type, ...data });
  const ON_GITHUB = location.hostname === 'github.com';

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }

  const SVG = 'http://www.w3.org/2000/svg';
  const ICONS = {
    star: 'M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z',
    up: 'M8 2 3 7.5h3.25V14h3.5V7.5H13Z',
    down: 'M8 14 3 8.5h3.25V2h3.5v6.5H13Z',
    eye: 'M8 2c1.981 0 3.671.992 4.933 2.078 1.27 1.091 2.187 2.345 2.637 3.023a1.62 1.62 0 0 1 0 1.798c-.45.678-1.367 1.932-2.637 3.023C11.67 13.008 9.981 14 8 14c-1.981 0-3.671-.992-4.933-2.078C1.797 10.83.88 9.576.43 8.898a1.62 1.62 0 0 1 0-1.798c.45-.677 1.367-1.931 2.637-3.022C4.33 2.992 6.019 2 8 2ZM8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
    spark: 'M7.53 1.282a.5.5 0 0 1 .94 0l1.29 3.473a2 2 0 0 0 1.185 1.185l3.473 1.29a.5.5 0 0 1 0 .94l-3.473 1.29a2 2 0 0 0-1.185 1.185l-1.29 3.473a.5.5 0 0 1-.94 0l-1.29-3.473A2 2 0 0 0 5.055 9.46l-3.473-1.29a.5.5 0 0 1 0-.94l3.473-1.29A2 2 0 0 0 6.24 4.755Z',
    sync: 'M1.705 8.005a.75.75 0 0 1 .834.656 5.5 5.5 0 0 0 9.592 2.97l-1.204-1.204a.25.25 0 0 1 .177-.427h3.646a.25.25 0 0 1 .25.25v3.646a.25.25 0 0 1-.427.177l-1.38-1.38A7.002 7.002 0 0 1 1.05 8.84a.75.75 0 0 1 .656-.834ZM8 2.5a5.487 5.487 0 0 0-4.131 1.869l1.204 1.204A.25.25 0 0 1 4.896 6H1.25A.25.25 0 0 1 1 5.75V2.104a.25.25 0 0 1 .427-.177l1.38 1.38A7.002 7.002 0 0 1 14.95 7.16a.75.75 0 0 1-1.49.178A5.5 5.5 0 0 0 8 2.5Z',
    chevronLeft: 'M9.78 12.78a.75.75 0 0 1-1.06 0L4.47 8.53a.75.75 0 0 1 0-1.06l4.25-4.25a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042L6.06 8l3.72 3.72a.75.75 0 0 1 0 1.06Z',
    chevronRight: 'M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z',
    heart: 'M7.655 14.916v-.001h-.002l-.006-.003-.018-.01a22.066 22.066 0 0 1-3.744-2.584C2.045 10.731 0 8.35 0 5.5 0 2.836 2.086 1 4.25 1 5.797 1 7.153 1.802 8 3.02 8.847 1.802 10.203 1 11.75 1 13.914 1 16 2.836 16 5.5c0 2.85-2.044 5.231-3.886 6.818a22.094 22.094 0 0 1-3.433 2.414 7.68 7.68 0 0 1-.31.17l-.018.01-.008.004a.75.75 0 0 1-.69 0Z',
    x: 'M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z',
    book: 'M2 2.75C2 1.784 2.784 1 3.75 1h8.5c.966 0 1.75.784 1.75 1.75v10.5A1.75 1.75 0 0 1 12.25 15h-8.5A1.75 1.75 0 0 1 2 13.25Zm2.5 1.75v1.5h7v-1.5Zm0 3v1.5h7V7.5Zm0 3v1.5h4.5v-1.5Z',
    external: 'M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z',
    play: 'M4 2.5v11l9.5-5.5Z',
    people: 'M2 5.5a3.5 3.5 0 1 1 5.898 2.549 5.508 5.508 0 0 1 3.034 4.084.75.75 0 1 1-1.482.235 4 4 0 0 0-7.9 0 .75.75 0 0 1-1.482-.236A5.507 5.507 0 0 1 3.102 8.05 3.493 3.493 0 0 1 2 5.5ZM11 4a3.001 3.001 0 0 1 2.22 5.018 5.01 5.01 0 0 1 2.56 3.012.749.749 0 0 1-.885.954.752.752 0 0 1-.549-.514 3.507 3.507 0 0 0-2.522-2.372.75.75 0 0 1-.574-.73v-.352a.75.75 0 0 1 .416-.672A1.5 1.5 0 0 0 11 5.5.75.75 0 0 1 11 4Zm-5.5-.5a2 2 0 1 0-.001 3.999A2 2 0 0 0 5.5 3.5Z',
  };
  function icon(name) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    s.setAttribute('width', '16');
    s.setAttribute('height', '16');
    s.setAttribute('aria-hidden', 'true');
    s.classList.add('fyp-icon');
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', ICONS[name]);
    p.setAttribute('fill-rule', 'evenodd');
    s.append(p);
    return s;
  }

  const LANG_COLORS = {
    Python: '#3572A5', JavaScript: '#f1e05a', TypeScript: '#3178c6', Rust: '#dea584', Go: '#00ADD8', C: '#555555', 'C++': '#f34b7d',
    'C#': '#178600', Java: '#b07219', Kotlin: '#A97BFF', Swift: '#F05138', Ruby: '#701516', PHP: '#4F5D95', HTML: '#e34c26', CSS: '#663399',
    Shell: '#89e051', Lua: '#000080', Zig: '#ec915c', Svelte: '#ff3e00', Vue: '#41b883', Dart: '#00B4AB', OCaml: '#ef7a08', Nix: '#7e7eff',
    Elixir: '#6e4a7e', Haskell: '#5e5086', 'Jupyter Notebook': '#DA5B0B', Astro: '#ff5a03', MDX: '#fcb32c', Gleam: '#ffaff3', Odin: '#60AFFE',
  };

  const fmt = n => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(n));
  function ago(t) {
    const d = (Date.now() - t) / 864e5;
    if (d < 1) return 'today';
    if (d < 2) return 'yesterday';
    if (d < 31) return `${Math.floor(d)}d ago`;
    if (d < 365) return `${Math.floor(d / 30)}mo ago`;
    return `${Math.floor(d / 365)}y ago`;
  }

  // GitHub already sanitises rendered READMEs; this is belt and braces plus fixing relative links/images.
  function readmeNode(html, r) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,form,link,meta,base,input,button').forEach(n => n.remove());
    const raw = `https://raw.githubusercontent.com/${r.full}/${r.branch}/`;
    const blob = `https://github.com/${r.full}/blob/${r.branch}/`;
    const abs = (u, base) => { try { return new URL(u, u.startsWith('/') ? 'https://github.com' : base).href; } catch { return null; } };
    for (const el of doc.body.querySelectorAll('*')) {
      for (const a of [...el.attributes]) {
        if (/^on/i.test(a.name) || /^\s*(javascript|data):/i.test(a.value) && a.name !== 'src') el.removeAttribute(a.name);
      }
    }
    for (const img of doc.body.querySelectorAll('img')) {
      const src = img.getAttribute('data-canonical-src') && !img.getAttribute('src') ? img.getAttribute('data-canonical-src') : img.getAttribute('src');
      const u = src && abs(src, raw);
      if (u && /^https:/.test(u)) img.setAttribute('src', u); else img.remove();
      img.removeAttribute('srcset');
      img.setAttribute('loading', 'lazy');
    }
    doc.body.querySelectorAll('source').forEach(s => s.remove());
    for (const a of doc.body.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (href.startsWith('#')) { a.removeAttribute('href'); continue; }
      const u = abs(href, blob);
      if (u && /^https?:/.test(u)) { a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; } else a.removeAttribute('href');
    }
    const wrap = h('div', { class: 'markdown-body fyp-readme-body' });
    wrap.append(...[...doc.body.childNodes].map(n => document.importNode(n, true)));
    return wrap;
  }

  function card(r, ctx) {
    const repoUrl = `https://github.com/${r.full}`;
    const matched = new Set(r.matched || []);
    const btn = (label, ic, onclick, cls = '') => h('button', { type: 'button', class: `fyp-btn ${cls}`, onclick }, icon(ic), h('span', {}, label));

    const peek = h('div', { class: 'fyp-readme', hidden: true });
    let el;

    const starBtn = btn('Star', 'star', async () => {
      starBtn.disabled = true;
      const res = await send('act', { id: r.id, kind: 'star' });
      if (res?.starred) { starBtn.classList.add('is-on'); starBtn.lastChild.textContent = 'Starred'; }
      else { starBtn.disabled = false; window.open(repoUrl, '_blank', 'noopener'); }
    }, 'fyp-star');
    const likeBtn = btn('More like this', 'up', async () => {
      const on = likeBtn.classList.toggle('is-on');
      likeBtn.lastChild.textContent = on ? 'Saved · more like this' : 'More like this';
      await send('act', { id: r.id, kind: on ? 'like' : 'undo' });
    });
    const nopeBtn = btn('Not for me', 'down', async () => {
      await send('act', { id: r.id, kind: 'dislike' });
      const undo = h('button', { type: 'button', class: 'fyp-link', onclick: async () => { await send('act', { id: r.id, kind: 'undo' }); gone.replaceWith(el); } }, 'Undo');
      const gone = h('div', { class: 'fyp-gone' }, h('span', {}, `Got it — fewer like `, h('b', {}, r.full), '. '), undo);
      el.replaceWith(gone);
    });
    const peekBtn = btn('Peek README', 'eye', async () => {
      if (!peek.hidden) { peek.hidden = true; el.classList.remove('is-peeking'); peekBtn.classList.remove('is-on'); return; }
      peek.hidden = false;
      el.classList.add('is-peeking');
      peekBtn.classList.add('is-on');
      if (!peek.childElementCount) {
        peek.append(h('div', { class: 'fyp-muted' }, 'Loading README…'));
        const res = await send('readme', { full: r.full });
        peek.replaceChildren(res?.html ? readmeNode(res.html, r) : h('div', { class: 'fyp-muted' }, res?.error || 'No README'));
        peek.append(h('a', { class: 'fyp-readme-more', href: repoUrl, target: ctx.newTab ? '_blank' : null }, `Open ${r.full} →`));
      }
    });
    if (ctx.liked) { starBtn.hidden = likeBtn.hidden = nopeBtn.hidden = true; }

    const open = () => send('act', { id: r.id, kind: 'open' });
    const thumb = h('button', { type: 'button', class: 'fyp-thumb', hidden: true, title: 'Watch in Reels', onclick: () => send('openReels', { start: r.id }) });
    const badgeCls = { New: 'fyp-badge-new', Rising: 'fyp-badge-rising', 'Hidden gem': 'fyp-badge-gem' };

    el = h('article', { class: 'fyp-card', 'data-id': r.id },
      thumb,
      h('div', { class: 'fyp-why' }, icon(r.friends?.length ? 'people' : 'spark'), h('span', {}, r.why),
        ...(r.badges || []).map(b => h('span', { class: `fyp-badge ${badgeCls[b] || ''}` }, b))),
      h('div', { class: 'fyp-title' },
        h('img', { class: 'fyp-avatar', src: `${r.avatar}${r.avatar.includes('?') ? '&' : '?'}s=48`, alt: '', width: 20, height: 20, loading: 'lazy' }),
        h('a', { href: repoUrl, target: ctx.newTab ? '_blank' : null, onclick: open, onauxclick: open },
          h('span', { class: 'fyp-owner' }, `${r.owner} / `), h('span', { class: 'fyp-name' }, r.name))),
      h('p', { class: 'fyp-desc' }, r.desc),
      r.topics.length ? h('div', { class: 'fyp-topics' }, [...r.topics].sort((a, b) => matched.has(b) - matched.has(a)).slice(0, 6).map(t =>
        h('a', { class: `fyp-topic ${matched.has(t) ? 'is-match' : ''}`, href: `https://github.com/topics/${t}`, target: ctx.newTab ? '_blank' : null }, t))) : null,
      h('div', { class: 'fyp-meta' },
        r.lang ? h('span', {}, h('span', { class: 'fyp-lang-dot', style: `background:${LANG_COLORS[r.lang] || '#8b949e'}` }), r.lang) : null,
        h('span', {}, icon('star'), fmt(r.stars)),
        r.vel >= 1 ? h('span', { class: 'fyp-vel', title: 'Average stars per day' }, `+${fmt(Math.round(r.vel))}/day`) : null,
        h('span', {}, `Updated ${ago(r.pushed)}`),
        r.homepage ? h('a', { href: /^https?:/.test(r.homepage) ? r.homepage : `https://${r.homepage}`, target: '_blank', rel: 'noopener', class: 'fyp-home' }, 'Website') : null),
      h('div', { class: 'fyp-actions' }, starBtn, likeBtn, nopeBtn, peekBtn),
      peek);
    el.loadThumb = async () => {
      const { media = [] } = (await send('media', { id: r.id })) || {};
      // github.com's CSP only allows GitHub-hosted images and no video; extension pages can show anything.
      const ok = m => m.kind === 'image' && !m.logo && (!ON_GITHUB || /^https:\/\/([\w-]+\.)*(githubusercontent\.com|github\.com)\//.test(m.url));
      const pick = media.filter(ok);
      const tryNext = () => {
        const m = pick.shift();
        if (!m) { thumb.remove(); return; }
        const img = h('img', { class: 'fyp-thumb-fg', src: m.url, alt: '', referrerpolicy: 'no-referrer' });
        img.addEventListener('error', () => { thumb.replaceChildren(); tryNext(); }, { once: true });
        img.addEventListener('load', () => { thumb.hidden = false; }, { once: true });
        thumb.replaceChildren(h('img', { class: 'fyp-thumb-bg', src: m.url, alt: '', 'aria-hidden': 'true', referrerpolicy: 'no-referrer' }), img, h('span', { class: 'fyp-thumb-play' }, icon('play')));
      };
      tryNext();
    };
    return el;
  }

  function skeleton(n) {
    return Array.from({ length: n }, () => h('div', { class: 'fyp-card fyp-skeleton' }, h('div', {}), h('div', {}), h('div', {})));
  }

  // mount(root, opts) renders a self-loading feed into root. Returns { reload }.
  function mount(root, opts = {}) {
    const { compact = false, pageSize = compact ? 4 : 12, source = 'feed', onLoad, newTab = false } = opts;
    const list = h('div', { class: `fyp-list ${compact ? 'fyp-grid' : ''}` });
    const foot = h('div', { class: 'fyp-foot' });
    const banner = h('div', { class: 'fyp-banner', hidden: true });
    root.replaceChildren(banner, list, foot);

    let offset = 0, total = Infinity, loading = false;
    const pendingSeen = new Set();
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { pendingSeen.add(+e.target.dataset.id); io.unobserve(e.target); }
    }, { threshold: 0.6 });
    const thumbs = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { thumbs.unobserve(e.target); e.target.loadThumb?.(); }
    }, { rootMargin: '400px' });
    const flush = setInterval(() => {
      if (!root.isConnected) { clearInterval(flush); io.disconnect(); return; }
      if (pendingSeen.size && source === 'feed') { send('seen', { ids: [...pendingSeen] }); pendingSeen.clear(); }
    }, 2500);

    async function load(first) {
      if (loading || offset >= total) return;
      loading = true;
      const skel = skeleton(first ? pageSize : Math.min(pageSize, 4));
      list.append(...skel);
      if (first) foot.replaceChildren(h('div', { class: 'fyp-muted' }, 'Reading your stars and finding repos… (first run takes ~15s)'));
      let res;
      try {
        if (source === 'liked') {
          const all = await send('liked');
          res = { items: all.slice(offset, offset + pageSize), total: all.length };
        } else {
          res = await send('feed', { offset, limit: pageSize, reshuffle: first });
        }
      } catch (e) {
        res = { error: String(e) };
      }
      skel.forEach(s => s.remove());
      loading = false;
      if (!res || res.error) { foot.replaceChildren(h('div', { class: 'fyp-muted' }, `Couldn't load feed: ${res?.error || 'no response'}`)); return; }

      total = res.total;
      offset += res.items.length;
      for (const r of res.items) { const c = card(r, { newTab, liked: source === 'liked' }); list.append(c); io.observe(c); thumbs.observe(c); }

      const st = res.status || {};
      if (st.rateLimited && st.rateLimited > Date.now()) {
        const mins = Math.ceil((st.rateLimited - Date.now()) / 60e3);
        banner.textContent = `GitHub's rate limit kicked in (resets in ~${mins} min). Add a token in the feed settings to get way more headroom.`;
        banner.hidden = false;
      } else if (st.error) { banner.textContent = st.error; banner.hidden = false; }
      else banner.hidden = true;

      if (!list.querySelector('.fyp-card')) {
        foot.replaceChildren(h('div', { class: 'fyp-muted' }, source === 'liked' ? 'Nothing saved yet — hit "More like this" on repos you dig.' : 'Nothing to show yet. Add some interests or your GitHub username in settings.'));
      } else if (offset >= total) {
        foot.replaceChildren(h('div', { class: 'fyp-muted' }, source === 'liked' ? '' : "You've reached the end — refresh for a new batch."));
      } else if (compact) {
        foot.replaceChildren(h('button', { type: 'button', class: 'fyp-btn', onclick: () => load(false) }, 'Show more'));
      } else {
        foot.replaceChildren(sentinel);
      }
      onLoad?.(res);
    }

    const sentinel = h('div', { class: 'fyp-sentinel' });
    if (!compact) new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) load(false); }, { rootMargin: '600px' }).observe(sentinel);

    load(true);
    return {
      reload() { offset = 0; total = Infinity; list.replaceChildren(); load(true); },
    };
  }

  globalThis.FYPUI = { mount, h, icon, send, readmeNode, fmt, ago, LANG_COLORS };
})();
