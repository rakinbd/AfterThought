(() => {
'use strict';
const root = document.getElementById('root');
const LABEL = { inappropriate: 'Inappropriate', harassment: 'Harassment', hate: 'Hate speech', spam: 'Spam', personal_info: 'Personal info', threat: 'Threat / harm' };
let token = sessionStorage.getItem('unsaid.admin') || '';
let activeTab = 'users';
let selectedUserId = null;
let globalSearch = '';

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
function toast(m) { const t = h('div', { class: 'toast', role: 'status' }, m); document.getElementById('toasts').append(t); setTimeout(() => t.remove(), 3200); }
function cookie(name) {
  const part = document.cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith(name + '='));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
}
function fmtDate(ms) { return ms ? new Date(ms).toLocaleString() : '—'; }
function ago(ms) {
  if (!ms) return '—';
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const hr = Math.floor(m / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? '' : 's'} ago`;
  const d = Math.floor(hr / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ms).toLocaleDateString();
}
function countryFlag(code) {
  if (!code || code === 'LOCAL' || code === 'UNK' || code.length !== 2) return '🌐';
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 127397 + c.charCodeAt(0)));
}

const ICONS = {
  reports: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  locations: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  feedback: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  questions: '<circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  block: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
};
function icon(name, size = 18) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || '';
  return s;
}
function eyeIcon(open) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '20'); s.setAttribute('height', '20');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = open
    ? '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/>'
    : '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>';
  return s;
}
function passwordField(id, labelText, autocomplete = 'current-password') {
  const input = h('input', { class: 'input', id, type: 'password', required: true, autocomplete });
  const toggle = h('button', {
    type: 'button', class: 'pw-toggle', 'aria-pressed': 'false', 'aria-label': 'Show password',
    onclick: () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.setAttribute('aria-pressed', String(show));
      toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      toggle.replaceChildren(eyeIcon(show));
    },
  }, eyeIcon(false));
  return { input, label: h('label', { class: 'field-label', for: id }, labelText), control: h('div', { class: 'pw-field' }, input, toggle) };
}
function confirmModal(title, message, confirmLabel = 'Confirm', kind = 'danger') {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const close = (val) => {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      if (prev && prev.focus) prev.focus();
      resolve(val);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(false); } },
      h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('h2', {}, title),
        h('p', { class: 'muted' }, message),
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn ghost', type: 'button', onclick: () => close(false) }, 'Cancel'),
          h('button', { class: 'btn ' + kind, type: 'button', onclick: () => close(true) }, confirmLabel))));
    document.body.append(overlay);
    document.addEventListener('keydown', onKey);
    overlay.querySelector('.btn.' + kind).focus();
  });
}

async function api(path, body, method) {
  const m = method || (body ? 'POST' : 'GET');
  const headers = {
    ...(token ? { 'x-admin-token': token } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(m !== 'GET' ? { 'X-CSRF-Token': cookie('confess_csrf') } : {}),
  };
  const res = await fetch('/api/admin' + path, {
    method: m, credentials: 'same-origin', headers, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.status = res.status; throw e; }
  return data;
}

function login(msg) {
  root.className = 'admin';
  const userInput = h('input', { class: 'input', id: 'admin-username', type: 'text', required: true, autocomplete: 'username', placeholder: 'admin' });
  const pw = passwordField('admin-password', 'Password', 'current-password');
  const err = h('p', { class: 'error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in to Admin Dashboard');
  root.replaceChildren(
    h('div', { class: 'admin-head' }, h('h1', {}, 'Admin Dashboard'), h('a', { class: 'btn ghost', href: '/' }, 'Back to site')),
    h('form', {
      class: 'panel auth-form',
      onsubmit: async (e) => {
        e.preventDefault(); err.hidden = true; submit.disabled = true;
        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: userInput.value, password: pw.input.value }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.isAdmin) throw new Error(data.error || 'Admin credentials required.');
          load();
        } catch (ex) { err.textContent = ex.message; err.hidden = false; submit.disabled = false; }
      },
    },
    h('p', { class: 'muted' }, msg || 'Restricted area. Sign in with your admin account to continue.'),
    h('label', { class: 'field-label', for: 'admin-username' }, 'Admin Username'), userInput,
    pw.label, pw.control, err, h('div', { class: 'row' }, submit)));
  userInput.focus();
}

async function logout() {
  token = ''; sessionStorage.removeItem('unsaid.admin');
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': cookie('confess_csrf') } }).catch(() => {});
  location.href = '/#/login';
}

async function resolveReport(it, action) {
  if (action === 'remove') {
    const ok = await confirmModal('Remove reported content?', `This ${it.targetType} will be permanently removed from public view.`, 'Remove content');
    if (!ok) return;
  }
  try {
    await api('/resolve', { targetType: it.targetType, targetId: it.targetId, action });
    toast(action === 'remove' ? 'Content removed.' : 'Reports dismissed.');
    load();
  } catch (e) { toast(e.message); }
}

async function toggleBlockUser(user, onDone) {
  if (!user.blocked) {
    const ok = await confirmModal(`Block @${user.username}?`, 'This user will be suspended from posting confessions, commenting, reacting, or submitting feedback.', 'Block user');
    if (!ok) return;
    try {
      await api(`/users/${user.id}/block`, { reason: 'Suspended by moderator' }, 'POST');
      toast(`Blocked @${user.username}.`);
      onDone();
    } catch (e) { toast(e.message); }
  } else {
    try {
      await api(`/users/${user.id}/unblock`, {}, 'POST');
      toast(`Unblocked @${user.username}.`);
      onDone();
    } catch (e) { toast(e.message); }
  }
}

function reportsView(items) {
  if (!items.length) return h('p', { class: 'panel muted' }, 'The moderation queue is clear.');
  return h('div', { class: 'admin-list' }, items.map((it) => {
    const u = it.reportedUser;
    return h('section', { class: 'panel item report-card' },
      h('div', { class: 'report-top' },
        h('div', {},
          h('span', { class: 'pill' }, it.targetType === 'confession' ? 'Confession' : it.targetType === 'dilemma' ? 'Dilemma' : it.targetType === 'dilemma_comment' ? 'Dilemma Comment' : 'Comment'), ' ',
          h('strong', {}, u ? `@${u.username}` : it.content.author), ' ',
          u && u.blocked && h('span', { class: 'pill sensitive-pill' }, 'Blocked'), ' ',
          h('span', { class: 'meta' }, `${it.count} report${it.count === 1 ? '' : 's'} · Posted ${fmtDate(it.content.createdAt)}`)),
        it.context && h('a', { class: 'btn ghost', href: it.context.directUrl, target: '_blank', rel: 'noopener' }, 'Open post ↗')),
      u && h('div', { class: 'report-user-meta' },
        h('span', {}, `Joined: ${new Date(u.createdAt).toLocaleDateString()}`),
        h('span', {}, `Last active: ${ago(u.lastActiveAt)}`),
        h('span', {}, `Confessions: ${u.totalConfessions}`),
        h('span', {}, `Country (approx): ${u.country}`),
        h('button', { class: 'link', type: 'button', onclick: () => { selectedUserId = u.id; activeTab = 'users'; load(); } }, 'View Activity →')),
      h('blockquote', {}, it.content.body),
      it.context && it.targetType === 'comment' && it.context.parentSnippet && h('p', { class: 'meta' }, `Parent story (${it.context.category}): “${it.context.parentSnippet}”`),
      h('div', { class: 'report-reasons-list' },
        h('strong', { class: 'meta' }, 'Submitted reports:'),
        h('ul', { class: 'analytics-list', role: 'list' }, it.reports.map((r) => h('li', {},
          h('span', {}, h('strong', {}, `@${r.reporterUsername}`), ` · ${LABEL[r.reason] || r.reason}`, r.details ? ` — “${r.details}”` : ''),
          h('span', { class: 'meta' }, fmtDate(r.created_at)))))),
      h('div', { class: 'row' },
        h('button', { class: 'btn danger', type: 'button', onclick: () => resolveReport(it, 'remove') }, 'Remove content'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => resolveReport(it, 'dismiss') }, 'Dismiss reports'),
        u && h('button', { class: 'btn ' + (u.blocked ? 'btn-unblock' : 'danger'), type: 'button', onclick: () => toggleBlockUser(u, load) }, u.blocked ? 'Unblock user' : 'Block user')));
  }));
}

function usersView() {
  const wrap = h('div', { class: 'col-admin' });
  let q = globalSearch || ''; let status = 'all'; let country = 'all'; let page = 1;
  const searchInp = h('input', { class: 'input', type: 'search', value: q, placeholder: 'Search by username…', 'aria-label': 'Search by username' });
  const countrySel = h('select', { class: 'input admin-select', 'aria-label': 'Filter by country' }, h('option', { value: 'all' }, 'All Countries'));
  const statusSel = h('select', { class: 'input admin-select', 'aria-label': 'Filter by status' },
    h('option', { value: 'all' }, 'All Status'),
    h('option', { value: 'active' }, 'Active'),
    h('option', { value: 'blocked' }, 'Blocked'));
  const listSlot = h('div', {}, 'Loading users…');
  const detailSlot = h('div');

  async function inspectUser(uid) {
    selectedUserId = uid;
    detailSlot.replaceChildren(h('p', { class: 'panel muted' }, 'Loading user activity…'));
    try {
      const d = await api(`/users/${uid}/activity`);
      const u = d.user;
      detailSlot.replaceChildren(h('section', { class: 'panel user-inspector' },
        h('div', { class: 'admin-head', style: 'margin-bottom:.75rem' },
          h('div', {},
            h('h2', {}, `@${u.username} `, h('span', { class: u.blocked ? 'status-pill-blocked' : 'status-pill-active' }, u.blocked ? 'Blocked' : 'Active')),
            h('p', { class: 'meta' }, `Joined ${new Date(u.createdAt).toLocaleDateString()} · Last Active ${ago(u.lastActiveAt)} · ${countryFlag(u.countryCode)} ${u.country} (approx)`)),
          h('div', { class: 'row' },
            h('button', { class: 'btn ' + (u.blocked ? 'btn-unblock' : 'danger'), type: 'button', onclick: () => toggleBlockUser(u, () => { loadUsers(); inspectUser(uid); }) }, u.blocked ? 'Unblock' : 'Block'),
            h('button', { class: 'btn quiet', type: 'button', onclick: () => { selectedUserId = null; detailSlot.replaceChildren(); } }, 'Close'))),
        h('div', { class: 'user-activity-grid' },
          h('div', {},
            h('h3', {}, `Published confessions (${d.confessions.length})`),
            d.confessions.length
              ? h('ul', { class: 'analytics-list', role: 'list' }, d.confessions.map((c) => h('li', {},
                h('a', { href: `/#/confession/${c.id}`, target: '_blank' }, `[${c.customCategory || c.category}] ${[...c.body].slice(0, 80).join('')}`),
                h('span', { class: 'meta' }, `${c.status} · ${new Date(c.createdAt).toLocaleDateString()}`))))
              : h('p', { class: 'muted' }, 'None')),
          h('div', {},
            h('h3', {}, `Comments written (${d.comments.length})`),
            d.comments.length
              ? h('ul', { class: 'analytics-list', role: 'list' }, d.comments.map((cm) => h('li', {},
                h('a', { href: `/#/confession/${cm.confessionId}`, target: '_blank' }, [...cm.body].slice(0, 80).join('')),
                h('span', { class: 'meta' }, `${cm.status} · ${new Date(cm.createdAt).toLocaleDateString()}`))))
              : h('p', { class: 'muted' }, 'None')),
          h('div', {},
            h('h3', {}, `Liked posts (${d.likes.length})`),
            d.likes.length
              ? h('ul', { class: 'analytics-list', role: 'list' }, d.likes.map((l) => h('li', {},
                h('a', { href: `/#/confession/${l.confessionId}`, target: '_blank' }, `${l.type}: ${l.body ? [...l.body].slice(0, 65).join('') : '#' + l.confessionId}`),
                h('span', { class: 'meta' }, new Date(l.createdAt).toLocaleDateString()))))
              : h('p', { class: 'muted' }, 'None')),
          h('div', {},
            h('h3', {}, `Reports against user (${d.reportsAgainst.length})`),
            d.reportsAgainst.length
              ? h('ul', { class: 'analytics-list', role: 'list' }, d.reportsAgainst.map((r) => h('li', {},
                h('span', {}, `${r.targetType} #${r.targetId} · ${LABEL[r.reason] || r.reason}`),
                h('span', { class: 'meta' }, `${r.status} · ${new Date(r.createdAt).toLocaleDateString()}`))))
              : h('p', { class: 'muted' }, 'None')))));
    } catch (e) {
      detailSlot.replaceChildren(h('p', { class: 'panel error' }, e.message));
    }
  }

  async function loadUsers() {
    listSlot.replaceChildren(h('p', { class: 'panel muted' }, 'Loading users…'));
    try {
      const r = await api(`/users?q=${encodeURIComponent(q)}&status=${status}&country=${encodeURIComponent(country)}&page=${page}`);
      if (r.countries && countrySel.options.length <= 1) {
        r.countries.forEach((cn) => countrySel.append(h('option', { value: cn }, cn)));
        countrySel.value = country;
      }
      if (!r.items.length) { listSlot.replaceChildren(h('p', { class: 'panel muted' }, 'No matching users found.')); return; }
      listSlot.replaceChildren(
        h('div', { class: 'admin-user-grid' }, r.items.map((u) => h('article', { class: 'admin-user-card' },
          h('div', { class: 'admin-user-avatar', 'aria-hidden': 'true' }, (u.username || '?')[0].toUpperCase()),
          h('div', { class: 'admin-user-body' },
            h('div', { class: 'admin-user-head' },
              h('strong', { class: 'admin-user-name' }, u.username),
              h('span', { class: u.blocked ? 'status-pill-blocked' : 'status-pill-active' }, u.blocked ? 'Blocked' : 'Active')),
            h('p', { class: 'admin-user-country' }, `${countryFlag(u.countryCode)} ${u.country}`),
            h('p', { class: 'admin-user-dates' }, `Joined: ${new Date(u.createdAt).toLocaleDateString()} · Last Active: ${ago(u.lastActiveAt)}`),
            h('div', { class: 'admin-user-metrics' },
              h('span', {}, `📄 ${u.confessions} Posts`),
              h('span', {}, `💬 ${u.comments} Comments`),
              h('span', {}, `❤️ ${u.likes} Likes`))),
          h('div', { class: 'admin-user-actions' },
            h('button', { class: 'btn ghost admin-card-btn', type: 'button', onclick: () => inspectUser(u.id) }, 'View Activity →'),
            h('button', {
              class: 'btn admin-card-btn ' + (u.blocked ? 'btn-unblock' : 'btn-block'),
              type: 'button',
              onclick: () => toggleBlockUser(u, loadUsers),
            }, icon(u.blocked ? 'check' : 'block', 16), u.blocked ? 'Unblock' : 'Block'))))),
        h('div', { class: 'admin-pager' },
          page > 1 && h('button', { class: 'btn ghost', type: 'button', onclick: () => { page--; loadUsers(); } }, '‹ Previous'),
          h('span', { class: 'pill' }, `Page ${page}`),
          r.hasMore && h('button', { class: 'btn ghost', type: 'button', onclick: () => { page++; loadUsers(); } }, 'Load More ›')));
    } catch (e) { listSlot.replaceChildren(h('p', { class: 'panel error' }, e.message)); }
  }

  let timer;
  searchInp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { q = searchInp.value.trim(); globalSearch = q; page = 1; loadUsers(); }, 250); });
  statusSel.addEventListener('change', () => { status = statusSel.value; page = 1; loadUsers(); });
  countrySel.addEventListener('change', () => { country = countrySel.value; page = 1; loadUsers(); });

  wrap.append(
    h('div', { class: 'admin-filter-bar' },
      h('div', { class: 'search admin-filter-search' }, icon('search', 18), searchInp),
      countrySel,
      statusSel),
    detailSlot,
    listSlot);
  loadUsers();
  if (selectedUserId) inspectUser(selectedUserId);
  return wrap;
}

function locationsView() {
  const slot = h('section', { class: 'panel' }, h('h2', {}, 'User Location & Country Analytics'), h('p', { class: 'muted' }, 'Loading geographic distribution…'));
  api('/analytics/locations').then((data) => {
    slot.replaceChildren(
      h('h2', {}, 'User Location & Country Analytics'),
      h('p', { class: 'muted', style: 'margin-bottom:1rem' }, `Approximate IP-based country distribution across ${data.total} user accounts. Exact addresses are never collected or stored.`),
      data.items.length
        ? h('ul', { class: 'geo-chart', role: 'list' }, data.items.map((item) => h('li', { class: 'geo-row' },
          h('div', { class: 'geo-label' }, h('strong', {}, `${countryFlag(item.code)} ${item.country}`), h('span', { class: 'meta' }, `${item.count} (${item.percent}%)`)),
          h('div', { class: 'geo-bar-track' }, h('div', { class: 'geo-bar-fill', style: `width:${Math.max(3, item.percent)}%` })))))
        : h('p', { class: 'muted' }, 'No location data available yet.'));
  }).catch((e) => { slot.replaceChildren(h('p', { class: 'error' }, e.message)); });
  return slot;
}

const EXP_BADGE = {
  great: { emoji: '☀️', label: 'Great' },
  good: { emoji: '😀', label: 'Good' },
  okay: { emoji: '😐', label: 'Okay' },
  poor: { emoji: '🙁', label: 'Needs Work' },
};

function feedbackView() {
  let status = 'all'; let q = ''; let page = 1; let selectedFb = null;
  const wrap = h('div', { class: 'col-admin' });
  const searchInp = h('input', { class: 'input', type: 'search', placeholder: 'Search by username or feedback…', 'aria-label': 'Search feedback' });
  const filterSel = h('select', { class: 'input admin-select', 'aria-label': 'Filter feedback' },
    h('option', { value: 'all' }, 'All Feedback'),
    h('option', { value: 'new' }, 'New'),
    h('option', { value: 'reviewed' }, 'Reviewed'));
  const detailSlot = h('div');
  const listSlot = h('div', {}, 'Loading feedback…');

  function expPill(exp) {
    if (!exp) return null;
    const info = EXP_BADGE[exp] || { emoji: '✨', label: exp };
    return h('span', { class: 'pill admin-fb-exp-pill exp-' + exp }, `${info.emoji} ${info.label}`);
  }

  function statusPill(stVal) {
    return h('span', { class: stVal === 'reviewed' ? 'status-pill-active' : 'pill admin-fb-new-pill' },
      stVal === 'reviewed' ? 'Reviewed' : 'New');
  }

  async function toggleReviewed(f) {
    const nextStatus = f.status === 'reviewed' ? 'new' : 'reviewed';
    try {
      await api(`/feedback/${f.id}`, { status: nextStatus }, 'PATCH');
      f.status = nextStatus;
      toast(nextStatus === 'reviewed' ? 'Marked as reviewed.' : 'Marked as new.');
      load();
    } catch (e) { toast(e.message); }
  }

  function openFeedbackDetail(f) {
    selectedFb = f;
    const expInfo = f.experience ? (EXP_BADGE[f.experience] || { emoji: '✨', label: f.experience }) : null;
    const fieldCard = (em, title, val) => h('div', { class: 'admin-fb-detail-box' + (val ? '' : ' is-empty') },
      h('strong', { class: 'admin-fb-detail-label' }, `${em} ${title}`),
      h('p', { class: 'admin-fb-detail-val' }, val || 'No response provided.'));

    detailSlot.replaceChildren(h('section', { class: 'panel admin-fb-inspector' },
      h('div', { class: 'admin-head', style: 'margin-bottom:.85rem' },
        h('div', { class: 'admin-fb-inspector-user' },
          h('div', { class: 'admin-user-avatar', 'aria-hidden': 'true' }, (f.username || 'A')[0].toUpperCase()),
          h('div', {},
            h('div', { class: 'admin-user-head' },
              h('h2', { style: 'font-size:1.18rem' }, f.username ? `@${f.username}` : 'Anonymous user'),
              statusPill(f.status),
              expPill(f.experience)),
            h('p', { class: 'meta' },
              `Submitted ${fmtDate(f.createdAt)} (${ago(f.createdAt)})`,
              f.country ? ` · ${countryFlag(f.countryCode)} ${f.country}` : ''))),
        h('div', { class: 'row', style: 'margin-top:0' },
          f.userId && h('button', {
            class: 'btn ghost',
            type: 'button',
            onclick: () => { selectedUserId = f.userId; activeTab = 'users'; load(); },
          }, 'View User Activity →'),
          h('button', {
            class: 'btn ' + (f.status === 'reviewed' ? 'ghost' : 'primary'),
            type: 'button',
            onclick: () => toggleReviewed(f),
          }, f.status === 'reviewed' ? 'Mark as New' : '✓ Mark as Reviewed'),
          h('button', {
            class: 'btn quiet',
            type: 'button',
            onclick: () => { selectedFb = null; detailSlot.replaceChildren(); },
          }, 'Close'))),
      h('div', { class: 'admin-fb-detail-grid' },
        h('div', { class: 'admin-fb-detail-box' },
          h('strong', { class: 'admin-fb-detail-label' }, '✨ Overall Experience'),
          h('p', { class: 'admin-fb-detail-val' }, expInfo ? `${expInfo.emoji} ${expInfo.label}` : 'Not rated')),
        fieldCard('💗', 'What Did They Like?', f.liked),
        fieldCard('💡', 'Suggested Improvements', f.improvements),
        fieldCard('⭐', 'Features They Want to See', f.featureRequests),
        fieldCard('🐞', 'Problems or Bugs Experienced', f.bugs))));
    detailSlot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function loadFb() {
    listSlot.replaceChildren(h('p', { class: 'panel muted' }, 'Loading feedback…'));
    try {
      const r = await api(`/feedback?status=${status}&q=${encodeURIComponent(q)}&page=${page}`);
      if (!r.items.length) { listSlot.replaceChildren(h('p', { class: 'panel muted' }, 'No feedback submissions found.')); return; }

      const cards = r.items.map((f) => {
        const teaser = f.liked || f.improvements || f.featureRequests || f.bugs || 'Submitted an overall experience rating.';
        const shortTeaser = [...teaser].length > 90 ? [...teaser].slice(0, 90).join('') + '…' : teaser;
        const tags = [
          f.liked && '💗 Liked',
          f.improvements && '💡 Improvements',
          f.featureRequests && '⭐ Feature idea',
          f.bugs && '🐞 Bug report',
        ].filter(Boolean);

        return h('article', {
          class: 'admin-user-card admin-fb-card' + (selectedFb && selectedFb.id === f.id ? ' on' : ''),
          onclick: (e) => {
            if (e.target.closest('button')) return;
            openFeedbackDetail(f);
          },
        },
        h('div', { class: 'admin-user-avatar', 'aria-hidden': 'true' }, (f.username || 'A')[0].toUpperCase()),
        h('div', { class: 'admin-user-body' },
          h('div', { class: 'admin-user-head' },
            h('strong', { class: 'admin-user-name' }, f.username ? `@${f.username}` : 'Anonymous user'),
            statusPill(f.status),
            expPill(f.experience)),
          h('p', { class: 'admin-fb-teaser' }, `“${shortTeaser}”`),
          tags.length > 0 && h('div', { class: 'admin-user-metrics' }, tags.map((t) => h('span', {}, t))),
          h('p', { class: 'admin-user-dates' }, `${ago(f.createdAt)} · ${fmtDate(f.createdAt)}`)),
        h('div', { class: 'admin-user-actions' },
          h('button', { class: 'btn primary admin-card-btn', type: 'button', onclick: () => openFeedbackDetail(f) }, 'View Feedback →'),
          h('button', {
            class: 'btn ghost admin-card-btn',
            type: 'button',
            onclick: () => toggleReviewed(f),
          }, f.status === 'reviewed' ? 'Mark New' : '✓ Reviewed')));
      });

      listSlot.replaceChildren(
        h('div', { class: 'admin-user-grid' }, ...cards),
        h('div', { class: 'admin-pager' },
          page > 1 && h('button', { class: 'btn ghost', type: 'button', onclick: () => { page--; loadFb(); } }, '‹ Previous'),
          h('span', { class: 'pill' }, `Page ${page}`),
          r.hasMore && h('button', { class: 'btn ghost', type: 'button', onclick: () => { page++; loadFb(); } }, 'Load More ›')));
    } catch (e) { listSlot.replaceChildren(h('p', { class: 'panel error' }, e.message)); }
  }

  let timer;
  searchInp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { q = searchInp.value.trim(); page = 1; loadFb(); }, 250); });
  filterSel.addEventListener('change', () => { status = filterSel.value; page = 1; loadFb(); });

  wrap.append(
    h('div', { class: 'admin-filter-bar' },
      h('div', { class: 'search admin-filter-search' }, icon('search', 18), searchInp),
      filterSel),
    detailSlot,
    listSlot);
  loadFb();
  return wrap;
}

function dailyQuestionsSection(questions) {
  let editingId = null;
  const today = new Date().toISOString().slice(0, 10);
  const qInput = h('input', { class: 'input', type: 'text', maxlength: 200, required: true, placeholder: 'Ask a thoughtful daily question…', 'aria-label': 'Daily question' });
  const dInput = h('input', { class: 'input', type: 'text', maxlength: 220, placeholder: 'Optional short description or prompt…', 'aria-label': 'Description' });
  const dateInput = h('input', { class: 'input', type: 'date', value: today, required: true, 'aria-label': 'Scheduled date' });
  const activeCheck = h('input', { type: 'checkbox', checked: true, id: 'dq-active' });
  const submitBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Add Question');
  const cancelBtn = h('button', {
    class: 'btn ghost', type: 'button', hidden: true,
    onclick: () => { editingId = null; qInput.value = ''; dInput.value = ''; dateInput.value = today; activeCheck.checked = true; submitBtn.textContent = 'Add Question'; cancelBtn.hidden = true; },
  }, 'Cancel edit');

  const form = h('form', {
    class: 'dq-admin-form',
    onsubmit: async (e) => {
      e.preventDefault(); submitBtn.disabled = true;
      try {
        const payload = { question: qInput.value.trim(), description: dInput.value.trim(), scheduledDate: dateInput.value, active: activeCheck.checked };
        if (editingId) { await api('/daily-questions/' + editingId, payload, 'PUT'); toast('Daily question updated.'); }
        else { await api('/daily-questions', payload, 'POST'); toast('Daily question saved.'); }
        load();
      } catch (ex) { toast(ex.message); submitBtn.disabled = false; }
    },
  }, qInput, dInput, h('div', { class: 'dq-admin-row' }, dateInput, h('label', { class: 'saved-check', for: 'dq-active' }, activeCheck, 'Active'), submitBtn, cancelBtn));

  const list = questions.length === 0
    ? h('p', { class: 'muted' }, 'No daily questions created yet.')
    : h('ul', { class: 'dq-admin-list', role: 'list' }, questions.map((q) => {
      const status = !q.active ? 'Inactive' : q.scheduledDate > today ? 'Scheduled' : 'Active';
      return h('li', { class: 'dq-admin-item' },
        h('div', { class: 'dq-admin-meta' }, h('span', { class: 'pill' }, status), h('span', { class: 'meta' }, q.scheduledDate), h('span', { class: 'meta' }, `${q.responseCount} ${q.responseCount === 1 ? 'response' : 'responses'}`)),
        h('strong', {}, q.question),
        q.description && h('p', { class: 'muted' }, q.description),
        h('div', { class: 'row' },
          h('button', { class: 'btn ghost', type: 'button', onclick: () => { editingId = q.id; qInput.value = q.question; dInput.value = q.description || ''; dateInput.value = q.scheduledDate; activeCheck.checked = q.active; submitBtn.textContent = 'Save Changes'; cancelBtn.hidden = false; qInput.focus(); } }, 'Edit'),
          h('button', { class: 'btn ghost', type: 'button', onclick: async () => { try { await api('/daily-questions/' + q.id, { active: !q.active }, 'PUT'); toast(q.active ? 'Question deactivated.' : 'Question activated.'); load(); } catch (ex) { toast(ex.message); } } }, q.active ? 'Deactivate' : 'Activate'),
          h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (!(await confirmModal('Delete this daily question?', 'Existing answers will remain as normal confessions.'))) return; try { await api('/daily-questions/' + q.id, null, 'DELETE'); toast('Daily question deleted.'); load(); } catch (ex) { toast(ex.message); } } }, 'Delete')));
    }));

  return h('section', { class: 'panel dq-admin-panel' }, h('h2', {}, 'Daily Questions'), h('p', { class: 'muted' }, 'Create, edit, schedule, or manage Question of the Day prompts.'), form, list);
}

async function load() {
  try {
    const [{ items, stats }, dqRes] = await Promise.all([
      api('/reports'),
      api('/daily-questions').catch(() => ({ items: [] })),
    ]);
    root.className = 'admin admin-shell-host';

    const navItems = [
      ['reports', 'Reports', 'reports', items.length],
      ['users', 'User Activity', 'users', 0],
      ['locations', 'Locations', 'locations', 0],
      ['feedback', 'Feedback', 'feedback', stats.newFeedback || 0],
      ['questions', 'Daily Questions', 'questions', 0],
    ];

    const side = h('aside', { class: 'admin-side' },
      h('a', { class: 'logo', href: '#/', onclick: (e) => { e.preventDefault(); activeTab = 'users'; load(); } },
        h('img', { src: '/logo.png', alt: 'Afterthought' })),
      h('nav', { class: 'admin-nav', 'aria-label': 'Admin navigation' },
        navItems.map(([k, label, ic, badge]) => h('button', {
          type: 'button',
          class: 'admin-nav-btn' + (activeTab === k ? ' on' : ''),
          'aria-current': activeTab === k ? 'page' : null,
          onclick: () => { activeTab = k; load(); },
        }, icon(ic, 19), h('span', { class: 'grow' }, label), badge > 0 && h('span', { class: 'nav-badge' }, badge)))),
      h('div', { class: 'admin-side-foot' },
        h('div', { class: 'admin-account-row' },
          h('span', { class: 'admin-avatar-badge', 'aria-hidden': 'true' }, 'A'),
          h('strong', {}, 'Admin')),
        h('button', { class: 'btn ghost admin-signout-btn', type: 'button', onclick: logout }, icon('logout', 17), 'Sign Out')));

    const topSearch = h('input', {
      class: 'input',
      type: 'search',
      value: globalSearch,
      placeholder: 'Search users, confessions, etc…',
      'aria-label': 'Search users',
      onkeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          globalSearch = topSearch.value.trim();
          activeTab = 'users';
          load();
        }
      },
    });
    const alertCount = items.length + (stats.newFeedback || 0);
    const topbar = h('header', { class: 'admin-topbar' },
      h('div', { class: 'compact-stats-bar', style: 'margin-bottom:0' },
        h('div', { class: 'compact-stat' }, h('span', {}, 'Users'), h('strong', {}, stats.accounts)),
        h('div', { class: 'compact-stat' }, h('span', {}, 'Confessions'), h('strong', {}, stats.confessions)),
        h('div', { class: 'compact-stat' }, h('span', {}, 'Comments'), h('strong', {}, stats.comments))),
      h('div', { class: 'admin-topbar-right' },
        h('div', { class: 'search admin-top-search' }, icon('search', 18), topSearch),
        h('button', {
          type: 'button',
          class: 'admin-bell-btn',
          'aria-label': 'Pending reports',
          onclick: () => { activeTab = items.length ? 'reports' : 'feedback'; load(); },
        }, icon('bell', 20), alertCount > 0 && h('span', { class: 'nav-dot', 'aria-hidden': 'true' }))));

    const pillTabs = h('div', { class: 'admin-pill-tabs', role: 'tablist' },
      [['users', 'User Activity', 'users', 0], ['reports', `Reports (${items.length})`, 'reports', 0], ['locations', 'Locations', 'locations', 0], ['feedback', `Feedback (${stats.newFeedback || 0})`, 'feedback', 0], ['questions', 'Daily Questions', 'questions', 0]].map(([k, label, ic]) => h('button', {
        type: 'button',
        role: 'tab',
        class: 'admin-pill-tab' + (activeTab === k ? ' on' : ''),
        'aria-selected': String(activeTab === k),
        onclick: () => { activeTab = k; load(); },
      }, icon(ic, 16), label)));

    let bodyEl;
    if (activeTab === 'reports') bodyEl = reportsView(items);
    else if (activeTab === 'users') bodyEl = usersView();
    else if (activeTab === 'locations') bodyEl = locationsView();
    else if (activeTab === 'feedback') bodyEl = feedbackView();
    else bodyEl = dailyQuestionsSection(dqRes.items || []);

    root.replaceChildren(
      h('div', { class: 'admin-shell' },
        side,
        h('div', { class: 'admin-main' }, topbar, pillTabs, bodyEl)));
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      token = ''; sessionStorage.removeItem('unsaid.admin');
      login(e.status === 403 ? 'Access denied. Only the admin account can open this dashboard.' : undefined);
    } else toast(e.message);
  }
}
load();
})();
