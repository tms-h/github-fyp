// Injects "For you" into github.com: a nav item in the dashboard sidebar (full feed) and a compact strip on Home.
(() => {
  const { mount, h, icon, send } = globalThis.FYPUI;
  const HASH = '#for-you';
  let enabled = true;
  let greeted = false;

  const login = () => document.querySelector('meta[name="user-login"]')?.content;
  const onDashboard = () => location.pathname === '/' || location.pathname === '/dashboard';
  const wantsFeed = () => onDashboard() && location.hash === HASH;

  function navList() {
    const feed = document.querySelector('li.ActionListItem a[href="/feed"]');
    return feed?.closest('ul') || null;
  }

  function setActive(ours) {
    const ul = navList();
    if (!ul) return;
    for (const li of ul.querySelectorAll(':scope > li')) {
      const mine = li.id === 'fyp-nav';
      const isHome = li.querySelector('a')?.getAttribute('href') === '/';
      const active = ours ? mine : (isHome && onDashboard() && !mine) || (!mine && li.querySelector('a')?.getAttribute('href') === location.pathname);
      li.classList.toggle('ActionListItem--navActive', active);
      const a = li.querySelector('a');
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
  }

  function ensureNav() {
    const ul = navList();
    if (!ul || ul.querySelector('#fyp-nav')) return;
    const template = ul.querySelector('a[href="/feed"]').closest('li');
    const li = template.cloneNode(true);
    li.id = 'fyp-nav';
    li.removeAttribute('data-targets');
    li.dataset.itemId = 'for-you';
    const a = li.querySelector('a');
    a.removeAttribute('id');
    a.setAttribute('href', '/' + HASH);
    a.removeAttribute('aria-current');
    li.querySelector('.ActionListItem-label').textContent = 'For you';
    li.querySelector('.ActionListItem-visual svg')?.replaceWith(icon('spark'));
    a.addEventListener('click', e => {
      if (!onDashboard()) return; // let GitHub navigate to /#for-you
      e.preventDefault();
      history.pushState(null, '', '/' + HASH);
      render();
    });
    template.after(li);
  }

  function header(title, sub, ...actions) {
    return h('div', { class: 'fyp-header' },
      h('div', {}, h('h2', { class: 'fyp-h2' }, icon('spark'), title), sub ? h('div', { class: 'fyp-sub' }, sub) : null),
      h('div', { class: 'fyp-header-actions' }, ...actions));
  }

  function renderFull(dash) {
    let section = document.getElementById('fyp-full');
    if (section) return;
    document.getElementById('fyp-strip')?.remove();
    dash.classList.add('fyp-takeover');
    section = h('section', { id: 'fyp-full', class: 'fyp' });
    const body = h('div');
    let tab = 'feed';
    let feed;
    const tabs = h('nav', { class: 'fyp-tabs' },
      ['feed', 'liked'].map(t => h('button', { type: 'button', class: `fyp-tab ${t === tab ? 'is-on' : ''}`, 'data-tab': t, onclick: () => {
        tab = t;
        tabs.querySelectorAll('.fyp-tab').forEach(b => b.classList.toggle('is-on', b.dataset.tab === t));
        feed = mount(body, { source: t });
      } }, t === 'feed' ? 'Recommended' : 'Saved')));
    const sub = h('span', {}, 'Repos picked from your stars, your languages and people you follow.');
    section.append(
      header('For you', sub,
        h('button', { type: 'button', class: 'fyp-btn fyp-btn-primary', onclick: () => send('openReels') }, icon('play'), h('span', {}, 'Reels')),
        h('button', { type: 'button', class: 'fyp-btn', onclick: () => feed.reload() }, icon('sync'), h('span', {}, 'New batch')),
        h('button', { type: 'button', class: 'fyp-btn', onclick: () => send('openFeed') }, 'Tune')),
      tabs, body);
    dash.prepend(section);
    feed = mount(body, {
      onLoad: res => {
        const p = res.profile;
        if (p?.topics?.length) sub.textContent = `Tuned to ${p.topics.slice(0, 5).map(t => '#' + t).join(' ')}${p.following ? ` and ${p.following} people you follow` : ''}.`;
      },
    });
  }

  function renderStrip(dash) {
    if (document.getElementById('fyp-strip')) return;
    const section = h('section', { id: 'fyp-strip', class: 'fyp' });
    const body = h('div');
    section.append(
      header('For you', 'Repos you probably haven\'t seen yet',
        h('button', { type: 'button', class: 'fyp-btn fyp-btn-primary', onclick: () => send('openReels') }, icon('play'), h('span', {}, 'Reels')),
        h('a', { class: 'fyp-btn', href: '/' + HASH, onclick: e => { e.preventDefault(); history.pushState(null, '', '/' + HASH); render(); } }, 'See all')),
      body);
    const news = dash.querySelector(':scope > .news');
    if (news) news.before(section); else dash.append(section);
    mount(body, { compact: true });
  }

  function teardownFull() {
    document.getElementById('fyp-full')?.remove();
    document.querySelector('.fyp-takeover')?.classList.remove('fyp-takeover');
  }

  function render() {
    const user = login();
    if (user && !greeted) {
      greeted = true;
      send('hello', { login: user }).then(r => { enabled = r?.dashboard !== false; render(); }).catch(() => {});
      return;
    }
    if (!user || !enabled) return;
    ensureNav();
    if (!onDashboard()) return;
    const dash = document.getElementById('dashboard');
    if (!dash) return;
    if (wantsFeed()) { renderFull(dash); setActive(true); }
    else { teardownFull(); renderStrip(dash); setActive(false); }
  }

  // Collapsible dashboard sidebar. No saved choice = collapse automatically on narrow windows.
  const SB_KEY = 'fyp-sidebar';
  const NARROW = 1012;
  const sbPref = () => { try { return localStorage.getItem(SB_KEY); } catch { return null; } };
  const sbClosed = () => (sbPref() ? sbPref() === 'closed' : innerWidth < NARROW);

  function sidebar() {
    const aside = document.querySelector('aside.feed-left-sidebar');
    let btn = document.getElementById('fyp-sb-toggle');
    const root = document.documentElement;
    // Some layouts already hide the sidebar on narrow screens; only offer the toggle when GitHub shows it.
    root.classList.remove('fyp-sb-closed');
    if (!aside || !aside.offsetWidth) { btn?.remove(); return; }
    const closed = sbClosed();
    root.classList.toggle('fyp-sb-closed', closed);
    if (!btn) {
      btn = h('button', { type: 'button', id: 'fyp-sb-toggle', class: 'fyp-sb-toggle', onclick: () => {
        try { localStorage.setItem(SB_KEY, sbClosed() ? 'open' : 'closed'); } catch {}
        sidebar();
      } });
      document.body.append(btn);
    }
    if (btn.dataset.closed !== String(closed)) {
      btn.dataset.closed = closed;
      btn.replaceChildren(icon(closed ? 'chevronRight' : 'chevronLeft'));
      btn.title = btn.ariaLabel = closed ? 'Show sidebar' : 'Hide sidebar';
      btn.classList.toggle('is-closed', closed);
    }
    btn.style.left = closed ? '0px' : `${Math.round(aside.getBoundingClientRect().right)}px`;
  }

  // GitHub navigates with Turbo, so re-check on its events plus a cheap poll as a fallback.
  const tick = () => { sidebar(); render(); };
  for (const ev of ['turbo:load', 'turbo:render', 'popstate', 'hashchange', 'pageshow', 'resize']) addEventListener(ev, () => setTimeout(tick, 0));
  setInterval(tick, 1500);
  tick();
})();
