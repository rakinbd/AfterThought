(() => {
'use strict';
const root = document.getElementById('root');
const LABEL = { inappropriate: 'Inappropriate', harassment: 'Harassment', hate: 'Hate speech', spam: 'Spam', personal_info: 'Personal info', threat: 'Threat / harm' };
let token = sessionStorage.getItem('unsaid.admin') || '';

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
function toast(m) { const t = h('div', { class: 'toast' }, m); document.getElementById('toasts').append(t); setTimeout(() => t.remove(), 3000); }
async function api(path, body) {
  const res = await fetch('/api/admin' + path, { method: body ? 'POST' : 'GET', headers: { 'x-admin-token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.status = res.status; throw e; }
  return data;
}
function login(msg) {
  const input = h('input', { class: 'input', type: 'password', placeholder: 'Moderator token', 'aria-label': 'Moderator token', autocomplete: 'off' });
  root.replaceChildren(h('h1', {}, 'Moderation'),
    h('form', { class: 'panel', onsubmit: (e) => { e.preventDefault(); token = input.value.trim(); sessionStorage.setItem('unsaid.admin', token); load(); } },
      h('p', {}, msg || 'Enter the moderator token printed when the server starts.'), input, h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Open queue'))));
  input.focus();
}
async function resolve(it, action) {
  try { await api('/resolve', { targetType: it.targetType, targetId: it.targetId, action }); toast(action === 'remove' ? 'Content removed.' : 'Reports dismissed.'); load(); }
  catch (e) { toast(e.message); }
}
async function load() {
  if (!token) return login();
  try {
    const { items } = await api('/reports');
    root.replaceChildren(h('h1', {}, 'Moderation'),
      h('p', { class: 'muted' }, `${items.length} reported item${items.length === 1 ? '' : 's'} waiting for review.`),
      items.length === 0 ? h('p', { class: 'panel' }, 'The queue is clear.') : items.map((it) => h('section', { class: 'panel item' },
        h('strong', {}, `${it.targetType === 'confession' ? 'Confession' : 'Comment'} by ${it.content.author}`), ' ', h('span', { class: 'meta' }, `${it.count} report${it.count === 1 ? '' : 's'}`),
        h('blockquote', {}, it.content.body),
        h('div', { class: 'reasons' }, it.reports.map((r) => (LABEL[r.reason] || r.reason) + (r.details ? `: ${r.details}` : '')).join(' | ')),
        h('div', { class: 'row' },
          h('button', { class: 'btn danger', onclick: () => resolve(it, 'remove') }, 'Remove content'),
          h('button', { class: 'btn ghost', onclick: () => resolve(it, 'dismiss') }, 'Dismiss reports')))));
  } catch (e) {
    if (e.status === 401) { token = ''; sessionStorage.removeItem('unsaid.admin'); login('That token was not accepted. Try again.'); } else toast(e.message);
  }
}
load();
})();
