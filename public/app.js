(() => {
'use strict';

/* ---------- Basics ---------- */
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const KEY = { legacyToken: 'unsaid.token', legacyName: 'unsaid.name' };
const st = {
  name: null, username: null, recoveryCode: null, next: null,
  feed: { sort: 'liked', category: 'love' },
  explore: { q: '', category: '', sort: 'liked' },
  contactEmail: '',
};
let CATS = [];
let CATMAP = {};
let navId = 0;
const REACTIONS = [['love', '❤️', 'Love'], ['support', '🫂', 'Support'], ['feel_you', '🥺', 'Feel you'], ['heartbroken', '💔', 'Heartbroken']];
const REASONS = [
  ['inappropriate', 'Inappropriate confession'], ['harassment', 'Harassment or bullying'], ['hate', 'Hate speech'],
  ['spam', 'Spam'], ['personal_info', 'Personal information exposed'], ['threat', 'Threatening or harmful content'],
];
const chars = (s) => [...s].length;

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const $ = (s, r = document) => r.querySelector(s);

const ICONS = {
  home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  comment: '<path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
};
function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name]; // static strings only
  return s;
}

function ago(ms) {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm ago';
  const hr = Math.floor(m / 60);
  if (hr < 24) return hr + 'h ago';
  const d = Math.floor(hr / 24);
  if (d < 30) return d + 'd ago';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function toast(msg) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3400);
}
const fail = (e) => { if (!e.silent) toast(e.message || 'Something went wrong. Try again.'); };

function endSession() {
  store.del(KEY.legacyToken); store.del(KEY.legacyName);
  st.name = null; st.username = null; st.recoveryCode = null;
}

function cookie(name) {
  const part = document.cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith(name + '='));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
}

async function api(path, { method = 'GET', body, auth = true } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && method !== 'GET' ? { 'X-CSRF-Token': cookie('confess_csrf') } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Can\'t reach the server. Check your connection and try again.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && auth) {
    endSession();
    toast('Your session ended. Please sign in again.');
    if (!/^#\/(login|register|forgot|recovery-code|)$/.test(location.hash)) st.next = location.hash;
    location.hash = '#/login';
    const err = new Error('unauthorized'); err.silent = true; throw err;
  }
  if (!res.ok) {
    const error = new Error((data && data.error) || 'Something went wrong. Try again.');
    error.status = res.status;
    throw error;
  }
  return data;
}

/* ---------- Small components ---------- */
const seal = (sm = false) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'seal-icon');
  svg.setAttribute('aria-hidden', 'true');
  const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  ghost.setAttribute('d', 'M12 2.8a7.4 7.4 0 0 0-7.4 7.4v9.2c0 .55.64.85 1.06.5l1.57-1.3 1.57 1.3a.78.78 0 0 0 1.02 0l1.66-1.35 1.66 1.35a.78.78 0 0 0 1.02 0l1.57-1.3 1.57 1.3c.42.35 1.06.05 1.06-.5v-9.2A7.4 7.4 0 0 0 12 2.8Z');
  ghost.setAttribute('fill', 'currentColor');
  const leftEye = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  leftEye.setAttribute('cx', '9');
  leftEye.setAttribute('cy', '10.5');
  leftEye.setAttribute('r', '1.15');
  leftEye.setAttribute('fill', '#593573');
  const rightEye = leftEye.cloneNode();
  rightEye.setAttribute('cx', '15');
  svg.append(ghost, leftEye, rightEye);
  return h('span', { class: 'seal' + (sm ? ' sm' : ''), 'aria-hidden': 'true' }, svg);
};
const catPill = (slug) => { const c = CATMAP[slug] || { emoji: '', label: slug }; return h('span', { class: 'pill' }, `${c.emoji} ${c.label}`); };

function tabBar(items, get, set, cls = 'tabs') {
  const chip = cls === 'chips';
  const el = h('div', { class: cls, role: chip ? 'radiogroup' : 'tablist' });
  const paint = () => el.replaceChildren(...items.map(([k, label]) => {
    const on = get() === k;
    return h('button', {
      type: 'button', class: on ? 'on' : '', role: chip ? 'radio' : 'tab', [chip ? 'aria-checked' : 'aria-selected']: String(on),
      onclick: () => { if (get() === k) return; set(k); paint(); },
    }, label);
  }));
  paint();
  return el;
}

function openModal({ title, content, actions = [], onClose }) {
  const prev = document.activeElement;
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    if (prev && prev.focus) prev.focus();
    if (onClose) onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } },
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h2', {}, title), content,
      h('div', { class: 'modal-actions' }, actions.map((a) => h('button', {
        class: 'btn ' + (a.kind || 'ghost'), type: 'button',
        onclick: async (ev) => {
          if (!a.onClick) return close();
          const b = ev.currentTarget; b.disabled = true;
          try { await a.onClick(close); } catch (e) { fail(e); } finally { b.disabled = false; }
        },
      }, a.label)))));
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  const f = overlay.querySelector('textarea,input,.btn.primary,.btn.danger');
  if (f) f.focus();
  return close;
}

function confirmDialog(title, text, label = 'Delete') {
  return new Promise((resolve) => {
    openModal({
      title, content: h('p', { class: 'muted' }, text), onClose: () => resolve(false),
      actions: [{ label: 'Cancel' }, { label, kind: 'danger', onClick: async (close) => { resolve(true); close(); } }],
    });
  });
}

function reportDialog(type, id) {
  let reason = '';
  const details = h('textarea', { class: 'input', rows: 3, maxlength: 300, placeholder: 'Add details (optional)', 'aria-label': 'Report details' });
  const list = h('div', { class: 'radio-list' }, REASONS.map(([v, l]) => h('label', { class: 'radio' },
    h('input', { type: 'radio', name: 'reason', value: v, onchange: () => { reason = v; } }), h('span', {}, l))));
  openModal({
    title: `Report this ${type}`,
    content: h('div', {}, list, details),
    actions: [{ label: 'Cancel' }, {
      label: 'Send report', kind: 'primary',
      onClick: async (close) => {
        if (!reason) { toast('Choose a reason first.'); return; }
        await api('/reports', { method: 'POST', body: { targetType: type, targetId: id, reason, details: details.value } });
        close(); toast('Report sent. A moderator will review it.');
      },
    }],
  });
}

const ENVELOPE = '<svg viewBox="0 0 120 90" fill="none" aria-hidden="true"><rect x="10" y="20" width="100" height="62" rx="8" fill="var(--art-paper)" stroke="var(--art-line)" stroke-width="2"/><path d="M12 24l48 34 48-34" stroke="var(--art-line)" stroke-width="2" stroke-linejoin="round"/><circle cx="60" cy="52" r="11" fill="var(--accent)"/><circle cx="60" cy="52" r="6.5" stroke="var(--on-accent)" stroke-opacity=".35" stroke-width="2"/></svg>';
function emptyState(title, text, cta) {
  const art = h('div'); art.innerHTML = ENVELOPE;
  return h('div', { class: 'empty' }, art, h('h3', {}, title), h('p', {}, text), cta && h('a', { class: 'btn primary', href: cta[1] }, cta[0]));
}

/* ---------- Story card ---------- */
async function shareStory(id) {
  const url = `${location.origin}/#/confession/${id}`;
  try {
    if (navigator.share) { await navigator.share({ title: 'An anonymous story on Afterthought', url }); return; }
    await navigator.clipboard.writeText(url);
    toast('Link copied.');
  } catch (e) {
    if (e.name !== 'AbortError') toast('Copy this link: ' + url);
  }
}

function storyCard(c, { onGone, onUpdate } = {}) {
  const root = h('article', { class: 'card' });
  async function react(k) {
    try {
      c = c.myReaction === k
        ? await api(`/confessions/${c.id}/reaction`, { method: 'DELETE' })
        : await api(`/confessions/${c.id}/reaction`, { method: 'PUT', body: { type: k } });
      paint(c.myReaction === k ? k : null);
      if (onUpdate) onUpdate(c);
    } catch (e) { fail(e); }
  }
  async function remove() {
    if (!(await confirmDialog('Delete this confession?', 'It will be removed for everyone, along with its comments and reactions. This can\'t be undone.'))) return;
    try { await api('/confessions/' + c.id, { method: 'DELETE' }); root.remove(); toast('Deleted.'); if (onGone) onGone(c); } catch (e) { fail(e); }
  }
  function paint(popKey) {
    root.replaceChildren(
      h('header', { class: 'card-head' }, seal(),
        h('div', { class: 'who' }, h('strong', {}, c.author), h('span', { class: 'meta' }, ago(c.createdAt) + (c.editedAt ? ', edited' : ''))),
        catPill(c.category)),
      h('p', { class: 'story' }, c.body),
      h('div', { class: 'reactions', role: 'group', 'aria-label': 'Reactions' },
        REACTIONS.map(([k, em, label]) => h('button', {
          type: 'button', class: 'react' + (c.myReaction === k ? ' on' : '') + (popKey === k ? ' pop' : ''),
          'aria-pressed': String(c.myReaction === k), 'aria-label': `${label}, ${c.reactions[k]}`, title: label, onclick: () => react(k),
        }, h('span', { class: 'em' }, em), c.reactions[k] > 0 && h('span', {}, c.reactions[k]))),
        h('span', { class: 'total' }, `${c.total} ${c.total === 1 ? 'reaction' : 'reactions'}`)),
      h('div', { class: 'actions' },
        h('a', { class: 'act', href: '#/confession/' + c.id }, icon('comment', 18), `${c.comments} ${c.comments === 1 ? 'comment' : 'comments'}`),
        h('button', { class: 'act', type: 'button', onclick: () => shareStory(c.id) }, icon('share', 18), 'Share'),
        c.mine
          ? [h('a', { class: 'act end', href: '#/edit/' + c.id }, icon('edit', 18), 'Edit'),
             h('button', { class: 'act', type: 'button', onclick: remove }, icon('trash', 18), 'Delete')]
          : h('button', { class: 'act end', type: 'button', onclick: () => reportDialog('confession', c.id) }, icon('flag', 18), 'Report')),
    );
  }
  paint();
  return root;
}

function storyList(fetchPage, empty, renderItem) {
  const items = h('div', { class: 'list', 'aria-busy': 'false' });
  const status = h('div', { class: 'list-status', role: 'status', 'aria-live': 'polite' });
  const moreBtn = h('button', { class: 'btn ghost', type: 'button', hidden: true, onclick: () => load(false) }, 'Show more');
  const el = h('div', {}, items, status, h('div', { class: 'more' }, moreBtn));
  let page = 1; let ticket = 0;
  const draw = renderItem ? (c) => renderItem(c, check) : ((c) => storyCard(c, { onGone: check }));
  function check() { if (!items.children.length) status.replaceChildren(empty); }
  function loadingCards() {
    const line = (size) => h('span', { class: 'skeleton-line ' + size });
    return h('div', { class: 'skeleton-list', 'aria-hidden': 'true' },
      Array.from({ length: 3 }, () => h('div', { class: 'card skeleton-card' },
        h('div', { class: 'skeleton-head' }, h('span', { class: 'skeleton-avatar' }),
          h('div', { class: 'skeleton-lines' }, line('short'), line('medium'))),
        line('long'), line('long'), line('medium'))));
  }
  async function load(reset) {
    if (reset) { page = 1; items.replaceChildren(); }
    const mine = ++ticket;
    moreBtn.hidden = true;
    items.setAttribute('aria-busy', 'true');
    status.setAttribute('aria-label', 'Loading stories');
    status.replaceChildren(loadingCards());
    try {
      const r = await fetchPage(page);
      if (mine !== ticket) return;
      items.setAttribute('aria-busy', 'false');
      status.removeAttribute('aria-label');
      status.replaceChildren();
      r.items.forEach((c) => items.append(draw(c)));
      page++;
      moreBtn.hidden = !r.hasMore;
      check();
    } catch (e) {
      if (mine !== ticket) return;
      items.setAttribute('aria-busy', 'false');
      status.removeAttribute('aria-label');
      status.replaceChildren(h('p', {}, e.silent ? '' : e.message));
      fail(e);
    }
  }
  return { el, reload: () => load(true) };
}

/* ---------- Layouts ---------- */
const app = $('#app');
const logo = () => h('a', { class: 'logo', href: '#/', 'aria-label': 'Afterthought home' },
  h('img', { src: '/logo.png', alt: 'Afterthought — A Home for Untold Stories' }));

function publicShell(content) {
  app.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'site-head' }, logo(),
      h('nav', { class: 'site-nav', 'aria-label': 'Main' },
        h('a', { class: 'home-link', href: '#/' }, 'Home'),
        h('a', { href: '#/about' }, 'About'),
        h('a', { href: '#/guidelines' }, 'Guidelines'),
        !st.username && h('a', { href: '#/login' }, 'Log in'),
        h('a', { class: 'btn primary', href: st.username ? '#/feed' : '#/register' }, st.username ? 'Open stories' : 'Get started'))),
    h('main', { id: 'main', tabindex: '-1' }, content),
    h('footer', { class: 'site-foot' },
      h('nav', { 'aria-label': 'Footer' },
        h('a', { href: '#/about' }, 'About'), h('a', { href: '#/guidelines' }, 'Community Guidelines'),
        h('a', { href: '#/privacy' }, 'Privacy Policy'), h('a', { href: '#/contact' }, 'Contact')),
      h('span', {}, `© ${new Date().getFullYear()} Afterthought. All rights reserved.`))));
}

const NAV = [['home', '#/feed', 'Home', 'home'], ['explore', '#/explore', 'Explore', 'compass'], ['activity', '#/activity', 'My Activity', 'clock'], ['settings', '#/settings', 'Settings', 'settings']];
function shell(active, content) {
  const side = h('aside', { class: 'side' }, logo(),
    h('a', { class: 'btn primary lg', href: '#/create' }, icon('plus', 20), 'Create Confession'),
    h('nav', { 'aria-label': 'Main' }, NAV.map(([k, href, label, ic]) => h('a', { href, class: active === k ? 'on' : '', 'aria-current': active === k ? 'page' : null }, icon(ic), label))),
    h('div', { class: 'who-am-i' }, seal(), h('div', { style: 'min-width:0' }, 'Writing as', h('strong', {}, st.name))));
  const bn = (k, href, label, ic) => h('a', { href, class: active === k ? 'on' : '' }, icon(ic, 22), label);
  const bottom = h('nav', { class: 'bottom', 'aria-label': 'Main' },
    bn('home', '#/feed', 'Home', 'home'), bn('explore', '#/explore', 'Explore', 'compass'),
    h('a', { href: '#/create', class: 'create', 'aria-label': 'Create Confession' }, h('span', { class: 'dot' }, icon('plus', 26)), 'Write'),
    bn('activity', '#/activity', 'Activity', 'clock'), bn('settings', '#/settings', 'Settings', 'settings'));
  app.replaceChildren(h('div', { class: 'shell' }, side,
    h('main', { class: 'content', id: 'main' }, h('div', { class: 'topbar' }, logo()), content), bottom));
}

/* ---------- Public views ---------- */
const CAT_BLURB = {
  love: 'Crushes, first dates, quiet devotion.', secret: 'Things you\'ve carried alone.', heartbreak: 'Endings, and what came after.',
  life_story: 'A chapter you\'ve never told.', friendship: 'People who stayed, or didn\'t.', regret: 'What you\'d do differently.',
};

function viewLanding() {
  const art = h('div', { class: 'hero-art' },
    h('img', {
      src: '/afterthought-neon-confession.gif',
      alt: 'A person writing anonymously at a laptop in a cozy neon-lit room',
      width: 506,
      height: 336,
      fetchpriority: 'high',
    }));
  publicShell(h('div', {},
    h('section', { class: 'hero' },
      h('div', {},
        h('h1', {}, 'Some stories are better told anonymously.'),
        h('p', {}, 'Write the thing you\'ve never said out loud. Read what others couldn\'t say either. Create an anonymous username and keep your stories with a password.'),
        h('div', { class: 'row' }, h('a', { class: 'btn primary lg', href: '#/register' }, 'Get Started'), h('a', { class: 'btn ghost lg', href: '#/login' }, 'Log in'), h('a', { class: 'btn quiet lg', href: '#/feed' }, 'Explore Stories'))),
      art),
    h('section', { class: 'section', id: 'how' }, h('h2', {}, 'How it works'),
      h('p', { class: 'lead' }, 'Create an anonymous account, then share and revisit your stories.'),
      h('div', { class: 'steps' },
        [['Choose a username', 'Pick any nickname. No real name, email or phone number needed.'],
         ['Share your story', 'Write your confession and pick a category. Nobody sees who wrote it.'],
         ['Come back anytime', 'Sign in with your username and password to find your confessions, comments and reactions.']]
          .map(([t, d]) => h('div', { class: 'step' }, h('h3', {}, t), h('p', {}, d))))),
    h('section', { class: 'section' }, h('h2', {}, 'Find the story you need'),
      h('p', { class: 'lead' }, 'Every confession lives in one of six categories.'),
      h('div', { class: 'cat-grid' }, CATS.map((c) => h('div', { class: 'cat' }, h('span', { class: 'em' }, c.emoji), h('div', {}, h('strong', {}, c.label), h('span', {}, CAT_BLURB[c.slug] || '')))))),
    h('section', { class: 'section' },
      h('div', { class: 'why' },
        h('div', {}, h('h2', { style: 'font-weight:700;font-size:2.4rem;letter-spacing:-.035em;margin-bottom:.8rem' }, 'Why anonymous?'),
          h('p', { class: 'muted', style: 'font-size:1.08rem' }, 'People are more honest when nobody is watching. Your account uses only a username and password: no email, phone number or real name.')),
        h('div', {}, h('ul', {}, h('li', {}, 'No real-identity details required.'), h('li', {}, 'Edit or delete your own confessions any time.'), h('li', {}, 'Every report is reviewed by a moderator.')),
          h('p', { class: 'fine' }, 'A display name hides you from other readers. It doesn\'t guarantee the platform can\'t identify an abusive session: your posts are tied to a private anonymous ID so you can come back to them.'))))));
}

function viewStart() {
  location.hash = '#/register';
}

function authField(id, label, type, options = {}) {
  const input = h('input', {
    class: 'input', id, type, required: true,
    autocomplete: options.autocomplete || 'off',
    ...(options.maxlength ? { maxlength: options.maxlength } : {}),
    ...(options.minlength ? { minlength: options.minlength } : {}),
    ...(options.placeholder ? { placeholder: options.placeholder } : {}),
  });
  return { input, label: h('label', { class: 'field-label', for: id }, label) };
}

function authCard(title, description, form, footer) {
  publicShell(h('div', { class: 'start' }, h('section', { class: 'start-card auth-card' },
    h('h1', {}, title),
    h('p', { class: 'muted auth-description' }, description),
    form, footer)));
}

function viewRegister() {
  if (st.username) { location.hash = st.next || '#/feed'; return; }
  const username = authField('register-username', 'Choose username', 'text', { maxlength: 30, autocomplete: 'username', placeholder: 'A nickname of your choice' });
  const password = authField('register-password', 'Create password', 'password', { minlength: 12, maxlength: 128, autocomplete: 'new-password' });
  const confirm = authField('register-confirm', 'Confirm password', 'password', { minlength: 12, maxlength: 128, autocomplete: 'new-password' });
  const hint = h('p', { class: 'field-hint' }, 'Use at least 12 characters. Longer passwords are safer.');
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary lg', type: 'submit' }, 'Create account');
  const form = h('form', { class: 'auth-form', onsubmit: async (e) => {
    e.preventDefault(); error.hidden = true; submit.disabled = true;
    try {
      const legacyToken = store.get(KEY.legacyToken);
      const r = await api('/auth/register', {
        method: 'POST', auth: false,
        body: { username: username.input.value, password: password.input.value, confirmPassword: confirm.input.value, legacyToken: legacyToken || undefined },
      });
      endSession();
      st.name = r.name; st.username = r.username; st.recoveryCode = r.recoveryCode;
      location.hash = '#/recovery-code';
    } catch (ex) { error.textContent = ex.message; error.hidden = false; submit.disabled = false; }
  } },
  username.label, username.input, password.label, password.input, hint,
  confirm.label, confirm.input, error, submit);
  authCard('Create your account', 'A username and password are all you need. No real name, email or phone number.',
    form, h('p', { class: 'auth-switch' }, 'Already have an account? ', h('a', { href: '#/login' }, 'Log in')));
}

function viewLogin() {
  if (st.username) { location.hash = st.next || '#/feed'; return; }
  const username = authField('login-username', 'Username', 'text', { maxlength: 30, autocomplete: 'username' });
  username.input.value = st.loginUsername || '';
  const password = authField('login-password', 'Password', 'password', { maxlength: 128, autocomplete: 'current-password' });
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary lg', type: 'submit' }, 'Log in');
  const form = h('form', { class: 'auth-form', onsubmit: async (e) => {
    e.preventDefault(); error.hidden = true; submit.disabled = true;
    try {
      const r = await api('/auth/login', { method: 'POST', auth: false, body: { username: username.input.value, password: password.input.value } });
      endSession();
      st.name = r.name; st.username = r.username; st.loginUsername = null;
      const next = st.next || '#/feed'; st.next = null; location.hash = next;
    } catch (ex) { error.textContent = ex.message; error.hidden = false; submit.disabled = false; }
  } }, username.label, username.input, password.label, password.input, error, submit);
  authCard('Welcome back', 'Sign in to return to your confessions and conversations.',
    form, h('div', { class: 'auth-switch' },
      h('a', { href: '#/forgot' }, 'Forgot password?'),
      h('p', {}, 'New here? ', h('a', { href: '#/register' }, 'Create an account'))));
}

function viewForgot() {
  if (st.username) { location.hash = '#/settings'; return; }
  const username = authField('recover-username', 'Username', 'text', { maxlength: 30, autocomplete: 'username' });
  const recovery = authField('recover-code', 'Recovery code', 'text', { maxlength: 128, autocomplete: 'off' });
  const password = authField('recover-password', 'New password', 'password', { minlength: 12, maxlength: 128, autocomplete: 'new-password' });
  const confirm = authField('recover-confirm', 'Confirm new password', 'password', { minlength: 12, maxlength: 128, autocomplete: 'new-password' });
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary lg', type: 'submit' }, 'Reset password');
  const form = h('form', { class: 'auth-form', onsubmit: async (e) => {
    e.preventDefault(); error.hidden = true; submit.disabled = true;
    try {
      await api('/auth/recover', {
        method: 'POST', auth: false,
        body: { username: username.input.value, recoveryCode: recovery.input.value, newPassword: password.input.value, confirmPassword: confirm.input.value },
      });
      st.loginUsername = username.input.value;
      toast('Password reset. Sign in with your new password.');
      location.hash = '#/login';
    } catch (ex) { error.textContent = ex.message; error.hidden = false; submit.disabled = false; }
  } },
  username.label, username.input, recovery.label, recovery.input, password.label, password.input,
  confirm.label, confirm.input, error, submit);
  authCard('Recover your account', 'Enter your username and the recovery code you saved when you created your account.',
    form, h('p', { class: 'auth-switch' }, h('a', { href: '#/login' }, 'Back to log in')));
}

function viewRecoveryCode() {
  if (!st.recoveryCode) { location.hash = st.username ? '#/feed' : '#/login'; return; }
  const code = st.recoveryCode;
  const saved = h('input', { type: 'checkbox', id: 'recovery-saved' });
  const continueButton = h('button', { class: 'btn primary lg', type: 'button', disabled: true, onclick: () => {
    st.recoveryCode = null;
    const next = st.next || '#/feed'; st.next = null; location.hash = next;
  } }, 'Continue to Afterthought.');
  saved.addEventListener('change', () => { continueButton.disabled = !saved.checked; });
  const form = h('div', { class: 'auth-form' },
    h('div', { class: 'notice' }, h('strong', {}, 'Save this code now'), h('p', {}, 'It is shown only once. Anyone with it can reset your password. Store it somewhere private and do not share it.')),
    h('code', { class: 'recovery-code' }, code),
    h('div', { class: 'recovery-actions' },
      h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(code); toast('Recovery code copied.'); } catch { toast('Copy is unavailable here. Select the code and copy it manually.'); }
      } }, 'Copy code'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => {
        const url = URL.createObjectURL(new Blob([`Afterthought recovery code\n\n${code}\n`], { type: 'text/plain' }));
        const link = h('a', { href: url, download: 'confess-recovery-code.txt' });
        link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } }, 'Download code')),
    h('label', { class: 'saved-check' }, saved, ' I have saved my recovery code somewhere safe.'),
    continueButton);
  authCard('Your recovery code', 'This private code is the only way to reset your password if you forget it.',
    form, h('p', { class: 'auth-switch' }, 'Keep it private. Afterthought will never ask you to share it.'));
}

function viewPage(key) {
  const P = {
    about: ['About Afterthought', [
      ['p', 'Afterthought is a place to write what you can\'t say out loud, and to read what others can\'t either.'],
      ['p', 'There are no public profiles, followers or messages. Just anonymous stories, four ways to react, and kind comments.']]],
    guidelines: ['Community Guidelines', [
      ['p', 'Afterthought works because people feel safe here. Please keep it that way.'],
      ['ul', ['Be kind. React and comment the way you\'d want someone to respond to you.', 'No harassment, bullying or hate speech.', 'Keep identifying details out: yours or anyone else\'s. No emails, phone numbers, addresses or full names of private people.', 'No threats, and nothing that encourages harm to others or yourself.', 'No spam, ads or links to other sites.', 'Content involving minors in a sexual context is never allowed and will be removed.']],
      ['h2', 'If you are in crisis'],
      ['p', 'Moderators can\'t respond to posts in real time. If you or someone else is in immediate danger, contact your local emergency services or someone you trust.'],
      ['h2', 'Reporting'],
      ['p', 'Use the Report button on any confession or comment. Moderators review reports and remove content that breaks these guidelines.']]],
    privacy: ['Privacy Policy', [
      ['h2', 'What we ask for'], ['p', 'A username and password. No email, phone number or real name is requested.'],
      ['h2', 'What we store'], ['ul', ['Your username, a securely hashed password and recovery code, and a private persistent session cookie.', 'Your confessions, comments, reactions and reports, linked to a private internal account ID.']],
      ['h2', 'What others see'], ['p', 'Your username, the category, and when you posted. Account ownership is tied to a private internal ID, not your username.'],
      ['h2', 'The limits of anonymity'], ['p', 'A display name hides your identity from other people. It doesn\'t guarantee that the platform can\'t identify abusive sessions: your posts are linked to your anonymous ID, and the hosting provider may see technical data such as IP addresses in server logs. Don\'t post details that could identify you or someone else.'],
      ['h2', 'Your control'], ['p', 'You can edit or delete your own confessions and comments at any time. You can change your username or password in Settings. Keep your recovery code somewhere safe: it is the only way to reset a forgotten password.']]],
    contact: ['Contact', [['p', 'To flag a story or comment, use the Report button on it. Moderators review every report.'],
      st.contactEmail ? ['p', 'For anything else, email ', st.contactEmail] : null]],
  };
  const [title, blocks] = P[key];
  publicShell(h('div', { class: 'doc' }, h('h1', {}, title), blocks.filter(Boolean).map(([t, ...v]) => {
    if (t === 'p') return h('p', {}, v[0], v[1] && h('a', { href: 'mailto:' + v[1] }, v[1]));
    if (t === 'h2') return h('h2', {}, v[0]);
    return h('ul', {}, v[0].map((x) => h('li', {}, x)));
  })));
}

/* ---------- App views ---------- */
function viewFeed() {
  const f = st.feed;
  const list = storyList((p) => {
    const q = new URLSearchParams({ page: p, sort: f.sort === 'newest' ? 'newest' : 'liked' });
    if (f.sort === 'category') q.set('category', f.category);
    return api('/confessions?' + q);
  }, emptyState('No stories here yet', 'Be the first to share one.', ['Create Confession', '#/create']));
  const chips = tabBar(CATS.map((c) => [c.slug, `${c.emoji} ${c.label}`]), () => f.category, (k) => { f.category = k; list.reload(); }, 'chips');
  chips.hidden = f.sort !== 'category';
  const tabs = tabBar([['liked', 'Most liked'], ['category', 'By category'], ['newest', 'Newest']], () => f.sort, (k) => { f.sort = k; chips.hidden = k !== 'category'; list.reload(); });
  shell('home', h('div', { class: 'col' }, h('h1', { class: 'page-title' }, 'Stories'),
    h('a', { class: 'composer', href: '#/create' }, seal(), 'Write something you\'ve never told anyone...'), tabs, chips, list.el));
  list.reload();
}

function viewExplore() {
  const e = st.explore;
  const list = storyList((p) => {
    const q = new URLSearchParams({ page: p, sort: e.sort });
    if (e.q) q.set('q', e.q);
    if (e.category) q.set('category', e.category);
    return api('/confessions?' + q);
  }, emptyState('No stories found', 'Try a different word or category.'));
  const input = h('input', { class: 'input', type: 'search', maxlength: 80, placeholder: 'Search confessions, keywords...', value: e.q, 'aria-label': 'Search confessions' });
  let t;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { e.q = input.value.trim(); list.reload(); }, 300); });
  let topicList;
  const syncTopicSelection = () => {
    topicList?.querySelectorAll('.explore-topic').forEach((button, index) => {
      const selected = CATS[index].slug === e.category;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  };
  const chips = tabBar([['', 'All'], ...CATS.map((c) => [c.slug, `${c.emoji} ${c.label}`])], () => e.category, (k) => {
    e.category = k;
    syncTopicSelection();
    list.reload();
  }, 'chips');
  const tabs = tabBar([['liked', 'Most liked'], ['newest', 'Newest']], () => e.sort, (k) => { e.sort = k; list.reload(); });
  topicList = h('div', { class: 'explore-topics' }, CATS.map((c) => h('button', {
    class: 'explore-topic', type: 'button', 'aria-pressed': 'false',
    onclick: () => {
      const index = CATS.findIndex((category) => category.slug === c.slug) + 1;
      chips.querySelectorAll('button')[index].click();
    },
  }, h('span', { class: 'explore-topic-emoji', 'aria-hidden': 'true' }, c.emoji),
  h('span', {}, c.label), h('span', { class: 'explore-topic-arrow', 'aria-hidden': 'true' }, '›'))));
  const main = h('section', { class: 'explore-main', 'aria-label': 'Explore confessions' },
    h('header', { class: 'explore-heading' },
      h('h1', { class: 'explore-title' }, 'Explore ', h('span', {}, 'Confessions'), h('span', { class: 'explore-heart', 'aria-hidden': 'true' }, '♡')),
      h('p', { class: 'explore-lead' }, 'Discover anonymous thoughts, stories and secrets from people like you.')),
    h('div', { class: 'search explore-search' }, icon('search', 19), input),
    h('div', { class: 'explore-filters', 'aria-label': 'Filter stories by category' }, chips),
    h('div', { class: 'explore-sort' }, tabs),
    h('div', { class: 'explore-results' }, list.el));
  const rail = h('aside', { class: 'explore-rail', 'aria-label': 'Explore guide' },
    h('section', { class: 'explore-panel explore-community' },
      h('div', { class: 'explore-panel-icon' }, icon('compass', 23)),
      h('p', { class: 'explore-eyebrow' }, 'A space for everyone'),
      h('h2', {}, 'Our community'),
      h('p', { class: 'explore-panel-copy' }, 'Read the thoughts and stories people find hard to say out loud.'),
      h('div', { class: 'explore-stat' }, h('strong', {}, CATS.length), h('span', {}, CATS.length === 1 ? 'topic to explore' : 'topics to explore'))),
    h('section', { class: 'explore-panel explore-topic-panel' },
      h('h2', {}, 'Explore by feeling'),
      h('p', { class: 'explore-panel-copy' }, 'Choose a category to find stories that resonate.'),
      topicList),
    h('section', { class: 'explore-panel explore-note' },
      h('span', { class: 'explore-quote-mark', 'aria-hidden': 'true' }, '“'),
      h('blockquote', {}, 'Some stories are easier to share when you can stay anonymous.'),
      h('a', { href: '#/privacy' }, 'Your privacy matters ', h('span', { 'aria-hidden': 'true' }, '→'))));
  shell('explore', h('div', { class: 'explore-layout' }, main, rail));
  list.reload();
}

async function viewCompose(id) {
  const my = navId;
  const slot = h('div');
  shell('create', h('div', { class: 'col' }, h('h1', { class: 'page-title' }, id ? 'Edit confession' : 'Create confession'), slot));
  let c = null;
  if (id) {
    slot.textContent = 'Loading…';
    try { c = await api('/confessions/' + id); } catch (e) { fail(e); if (my === navId) location.hash = '#/feed'; return; }
    if (my !== navId) return;
    if (!c.mine) { toast('You can only edit your own confessions.'); location.hash = '#/feed'; return; }
  }
  let cat = c ? c.category : '';
  let previewing = false;
  const ta = h('textarea', { class: 'input write', placeholder: 'Write something you\'ve never told anyone...', 'aria-label': 'Your confession' });
  ta.value = c ? c.body : '';
  const count = h('span', {});
  const pub = h('button', { class: 'btn primary', type: 'button' }, id ? 'Save changes' : 'Publish');
  const pbtn = h('button', { class: 'btn ghost', type: 'button' }, 'Preview');
  const chips = tabBar(CATS.map((x) => [x.slug, `${x.emoji} ${x.label}`]), () => cat, (k) => { cat = k; sync(); }, 'chips');
  const prev = h('div', { class: 'card preview', hidden: true });
  const editor = h('div', {}, ta, h('div', { class: 'compose-meta' }, h('span', {}, 'Leave out names, emails and phone numbers. They can identify you.'), count));
  function sync() {
    const n = chars(ta.value.trim());
    count.textContent = `${n}/1000`;
    count.className = 'count' + (n > 1000 ? ' over' : '');
    pub.disabled = !cat || n < 10 || n > 1000;
  }
  ta.addEventListener('input', sync);
  pbtn.addEventListener('click', () => {
    previewing = !previewing;
    editor.hidden = previewing; prev.hidden = !previewing;
    pbtn.textContent = previewing ? 'Keep editing' : 'Preview';
    if (previewing) {
      prev.replaceChildren(h('header', { class: 'card-head' }, seal(), h('div', { class: 'who' }, h('strong', {}, st.name), h('span', { class: 'tag' }, 'Preview')), cat ? catPill(cat) : h('span', { class: 'pill' }, 'No category yet')),
        h('p', { class: 'story' }, ta.value.trim() || 'Nothing written yet.'));
    }
  });
  pub.addEventListener('click', async () => {
    pub.disabled = true;
    try {
      const body = { category: cat, body: ta.value.trim() };
      if (id) await api('/confessions/' + id, { method: 'PUT', body }); else await api('/confessions', { method: 'POST', body });
      st.feed.sort = 'newest';
      toast(id ? 'Changes saved.' : 'Published.');
      location.hash = '#/feed';
    } catch (e) { fail(e); sync(); }
  });
  slot.replaceChildren(
    h('label', { class: 'field-label' }, 'Category'), chips, editor, prev,
    h('div', { class: 'compose-actions' }, pub, pbtn, h('a', { class: 'btn quiet', href: '#/feed' }, 'Cancel')),
    h('p', { class: 'fine', style: 'margin-top:1.4rem' }, 'If you\'re in immediate danger, contact local emergency services or someone you trust. Moderators can\'t respond in real time.'));
  sync();
  ta.focus();
}

function commentComposer(ph, label, submit, cancel) {
  const ta = h('textarea', { class: 'input', rows: 3, placeholder: ph, 'aria-label': ph });
  const cnt = h('span', { class: 'count' }, '0/500');
  const btn = h('button', { class: 'btn primary', type: 'button', disabled: true }, label);
  const sync = () => { const n = chars(ta.value.trim()); cnt.textContent = n + '/500'; cnt.classList.toggle('over', n > 500); btn.disabled = n < 1 || n > 500; };
  ta.addEventListener('input', sync);
  btn.addEventListener('click', async () => { btn.disabled = true; try { await submit(ta.value.trim()); } catch (e) { fail(e); sync(); } });
  return h('div', { class: 'ccomposer' }, ta, h('div', { class: 'row' }, cnt, h('span', { class: 'grow' }), cancel && h('button', { class: 'btn quiet', type: 'button', onclick: cancel }, 'Cancel'), btn));
}

function commentEl(cm, replies, c, refresh) {
  const slot = h('div');
  const actions = h('div', { class: 'c-actions' });
  if (!cm.parentId) {
    actions.append(h('button', { class: 'link', type: 'button', onclick: () => {
      if (slot.firstChild) { slot.replaceChildren(); return; }
      slot.replaceChildren(commentComposer('Write a reply…', 'Reply', async (body) => {
        await api(`/confessions/${c.id}/comments`, { method: 'POST', body: { body, parentId: cm.id } }); await refresh();
      }, () => slot.replaceChildren()));
      slot.querySelector('textarea').focus();
    } }, 'Reply'));
  }
  if (cm.mine) {
    actions.append(h('button', { class: 'link', type: 'button', onclick: async () => {
      if (!(await confirmDialog('Delete this comment?', 'Any replies to it will be removed too.'))) return;
      try { await api('/comments/' + cm.id, { method: 'DELETE' }); toast('Deleted.'); refresh(); } catch (e) { fail(e); }
    } }, 'Delete'));
  } else {
    actions.append(h('button', { class: 'link', type: 'button', onclick: () => reportDialog('comment', cm.id) }, 'Report'));
  }
  return h('div', { class: 'comment' },
    h('div', { class: 'c-head' }, seal(true), h('strong', {}, cm.author), h('span', { class: 'meta' }, ago(cm.createdAt))),
    h('p', { class: 'c-body' }, cm.body), actions, slot,
    replies.length > 0 && h('div', { class: 'replies' }, replies.map((r) => commentEl(r, [], c, refresh))));
}

function viewDetail(id) {
  const my = navId;
  const slot = h('div', {}, 'Loading…');
  shell('home', h('div', { class: 'col' },
    h('a', { class: 'back', href: '#/feed', onclick: (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } } }, icon('arrow-left', 18), 'Back'), slot));
  async function render() {
    try {
      const [c, cm] = await Promise.all([api('/confessions/' + id), api(`/confessions/${id}/comments`)]);
      if (my !== navId) return;
      const by = {};
      cm.items.forEach((x) => { (by[x.parentId || 0] = by[x.parentId || 0] || []).push(x); });
      slot.replaceChildren(
        storyCard(c, { onGone: () => { location.hash = '#/feed'; } }),
        h('section', { class: 'comments', 'aria-label': 'Comments' },
          h('h2', {}, `Comments (${cm.items.length})`),
          commentComposer('Say something kind…', 'Post comment', async (body) => {
            await api(`/confessions/${id}/comments`, { method: 'POST', body: { body } }); toast('Comment posted.'); await render();
          }),
          cm.items.length ? h('div', {}, (by[0] || []).map((x) => commentEl(x, by[x.id] || [], c, render))) : h('p', { class: 'muted' }, 'No comments yet. Be the first to reply with kindness.')));
    } catch (e) {
      if (my !== navId || e.silent) return;
      slot.replaceChildren(emptyState('Story not found', 'It may have been deleted or removed by a moderator.', ['Back to stories', '#/feed']));
    }
  }
  render();
}

function viewActivity() {
  const a = st.activity = st.activity || { tab: 'mine' };
  const empties = {
    mine: emptyState('You haven\'t shared anything yet', 'Your confessions will appear here.', ['Create Confession', '#/create']),
    comments: emptyState('No comments yet', 'Comments you write will appear here.', ['Browse stories', '#/feed']),
    liked: emptyState('No reactions yet', 'Stories you react to will appear here.', ['Browse stories', '#/feed']),
  };
  const commentItem = (cm) => h('a', { class: 'my-comment', href: '#/confession/' + cm.confessionId },
    h('p', { class: 'on' }, `On “${cm.confessionSnippet}${cm.confessionSnippet.length >= 90 ? '…' : ''}”`), h('p', {}, cm.body), h('span', { class: 'meta' }, ago(cm.createdAt)));
  const holder = h('div');
  const confessionCount = h('strong', {}, '—');
  const reactionCount = h('strong', {}, '—');
  const commentCount = h('strong', {}, '—');
  const summaryStatus = h('p', { class: 'activity-summary-status', role: 'status' }, 'Loading your activity…');
  const recentList = h('ol', { class: 'activity-timeline', 'aria-live': 'polite' });
  const summarySlot = h('div', { class: 'activity-summary-content', 'aria-busy': 'true' },
    h('div', { class: 'activity-primary-stat' }, confessionCount, h('span', {}, 'Total confessions')),
    h('div', { class: 'activity-secondary-stats' },
      h('div', {}, h('span', { class: 'activity-stat-icon', 'aria-hidden': 'true' }, '♥'), reactionCount, h('span', {}, 'Reactions received')),
      h('div', {}, h('span', { class: 'activity-stat-icon', 'aria-hidden': 'true' }, '◯'), commentCount, h('span', {}, 'Comments received'))),
    summaryStatus);
  const statsPanel = h('section', { class: 'activity-panel activity-stats-panel' },
    h('h2', {}, icon('clock', 19), 'Activity stats'), summarySlot);
  const recentPanel = h('section', { class: 'activity-panel activity-recent-panel' },
    h('div', { class: 'activity-panel-heading' }, h('h2', {}, icon('clock', 19), 'Recent activity')),
    recentList);
  async function loadSummary() {
    summarySlot.setAttribute('aria-busy', 'true');
    summaryStatus.replaceChildren('Loading your activity…');
    try {
      const data = await api('/me/activity-summary');
      const format = (n) => new Intl.NumberFormat().format(n);
      confessionCount.textContent = format(data.stats.confessions);
      reactionCount.textContent = format(data.stats.reactionsReceived);
      commentCount.textContent = format(data.stats.commentsReceived);
      const messages = {
        published: 'You shared a confession',
        received_reaction: 'Someone reacted to your confession',
        received_comment: 'Someone commented on your confession',
        commented: 'You commented on a story',
      };
      recentList.replaceChildren(...data.recent.map((event) => {
        const reaction = REACTIONS.find(([key]) => key === event.reactionType);
        const title = event.type === 'reacted'
          ? `You reacted${reaction ? ` with ${reaction[2]}` : ''} to a story`
          : messages[event.type] || 'Activity on a story';
        const mark = event.type === 'published' ? '✦'
          : event.type === 'received_comment' || event.type === 'commented' ? '◯'
            : reaction ? reaction[1] : '♥';
        const snippet = [...event.body].length > 78 ? [...event.body].slice(0, 78).join('') + '…' : event.body;
        return h('li', {}, h('a', { class: 'activity-event', href: '#/confession/' + event.confessionId },
          h('span', { class: 'activity-event-mark', 'aria-hidden': 'true' }, mark),
          h('span', { class: 'activity-event-copy' },
            h('strong', {}, title),
            h('span', { class: 'activity-event-snippet' }, `“${snippet}”`),
            h('span', { class: 'meta' }, ago(event.createdAt)))));
      }));
      if (!data.recent.length) {
        recentList.replaceChildren(h('li', { class: 'activity-no-events' }, 'Your recent confessions, comments and reactions will appear here.'));
      }
      summaryStatus.replaceChildren();
    } catch (e) {
      if (e.silent) return;
      recentList.replaceChildren();
      summaryStatus.replaceChildren(
        h('span', { class: 'error' }, e.message),
        h('button', { class: 'link', type: 'button', onclick: loadSummary }, 'Try again'));
    } finally {
      summarySlot.setAttribute('aria-busy', 'false');
    }
  }
  function mount() {
    const path = { mine: '/me/confessions', comments: '/me/comments', liked: '/me/reactions' }[a.tab];
    const renderItem = a.tab === 'comments' ? commentItem : (c, check) => storyCard(c, {
      onGone: () => { check(); loadSummary(); },
      onUpdate: () => { loadSummary(); if (a.tab === 'liked') mount(); },
    });
    const list = storyList((p) => api(`${path}?page=${p}`), empties[a.tab], renderItem);
    holder.replaceChildren(list.el);
    list.reload();
  }
  const tabs = tabBar([['mine', 'My Confessions'], ['comments', 'My Comments'], ['liked', 'Liked Confessions']], () => a.tab, (k) => { a.tab = k; mount(); });
  tabs.classList.add('activity-tabs');
  const main = h('section', { class: 'activity-main', 'aria-label': 'Your activity' },
    h('header', { class: 'activity-heading' },
      h('h1', { class: 'activity-title' }, 'My Activity ', h('span', { 'aria-hidden': 'true' }, '♡')),
      h('p', {}, 'Manage your confessions, check reactions and keep track of your activity.')),
    tabs, holder);
  const rail = h('aside', { class: 'activity-rail', 'aria-label': 'Activity summary' },
    statsPanel, recentPanel);
  shell('activity', h('div', { class: 'activity-layout' }, main, rail));
  mount();
  loadSummary();
}

function viewSettings() {
  const username = authField('settings-username', 'Username', 'text', { maxlength: 30, autocomplete: 'username' });
  username.input.value = st.username;
  const usernameError = h('p', { class: 'error', role: 'alert', hidden: true });
  const saveUsername = h('button', { class: 'btn primary', type: 'submit' }, 'Save username');
  const usernameForm = h('form', { class: 'settings-form', onsubmit: async (e) => {
    e.preventDefault(); usernameError.hidden = true; saveUsername.disabled = true;
    try {
      const r = await api('/me', { method: 'PATCH', body: { username: username.input.value } });
      st.username = r.username; st.name = r.name; toast('Username updated. Your activity is unchanged.'); viewSettings();
    } catch (ex) { usernameError.textContent = ex.message; usernameError.hidden = false; saveUsername.disabled = false; }
  } }, username.label, username.input, usernameError, saveUsername);

  const currentPassword = authField('settings-current-password', 'Current password', 'password', { maxlength: 128, autocomplete: 'current-password' });
  const newPassword = authField('settings-new-password', 'New password', 'password', { minlength: 12, maxlength: 128, autocomplete: 'new-password' });
  const confirmPassword = authField('settings-confirm-password', 'Confirm new password', 'password', { minlength: 12, maxlength: 128, autocomplete: 'new-password' });
  const passwordError = h('p', { class: 'error', role: 'alert', hidden: true });
  const savePassword = h('button', { class: 'btn primary', type: 'submit' }, 'Change password');
  const passwordForm = h('form', { class: 'settings-form', onsubmit: async (e) => {
    e.preventDefault(); passwordError.hidden = true; savePassword.disabled = true;
    try {
      await api('/me/password', { method: 'POST', body: {
        currentPassword: currentPassword.input.value,
        newPassword: newPassword.input.value,
        confirmPassword: confirmPassword.input.value,
      } });
      currentPassword.input.value = ''; newPassword.input.value = ''; confirmPassword.input.value = '';
      toast('Password changed. Other signed-in sessions were logged out.');
    } catch (ex) { passwordError.textContent = ex.message; passwordError.hidden = false; }
    savePassword.disabled = false;
  } }, currentPassword.label, currentPassword.input, newPassword.label, newPassword.input,
  h('p', { class: 'field-hint' }, 'Use at least 12 characters. Longer passwords are safer.'),
  confirmPassword.label, confirmPassword.input, passwordError, savePassword);

  const recoveryPassword = authField('recovery-current-password', 'Verify with your password', 'password', { maxlength: 128, autocomplete: 'current-password' });
  const recoveryError = h('p', { class: 'error', role: 'alert', hidden: true });
  const newRecoveryCode = h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
    recoveryError.hidden = true; newRecoveryCode.disabled = true;
    try {
      const r = await api('/me/recovery-code', { method: 'POST', body: { currentPassword: recoveryPassword.input.value } });
      recoveryPassword.input.value = ''; st.recoveryCode = r.recoveryCode; location.hash = '#/recovery-code';
    } catch (ex) { recoveryError.textContent = ex.message; recoveryError.hidden = false; }
    newRecoveryCode.disabled = false;
  } }, 'Generate new recovery code');

  const logout = h('button', { class: 'btn danger', type: 'button', onclick: async () => {
    logout.disabled = true;
    try {
      await api('/auth/logout', { method: 'POST' });
      endSession(); st.activity = null; toast('You are logged out.'); location.hash = '#/';
    } catch (ex) { fail(ex); logout.disabled = false; }
  } }, 'Log out');

  const passwordDisclosure = h('details', { class: 'panel settings-disclosure' },
    h('summary', { class: 'settings-disclosure-summary' },
      h('span', { class: 'settings-disclosure-copy' },
        h('strong', {}, 'Change password'),
        h('span', { class: 'settings-disclosure-description' }, 'Update the password you use to sign in.')),
      h('span', { class: 'settings-disclosure-icon', 'aria-hidden': 'true' }, '+')),
    h('div', { class: 'settings-disclosure-body' },
      h('p', {}, 'Use a strong password you do not use elsewhere.'), passwordForm));
  const recoveryDisclosure = h('details', { class: 'panel settings-disclosure' },
    h('summary', { class: 'settings-disclosure-summary' },
      h('span', { class: 'settings-disclosure-copy' },
        h('strong', {}, 'Recovery code'),
        h('span', { class: 'settings-disclosure-description' }, 'View or replace your password recovery code.')),
      h('span', { class: 'settings-disclosure-icon', 'aria-hidden': 'true' }, '+')),
    h('div', { class: 'settings-disclosure-body' },
      h('p', {}, 'Your recovery code is the only way to reset your password. Generating a new one invalidates the previous code.'),
      recoveryPassword.label, recoveryPassword.input, recoveryError, newRecoveryCode));
  passwordDisclosure.addEventListener('toggle', () => {
    if (passwordDisclosure.open) recoveryDisclosure.open = false;
  });
  recoveryDisclosure.addEventListener('toggle', () => {
    if (recoveryDisclosure.open) passwordDisclosure.open = false;
  });

  shell('settings', h('div', { class: 'col' }, h('h1', { class: 'page-title' }, 'Account settings'),
    h('section', { class: 'panel' }, h('h2', {}, 'Username'), h('p', {}, 'This is how your confessions and comments are signed. Changing it does not affect your activity.'), usernameForm),
    passwordDisclosure,
    recoveryDisclosure,
    h('section', { class: 'panel' }, h('h2', {}, 'Your privacy'),
      h('p', {}, 'Your account uses a username and password only. No real name, email or phone number is required. Authentication uses a private, persistent, secure cookie.')),
    h('section', { class: 'panel' }, h('h2', {}, 'Read more'), h('div', { class: 'links' },
      h('a', { class: 'btn ghost', href: '#/guidelines' }, 'Community guidelines'), h('a', { class: 'btn ghost', href: '#/privacy' }, 'Privacy information'))),
    h('section', { class: 'panel' }, h('h2', {}, 'Sign out'), h('p', {}, 'You can sign back in anytime with your username and password.'), logout)));
}

/* ---------- Router ---------- */
const routes = [
  [/^\/$/, () => viewLanding(), true],
  [/^\/start$/, () => viewStart(), true],
  [/^\/register$/, () => viewRegister(), true],
  [/^\/login$/, () => viewLogin(), true],
  [/^\/forgot$/, () => viewForgot(), true],
  [/^\/recovery-code$/, () => viewRecoveryCode(), true],
  [/^\/(about|guidelines|privacy|contact)$/, (m) => viewPage(m[1]), true],
  [/^\/feed$/, () => viewFeed()],
  [/^\/explore$/, () => viewExplore()],
  [/^\/create$/, () => viewCompose()],
  [/^\/edit\/(\d+)$/, (m) => viewCompose(Number(m[1]))],
  [/^\/confession\/(\d+)$/, (m) => viewDetail(Number(m[1]))],
  [/^\/activity$/, () => viewActivity()],
  [/^\/settings$/, () => viewSettings()],
];

let boot;
async function render() {
  navId++;
  const path = location.hash.replace(/^#/, '') || '/';
  if (!boot) {
    boot = (async () => {
      const [c, cfg] = await Promise.all([api('/categories', { auth: false }), api('/config', { auth: false })]);
      CATS = c.items; CATMAP = Object.fromEntries(CATS.map((x) => [x.slug, x])); st.contactEmail = cfg.contactEmail;
      try {
        const account = await api('/auth/session', { auth: false });
        st.name = account.name; st.username = account.username;
        store.del(KEY.legacyToken); store.del(KEY.legacyName);
      } catch (e) {
        if (e.status !== 401) throw e;
        st.name = null; st.username = null;
      }
    })();
  }
  try { await boot; } catch (e) { boot = null; app.replaceChildren(emptyState('Can\'t load Afterthought', e.message)); return; }
  for (const [re, fn, pub] of routes) {
    const m = re.exec(path);
    if (!m) continue;
    if (!pub && !st.username) { st.next = '#' + path; location.hash = '#/login'; return; }
    window.scrollTo(0, 0);
    fn(m);
    requestAnimationFrame(() => {
      const main = document.querySelector('#main');
      if (main) main.focus({ preventScroll: true });
    });
    return;
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', render);
render();
})();
