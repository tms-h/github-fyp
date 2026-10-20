const { mount, h, send } = globalThis.FYPUI;
const $ = id => document.getElementById(id);

let feed = mount($('feed'), { newTab: true, onLoad: res => res.profile && showProfile(res.profile, res.status) });

document.querySelectorAll('.fyp-tab').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('.fyp-tab').forEach(b => b.classList.toggle('is-on', b === btn));
  feed = mount($('feed'), { newTab: true, source: btn.dataset.tab });
}));
$('reshuffle').addEventListener('click', () => feed.reload());

function showProfile(p, status) {
  $('topics').replaceChildren(...p.topics.map(t => h('span', { class: `chip ${p.interests.includes(t) ? 'is-pinned' : ''}` },
    h('a', { href: `https://github.com/topics/${t}`, target: '_blank' }, t),
    h('button', { type: 'button', title: `Mute ${t}`, onclick: () => save({ muted: [...p.muted, t], interests: p.interests.filter(i => i !== t) }) }, '×'))));
  if (!p.topics.length) $('topics').replaceChildren(h('span', { class: 'hint' }, 'No interests yet — add a username or some topics below.'));

  $('muted-wrap').hidden = !p.muted.length;
  $('muted').replaceChildren(...p.muted.map(t => h('span', { class: 'chip is-muted' }, t,
    h('button', { type: 'button', title: `Unmute ${t}`, onclick: () => save({ muted: p.muted.filter(m => m !== t) }) }, '↺'))));

  if (p.topics.length) $('tagline').textContent = `Tuned to ${p.topics.slice(0, 5).map(t => '#' + t).join(' ')}${p.following ? ` and ${p.following} people you follow` : ''}.`;
  showRate(status);
}

function showRate(status) {
  const core = status?.rate?.core;
  const bits = [];
  if (core) bits.push(`GitHub API: ${core.remaining} requests left this hour.`);
  if (status?.error) bits.push(status.error);
  $('rate').textContent = bits.join(' ');
}

let current;
async function load() {
  current = await send('settings');
  const s = current.settings;
  $('login').value = s.login;
  showToken(s);
  for (const k of ['dashboard', 'mainstream', 'lists', 'english']) $(k).checked = s[k] !== false;
  showProfile(current.profile, current.status);
}

async function save(patch, { reload = true } = {}) {
  current = await send('saveSettings', { patch });
  showProfile(current.profile, current.status);
  if (reload) feed.reload();
}

$('add-interest').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('interest').value.trim().toLowerCase().replace(/[^a-z0-9+#.]+/g, '-').replace(/^-|-$/g, '');
  if (!t) return;
  $('interest').value = '';
  const s = current.settings;
  save({ interests: [...new Set([...s.interests, t])], muted: s.muted.filter(m => m !== t) });
});

// The saved token is never sent back to this page. An empty box keeps it; pasting a new one replaces it.
function showToken(s) {
  $('token').value = '';
  $('token').placeholder = s.hasToken ? `Saved (…${s.tokenEnd}), paste to replace` : 'github_pat_…';
  $('remove-token').hidden = !s.hasToken;
}

async function saveAccount(patch) {
  $('account-status').textContent = 'Rebuilding your profile…';
  await save(patch);
  showToken(current.settings);
  $('account-status').textContent = current.status?.error ? '' : 'Saved.';
}

$('save-account').addEventListener('click', () => {
  const token = $('token').value.trim();
  saveAccount({ login: $('login').value.trim(), ...(token ? { token } : {}) });
});
$('remove-token').addEventListener('click', () => saveAccount({ token: '' }));

for (const k of ['dashboard', 'mainstream', 'lists', 'english']) {
  $(k).addEventListener('change', () => save({ [k]: $(k).checked }, { reload: k !== 'dashboard' }));
}

$('rebuild').addEventListener('click', async () => {
  $('rebuild').disabled = true;
  current = await send('rebuild');
  $('rebuild').disabled = false;
  showProfile(current.profile, current.status);
  feed.reload();
});

$('reset').addEventListener('click', async () => {
  await send('reset');
  feed.reload();
});

load();
