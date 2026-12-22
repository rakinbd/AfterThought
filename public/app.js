(() => {
'use strict';

/* ---------- Basics ---------- */
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const KEY = { legacyToken: 'unsaid.token', legacyName: 'unsaid.name', draft: 'unsaid.draft', skipDq: 'unsaid.skipDq' };
const st = {
  name: null, username: null, isAdmin: false, blocked: false, blockedReason: '', recoveryCode: null, next: null, unread: 0,
  dailyQuestion: null,
  notifFilter: 'all',
  feed: { sort: 'newest', category: 'love' },
  explore: { q: '', category: '', sort: 'newest' },
  dilemmas: { q: '', category: '', sort: 'latest', scope: 'all' },
  detailSort: 'oldest',
  contactEmail: '',
};
let CATS = [];
let CATMAP = {};
const DILEMMA_CATS = [
  { slug: 'relationship', label: 'Relationship', emoji: '💞' },
  { slug: 'friendship', label: 'Friendship', emoji: '🫂' },
  { slug: 'family', label: 'Family', emoji: '🏡' },
  { slug: 'life_career', label: 'Life & Career', emoji: '🧭' },
  { slug: 'personal_choices', label: 'Personal Choices', emoji: '⚖️' },
  { slug: 'moral_dilemmas', label: 'Moral Dilemmas', emoji: '🕯️' },
];
const DILEMMA_CATMAP = Object.fromEntries(DILEMMA_CATS.map((c) => [c.slug, c]));
const DILEMMA_CRX = [
  ['agree', '👍', 'Agree'],
  ['insightful', '💡', 'Insightful'],
  ['empathy', '🫂', 'Empathy'],
];
let navId = 0;
const REACTIONS = [['love', '🫶', 'Love'], ['support', '🫂', 'Support'], ['feel_you', '✨', 'Inspiring'], ['haha', '😂', 'Haha'], ['heartbroken', '😔', 'Sad'], ['really', '🙄', 'Annoyed']];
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
  bookmark: '<path d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1z"/>',
  download: '<path d="M12 4v11M8 11l4 4 4-4"/><path d="M5 19h14"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  comment: '<path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  heart: '<path d="M12 21s-7-4.35-9.33-8.36A5.6 5.6 0 0 1 12 6.09a5.6 5.6 0 0 1 9.33 6.55C19 16.65 12 21 12 21z"/>',
  check: '<path d="M6 12.5l4 4L18 8.5"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
  'alert-triangle': '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  'chevron-right': '<path d="M9 6l6 6-6 6"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'help-circle': '<circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  lightbulb: '<path d="M9 18h6M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off': '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/>',
  scales: '<path d="M12 3v18"/><path d="M8 21h8"/><path d="M5 7h14"/><path d="M5 7l-3 6a3.5 3.5 0 0 0 7 0L6 7"/><path d="M19 7l-3 6a3.5 3.5 0 0 0 7 0l-3-6"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  'chevron-down': '<path d="M6 9l6 6 6-6"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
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
  st.name = null; st.username = null; st.isAdmin = false; st.recoveryCode = null;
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
const catPill = (slug, customCategory = null) => {
  if (customCategory) return h('span', { class: 'pill' }, `🏷️ ${customCategory}`);
  const c = CATMAP[slug] || { emoji: '', label: slug };
  return h('span', { class: 'pill' }, `${c.emoji} ${c.label}`);
};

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
  const typeLabel = type === 'dilemma_comment' ? 'comment' : type;
  const details = h('textarea', { class: 'input', rows: 3, maxlength: 300, placeholder: 'Add details (optional)', 'aria-label': 'Report details' });
  const list = h('div', { class: 'radio-list' }, REASONS.map(([v, l]) => h('label', { class: 'radio' },
    h('input', { type: 'radio', name: 'reason', value: v, onchange: () => { reason = v; } }), h('span', {}, l))));
  openModal({
    title: `Report this ${typeLabel}`,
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
function downloadStoryCard(c) {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#140914');
  grad.addColorStop(0.55, '#221423');
  grad.addColorStop(1, '#0B080E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(size * 0.82, size * 0.18, 40, size * 0.82, size * 0.18, 460);
  glow.addColorStop(0, 'rgba(184, 61, 101, 0.28)');
  glow.addColorStop(1, 'rgba(184, 61, 101, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const pad = 88;
  ctx.strokeStyle = 'rgba(239, 195, 212, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pad - 24, pad - 24, size - (pad - 24) * 2, size - (pad - 24) * 2, 34);
  ctx.stroke();

  ctx.fillStyle = '#F0A0B7';
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Afterthought', pad + 18, pad + 42);

  const cat = CATMAP[c.category] || { emoji: '', label: c.category };
  ctx.fillStyle = '#C6B4BF';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${cat.emoji} ${cat.label}`, pad + 18, pad + 90);

  ctx.fillStyle = '#F8EFF2';
  const text = c.sensitive ? 'Sensitive confession — read on Afterthought.' : c.body;
  const maxWidth = size - (pad + 18) * 2;
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  const fontSize = text.length > 340 ? 32 : text.length > 180 ? 38 : 44;
  ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const lineHeight = Math.round(fontSize * 1.42);
  const visibleLines = lines.slice(0, 11);
  if (lines.length > 11) visibleLines[10] = visibleLines[10].replace(/\s+\S*$/, '') + '…';
  const startY = Math.max(pad + 190, (size - visibleLines.length * lineHeight) / 2);
  visibleLines.forEach((l, i) => ctx.fillText(l, pad + 18, startY + i * lineHeight));

  ctx.fillStyle = '#C6B4BF';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`— ${c.author}`, pad + 18, size - pad - 24);

  canvas.toBlob((blob) => {
    if (!blob) { toast('Could not generate image.'); return; }
    const url = URL.createObjectURL(blob);
    const link = h('a', { href: url, download: `afterthought-story-${c.id}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Story card downloaded.');
  }, 'image/png');
}

function shareStory(c) {
  const url = `${location.origin}/#/confession/${c.id}`;
  const content = h('div', { class: 'share-options' },
    h('p', { class: 'muted' }, 'Share this anonymous story with a link or save it as an image card.'),
    h('div', { class: 'share-btn-row' },
      h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copied.'); }
        catch { toast('Copy this link: ' + url); }
      } }, icon('share', 18), 'Copy link'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => downloadStoryCard(c) }, icon('download', 18), 'Download story card'),
      navigator.share && h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
        try { await navigator.share({ title: 'An anonymous story on Afterthought', url }); } catch (e) { if (e.name !== 'AbortError') toast('Copy this link: ' + url); }
      } }, 'More options')));
  openModal({ title: 'Share story', content, actions: [{ label: 'Close' }] });
}

function storyCard(c, { onGone, onUpdate, full = false } = {}) {
  const root = h('article', { class: 'card' });
  let revealed = !c.sensitive;
  let expandedText = full;
  let commentsOpen = false;
  let commentsLoaded = false;
  let commentsSort = 'oldest';
  const inlineComments = h('section', { class: 'inline-comments', 'aria-label': 'Comments', hidden: true });

  async function loadInlineComments() {
    if (!commentsLoaded) inlineComments.replaceChildren(h('p', { class: 'muted inline-c-status' }, 'Loading comments…'));
    try {
      const cm = await api(`/confessions/${c.id}/comments?sort=${commentsSort}`);
      commentsLoaded = true;
      c.comments = cm.items.length;
      const by = {};
      cm.items.forEach((x) => { (by[x.parentId || 0] = by[x.parentId || 0] || []).push(x); });
      const sortBar = cm.items.length > 1 && tabBar([['oldest', 'Oldest'], ['top', 'Most liked']], () => commentsSort, (k) => { commentsSort = k; loadInlineComments(); });
      inlineComments.replaceChildren(
        h('div', { class: 'inline-c-head' },
          h('strong', {}, `Comments (${cm.items.length})`),
          sortBar,
          h('a', { class: 'link', href: '#/confession/' + c.id }, 'Open full view')),
        commentComposer('Write a comment… (use @username to mention)', 'Post', async (body) => {
          await api(`/confessions/${c.id}/comments`, { method: 'POST', body: { body } });
          toast('Comment posted.');
          await loadInlineComments();
          paint();
        }),
        cm.items.length
          ? h('div', { class: 'inline-c-list' }, (by[0] || []).map((x) => commentEl(x, by[x.id] || [], c, async () => { await loadInlineComments(); paint(); })))
          : h('p', { class: 'muted inline-c-empty' }, 'No comments yet. Be the first to reply with kindness.'));
    } catch (e) {
      inlineComments.replaceChildren(h('p', { class: 'error' }, e.message));
    }
  }

  async function react(k) {
    try {
      c = c.myReaction === k
        ? await api(`/confessions/${c.id}/reaction`, { method: 'DELETE' })
        : await api(`/confessions/${c.id}/reaction`, { method: 'PUT', body: { type: k } });
      paint(c.myReaction === k ? k : null);
      if (onUpdate) onUpdate(c);
    } catch (e) { fail(e); }
  }
  async function toggleBookmark() {
    try {
      c = await api(`/confessions/${c.id}/bookmark`, { method: c.bookmarked ? 'DELETE' : 'PUT' });
      paint();
      toast(c.bookmarked ? 'Saved.' : 'Removed from Saved.');
      if (onUpdate) onUpdate(c);
    } catch (e) { fail(e); }
  }
  async function votePoll(optionIndex) {
    try {
      c = await api(`/confessions/${c.id}/poll`, { method: 'PUT', body: { optionIndex } });
      paint();
      if (onUpdate) onUpdate(c);
    } catch (e) { fail(e); }
  }
  async function muteAuthor() {
    if (!(await confirmDialog('Mute this anonymous author?', `Stories by ${c.author} will be hidden from your feed and explore. You can unmute them anytime in Settings.`, 'Mute'))) return;
    try {
      await api(`/confessions/${c.id}/mute`, { method: 'POST' });
      root.remove();
      toast(`Muted ${c.author}.`);
      if (onGone) onGone(c);
    } catch (e) { fail(e); }
  }
  async function remove() {
    if (!(await confirmDialog('Delete this confession?', 'It will be removed for everyone, along with its comments and reactions. This can\'t be undone.'))) return;
    try { await api('/confessions/' + c.id, { method: 'DELETE' }); root.remove(); toast('Deleted.'); if (onGone) onGone(c); } catch (e) { fail(e); }
  }
  function paint(popKey) {
    const topReactions = REACTIONS
      .map(([k, em]) => ({ k, em, count: c.reactions[k] || 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
    const isLong = !full && chars(c.body) > 650;
    const shownBody = isLong && !expandedText ? [...c.body].slice(0, 650).join('') + '…' : c.body;
    const storyEl = c.sensitive && !revealed
      ? h('div', { class: 'sensitive-box' },
        h('p', { class: 'story sensitive-blur', 'aria-hidden': 'true' }, shownBody),
        h('div', { class: 'sensitive-overlay' },
          h('span', { class: 'pill' }, 'Content warning'),
          h('p', {}, 'This confession is marked as sensitive.'),
          h('button', { class: 'btn ghost', type: 'button', onclick: () => { revealed = true; paint(); } }, 'Reveal story')))
      : h('div', { class: 'story-wrap' },
        h('p', { class: 'story' }, shownBody),
        isLong && h('button', { class: 'link read-more-btn', type: 'button', onclick: () => { expandedText = !expandedText; paint(); } }, expandedText ? 'Show less' : 'Read more'));
    const pollEl = c.poll && h('div', { class: 'poll-box', role: 'group', 'aria-label': c.poll.question },
      h('p', { class: 'poll-question' }, c.poll.question),
      h('div', { class: 'poll-options' },
        c.poll.options.map((opt, idx) => {
          const pct = c.poll.totalVotes > 0 ? Math.round((opt.votes / c.poll.totalVotes) * 100) : 0;
          const voted = c.poll.myVote === idx;
          const showResults = c.poll.myVote !== null || c.mine;
          return h('button', {
            type: 'button',
            class: 'poll-opt' + (voted ? ' on' : ''),
            'aria-pressed': String(voted),
            onclick: () => votePoll(idx),
          },
          showResults && h('span', { class: 'poll-bar', style: `width:${pct}%`, 'aria-hidden': 'true' }),
          h('span', { class: 'poll-opt-text' }, opt.text),
          showResults && h('span', { class: 'poll-opt-pct' }, `${pct}%`));
        })),
      h('p', { class: 'poll-meta' }, `${c.poll.totalVotes} ${c.poll.totalVotes === 1 ? 'vote' : 'votes'}`));
    root.replaceChildren(
      h('header', { class: 'card-head' }, seal(),
        h('div', { class: 'who' }, h('strong', {}, c.author), h('span', { class: 'meta' }, ago(c.createdAt) + (c.editedAt ? ', edited' : ''))),
        c.sensitive && h('span', { class: 'pill sensitive-pill' }, 'Sensitive'),
        catPill(c.category, c.customCategory)),
      c.dailyQuestion && h('a', { class: 'dq-story-tag', href: '#/questions/' + c.dailyQuestion.id },
        h('span', { class: 'dq-story-label' }, 'Question of the Day'),
        h('span', {}, c.dailyQuestion.question)),
      storyEl,
      pollEl,
      h('div', { class: 'reactions', role: 'group', 'aria-label': 'Reactions' },
        REACTIONS.map(([k, em, label]) => h('button', {
          type: 'button', class: 'react' + (c.myReaction === k ? ' on' : '') + (popKey === k ? ' pop' : ''),
          'aria-pressed': String(c.myReaction === k), 'aria-label': `${label}, ${c.reactions[k] || 0}`, 'data-tip': label,
          ontouchstart: (ev) => {
            const b = ev.currentTarget;
            b.classList.add('tip-open');
            clearTimeout(b._tipTimer);
            b._tipTimer = setTimeout(() => b.classList.remove('tip-open'), 1300);
          },
          onclick: () => react(k),
        }, h('span', { class: 'em' }, em), c.reactions[k] > 0 && h('span', {}, c.reactions[k]))),
        h('span', { class: 'total' },
          topReactions.length > 0 && h('span', { class: 'total-icons', 'aria-hidden': 'true' },
            topReactions.map((r, i) => h('span', { class: 'total-icon', style: `z-index:${topReactions.length - i}` }, r.em))),
          h('span', {}, `${c.total} ${c.total === 1 ? 'reaction' : 'reactions'}`))),
      h('div', { class: 'actions' },
        !full
          ? h('button', {
            class: 'act' + (commentsOpen ? ' on' : ''),
            type: 'button',
            'aria-expanded': String(commentsOpen),
            onclick: () => {
              commentsOpen = !commentsOpen;
              inlineComments.hidden = !commentsOpen;
              paint();
              if (commentsOpen && !commentsLoaded) loadInlineComments();
            },
          }, icon('comment', 18), `${c.comments} ${c.comments === 1 ? 'comment' : 'comments'}`)
          : h('span', { class: 'act' }, icon('comment', 18), `${c.comments} ${c.comments === 1 ? 'comment' : 'comments'}`),
        h('button', { class: 'act' + (c.bookmarked ? ' on' : ''), type: 'button', 'aria-pressed': String(Boolean(c.bookmarked)), onclick: toggleBookmark }, icon('bookmark', 18), c.bookmarked ? 'Saved' : 'Save'),
        h('button', { class: 'act', type: 'button', onclick: () => shareStory(c) }, icon('share', 18), 'Share'),
        c.mine
          ? [h('a', { class: 'act end', href: '#/edit/' + c.id }, icon('edit', 18), 'Edit'),
             h('button', { class: 'act', type: 'button', onclick: remove }, icon('trash', 18), 'Delete')]
          : [h('button', { class: 'act end', type: 'button', onclick: muteAuthor }, 'Mute'),
             h('button', { class: 'act', type: 'button', onclick: () => reportDialog('confession', c.id) }, icon('flag', 18), 'Report')]),
      ...(!full ? [inlineComments] : []),
    );
  }
  paint();
  return root;
}

function storyList(fetchPage, empty, renderItem) {
  const items = h('div', { class: 'list', 'aria-busy': 'false' });
  const status = h('div', { class: 'list-status', role: 'status', 'aria-live': 'polite' });
  const moreBtn = h('button', { class: 'btn ghost', type: 'button', hidden: true, onclick: () => load(false) }, 'Show more');
  const sentinel = h('div', { class: 'scroll-sentinel', 'aria-hidden': 'true' });
  const el = h('div', {}, items, status, h('div', { class: 'more' }, moreBtn), sentinel);
  let page = 1; let ticket = 0; let hasMore = false; let loading = false;
  const seenIds = new Set();
  const draw = renderItem ? (c) => renderItem(c, check) : ((c) => storyCard(c, { onGone: check }));
  function check() { if (!items.children.length) status.replaceChildren(empty); }
  function loadingCards() {
    const line = (size) => h('span', { class: 'skeleton-line ' + size });
    return h('div', { class: 'skeleton-list', 'aria-hidden': 'true' },
      Array.from({ length: 2 }, () => h('div', { class: 'card skeleton-card' },
        h('div', { class: 'skeleton-head' }, h('span', { class: 'skeleton-avatar' }),
          h('div', { class: 'skeleton-lines' }, line('short'), line('medium'))),
        line('long'), line('long'), line('medium'))));
  }
  async function load(reset) {
    if (loading && !reset) return;
    if (reset) { page = 1; hasMore = false; seenIds.clear(); items.replaceChildren(); }
    loading = true;
    const mine = ++ticket;
    moreBtn.hidden = true;
    items.setAttribute('aria-busy', 'true');
    status.setAttribute('aria-label', 'Loading stories');
    status.replaceChildren(reset ? loadingCards() : h('p', { class: 'muted' }, 'Loading more stories…'));
    try {
      const r = await fetchPage(page);
      if (mine !== ticket) return;
      loading = false;
      items.setAttribute('aria-busy', 'false');
      status.removeAttribute('aria-label');
      status.replaceChildren();
      r.items.forEach((c) => {
        if (seenIds.has(c.id)) return;
        seenIds.add(c.id);
        items.append(draw(c));
      });
      page++;
      hasMore = Boolean(r.hasMore);
      moreBtn.hidden = !hasMore;
      if (!hasMore && items.children.length > 0) {
        status.replaceChildren(h('p', { class: 'muted end-of-feed' }, 'You\'ve reached the end.'));
      }
      check();
    } catch (e) {
      if (mine !== ticket) return;
      loading = false;
      items.setAttribute('aria-busy', 'false');
      status.removeAttribute('aria-label');
      status.replaceChildren(
        h('p', { class: 'error' }, e.silent ? '' : e.message),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => load(false) }, 'Retry'));
      fail(e);
    }
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && hasMore && !loading && el.isConnected) {
        load(false);
      }
    }, { rootMargin: '280px' });
    observer.observe(sentinel);
  }
  return { el, reload: () => load(true) };
}

/* ---------- Layouts ---------- */
const app = $('#app');
const logo = () => h('a', { class: 'logo', href: '#/', 'aria-label': 'Afterthought home' },
  h('img', { src: '/logo.png', alt: 'Afterthought — A Home for Untold Stories' }));

function siteFooter() {
  return h('footer', { class: 'site-foot' },
    h('div', { class: 'foot-main' },
      h('nav', { 'aria-label': 'Footer' },
        h('a', { href: '#/about' }, 'About'), h('a', { href: '#/guidelines' }, 'Community Guidelines'),
        h('a', { href: '#/privacy' }, 'Privacy Policy'), h('a', { href: '#/contact' }, 'Contact')),
      h('p', { class: 'foot-copy' }, `© ${new Date().getFullYear()} Afterthought. All rights reserved.`)),
    h('div', { class: 'dev-credit-minimal' },
      h('span', { class: 'dev-label' }, 'Contact with us'),
      h('a', { class: 'dev-email', href: 'mailto:rakin258@gmail.com' }, 'rakin258@gmail.com')));
}

function publicShell(content, active = '') {
  const navLink = (key, href, label, cls = '') => h('a', {
    class: [cls, active === key ? 'on' : ''].filter(Boolean).join(' ') || null,
    href,
    'aria-current': active === key ? 'page' : null,
  }, label);
  app.replaceChildren(h('div', { class: 'wrap' },
    h('header', { class: 'site-head' }, logo(),
      h('nav', { class: 'site-nav', 'aria-label': 'Main' },
        navLink('home', '#/', 'Home', 'home-link'),
        navLink('about', '#/about', 'About'),
        navLink('guidelines', '#/guidelines', 'Guidelines'),
        !st.username && h('a', { href: '#/login' }, 'Log in'),
        h('a', { class: 'btn primary', href: st.username ? '#/feed' : '#/register' }, st.username ? 'Open stories' : 'Get started'))),
    h('main', { id: 'main', tabindex: '-1' }, content),
    siteFooter()));
}

async function doLogout(btn) {
  if (btn) btn.disabled = true;
  try {
    await api('/auth/logout', { method: 'POST' });
    endSession(); st.activity = null; toast('You are logged out.'); location.hash = '#/';
  } catch (ex) { fail(ex); if (btn) btn.disabled = false; }
}

function updateUnreadBadges(count) {
  st.unread = count;
  document.querySelectorAll('[data-unread-badge]').forEach((el) => {
    if (count > 0) {
      el.textContent = count > 99 ? '99+' : String(count);
      el.hidden = false;
    } else {
      el.hidden = true;
    }
  });
  document.querySelectorAll('[data-unread-dot]').forEach((el) => { el.hidden = count <= 0; });
}

function refreshUnreadCount() {
  if (!st.username) return Promise.resolve();
  return api('/notifications/unread-count').then((n) => updateUnreadBadges(n.unread || 0)).catch(() => {});
}

function communityStatsBar() {
  const usersEl = h('strong', {}, '—');
  const confsEl = h('strong', {}, '—');
  const bar = h('div', { class: 'community-stats-bar', 'aria-live': 'polite' },
    h('span', { class: 'community-stat-item' }, usersEl, ' Total Users'),
    h('span', { class: 'community-stat-sep', 'aria-hidden': 'true' }),
    h('span', { class: 'community-stat-item' }, confsEl, ' Total Confessions'));
  const my = navId;
  api('/community-stats').then((s) => {
    if (my !== navId) return;
    const fmt = (n) => new Intl.NumberFormat().format(n || 0);
    usersEl.textContent = fmt(s.users);
    confsEl.textContent = fmt(s.confessions);
  }).catch(() => {});
  return bar;
}

const NAV = [
  ['home', '#/feed', 'Home', 'home'],
  ['dilemmas', '#/dilemmas', 'Dilemmas', 'scales'],
  ['notifications', '#/notifications', 'Notifications', 'bell'],
  ['feedback', '#/feedback', 'Feedback', 'comment'],
  ['settings', '#/settings', 'Settings', 'settings'],
];
function shell(active, content) {
  const sideLogout = h('button', { class: 'btn quiet side-logout', type: 'button', onclick: () => doLogout(sideLogout) }, 'Sign out');
  const side = h('aside', { class: 'side' }, logo(),
    h('a', { class: 'btn primary lg', href: '#/create' }, icon('plus', 20), 'Create Confession'),
    h('nav', { 'aria-label': 'Main' },
      NAV.map(([k, href, label, ic]) => h('a', { href, class: active === k ? 'on' : '', 'aria-current': active === k ? 'page' : null },
        icon(ic),
        h('span', { class: 'grow' }, label),
        k === 'notifications' && h('span', { class: 'nav-badge', 'data-unread-badge': '1', hidden: st.unread <= 0 }, st.unread > 99 ? '99+' : st.unread))),
      st.isAdmin && h('a', { href: '/admin' }, icon('shield'), 'Admin Dashboard')),
    h('div', { class: 'side-account' },
      h('div', { class: 'who-am-i' }, seal(), h('div', { style: 'min-width:0' }, 'Writing as', h('strong', {}, st.name))),
      sideLogout));
  const bn = (k, href, label, ic) => h('a', { href, class: active === k ? 'on' : '' }, icon(ic, 22), label);
  const topBell = h('a', { class: 'topbar-bell', href: '#/notifications', 'aria-label': 'Notifications' },
    icon('bell', 22),
    h('span', { class: 'nav-dot', 'data-unread-dot': '1', hidden: st.unread <= 0, 'aria-hidden': 'true' }));
  const topLogout = h('button', { class: 'btn ghost topbar-logout', type: 'button', onclick: () => doLogout(topLogout) }, 'Sign out');
  const bottom = h('nav', { class: 'bottom', 'aria-label': 'Main' },
    bn('home', '#/feed', 'Home', 'home'), bn('dilemmas', '#/dilemmas', 'Dilemmas', 'scales'),
    h('a', { href: '#/create', class: 'create', 'aria-label': 'Create Confession' }, h('span', { class: 'dot' }, icon('plus', 26)), 'Write'),
    bn('feedback', '#/feedback', 'Feedback', 'comment'), bn('settings', '#/settings', 'Settings', 'settings'));
  const suspendedBanner = st.blocked && h('div', { class: 'notice suspended-banner', role: 'alert' },
    h('strong', {}, 'Account suspended'),
    h('p', {}, st.blockedReason ? `Reason: ${st.blockedReason}. Posting and commenting are disabled.` : 'Your account has been suspended from posting and commenting.'));
  app.replaceChildren(h('div', { class: 'shell' }, side,
    h('main', { class: 'content', id: 'main' },
      h('div', { class: 'topbar' }, logo(), h('div', { class: 'topbar-actions' }, topBell, topLogout)),
      suspendedBanner,
      content,
      siteFooter()),
    bottom));
}

/* ---------- Public views ---------- */
const CAT_BLURB = {
  love: 'Crushes, first dates, quiet devotion.', secret: 'Things you\'ve carried alone.', heartbreak: 'Endings, and what came after.',
  life_story: 'A chapter you\'ve never told.', friendship: 'People who stayed, or didn\'t.', regret: 'What you\'d do differently.',
  fantasy: 'Daydreams, wishes, and what-ifs.',
};

function viewLanding() {
  document.title = 'Afterthought: anonymous confessions and stories';
  publicShell(h('div', {},
    h('section', { class: 'hero hero-banner' },
      h('div', { class: 'hero-banner-bg', 'aria-hidden': 'true' },
        h('img', { class: 'hero-banner-img', src: '/hero-banner.jpg?v=2', alt: '', decoding: 'async' })),
      h('div', { class: 'hero-copy' },
        h('p', { class: 'hero-eyebrow' }, h('span', {}, 'A Home For Untold Stories.')),
        h('h1', {}, 'Some stories are ', h('em', { class: 'hero-accent' }, 'better told'), ' anonymously.'),
        h('p', { class: 'hero-lead' }, 'Write the thing you\'ve never said out loud. Read what others couldn\'t say either. Create an anonymous username and keep your stories with a password.'),
        h('div', { class: 'row hero-actions' },
          h('a', { class: 'btn primary lg', href: '#/register' }, 'Get Started ', h('span', { 'aria-hidden': 'true' }, '→')),
          h('a', { class: 'btn ghost lg', href: '#/login' }, 'Log In'),
          h('span', { class: 'hero-divider', 'aria-hidden': 'true' }),
          h('a', { class: 'btn quiet lg hero-explore-link', href: '#/feed' }, 'Explore Stories ', h('span', { 'aria-hidden': 'true' }, '→'))))),
    h('section', { class: 'section', id: 'how' }, h('h2', {}, 'How it works'),
      h('p', { class: 'lead' }, 'Create an anonymous account, then share and revisit your stories.'),
      h('div', { class: 'steps' },
        [['Choose a username', 'Pick any nickname. No real name, email or phone number needed.'],
         ['Share stories & dilemmas', 'Publish anonymous confessions or ask the community to weigh in on tough choices.'],
         ['Vote, react & revisit', 'Vote anonymously on dilemmas, read honest perspectives, and return anytime.']]
          .map(([t, d]) => h('div', { class: 'step' }, h('h3', {}, t), h('p', {}, d))))),
    h('section', { class: 'section' },
      h('div', { class: 'dilemma-landing-card' },
        h('div', { class: 'dilemma-landing-copy' },
          h('span', { class: 'dq-eyebrow' }, 'New Interactive Feature'),
          h('h2', {}, 'Anonymous Dilemma'),
          h('p', { class: 'muted' }, 'One person shares a tough choice. Everyone shares their perspective. Post real-life dilemmas across relationships, career, family, and moral choices—then watch the community vote and discuss anonymously.'),
          h('div', { class: 'dilemma-landing-tags' },
            DILEMMA_CATS.map((c) => h('span', { class: 'pill' }, `${c.emoji} ${c.label}`))),
          h('div', { class: 'hero-actions', style: 'margin-top:1.1rem' },
            h('a', { class: 'btn primary', href: st.username ? '#/dilemmas' : '#/register', onclick: () => { if (!st.username) st.next = '#/dilemmas'; } }, icon('scales', 18), 'Explore Dilemmas'),
            h('a', { class: 'btn ghost', href: st.username ? '#/dilemmas/new' : '#/register', onclick: () => { if (!st.username) st.next = '#/dilemmas/new'; } }, icon('plus', 18), 'Create a Dilemma'))))),
    h('section', { class: 'section' }, h('h2', {}, 'Find the story you need'),
      h('p', { class: 'lead' }, `Every confession lives in one of ${CATS.length} categories.`),
      h('div', { class: 'cat-grid' }, CATS.map((c) => h('div', { class: 'cat' }, h('span', { class: 'em' }, c.emoji), h('div', {}, h('strong', {}, c.label), h('span', {}, CAT_BLURB[c.slug] || '')))))),
    h('section', { class: 'section' },
      h('div', { class: 'why' },
        h('div', {}, h('h2', { style: 'font-weight:700;font-size:2.4rem;letter-spacing:-.035em;margin-bottom:.8rem' }, 'Why anonymous?'),
          h('p', { class: 'muted', style: 'font-size:1.08rem' }, 'People are more honest when nobody is watching. Your account uses only a username and password: no email, phone number or real name.')),
        h('div', {}, h('ul', {}, h('li', {}, 'No real-identity details required.'), h('li', {}, 'Edit or delete your own confessions any time.'), h('li', {}, 'Every report is reviewed by a moderator.')),
          h('p', { class: 'fine' }, 'A display name hides you from other readers. It doesn\'t guarantee the platform can\'t identify an abusive session: your posts are tied to a private anonymous ID so you can come back to them.'))))), 'home');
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
  let control = input;
  if (type === 'password') {
    const toggle = h('button', {
      type: 'button',
      class: 'pw-toggle',
      'aria-pressed': 'false',
      'aria-label': 'Show password',
      onclick: () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        toggle.setAttribute('aria-pressed', String(show));
        toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        toggle.replaceChildren(icon(show ? 'eye-off' : 'eye', 20));
      },
    }, icon('eye', 20));
    control = h('div', { class: 'pw-field' }, input, toggle);
  }
  return { input, control, label: h('label', { class: 'field-label', for: id }, label) };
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
  const password = authField('register-password', 'Create password', 'password', { minlength: 4, maxlength: 128, autocomplete: 'new-password' });
  const confirm = authField('register-confirm', 'Confirm password', 'password', { minlength: 4, maxlength: 128, autocomplete: 'new-password' });
  const hint = h('p', { class: 'field-hint' }, 'Use at least 4 characters.');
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
      st.name = r.name; st.username = r.username; st.isAdmin = false; st.recoveryCode = null;
      refreshUnreadCount();
      const next = st.next || '#/feed'; st.next = null;
      location.hash = next;
    } catch (ex) { error.textContent = ex.message; error.hidden = false; submit.disabled = false; }
  } },
  username.label, username.control, password.label, password.control, hint,
  confirm.label, confirm.control, error, submit);
  authCard('Create your account', 'A username and password are all you need. No real name, email or phone number.',
    form, h('p', { class: 'auth-switch' }, 'Already have an account? ', h('a', { href: '#/login' }, 'Log in')));
}

function viewLogin() {
  if (st.username) {
    if (st.isAdmin) { location.href = '/admin'; return; }
    location.hash = st.next || '#/feed'; return;
  }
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
      st.name = r.name; st.username = r.username; st.isAdmin = Boolean(r.isAdmin); st.loginUsername = null;
      if (st.isAdmin) { location.href = '/admin'; return; }
      const next = st.next || '#/feed'; st.next = null; location.hash = next;
    } catch (ex) { error.textContent = ex.message; error.hidden = false; submit.disabled = false; }
  } }, username.label, username.control, password.label, password.control, error, submit);
  authCard('Welcome back', 'Sign in to return to your confessions and conversations.',
    form, h('div', { class: 'auth-switch' },
      h('a', { href: '#/forgot' }, 'Forgot password?'),
      h('p', {}, 'New here? ', h('a', { href: '#/register' }, 'Create an account'))));
}

function viewForgot() {
  if (st.username) { location.hash = '#/settings'; return; }
  const username = authField('recover-username', 'Username', 'text', { maxlength: 30, autocomplete: 'username' });
  const recovery = authField('recover-code', 'Recovery code', 'text', { maxlength: 128, autocomplete: 'off' });
  const password = authField('recover-password', 'New password', 'password', { minlength: 4, maxlength: 128, autocomplete: 'new-password' });
  const confirm = authField('recover-confirm', 'Confirm new password', 'password', { minlength: 4, maxlength: 128, autocomplete: 'new-password' });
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
  username.label, username.control, recovery.label, recovery.control, password.label, password.control,
  confirm.label, confirm.control, error, submit);
  authCard('Recover your account', 'Enter your username and the recovery code you saved when you created your account.',
    form, h('p', { class: 'auth-switch' }, h('a', { href: '#/login' }, 'Back to log in')));
}

function viewRecoveryCode() {
  if (!st.recoveryCode) { location.hash = st.username ? '#/feed' : '#/login'; return; }
  const code = st.recoveryCode;
  const continueButton = h('button', { class: 'btn primary lg', type: 'button', onclick: () => {
    st.recoveryCode = null;
    const next = st.next || '#/feed'; st.next = null; location.hash = next;
  } }, 'Continue to Afterthought.');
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
    continueButton);
  authCard('Your recovery code', 'This private code is the only way to reset your password if you forget it.',
    form, h('p', { class: 'auth-switch' }, 'Keep it private. Afterthought will never ask you to share it.'));
}

function viewAbout() {
  document.title = 'About Afterthought — Afterthought';
  const pillars = [
    ['rocket', 'Our Mission', 'To give everyone a safe, anonymous space to share their thoughts and feelings freely.'],
    ['lock', 'Privacy Comes First', 'Your identity is always protected. Share without fear, judge-free.'],
    ['heart', 'Join the Community', 'Be a part of a kind and supportive community that listens, cares, and understands.'],
  ];
  const traits = ['Stay Anonymous', 'No Social Pressure', 'Feel, Don\'t Judge', 'Kindness Matters'];
  const ctaHref = st.username ? '#/create' : '#/register';
  const cta = h('a', {
    class: 'btn primary lg about-cta',
    href: ctaHref,
    onclick: () => { if (!st.username) st.next = '#/create'; },
  }, 'Share Your First Story ', h('span', { 'aria-hidden': 'true' }, '→'));

  publicShell(h('div', { class: 'about-page' },
    h('section', { class: 'about-hero' },
      h('div', { class: 'about-hero-copy' },
        h('h1', { class: 'about-title' }, 'About Afterthought'),
        h('p', { class: 'about-tagline' }, 'A Safe Space for the Things Left Unsaid.'),
        h('p', {}, 'Some thoughts are too personal to share. Some feelings are too difficult to explain. And some stories deserve to be heard without revealing who you are.'),
        h('p', {}, 'Afterthought is a quiet corner of the internet where you can express your deepest thoughts, share untold stories, and weigh in on real-life Anonymous Dilemmas—connecting with perspectives and emotions you never knew others felt too.')),
      h('div', { class: 'about-hero-art' },
        h('img', {
          src: '/about-envelope.jpg',
          alt: 'A dusty-pink envelope sealed with a crimson heart wax seal beside pink blossoms',
          width: 1200,
          height: 800,
          fetchpriority: 'high',
        }))),
    h('ul', { class: 'about-pillars', role: 'list', 'aria-label': 'Core values' },
      pillars.map(([ic, title, desc]) => h('li', { class: 'about-pillar' },
        h('span', { class: 'about-pillar-icon', 'aria-hidden': 'true' }, icon(ic, 24)),
        h('div', { class: 'about-pillar-copy' },
          h('h2', {}, title),
          h('p', {}, desc))))),
    h('section', { class: 'about-diff' },
      h('h2', { class: 'about-diff-title' }, h('span', {}, 'What Makes Us Different?')),
      h('ul', { class: 'about-diff-list', role: 'list' },
        traits.map((label) => h('li', {},
          h('span', { class: 'about-diff-check', 'aria-hidden': 'true' }, icon('check', 14)),
          h('span', {}, label)))),
      h('div', { class: 'about-quote-wrap' },
        h('span', { class: 'about-quote-mark', 'aria-hidden': 'true' }, '“'),
        h('blockquote', { class: 'about-quote' },
          h('p', {}, 'We believe every untold story deserves a place.'),
          h('p', {}, 'Sometimes, being heard is enough. Sometimes, knowing ', h('em', {}, 'someone'), ' else feels the same makes all the difference.')),
        h('span', { class: 'about-quote-mark', 'aria-hidden': 'true' }, '”')),
      h('p', { class: 'about-manifesto' }, 'No identity. No judgment. Just stories, feelings, and human connection.'),
      cta)), 'about');
}

function viewGuidelines() {
  document.title = 'Community Guidelines — Afterthought';
  const rules = [
    ['heart', 'Be Kind', 'React and comment the way you\'d want someone to respond to you.', 'Empathy makes sharing easier. Even when you disagree, keep replies gentle and constructive.'],
    ['ban', 'No Harassment', 'Bullying, hate speech, or discriminatory content is not allowed.', 'Targeted insults, slurs, or attacks on individuals or groups will be removed immediately.'],
    ['user', 'Keep It Personal', 'Share your thoughts or feelings. No emails, phone numbers, addresses or full names of private people.', 'Protecting anonymity applies to everyone—never dox or reveal private details about others.'],
    ['ban', 'No Spam', 'Ads or links to other sites are not allowed.', 'Promotional posts, referral links, and repetitive copy-paste messages are removed.'],
    ['alert-triangle', 'No Harmful Content', 'Content that encourages self-harm, violence, or illegal activities is prohibited.', 'Do not post threats, instructions for harm, or anything that puts someone at risk.'],
    ['comment', 'Content Involving Minors', 'Sexual content is never allowed and will be removed.', 'Zero tolerance. Any violation is removed permanently.'],
  ];

  const ruleItems = rules.map(([ic, title, desc, detail]) => {
    const extra = h('p', { class: 'guideline-rule-extra', hidden: true }, detail);
    const btn = h('button', {
      type: 'button',
      class: 'guideline-rule-btn',
      'aria-expanded': 'false',
      onclick: () => {
        const open = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!open));
        extra.hidden = open;
      },
    },
    h('span', { class: 'guideline-rule-icon', 'aria-hidden': 'true' }, icon(ic, 22)),
    h('span', { class: 'guideline-rule-copy' },
      h('strong', {}, title),
      h('span', {}, desc)),
    h('span', { class: 'guideline-rule-chevron', 'aria-hidden': 'true' }, icon('chevron-right', 18)));
    return h('li', { class: 'guideline-rule' }, btn, extra);
  });

  publicShell(h('div', { class: 'guidelines-page' },
    h('section', { class: 'guidelines-hero' },
      h('div', { class: 'guidelines-hero-copy' },
        h('h1', { class: 'about-title' }, 'Community Guidelines'),
        h('p', { class: 'guidelines-lead' }, 'Afterthought works because people feel safe here. Please keep it that way.'),
        h('div', { class: 'guidelines-banner' },
          h('span', { class: 'guidelines-banner-icon', 'aria-hidden': 'true' }, icon('shield', 24)),
          h('div', { class: 'guidelines-banner-copy' },
            h('strong', {}, 'Be Kind. Keep It Safe.'),
            h('span', {}, 'A supportive community starts with all of us.')))),
      h('div', { class: 'about-hero-art' },
        h('img', {
          src: '/about-envelope.jpg',
          alt: 'A dusty-pink envelope sealed with a crimson heart wax seal beside pink blossoms',
          width: 1200,
          height: 800,
          fetchpriority: 'high',
        }))),
    h('div', { class: 'guidelines-body' },
      h('ul', { class: 'guidelines-rules', role: 'list', 'aria-label': 'Community rules' }, ruleItems),
      h('aside', { class: 'guidelines-aside', 'aria-label': 'Safety and reporting' },
        h('section', { class: 'guidelines-aside-block' },
          h('h2', {}, icon('info', 20), 'If you are in crisis'),
          h('p', {}, 'Moderators can\'t respond to posts in real time. If you or someone else is in immediate danger, contact your local emergency services or someone you trust.')),
        h('section', { class: 'guidelines-aside-block' },
          h('h2', {}, icon('flag', 20), 'Reporting'),
          h('p', {}, 'Use the Report button on any confession, dilemma, or comment. Moderators review reports and remove content that breaches these guidelines.')))),
    h('div', { class: 'guidelines-quote-bar' },
      h('blockquote', { class: 'guidelines-quote' },
        h('span', { class: 'about-quote-mark', 'aria-hidden': 'true' }, '“'),
        h('span', {}, 'Together, we can keep Afterthought a safe, kind, and supportive space for everyone.'),
        h('span', { class: 'about-quote-mark', 'aria-hidden': 'true' }, '”')))), 'guidelines');
}

function viewPrivacy() {
  document.title = 'Privacy Policy — Afterthought';
  const items = [
    ['user', 'What we ask for', 'A username and password. No email, phone number or real name is requested.'],
    ['shield', 'What we store', 'Your username, a securely hashed password and recovery code, and a private persistent session cookie.'],
    ['eye-off', 'What others see', 'Your username, the category, and when you posted. Account ownership is tied to a private internal ID, not your username.'],
    ['users', 'The limits of anonymity', 'A display name hides your identity from other people. It doesn\'t guarantee that the platform can\'t identify abusive sessions: your posts are linked to your anonymous ID, and the hosting provider may see technical data such as IP addresses in server logs. Don\'t post details that could identify you or someone else.'],
    ['settings', 'Your control', 'You can edit or delete your own confessions and comments at any time. You can change your password or recovery code whenever you want.'],
  ];
  publicShell(h('div', { class: 'privacy-page' },
    h('div', { class: 'privacy-layout' },
      h('div', { class: 'privacy-main' },
        h('h1', { class: 'about-title' }, 'Privacy ', h('span', { class: 'accent-word' }, 'Policy')),
        h('p', { class: 'privacy-lead' }, 'Your privacy matters. Here\'s how we keep your information safe and secure.'),
        h('ul', { class: 'privacy-list', role: 'list', 'aria-label': 'Privacy principles' },
          items.map(([ic, title, desc]) => h('li', { class: 'privacy-card' },
            h('span', { class: 'about-pillar-icon', 'aria-hidden': 'true' }, icon(ic, 23)),
            h('div', { class: 'privacy-card-copy' },
              h('h2', {}, title),
              h('p', {}, desc)))))),
      h('aside', { class: 'privacy-aside' },
        h('div', { class: 'about-hero-art privacy-art' },
          h('img', {
            src: '/privacy-shield.jpg',
            alt: 'A glowing pink glass shield with a padlock beside a sealed envelope and blossoms',
            width: 1200,
            height: 900,
            fetchpriority: 'high',
          })),
        h('div', { class: 'privacy-quote-card' },
          h('span', { class: 'about-quote-mark', 'aria-hidden': 'true' }, '“'),
          h('blockquote', {},
            h('p', {}, 'Your thoughts are yours.'),
            h('p', {}, 'And here, they stay yours.')),
          h('div', { class: 'heart-rule', 'aria-hidden': 'true' }, h('span', {}, '♥')))))), 'privacy');
}

function viewContact() {
  document.title = 'Contact Afterthought — Afterthought';
  const email = st.contactEmail || 'rakin258@gmail.com';
  const topics = [
    ['help-circle', 'General Questions', 'Have questions about how Afterthought works? We\'re happy to help.',
      'Check our About page or Community Guidelines, or email us directly with your question.', '#/about', 'Read About'],
    ['settings', 'Technical Support', 'Experiencing login issues, errors, or unexpected behavior? Let us know.',
      'If you forgot your password, you can reset it using your recovery code. For bugs or other issues, send us an email.', '#/forgot', 'Recover account'],
    ['lightbulb', 'Feedback & Suggestions', 'Have an idea that could make Afterthought better? We\'d love to hear it.',
      'We read every suggestion! Email us your feature ideas or improvements anytime.', null, null],
    ['shield', 'Privacy Concerns', 'Concerned about your privacy or account security? Contact us for help.',
      'To flag an abusive post or comment, use the Report button on it. For account or privacy questions, reach out by email.', '#/privacy', 'Read Privacy Policy'],
  ];
  function openTopicModal([ic, title, , detail, linkHref, linkLabel]) {
    openModal({
      title,
      content: h('div', { class: 'contact-modal-body' },
        h('p', { class: 'muted' }, detail),
        h('div', { class: 'row', style: 'margin-top:1rem;display:flex;gap:.6rem;flex-wrap:wrap' },
          h('a', { class: 'btn primary', href: `mailto:${email}?subject=${encodeURIComponent(`${title} — Afterthought`)}` }, icon('mail', 18), 'Email about this'),
          linkHref && h('a', { class: 'btn ghost', href: linkHref, onclick: () => document.querySelector('.overlay')?.remove() }, linkLabel))),
      actions: [{ label: 'Close' }],
    });
  }

  publicShell(h('div', { class: 'contact-page' },
    h('section', { class: 'contact-hero' },
      h('div', { class: 'contact-hero-copy' },
        h('h1', { class: 'about-title' }, 'Contact ', h('span', { class: 'accent-word' }, 'Afterthought')),
        h('p', { class: 'contact-lead' }, 'Have a question, suggestion, or need help with Afterthought? We\'re here to listen. Whether you\'ve found a bug, have a suggestion, or need assistance with your account, feel free to reach out.'),
        h('h2', { class: 'contact-help-heading' }, icon('comment', 20), 'How Can We Help?'),
        h('ul', { class: 'contact-topics', role: 'list' },
          topics.map((topic) => {
            const [ic, title, desc] = topic;
            return h('li', {},
              h('button', {
                type: 'button',
                class: 'contact-topic-card',
                onclick: () => openTopicModal(topic),
              },
              h('span', { class: 'about-pillar-icon', 'aria-hidden': 'true' }, icon(ic, 22)),
              h('span', { class: 'contact-topic-copy' },
                h('strong', {}, title),
                h('span', {}, desc)),
              h('span', { class: 'guideline-rule-chevron', 'aria-hidden': 'true' }, icon('chevron-right', 18))));
          }))),
      h('div', { class: 'about-hero-art contact-art' },
        h('img', {
          src: '/contact-envelope.jpg',
          alt: 'A glowing pink neon open envelope with a heart card and blossoms',
          width: 1024,
          height: 1024,
          fetchpriority: 'high',
        }))),
    h('section', { class: 'contact-support-card', 'aria-label': 'Email support' },
      h('div', { class: 'contact-support-main' },
        h('span', { class: 'about-pillar-icon', 'aria-hidden': 'true' }, icon('mail', 24)),
        h('div', { class: 'contact-support-copy' },
          h('h2', {}, 'Email Support'),
          h('p', {}, 'For general inquiries and support, reach us at:'),
          h('div', { class: 'contact-support-actions' },
            h('a', { class: 'btn primary', href: `mailto:${email}` }, icon('mail', 18), email),
            h('button', {
              class: 'btn ghost',
              type: 'button',
              onclick: async () => {
                try { await navigator.clipboard.writeText(email); toast('Email copied.'); }
                catch { toast('Email: ' + email); }
              },
            }, icon('copy', 18), 'Copy Email')))),
      h('div', { class: 'contact-support-note' },
        h('p', {}, 'We appreciate your patience and will do our best to respond as soon as possible.'),
        h('div', { class: 'heart-rule', 'aria-hidden': 'true' }, h('span', {}, '♥')))),
    h('div', { class: 'guidelines-quote-bar' },
      h('blockquote', { class: 'guidelines-quote' },
        h('span', { class: 'about-quote-mark', 'aria-hidden': 'true' }, '“'),
        h('span', {}, 'Your voice matters, even when it\'s anonymous. ', h('span', { class: 'contact-team-tag' }, '— Team Afterthought')),
        h('span', { class: 'about-quote-mark', 'aria-hidden': 'true' }, '”')))), 'contact');
}

function viewPage(key) {
  if (key === 'about') { viewAbout(); return; }
  if (key === 'guidelines') { viewGuidelines(); return; }
  if (key === 'privacy') { viewPrivacy(); return; }
  if (key === 'contact') { viewContact(); return; }
}

/* ---------- App views ---------- */
function viewFeed() {
  document.title = 'Stories — Afterthought';
  const my = navId;
  const f = st.feed;
  const dqSlot = h('div', { class: 'dq-slot' });
  const list = storyList((p) => {
    const q = new URLSearchParams({ page: p, sort: f.sort === 'category' ? 'liked' : f.sort });
    if (f.sort === 'category') q.set('category', f.category);
    return api('/confessions?' + q);
  }, emptyState('No stories here yet', 'Be the first to share one.', ['Create Confession', '#/create']));
  const chips = tabBar(CATS.map((c) => [c.slug, `${c.emoji} ${c.label}`]), () => f.category, (k) => { f.category = k; list.reload(); }, 'chips');
  chips.hidden = f.sort !== 'category';
  const tabs = tabBar([['newest', 'Newest'], ['liked', 'Most liked'], ['category', 'By category']], () => f.sort, (k) => { f.sort = k; chips.hidden = k !== 'category'; list.reload(); });
  shell('home', h('div', { class: 'col' }, h('h1', { class: 'page-title' }, 'Stories'),
    communityStatsBar(),
    dqSlot,
    h('a', { class: 'composer', href: '#/create', onclick: () => { st.dailyQuestion = null; } }, seal(), 'Write something you\'ve never told anyone...'),
    tabs, chips, list.el));
  list.reload();

  api('/daily-question/today').then(({ question }) => {
    if (my !== navId || !question) return;
    const todayKey = `${question.id}:${new Date().toISOString().slice(0, 10)}`;
    if (store.get(KEY.skipDq) === todayKey) {
      dqSlot.replaceChildren(h('div', { class: 'dq-skipped' },
        h('button', { class: 'link', type: 'button', onclick: () => { store.del(KEY.skipDq); viewFeed(); } }, 'Show Question of the Day'),
        h('a', { class: 'link', href: '#/questions' }, 'Previous Questions')));
      return;
    }
    dqSlot.replaceChildren(h('section', { class: 'dq-card', 'aria-label': 'Question of the Day' },
      h('div', { class: 'dq-head' },
        h('span', { class: 'dq-eyebrow' }, 'Question of the Day'),
        h('span', { class: 'pill' }, `${question.responseCount} ${question.responseCount === 1 ? 'response' : 'responses'}`)),
      h('h2', { class: 'dq-question' }, question.question),
      question.description && h('p', { class: 'dq-desc' }, question.description),
      h('div', { class: 'dq-actions' },
        question.answeredByMe
          ? h('a', { class: 'btn primary', href: '#/confession/' + question.myConfessionId }, 'View your answer')
          : h('button', {
            class: 'btn primary',
            type: 'button',
            onclick: () => { st.dailyQuestion = question; location.hash = '#/create'; },
          }, 'Share Your Answer'),
        h('a', { class: 'btn ghost', href: '#/questions/' + question.id }, 'See responses'),
        h('a', { class: 'link', href: '#/questions' }, 'Previous Questions'),
        h('button', {
          class: 'link dq-skip',
          type: 'button',
          onclick: () => {
            store.set(KEY.skipDq, todayKey);
            dqSlot.replaceChildren(h('div', { class: 'dq-skipped' },
              h('button', { class: 'link', type: 'button', onclick: () => { store.del(KEY.skipDq); viewFeed(); } }, 'Show Question of the Day'),
              h('a', { class: 'link', href: '#/questions' }, 'Previous Questions')));
          },
        }, 'Skip'))));
  }).catch(() => {});
}

function viewQuestions() {
  document.title = 'Previous Questions — Afterthought';
  const my = navId;
  const itemsEl = h('div', { class: 'dq-history-list' });
  const statusEl = h('p', { class: 'muted', role: 'status' }, 'Loading previous questions…');
  const moreBtn = h('button', { class: 'btn ghost', type: 'button', hidden: true }, 'Show more');
  let page = 1;
  async function load(reset) {
    if (reset) { page = 1; itemsEl.replaceChildren(); }
    statusEl.textContent = 'Loading previous questions…';
    statusEl.hidden = false;
    moreBtn.hidden = true;
    try {
      const r = await api(`/daily-question/history?page=${page}`);
      if (my !== navId) return;
      statusEl.hidden = true;
      r.items.forEach((q) => {
        itemsEl.append(h('a', { class: 'panel dq-history-card', href: '#/questions/' + q.id },
          h('div', { class: 'dq-head' },
            h('span', { class: 'meta' }, q.scheduledDate),
            h('span', { class: 'pill' }, `${q.responseCount} ${q.responseCount === 1 ? 'response' : 'responses'}`)),
          h('strong', { class: 'dq-history-title' }, q.question),
          q.description && h('p', { class: 'muted' }, q.description)));
      });
      if (!itemsEl.children.length) {
        statusEl.replaceWith(emptyState('No previous questions yet', 'Past daily questions will appear here.', ['Back to stories', '#/feed']));
      }
      page++;
      moreBtn.hidden = !r.hasMore;
    } catch (e) {
      if (my !== navId) return;
      statusEl.textContent = e.message;
    }
  }
  moreBtn.onclick = () => load(false);
  shell('home', h('div', { class: 'col' },
    h('a', { class: 'back', href: '#/feed' }, icon('arrow-left', 18), 'Back to stories'),
    h('h1', { class: 'page-title' }, 'Previous Questions'),
    statusEl, itemsEl, h('div', { class: 'more' }, moreBtn)));
  load(true);
}

async function viewQuestionResponses(id) {
  document.title = 'Question Responses — Afterthought';
  const my = navId;
  const headerSlot = h('div', { class: 'panel' }, 'Loading…');
  const list = storyList((p) => api(`/daily-questions/${id}/responses?page=${p}`),
    emptyState('No responses yet', 'Be the first to answer this question.', ['Share Your Answer', '#/create']));
  shell('home', h('div', { class: 'col' },
    h('a', { class: 'back', href: '#/questions' }, icon('arrow-left', 18), 'Previous Questions'),
    headerSlot, list.el));
  try {
    const first = await api(`/daily-questions/${id}/responses?page=1`);
    if (my !== navId) return;
    const q = first.question;
    headerSlot.replaceChildren(
      h('div', { class: 'dq-head' },
        h('span', { class: 'dq-eyebrow' }, `Question · ${q.scheduledDate}`),
        h('span', { class: 'pill' }, `${q.responseCount} ${q.responseCount === 1 ? 'response' : 'responses'}`)),
      h('h1', { class: 'dq-question', style: 'margin:.4rem 0' }, q.question),
      q.description && h('p', { class: 'dq-desc' }, q.description),
      q.active && !q.answeredByMe && h('div', { class: 'dq-actions', style: 'margin-top:.85rem' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => { st.dailyQuestion = q; location.hash = '#/create'; } }, 'Share Your Answer')));
    list.reload();
  } catch (e) {
    if (my !== navId) return;
    headerSlot.replaceChildren(emptyState('Question not found', e.message, ['Back to stories', '#/feed']));
  }
}

function viewNotifications() {
  document.title = 'Notifications — Afterthought';
  const my = navId;
  const listEl = h('div', { class: 'notif-list' });
  const statusEl = h('p', { class: 'muted', role: 'status' }, 'Loading notifications…');
  const moreBtn = h('button', { class: 'btn ghost', type: 'button', hidden: true }, 'Show more');
  const markAllBtn = h('button', {
    class: 'btn ghost',
    type: 'button',
    onclick: async () => {
      markAllBtn.disabled = true;
      try {
        await api('/notifications/read-all', { method: 'POST' });
        updateUnreadBadges(0);
        toast('All notifications marked as read.');
        load(true);
      } catch (e) { fail(e); } finally { markAllBtn.disabled = false; }
    },
  }, 'Mark all as read');
  let page = 1;
  const iconFor = (n) => {
    if (n.type === 'reaction' || n.type === 'daily_question') return REACTION_EMOJI_UI[n.reactionType] || '❤️';
    if (n.type === 'comment_like') return '❤️';
    if (n.type === 'reply') return '↩️';
    return '💬';
  };
  const REACTION_EMOJI_UI = { love: '🫶', support: '🫂', feel_you: '✨', haha: '😂', heartbroken: '😔', really: '🙄' };
  async function load(reset) {
    if (reset) { page = 1; listEl.replaceChildren(); }
    statusEl.textContent = 'Loading notifications…';
    statusEl.hidden = false;
    moreBtn.hidden = true;
    try {
      const r = await api(`/notifications?filter=${st.notifFilter}&page=${page}`);
      if (my !== navId) return;
      updateUnreadBadges(r.unreadCount || 0);
      markAllBtn.disabled = (r.unreadCount || 0) === 0;
      statusEl.hidden = true;
      r.items.forEach((n) => {
        const card = h('a', {
          class: 'notif-card' + (n.read ? '' : ' unread'),
          href: '#/confession/' + n.confessionId,
          onclick: async () => {
            if (!n.read) {
              n.read = true;
              card.classList.remove('unread');
              updateUnreadBadges(Math.max(0, st.unread - 1));
              api(`/notifications/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
            }
          },
        },
        h('span', { class: 'notif-icon', 'aria-hidden': 'true' }, iconFor(n)),
        h('div', { class: 'notif-copy' },
          h('strong', {}, n.message),
          n.snippet && h('p', { class: 'notif-snippet' }, `“${n.snippet}${[...n.snippet].length >= 90 ? '…' : ''}”`),
          h('span', { class: 'meta' }, ago(n.createdAt))),
        !n.read && h('span', { class: 'notif-unread-dot', 'aria-label': 'Unread' }));
        listEl.append(card);
      });
      if (!listEl.children.length) {
        statusEl.hidden = false;
        const msg = st.notifFilter === 'unread' ? 'No unread notifications.' : st.notifFilter === 'read' ? 'No read notifications yet.' : 'No notifications yet.';
        statusEl.replaceChildren(emptyState(msg, 'When someone reacts, comments, or replies anonymously, you\'ll see it here.', ['Browse stories', '#/feed']));
      }
      page++;
      moreBtn.hidden = !r.hasMore;
    } catch (e) {
      if (my !== navId) return;
      statusEl.hidden = false;
      statusEl.textContent = e.message;
    }
  }
  moreBtn.onclick = () => load(false);
  const tabs = tabBar([['all', 'All'], ['unread', 'Unread'], ['read', 'Read']], () => st.notifFilter, (k) => { st.notifFilter = k; load(true); });
  shell('notifications', h('div', { class: 'col' },
    h('div', { class: 'notif-head' },
      h('h1', { class: 'page-title' }, 'Notifications'),
      markAllBtn),
    tabs, statusEl, listEl, h('div', { class: 'more' }, moreBtn)));
  load(true);
}

function viewExplore() {
  document.title = 'Explore — Afterthought';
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
  const chips = tabBar([['', 'All'], ...CATS.map((c) => [c.slug, `${c.emoji} ${c.label}`])], () => e.category, (k) => {
    e.category = k;
    list.reload();
  }, 'chips');
  const tabs = tabBar([['newest', 'Newest'], ['liked', 'Most liked']], () => e.sort, (k) => { e.sort = k; list.reload(); });
  shell('explore', h('div', { class: 'col explore-clean' },
    h('header', { class: 'explore-header-row' },
      h('div', {},
        h('h1', { class: 'explore-title' }, 'Explore ', h('span', {}, 'Confessions'), h('span', { class: 'explore-heart', 'aria-hidden': 'true' }, '♡')),
        h('p', { class: 'explore-lead' }, 'Discover anonymous thoughts, stories and secrets from people like you.')),
      h('div', { class: 'search explore-search-inline' }, icon('search', 19), input)),
    communityStatsBar(),
    h('div', { class: 'explore-filters', 'aria-label': 'Filter stories by category' }, chips),
    h('div', { class: 'explore-sort-row' }, tabs),
    h('div', { class: 'explore-results' }, list.el)));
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
  let draft = null;
  if (!id) {
    try { draft = JSON.parse(store.get(KEY.draft) || 'null'); } catch { draft = null; }
  }
  let cat = c ? (c.customCategory ? '__custom__' : c.category) : (draft && draft.category) || '';
  let customCatValue = c ? (c.customCategory || '') : (draft && draft.customCategory) || '';
  let previewing = false;
  let sensitive = Boolean(c ? c.sensitive : draft && draft.sensitive);
  const ta = h('textarea', { class: 'input write', placeholder: 'Write something you\'ve never told anyone...', 'aria-label': 'Your confession' });
  ta.value = c ? c.body : (draft && draft.body) || '';
  const customCatInput = h('input', {
    class: 'input custom-cat-input',
    type: 'text',
    maxlength: 30,
    placeholder: 'Type a custom category name (e.g. College Life, Career)',
    'aria-label': 'Custom category name',
    value: customCatValue,
    hidden: cat !== '__custom__',
  });

  const pollQuestion = h('input', { class: 'input', type: 'text', maxlength: 120, placeholder: 'Ask a question (e.g. Should I tell them?)', 'aria-label': 'Poll question', value: (!id && draft && draft.pollQuestion) || '' });
  const draftOpts = (!id && draft && Array.isArray(draft.pollOptions)) ? draft.pollOptions : [];
  const pollOptionInputs = [
    h('input', { class: 'input', type: 'text', maxlength: 60, placeholder: 'Option 1 (e.g. Yes)', 'aria-label': 'Poll option 1', value: draftOpts[0] || '' }),
    h('input', { class: 'input', type: 'text', maxlength: 60, placeholder: 'Option 2 (e.g. No)', 'aria-label': 'Poll option 2', value: draftOpts[1] || '' }),
  ];
  for (let i = 2; i < Math.min(4, draftOpts.length); i++) {
    pollOptionInputs.push(h('input', { class: 'input', type: 'text', maxlength: 60, placeholder: `Option ${i + 1}`, 'aria-label': `Poll option ${i + 1}`, value: draftOpts[i] }));
  }
  const draftStatus = h('span', { class: 'draft-status', role: 'status' });
  const clearDraftBtn = h('button', {
    class: 'link',
    type: 'button',
    hidden: !(draft && (draft.body || draft.category || draft.pollQuestion)),
    onclick: () => {
      store.del(KEY.draft);
      cat = '';
      customCatValue = '';
      customCatInput.value = '';
      customCatInput.hidden = true;
      ta.value = '';
      sensitive = false;
      pollQuestion.value = '';
      pollOptionInputs.forEach((inp) => { inp.value = ''; });
      chips.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-selected', 'false'); b.setAttribute('aria-checked', 'false'); });
      draftStatus.textContent = '';
      clearDraftBtn.hidden = true;
      sync();
      toast('Draft cleared.');
    },
  }, 'Clear draft');
  if (!id && draft && (draft.body || draft.category || draft.pollQuestion)) {
    draftStatus.textContent = 'Draft restored · ';
  }
  function saveDraft() {
    if (id) return;
    const payload = {
      category: cat,
      customCategory: cat === '__custom__' ? customCatInput.value : '',
      body: ta.value,
      sensitive,
      pollQuestion: pollQuestion.value,
      pollOptions: pollOptionInputs.map((i) => i.value),
    };
    const hasContent = payload.category || payload.body.trim() || payload.pollQuestion.trim() || payload.pollOptions.some((o) => o.trim());
    if (hasContent) {
      store.set(KEY.draft, JSON.stringify(payload));
      draftStatus.textContent = 'Draft auto-saved · ';
      clearDraftBtn.hidden = false;
    } else {
      store.del(KEY.draft);
      draftStatus.textContent = '';
      clearDraftBtn.hidden = true;
    }
  }
  const pollOptionsList = h('div', { class: 'poll-editor-options' }, pollOptionInputs);
  const addOptionBtn = h('button', { class: 'link', type: 'button', onclick: () => {
    if (pollOptionInputs.length >= 4) return;
    const idx = pollOptionInputs.length + 1;
    const inp = h('input', { class: 'input', type: 'text', maxlength: 60, placeholder: `Option ${idx}`, 'aria-label': `Poll option ${idx}` });
    pollOptionInputs.push(inp);
    pollOptionsList.append(inp);
    if (pollOptionInputs.length >= 4) addOptionBtn.hidden = true;
  } }, '+ Add option');
  const pollDisclosure = !id && h('details', { class: 'panel settings-disclosure compose-poll' },
    h('summary', { class: 'settings-disclosure-summary' },
      h('span', { class: 'settings-disclosure-copy' },
        h('strong', {}, 'Add a poll (optional)'),
        h('span', { class: 'settings-disclosure-description' }, 'Let readers vote on 2 to 4 options.')),
      h('span', { class: 'settings-disclosure-icon', 'aria-hidden': 'true' }, '+')),
    h('div', { class: 'settings-disclosure-body poll-editor-body' },
      pollQuestion, pollOptionsList, addOptionBtn));
  const count = h('span', {});
  const pub = h('button', { class: 'btn primary', type: 'button' }, id ? 'Save changes' : 'Publish');
  const pbtn = h('button', { class: 'btn ghost', type: 'button' }, 'Preview');
  const chips = tabBar([...CATS.map((x) => [x.slug, `${x.emoji} ${x.label}`]), ['__custom__', '🏷️ Custom category']], () => cat, (k) => {
    cat = k;
    customCatInput.hidden = k !== '__custom__';
    if (k === '__custom__') customCatInput.focus();
    sync();
    saveDraft();
  }, 'chips');
  const prev = h('div', { class: 'card preview', hidden: true });
  const editor = h('div', {}, ta, h('div', { class: 'compose-meta' }, h('span', {}, 'Leave out names, emails and phone numbers. They can identify you.'), h('span', { class: 'compose-right-meta' }, draftStatus, clearDraftBtn, count)));
  function sync() {
    const n = chars(ta.value.trim());
    count.textContent = `${n.toLocaleString()}/100,000`;
    count.className = 'count' + (n > 100000 ? ' over' : '');
    const catValid = cat === '__custom__' ? chars(customCatInput.value.trim()) >= 2 : Boolean(cat);
    pub.disabled = !catValid || n < 10 || n > 100000;
  }
  ta.addEventListener('input', () => { sync(); saveDraft(); });
  customCatInput.addEventListener('input', () => { sync(); saveDraft(); });
  pollQuestion.addEventListener('input', saveDraft);
  pollOptionInputs.forEach((inp) => inp.addEventListener('input', saveDraft));
  pbtn.addEventListener('click', () => {
    previewing = !previewing;
    editor.hidden = previewing; prev.hidden = !previewing;
    pbtn.textContent = previewing ? 'Keep editing' : 'Preview';
    if (previewing) {
      const catBadge = cat === '__custom__'
        ? catPill('', customCatInput.value.trim() || 'Custom category')
        : (cat ? catPill(cat) : h('span', { class: 'pill' }, 'No category yet'));
      prev.replaceChildren(h('header', { class: 'card-head' }, seal(), h('div', { class: 'who' }, h('strong', {}, st.name), h('span', { class: 'tag' }, 'Preview')), catBadge),
        h('p', { class: 'story' }, ta.value.trim() || 'Nothing written yet.'));
    }
  });
  let activeDq = !id ? st.dailyQuestion : null;
  const dqBanner = h('div', { class: 'dq-compose-banner', hidden: !activeDq });
  function paintDqBanner() {
    if (!activeDq) { dqBanner.hidden = true; dqBanner.replaceChildren(); return; }
    dqBanner.hidden = false;
    dqBanner.replaceChildren(
      h('div', { class: 'dq-head' }, h('span', { class: 'dq-eyebrow' }, 'Answering Question of the Day'),
        h('button', { class: 'link', type: 'button', onclick: () => { activeDq = null; st.dailyQuestion = null; paintDqBanner(); } }, 'Remove prompt')),
      h('strong', { class: 'dq-compose-q' }, activeDq.question));
  }
  paintDqBanner();

  pub.addEventListener('click', async () => {
    pub.disabled = true;
    try {
      const qVal = pollQuestion.value.trim();
      const oVals = pollOptionInputs.map((i) => i.value.trim()).filter(Boolean);
      const poll = !id && (qVal || oVals.length) ? { question: qVal, options: oVals } : undefined;
      const body = {
        category: cat === '__custom__' ? '' : cat,
        ...(cat === '__custom__' ? { customCategory: customCatInput.value.trim() } : {}),
        body: ta.value.trim(),
        sensitive,
        ...(poll ? { poll } : {}),
        ...(activeDq ? { dailyQuestionId: activeDq.id } : {}),
      };
      if (id) await api('/confessions/' + id, { method: 'PUT', body }); else { await api('/confessions', { method: 'POST', body }); store.del(KEY.draft); st.dailyQuestion = null; }
      st.feed.sort = 'newest';
      toast(id ? 'Changes saved.' : 'Published.');
      location.hash = '#/feed';
    } catch (e) { fail(e); sync(); }
  });
  slot.replaceChildren(
    dqBanner,
    h('label', { class: 'field-label' }, 'Category'), chips, customCatInput, editor, prev, pollDisclosure,
    h('div', { class: 'compose-actions' }, pub, pbtn, h('a', { class: 'btn quiet', href: '#/feed' }, 'Cancel')),
    h('p', { class: 'fine', style: 'margin-top:1.4rem' }, 'If you\'re in immediate danger, contact local emergency services or someone you trust. Moderators can\'t respond in real time.'));
  sync();
  ta.focus();
}

function commentComposer(ph, label, submit, cancel, initialValue = '') {
  const ta = h('textarea', { class: 'input', rows: 3, placeholder: ph, 'aria-label': ph });
  ta.value = initialValue;
  const cnt = h('span', { class: 'count' }, `${chars(initialValue.trim())}/500`);
  const btn = h('button', { class: 'btn primary', type: 'button', disabled: chars(initialValue.trim()) < 1 }, label);
  const menu = h('div', { class: 'mention-menu', role: 'listbox', hidden: true });
  let mentionStart = -1;
  let mentionTimer = null;
  let activeIdx = 0;
  let currentMatches = [];

  const hideMenu = () => { menu.hidden = true; menu.replaceChildren(); currentMatches = []; activeIdx = 0; };
  const pickMention = (uname) => {
    const pos = ta.selectionStart || ta.value.length;
    const before = ta.value.slice(0, mentionStart);
    const after = ta.value.slice(pos);
    const insert = `@${uname} `;
    ta.value = before + insert + after;
    const nextPos = before.length + insert.length;
    ta.setSelectionRange(nextPos, nextPos);
    hideMenu();
    sync();
    ta.focus();
  };
  const renderMenu = () => {
    if (!currentMatches.length) { hideMenu(); return; }
    menu.hidden = false;
    menu.replaceChildren(...currentMatches.map((u, i) => h('button', {
      type: 'button',
      role: 'option',
      class: 'mention-opt' + (i === activeIdx ? ' on' : ''),
      'aria-selected': String(i === activeIdx),
      onmousedown: (e) => { e.preventDefault(); pickMention(u.username); },
    }, `@${u.username}`)));
  };

  const sync = () => { const n = chars(ta.value.trim()); cnt.textContent = n + '/500'; cnt.classList.toggle('over', n > 500); btn.disabled = n < 1 || n > 500; };
  ta.addEventListener('input', () => {
    sync();
    clearTimeout(mentionTimer);
    const pos = ta.selectionStart || 0;
    const before = ta.value.slice(0, pos);
    const m = /(?:^|\s)@([^\s@]{1,24})$/.exec(before);
    if (!m) { hideMenu(); return; }
    mentionStart = before.length - m[1].length - 1;
    const q = m[1];
    mentionTimer = setTimeout(async () => {
      try {
        const res = await api(`/users/mention-search?q=${encodeURIComponent(q)}`);
        currentMatches = res.items || [];
        activeIdx = 0;
        renderMenu();
      } catch { hideMenu(); }
    }, 150);
  });
  ta.addEventListener('keydown', (e) => {
    if (menu.hidden || !currentMatches.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = (activeIdx + 1) % currentMatches.length; renderMenu(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = (activeIdx - 1 + currentMatches.length) % currentMatches.length; renderMenu(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickMention(currentMatches[activeIdx].username); }
    else if (e.key === 'Escape') { e.preventDefault(); hideMenu(); }
  });
  ta.addEventListener('blur', () => setTimeout(hideMenu, 150));
  btn.addEventListener('click', async () => { hideMenu(); btn.disabled = true; try { await submit(ta.value.trim()); } catch (e) { fail(e); sync(); } });
  return h('div', { class: 'ccomposer' }, ta, menu, h('div', { class: 'row' }, cnt, h('span', { class: 'grow' }), cancel && h('button', { class: 'btn quiet', type: 'button', onclick: cancel }, 'Cancel'), btn));
}

function renderCommentBody(body, mentions = []) {
  const list = [...new Set((mentions || []).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!list.length) return [body];
  const escaped = list.map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`@(${escaped.join('|')})`, 'gi');
  const map = new Map(list.map((u) => [u.toLowerCase(), u]));
  const parts = [];
  let last = 0;
  let m;
  while ((m = re.exec(body)) !== null) {
    if (m.index > last) parts.push(body.slice(last, m.index));
    const canonical = map.get(m[1].toLowerCase()) || m[1];
    parts.push(h('a', { class: 'mention', href: '#/user/' + encodeURIComponent(canonical) }, '@' + canonical));
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push(body.slice(last));
  return parts;
}

function commentEl(cm, replies, c, refresh) {
  const slot = h('div');
  const likeBtn = h('button', {
    class: 'link c-like' + (cm.myLike ? ' on' : ''),
    type: 'button',
    'aria-pressed': String(Boolean(cm.myLike)),
    onclick: async () => {
      likeBtn.disabled = true;
      try {
        const updated = await api(`/comments/${cm.id}/like`, { method: cm.myLike ? 'DELETE' : 'PUT' });
        cm.likes = updated.likes;
        cm.myLike = updated.myLike;
        likeBtn.className = 'link c-like' + (cm.myLike ? ' on' : '');
        likeBtn.setAttribute('aria-pressed', String(Boolean(cm.myLike)));
        likeBtn.textContent = cm.likes > 0 ? `❤️ ${cm.likes}` : '❤️ Like';
      } catch (e) { fail(e); } finally { likeBtn.disabled = false; }
    },
  }, cm.likes > 0 ? `❤️ ${cm.likes}` : '❤️ Like');
  const actions = h('div', { class: 'c-actions' }, likeBtn);
  if (!cm.parentId) {
    actions.append(h('button', { class: 'link', type: 'button', onclick: () => {
      if (slot.firstChild) { slot.replaceChildren(); return; }
      slot.replaceChildren(commentComposer('Write a reply… (type @ to mention)', 'Reply', async (body) => {
        await api(`/confessions/${c.id}/comments`, { method: 'POST', body: { body, parentId: cm.id } }); await refresh();
      }, () => slot.replaceChildren(), !cm.mine ? `@${cm.author} ` : ''));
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
    h('p', { class: 'c-body' }, renderCommentBody(cm.body, cm.mentions)), actions, slot,
    replies.length > 0 && h('div', { class: 'replies' }, replies.map((r) => commentEl(r, [], c, refresh))));
}

function viewDetail(id) {
  const my = navId;
  const slot = h('div', {}, 'Loading…');
  shell('home', h('div', { class: 'col' },
    h('a', { class: 'back', href: '#/feed', onclick: (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } } }, icon('arrow-left', 18), 'Back'), slot));
  async function render() {
    try {
      const [c, cm, rel] = await Promise.all([
        api('/confessions/' + id),
        api(`/confessions/${id}/comments?sort=${st.detailSort}`),
        api(`/confessions/${id}/related`).catch(() => ({ items: [] })),
      ]);
      if (my !== navId) return;
      const by = {};
      cm.items.forEach((x) => { (by[x.parentId || 0] = by[x.parentId || 0] || []).push(x); });
      const sortTabs = tabBar([['oldest', 'Oldest'], ['top', 'Most liked']], () => st.detailSort, (k) => { st.detailSort = k; render(); });
      const catInfo = CATMAP[c.category] || { emoji: '', label: c.category };
      const relatedSection = rel.items && rel.items.length > 0 && h('section', { class: 'related-section', 'aria-label': 'Similar stories' },
        h('h2', {}, `More in ${catInfo.emoji} ${catInfo.label}`),
        h('div', { class: 'related-grid' }, rel.items.map((item) => h('a', { class: 'related-card', href: '#/confession/' + item.id },
          h('div', { class: 'related-head' }, h('strong', {}, item.author), h('span', { class: 'meta' }, ago(item.createdAt))),
          h('p', {}, item.snippet)))));
      slot.replaceChildren(
        storyCard(c, { full: true, onGone: () => { location.hash = '#/feed'; } }),
        h('section', { class: 'comments', 'aria-label': 'Comments' },
          h('div', { class: 'comments-head' }, h('h2', {}, `Comments (${cm.items.length})`), cm.items.length > 1 && sortTabs),
          commentComposer('Say something kind…', 'Post comment', async (body) => {
            await api(`/confessions/${id}/comments`, { method: 'POST', body: { body } }); toast('Comment posted.'); await render();
          }),
          cm.items.length ? h('div', {}, (by[0] || []).map((x) => commentEl(x, by[x.id] || [], c, render))) : h('p', { class: 'muted' }, 'No comments yet. Be the first to reply with kindness.')),
        relatedSection);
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
    saved: emptyState('No saved stories yet', 'Tap Save on any confession to keep it here for later.', ['Browse stories', '#/feed']),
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
    const path = { mine: '/me/confessions', comments: '/me/comments', liked: '/me/reactions', saved: '/me/bookmarks' }[a.tab];
    const renderItem = a.tab === 'comments' ? commentItem : (c, check) => storyCard(c, {
      onGone: () => { check(); loadSummary(); },
      onUpdate: () => { loadSummary(); if (a.tab === 'liked' || a.tab === 'saved') mount(); },
    });
    const list = storyList((p) => api(`${path}?page=${p}`), empties[a.tab], renderItem);
    holder.replaceChildren(list.el);
    list.reload();
  }
  const tabs = tabBar([['mine', 'My Confessions'], ['comments', 'My Comments'], ['liked', 'Liked'], ['saved', 'Saved']], () => a.tab, (k) => { a.tab = k; mount(); });
  tabs.classList.add('activity-tabs');
  const main = h('section', { class: 'activity-main', 'aria-label': 'Your activity' },
    h('header', { class: 'activity-heading' },
      h('h1', { class: 'activity-title' }, 'My Activity ', h('span', { 'aria-hidden': 'true' }, '♡')),
      h('p', {}, 'Manage your confessions, check reactions and keep track of your activity.')),
    tabs, holder);
  const rail = h('aside', { class: 'activity-rail', 'aria-label': 'Activity summary' },
    statsPanel, recentPanel);
  st.unread = 0;
  api('/me/notifications/read', { method: 'POST' }).catch(() => {});
  shell('activity', h('div', { class: 'activity-layout' }, main, rail));
  mount();
  loadSummary();
}

const FEEDBACK_ENVELOPE_SVG = `<svg viewBox="0 0 132 106" fill="none" aria-hidden="true">
  <defs>
    <linearGradient id="fbEnvBody" x1="16" y1="22" x2="116" y2="92" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFD9EC"/>
      <stop offset=".55" stop-color="#F29AC6"/>
      <stop offset="1" stop-color="#C85A99"/>
    </linearGradient>
    <linearGradient id="fbEnvFlap" x1="20" y1="18" x2="108" y2="66" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFEAF4"/>
      <stop offset="1" stop-color="#E783B5"/>
    </linearGradient>
    <radialGradient id="fbWax" cx="50%" cy="38%" r="60%">
      <stop offset="0" stop-color="#FF5D8F"/>
      <stop offset="1" stop-color="#9E1F52"/>
    </radialGradient>
  </defs>
  <g stroke="#FF9ECF" stroke-width="3" stroke-linecap="round">
    <line x1="14" y1="24" x2="4" y2="20"/>
    <line x1="22" y1="13" x2="15" y2="4"/>
    <line x1="36" y1="10" x2="36" y2="1"/>
  </g>
  <g transform="rotate(-11 68 58)">
    <rect x="20" y="24" width="94" height="62" rx="11" fill="url(#fbEnvBody)" stroke="#FFE5F2" stroke-opacity=".7" stroke-width="1.5"/>
    <path d="M22 83l34-27M112 83L78 56" stroke="#B64683" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>
    <path d="M21 27l42.5 31.5a6 6 0 0 0 7 0L113 27" fill="url(#fbEnvFlap)" stroke="#FFF0F7" stroke-opacity=".85" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="67" cy="56" r="14" fill="url(#fbWax)" stroke="#6F1036" stroke-opacity=".55" stroke-width="1.5"/>
    <circle cx="67" cy="56" r="10.5" stroke="#FFADC9" stroke-opacity=".45" stroke-width="1.2"/>
    <path d="M67 61.5s-5.5-3.4-5.5-6.9a3.1 3.1 0 0 1 5.5-1.9 3.1 3.1 0 0 1 5.5 1.9c0 3.5-5.5 6.9-5.5 6.9z" fill="#FF94B8"/>
  </g>
</svg>`;

const FEEDBACK_HEART_SWIRL_SVG = `<svg viewBox="0 0 88 54" fill="none" aria-hidden="true">
  <path d="M24 28c-6-10-18-6-16 4 1.6 8 15 15 16 15s14-7 16-15c2-10-10-14-16-4zm0 19c16-4 36-10 62-4" stroke="rgba(240,130,190,.48)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function viewFeedback() {
  document.title = 'Share Feedback — Afterthought';
  let experience = 'great';
  const EXP_OPTIONS = [
    ['great', '☀️', 'Great'],
    ['good', '😀', 'Good'],
    ['okay', '😐', 'Okay'],
    ['poor', '🙁', 'Needs Work'],
  ];
  const FEATURE_IDEAS = [
    'Unsent Letters Wall',
    'Custom Themes & Accents',
    'Private Bookmark Folders',
    'Story Threads / Series',
    'Time Capsule Confessions',
    'Voice Note Stories',
    'More Reaction Emojis',
  ];

  const expRow = h('div', { class: 'fb-exp-grid', role: 'radiogroup', 'aria-labelledby': 'fb-exp-label' });
  function paintExp() {
    expRow.replaceChildren(...EXP_OPTIONS.map(([val, em, label]) => {
      const on = experience === val;
      return h('button', {
        type: 'button',
        role: 'radio',
        'aria-checked': String(on),
        class: 'fb-exp-pill' + (on ? ' on' : ''),
        onclick: () => { experience = val; paintExp(); },
      },
      h('span', { class: 'fb-exp-em', 'aria-hidden': 'true' }, em),
      h('span', { class: 'fb-exp-lbl' }, label),
      on && h('span', { class: 'fb-exp-check', 'aria-hidden': 'true' }, icon('check', 13)));
    }));
  }
  paintExp();

  function makeCountedField(id, placeholder) {
    const input = h('textarea', {
      class: 'fb-textarea',
      id,
      rows: 1,
      maxlength: 300,
      placeholder,
    });
    const counter = h('span', { class: 'fb-counter', 'aria-hidden': 'true' }, '0/300');
    const sync = () => {
      const n = chars(input.value);
      counter.textContent = `${n}/300`;
      input.style.height = 'auto';
      input.style.height = Math.min(130, Math.max(26, input.scrollHeight)) + 'px';
    };
    input.addEventListener('input', sync);
    const box = h('div', { class: 'fb-input-wrap', onclick: (e) => { if (e.target === box) input.focus(); } },
      h('span', { class: 'fb-field-ico', 'aria-hidden': 'true' }, icon('edit', 18)),
      input,
      counter);
    return { input, box, reset: () => { input.value = ''; sync(); } };
  }

  const likedField = makeCountedField('fb-liked', 'Tell us what you enjoyed most about Afterthought...');
  const improveField = makeCountedField('fb-improve', 'What could be better?');
  const bugsField = makeCountedField('fb-bugs', 'Let us know if you faced any issues...');

  const featureInput = h('input', {
    class: 'fb-text-input',
    id: 'fb-feature',
    type: 'text',
    maxlength: 300,
    autocomplete: 'off',
    placeholder: 'Select or type a feature...',
  });
  const featureMenu = h('div', { class: 'fb-feature-menu', role: 'listbox', hidden: true });
  let menuOpen = false;
  function toggleFeatureMenu(force) {
    menuOpen = typeof force === 'boolean' ? force : !menuOpen;
    featureMenu.hidden = !menuOpen;
    chevronBtn.setAttribute('aria-expanded', String(menuOpen));
    if (menuOpen) paintFeatureMenu();
  }
  function paintFeatureMenu() {
    const q = featureInput.value.trim().toLowerCase();
    const filtered = FEATURE_IDEAS.filter((item) => !q || item.toLowerCase().includes(q));
    const list = filtered.length ? filtered : FEATURE_IDEAS;
    featureMenu.replaceChildren(...list.map((item) => h('button', {
      type: 'button',
      role: 'option',
      class: 'fb-feature-opt' + (featureInput.value.trim() === item ? ' on' : ''),
      onmousedown: (e) => {
        e.preventDefault();
        featureInput.value = item;
        toggleFeatureMenu(false);
      },
    }, item)));
  }
  const chevronBtn = h('button', {
    type: 'button',
    class: 'fb-chevron-btn',
    'aria-label': 'Suggested features',
    'aria-expanded': 'false',
    onclick: () => {
      toggleFeatureMenu();
      if (menuOpen) featureInput.focus();
    },
  }, icon('chevron-down', 18));
  featureInput.addEventListener('focus', () => toggleFeatureMenu(true));
  featureInput.addEventListener('input', () => { if (menuOpen) paintFeatureMenu(); });
  featureInput.addEventListener('blur', () => setTimeout(() => toggleFeatureMenu(false), 150));

  const featureBox = h('div', { class: 'fb-combo-wrap' },
    h('div', { class: 'fb-input-wrap fb-combo-box' },
      h('span', { class: 'fb-field-ico fb-grid-ico', 'aria-hidden': 'true' }, icon('grid', 17)),
      featureInput,
      chevronBtn),
    featureMenu);

  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn fb-send-btn', type: 'submit' },
    icon('send', 18),
    h('span', {}, 'Send Feedback'),
    h('span', { 'aria-hidden': 'true' }, '→'));

  function clearAll() {
    experience = 'great';
    paintExp();
    likedField.reset();
    improveField.reset();
    featureInput.value = '';
    bugsField.reset();
    error.hidden = true;
  }

  const clearBtn = h('button', {
    class: 'btn fb-clear-btn',
    type: 'button',
    onclick: () => { clearAll(); toast('Cleared.'); },
  }, icon('trash', 17), h('span', {}, 'Clear All'));

  const envArt = h('div', { class: 'fb-envelope-art', 'aria-hidden': 'true' });
  envArt.innerHTML = FEEDBACK_ENVELOPE_SVG;
  const swirlArt = h('div', { class: 'fb-heart-swirl', 'aria-hidden': 'true' });
  swirlArt.innerHTML = FEEDBACK_HEART_SWIRL_SVG;

  const closeBtn = h('button', {
    type: 'button',
    class: 'fb-close-btn',
    'aria-label': 'Close feedback',
    onclick: () => {
      if (history.length > 1) history.back();
      else location.hash = '#/feed';
    },
  }, icon('close', 18));

  const form = h('form', {
    class: 'fb-card',
    onsubmit: async (e) => {
      e.preventDefault();
      error.hidden = true;
      submit.disabled = true;
      try {
        await api('/feedback', {
          method: 'POST',
          body: {
            experience,
            liked: likedField.input.value.trim(),
            improvements: improveField.input.value.trim(),
            featureRequests: featureInput.value.trim(),
            bugs: bugsField.input.value.trim(),
          },
        });
        clearAll();
        toast('Thank you! Your feedback has been submitted.');
      } catch (ex) {
        error.textContent = ex.message;
        error.hidden = false;
      } finally {
        submit.disabled = false;
      }
    },
  },
  h('header', { class: 'fb-header' },
    envArt,
    h('div', { class: 'fb-title-group' },
      h('h1', { class: 'fb-title' }, 'Share ', h('span', {}, 'Feedback')),
      h('p', { class: 'fb-subtitle' }, 'Help us make Afterthought better. Your feedback means a lot! ', h('span', { class: 'fb-sub-heart', 'aria-hidden': 'true' }, '💗'))),
    closeBtn,
    swirlArt),
  h('div', { class: 'fb-inner' },
    h('div', { class: 'fb-group' },
      h('span', { class: 'fb-label', id: 'fb-exp-label' }, h('span', { class: 'fb-label-em', 'aria-hidden': 'true' }, '✨'), 'Overall Experience'),
      expRow),
    h('div', { class: 'fb-group' },
      h('label', { class: 'fb-label', for: 'fb-liked' }, h('span', { class: 'fb-label-em', 'aria-hidden': 'true' }, '💗'), 'What Did You Like?'),
      likedField.box),
    h('div', { class: 'fb-group' },
      h('label', { class: 'fb-label', for: 'fb-improve' }, h('span', { class: 'fb-label-em', 'aria-hidden': 'true' }, '💡'), 'What Improvements Would You Suggest?'),
      improveField.box),
    h('div', { class: 'fb-group' },
      h('label', { class: 'fb-label', for: 'fb-feature' }, h('span', { class: 'fb-label-em', 'aria-hidden': 'true' }, '⭐'), 'What Features Would You Like to See?'),
      featureBox),
    h('div', { class: 'fb-group' },
      h('label', { class: 'fb-label', for: 'fb-bugs' }, h('span', { class: 'fb-label-em', 'aria-hidden': 'true' }, '🐞'), 'Any Problems or Bugs Experienced?'),
      bugsField.box),
    error,
    h('div', { class: 'fb-actions' }, clearBtn, submit)));

  shell('feedback', h('div', { class: 'col fb-host' }, form));
}

async function viewUserProfile(username) {
  document.title = `@${username} — Afterthought`;
  const my = navId;
  const headerSlot = h('div', { class: 'panel' }, 'Loading profile…');
  const list = storyList((p) => api(`/users/${encodeURIComponent(username)}/profile?page=${p}`),
    emptyState('No confessions yet', `@${username} hasn't shared any visible stories yet.`));
  shell('home', h('div', { class: 'col' },
    h('a', { class: 'back', href: '#/feed', onclick: (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } } }, icon('arrow-left', 18), 'Back'),
    headerSlot, list.el));
  try {
    const res = await api(`/users/${encodeURIComponent(username)}/profile?page=1`);
    if (my !== navId) return;
    const p = res.profile;
    headerSlot.replaceChildren(
      h('div', { class: 'profile-head-compact' },
        seal(),
        h('div', {},
          h('strong', { class: 'profile-name' }, p.username),
          h('p', { class: 'meta' }, `Joined ${new Date(p.createdAt).toLocaleDateString()} · ${p.totalConfessions} ${p.totalConfessions === 1 ? 'confession' : 'confessions'}`)),
        p.suspended && h('span', { class: 'pill sensitive-pill' }, 'Suspended')));
    list.reload();
  } catch (e) {
    if (my !== navId) return;
    headerSlot.replaceChildren(emptyState('User not found', e.message, ['Back to stories', '#/feed']));
  }
}

function viewSettings() {
  document.title = 'Account settings — Afterthought';
  const username = authField('settings-username', 'Username', 'text', { maxlength: 30, autocomplete: 'username' });
  username.input.value = st.username;
  const usernameError = h('p', { class: 'error', role: 'alert', hidden: true });
  const saveUsername = h('button', { class: 'btn primary', type: 'submit' }, 'Save username');
  const usernameForm = h('form', { class: 'settings-form', hidden: true, onsubmit: async (e) => {
    e.preventDefault(); usernameError.hidden = true; saveUsername.disabled = true;
    try {
      const r = await api('/me', { method: 'PATCH', body: { username: username.input.value } });
      st.username = r.username; st.name = r.name; toast('Username updated. Your activity is unchanged.'); viewSettings();
    } catch (ex) { usernameError.textContent = ex.message; usernameError.hidden = false; saveUsername.disabled = false; }
  } }, username.label, username.input, usernameError,
  h('div', { class: 'settings-form-actions' },
    saveUsername,
    h('button', { class: 'btn ghost', type: 'button', onclick: () => {
      username.input.value = st.username;
      usernameError.hidden = true;
      usernameForm.hidden = true;
      changeUsername.hidden = false;
      changeUsername.setAttribute('aria-expanded', 'false');
    } }, 'Cancel')));
  const changeUsername = h('button', { class: 'btn ghost', type: 'button', 'aria-expanded': 'false', onclick: () => {
    usernameForm.hidden = false;
    changeUsername.hidden = true;
    changeUsername.setAttribute('aria-expanded', 'true');
    username.input.focus();
  } }, 'Change username');

  const currentPassword = authField('settings-current-password', 'Current password', 'password', { maxlength: 128, autocomplete: 'current-password' });
  const newPassword = authField('settings-new-password', 'New password', 'password', { minlength: 4, maxlength: 128, autocomplete: 'new-password' });
  const confirmPassword = authField('settings-confirm-password', 'Confirm new password', 'password', { minlength: 4, maxlength: 128, autocomplete: 'new-password' });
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
  } }, currentPassword.label, currentPassword.control, newPassword.label, newPassword.control,
  h('p', { class: 'field-hint' }, 'Use at least 4 characters.'),
  confirmPassword.label, confirmPassword.control, passwordError, savePassword);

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
      recoveryPassword.label, recoveryPassword.control, recoveryError, newRecoveryCode));
  passwordDisclosure.addEventListener('toggle', () => {
    if (passwordDisclosure.open) recoveryDisclosure.open = false;
  });
  recoveryDisclosure.addEventListener('toggle', () => {
    if (recoveryDisclosure.open) passwordDisclosure.open = false;
  });

  const mutesSlot = h('p', { class: 'muted' }, 'Loading muted authors…');
  api('/me/mutes').then((res) => {
    if (!res.items.length) {
      mutesSlot.replaceWith(h('p', { class: 'muted' }, 'You haven\'t muted any anonymous authors.'));
      return;
    }
    const listEl = h('ul', { class: 'mutes-list', role: 'list' }, res.items.map((m) => {
      const li = h('li', { class: 'mute-row' },
        h('strong', {}, m.author),
        h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
          await api('/me/mutes/' + m.id, { method: 'DELETE' });
          li.remove();
          toast(`Unmuted ${m.author}.`);
          if (!listEl.children.length) listEl.replaceWith(h('p', { class: 'muted' }, 'You haven\'t muted any anonymous authors.'));
        } }, 'Unmute'));
      return li;
    }));
    mutesSlot.replaceWith(listEl);
  }).catch(() => { mutesSlot.textContent = 'Could not load muted authors.'; });

  shell('settings', h('div', { class: 'col' }, h('h1', { class: 'page-title' }, 'Account settings'),
    h('section', { class: 'panel compact-profile-panel' },
      h('div', { class: 'compact-profile-row' },
        h('div', { class: 'compact-profile-info' },
          h('strong', { class: 'compact-username' }, st.username),
          h('span', { class: 'meta' }, `Anonymous account · @${st.username}`)),
        changeUsername),
      usernameForm),
    h('section', { class: 'panel' }, h('h2', {}, 'Muted authors'), h('p', {}, 'Confessions and dilemmas from muted authors are hidden from your Feed and Dilemmas.'), mutesSlot),
    passwordDisclosure,
    recoveryDisclosure,
    h('section', { class: 'panel' }, h('h2', {}, 'Your privacy'),
      h('p', {}, 'Your account uses a username and password only. No real name, email or phone number is required. Authentication uses a private, persistent, secure cookie.')),
    h('section', { class: 'panel' }, h('h2', {}, 'Read more'), h('div', { class: 'links' },
      h('a', { class: 'btn ghost', href: '#/guidelines' }, 'Community guidelines'), h('a', { class: 'btn ghost', href: '#/privacy' }, 'Privacy information')))));
}

/* ---------- Anonymous Dilemma Views ---------- */
function dilemmaCatPill(slug) {
  const c = DILEMMA_CATMAP[slug] || { emoji: '⚖️', label: slug };
  return h('span', { class: 'pill dilemma-cat-pill' }, `${c.emoji} ${c.label}`);
}

function dilemmaStatusPill(d) {
  if (d.isExpired) return h('span', { class: 'pill dilemma-status-pill expired' }, 'Voting closed');
  if (d.votingStatus === 'voted') return h('span', { class: 'pill dilemma-status-pill voted' }, '✓ Voted');
  if (d.mine) return h('span', { class: 'pill dilemma-status-pill creator' }, 'Your dilemma');
  return h('span', { class: 'pill dilemma-status-pill open' }, 'Open to vote');
}

function formatDeadline(ts) {
  if (!ts) return '';
  const diff = ts - Date.now();
  if (diff <= 0) return `Ended ${ago(ts)}`;
  const hrs = Math.floor(diff / 3600e3);
  if (hrs < 1) return `Closes in ${Math.max(1, Math.ceil(diff / 60e3))}m`;
  if (hrs < 48) return `Closes in ${hrs}h`;
  return `Closes ${new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function shareDilemma(d) {
  const url = `${location.origin}/#/dilemma/${d.id}`;
  const content = h('div', { class: 'share-options' },
    h('p', { class: 'muted' }, 'Invite friends to weigh in anonymously on this dilemma.'),
    h('div', { class: 'share-btn-row' },
      h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(url); toast('Dilemma link copied.'); }
        catch { toast('Copy this link: ' + url); }
      } }, icon('copy', 18), 'Copy shareable link'),
      navigator.share && h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
        try { await navigator.share({ title: d.title, text: 'What would you choose? Vote anonymously on Afterthought.', url }); }
        catch (e) { if (e.name !== 'AbortError') toast('Copy this link: ' + url); }
      } }, icon('share', 18), 'Share…')));
  openModal({ title: 'Share dilemma', content, actions: [{ label: 'Close' }] });
}

function dilemmaCard(d, { full = false, featuredLabel = '', onGone, onUpdate } = {}) {
  const root = h('article', { class: 'card dilemma-card' + (featuredLabel ? ' dilemma-featured' : '') });
  let selectedOptionId = d.myVoteOptionId;
  let submittingVote = false;

  async function submitVote(ev) {
    if (ev) ev.preventDefault();
    if (!selectedOptionId || submittingVote) return;
    submittingVote = true;
    paint();
    try {
      const res = await api(`/dilemmas/${d.id}/vote`, { method: 'PUT', body: { optionId: selectedOptionId } });
      d = res.dilemma;
      selectedOptionId = d.myVoteOptionId;
      submittingVote = false;
      paint(true);
      toast(res.changed ? 'Your anonymous vote was updated.' : 'Vote recorded anonymously.');
      if (onUpdate) onUpdate(d);
    } catch (e) {
      submittingVote = false;
      paint();
      fail(e);
    }
  }

  async function removeDilemma() {
    if (!(await confirmDialog('Delete this dilemma?', 'It will be removed along with its votes and anonymous discussion. This cannot be undone.'))) return;
    try {
      await api('/dilemmas/' + d.id, { method: 'DELETE' });
      root.remove();
      toast('Dilemma deleted.');
      if (onGone) onGone(d);
    } catch (e) { fail(e); }
  }

  function paint(justVoted = false) {
    const descText = d.description || '';
    const isLongDesc = !full && chars(descText) > 220;
    const shownDesc = isLongDesc ? [...descText].slice(0, 220).join('') + '…' : descText;
    const canInteract = d.canVote && !submittingVote;
    const needsSubmit = canInteract && selectedOptionId != null && selectedOptionId !== d.myVoteOptionId;

    const optionsWrap = h('div', { class: 'dilemma-options', role: 'radiogroup', 'aria-label': 'Voting options' },
      d.options.map((opt) => {
        const isMySavedVote = d.myVoteOptionId === opt.id;
        const isSelected = selectedOptionId === opt.id;
        const pct = d.canShowResults && opt.percentage != null ? opt.percentage : 0;
        return h('button', {
          type: 'button',
          role: 'radio',
          'aria-checked': String(Boolean(isSelected)),
          disabled: !canInteract,
          class: [
            'dilemma-opt',
            isSelected ? 'selected' : '',
            isMySavedVote ? 'voted' : '',
            d.canShowResults ? 'has-results' : '',
            justVoted ? 'animate-bar' : '',
          ].filter(Boolean).join(' '),
          onclick: () => {
            if (!canInteract) return;
            selectedOptionId = opt.id;
            paint();
          },
        },
        d.canShowResults && h('span', { class: 'dilemma-opt-bar', style: `width:${pct}%`, 'aria-hidden': 'true' }),
        h('span', { class: 'dilemma-opt-main' },
          h('span', { class: 'dilemma-opt-radio', 'aria-hidden': 'true' }, isSelected ? '●' : '○'),
          h('span', { class: 'dilemma-opt-text' }, opt.text)),
        d.canShowResults && h('span', { class: 'dilemma-opt-stats' },
          h('strong', {}, `${pct}%`),
          h('span', { class: 'dilemma-opt-count' }, `${opt.votes} ${opt.votes === 1 ? 'vote' : 'votes'}`)));
      }));

    const voteFooter = h('div', { class: 'dilemma-vote-bar' },
      needsSubmit && h('button', {
        type: 'button',
        class: 'btn primary dilemma-vote-btn',
        disabled: submittingVote,
        onclick: submitVote,
      }, submittingVote ? 'Saving vote…' : (d.myVoteOptionId != null ? 'Update Vote' : 'Submit Vote')),
      needsSubmit && d.myVoteOptionId != null && h('button', {
        type: 'button',
        class: 'btn quiet',
        onclick: () => { selectedOptionId = d.myVoteOptionId; paint(); },
      }, 'Cancel'),
      !d.canShowResults && h('span', { class: 'meta dilemma-hint' }, '🔒 Results unlock as soon as you cast your anonymous vote.'),
      d.mine && h('span', { class: 'meta dilemma-hint' }, 'Creators view live results and cannot vote on their own dilemma.'),
      !d.mine && d.myVoteOptionId != null && !needsSubmit && h('span', { class: 'meta dilemma-hint' },
        d.allowVoteChange && !d.isExpired ? '✓ Your vote is saved. Select another option anytime to change it.' : '✓ Your anonymous vote is locked in.'),
      d.votingDeadline && h('span', { class: 'meta dilemma-deadline' }, formatDeadline(d.votingDeadline)));

    const titleEl = full
      ? h('h1', { class: 'dilemma-title full' }, d.title)
      : h('h2', { class: 'dilemma-title' }, h('a', { href: '#/dilemma/' + d.id, class: 'dilemma-title-link' }, d.title));

    root.replaceChildren(...[
      featuredLabel && h('div', { class: 'dilemma-featured-badge' }, h('span', {}, featuredLabel)),
      h('header', { class: 'card-head dilemma-head' },
        seal(true),
        h('div', { class: 'who' },
          h('strong', {}, 'Anonymous'),
          h('span', { class: 'meta' }, ago(d.createdAt) + (d.edited ? ' · edited' : ''))),
        h('div', { class: 'dilemma-pills' },
          dilemmaStatusPill(d),
          dilemmaCatPill(d.category))),
      titleEl,
      shownDesc && h('p', { class: 'dilemma-desc' }, shownDesc,
        isLongDesc && [' ', h('a', { class: 'link', href: '#/dilemma/' + d.id }, 'Read full situation')]),
      optionsWrap,
      voteFooter,
      h('div', { class: 'actions dilemma-actions' },
        h('span', { class: 'act dilemma-total-stat' }, icon('scales', 17), `${d.totalVotes} ${d.totalVotes === 1 ? 'vote' : 'votes'}`),
        !full
          ? h('a', { class: 'act', href: '#/dilemma/' + d.id }, icon('comment', 17), `${d.commentsCount} ${d.commentsCount === 1 ? 'perspective' : 'perspectives'}`)
          : h('span', { class: 'act' }, icon('comment', 17), `${d.commentsCount} ${d.commentsCount === 1 ? 'perspective' : 'perspectives'}`),
        h('button', { class: 'act', type: 'button', onclick: () => shareDilemma(d) }, icon('share', 17), 'Share'),
        d.mine
          ? [h('a', { class: 'act end', href: `#/dilemmas/${d.id}/edit` }, icon('edit', 17), 'Edit'),
             h('button', { class: 'act', type: 'button', onclick: removeDilemma }, icon('trash', 17), 'Delete')]
          : h('button', { class: 'act end', type: 'button', onclick: () => reportDialog('dilemma', d.id) }, icon('flag', 17), 'Report')),
    ].filter(Boolean));
  }
  paint();
  return root;
}

function viewDilemmas() {
  document.title = 'Anonymous Dilemma — Afterthought';
  const my = navId;
  const dm = st.dilemmas;
  const overviewSlot = h('div', { class: 'dilemma-overview-slot' });

  const emptyMessages = {
    all: ['No dilemmas found', 'Be the first to share a difficult choice and hear honest perspectives.', ['+ Create a Dilemma', '#/dilemmas/new']],
    mine: ['You haven\'t created a dilemma yet', 'Share a tough decision and let the community weigh in anonymously.', ['+ Create a Dilemma', '#/dilemmas/new']],
    voted: ['No votes cast yet', 'Vote on any open dilemma and your private voting history will appear here.', null],
  };

  function buildEmpty() {
    const [t, desc, cta] = emptyMessages[dm.scope] || emptyMessages.all;
    return emptyState(t, desc, cta);
  }

  let list;
  const listHolder = h('div');
  function mountList() {
    list = storyList((p) => {
      const q = new URLSearchParams({ page: p, sort: dm.sort, scope: dm.scope });
      if (dm.category) q.set('category', dm.category);
      if (dm.q) q.set('q', dm.q);
      return api('/dilemmas?' + q);
    }, buildEmpty(), (item, check) => dilemmaCard(item, {
      onGone: () => { check(); loadOverview(); },
      onUpdate: () => { if (dm.scope === 'voted') mountList(); },
    }));
    listHolder.replaceChildren(list.el);
    list.reload();
  }

  async function loadOverview() {
    if (dm.scope !== 'all' || dm.q || dm.category) {
      overviewSlot.hidden = true;
      overviewSlot.replaceChildren();
      return;
    }
    overviewSlot.hidden = false;
    try {
      const ov = await api('/dilemmas/overview');
      if (my !== navId) return;
      if (dm.scope !== 'all' || dm.q || dm.category) return;
      const parts = [];
      if (ov.daily) {
        parts.push(h('section', { class: 'dilemma-section', 'aria-label': 'Daily Dilemma' },
          dilemmaCard(ov.daily, {
            featuredLabel: '✦ Daily Dilemma',
            onGone: () => { loadOverview().then(mountList); },
            onUpdate: () => mountList(),
          })));
      }
      const trendingFiltered = (ov.trending || []).filter((t) => !ov.daily || t.id !== ov.daily.id).slice(0, 2);
      if (trendingFiltered.length) {
        parts.push(h('section', { class: 'dilemma-section', 'aria-label': 'Trending Dilemmas' },
          h('div', { class: 'dilemma-sec-head' },
            h('h2', {}, '🔥 Trending Dilemmas'),
            h('span', { class: 'meta' }, 'Most active choices right now')),
          h('div', { class: 'dilemma-trending-grid' },
            trendingFiltered.map((item) => h('a', { class: 'panel dilemma-mini-card', href: '#/dilemma/' + item.id },
              h('div', { class: 'dilemma-mini-top' },
                dilemmaCatPill(item.category),
                dilemmaStatusPill(item)),
              h('strong', { class: 'dilemma-mini-title' }, item.title),
              h('div', { class: 'dilemma-mini-meta meta' },
                h('span', {}, `${item.totalVotes} ${item.totalVotes === 1 ? 'vote' : 'votes'}`),
                h('span', {}, '·'),
                h('span', {}, `${item.commentsCount} ${item.commentsCount === 1 ? 'perspective' : 'perspectives'}`),
                h('span', {}, '·'),
                h('span', {}, ago(item.createdAt))))))));
      }
      overviewSlot.replaceChildren(...parts);
      overviewSlot.hidden = parts.length === 0;
    } catch {
      overviewSlot.hidden = true;
    }
  }

  const searchInput = h('input', {
    class: 'input',
    id: 'dilemma-search',
    name: 'q',
    type: 'search',
    maxlength: 100,
    placeholder: 'Search dilemmas by question or situation…',
    value: dm.q,
    'aria-label': 'Search dilemmas',
  });
  let searchTimer;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      dm.q = searchInput.value.trim();
      loadOverview();
      mountList();
    }, 280);
  });

  const scopeTabs = tabBar(
    [['all', 'All Dilemmas'], ['mine', 'My Dilemmas'], ['voted', 'My Votes']],
    () => dm.scope,
    (k) => { dm.scope = k; loadOverview(); mountList(); },
  );

  const catChips = tabBar(
    [['', 'All'], ...DILEMMA_CATS.map((c) => [c.slug, `${c.emoji} ${c.label}`])],
    () => dm.category,
    (k) => { dm.category = k; loadOverview(); mountList(); },
    'chips',
  );

  const sortTabs = tabBar(
    [['latest', 'Latest'], ['trending', 'Trending'], ['most_voted', 'Most Voted'], ['most_discussed', 'Most Discussed']],
    () => dm.sort,
    (k) => { dm.sort = k; mountList(); },
  );

  const listHeading = h('div', { class: 'dilemma-list-bar' },
    h('h2', { class: 'dilemma-sec-title' }, 'Community Dilemmas'),
    sortTabs);

  shell('dilemmas', h('div', { class: 'col explore-clean dilemma-page' },
    h('header', { class: 'dilemma-hero-head' },
      h('div', { class: 'dilemma-hero-text' },
        h('h1', { class: 'explore-title' }, 'Anonymous ', h('span', {}, 'Dilemma'), h('span', { class: 'explore-heart', 'aria-hidden': 'true' }, '⚖️')),
        h('p', { class: 'explore-lead' }, 'Every choice has a story. What\'s yours?')),
      h('a', { class: 'btn primary lg dilemma-create-cta', href: '#/dilemmas/new' }, icon('plus', 19), 'Create a Dilemma')),
    h('div', { class: 'dilemma-controls-bar' },
      scopeTabs,
      h('search', { class: 'search dilemma-search-box' }, icon('search', 19), searchInput)),
    h('div', { class: 'explore-filters', 'aria-label': 'Filter dilemmas by category' }, catChips),
    overviewSlot,
    listHeading,
    listHolder));

  loadOverview().then(mountList);
}

async function viewDilemmaCompose(editId = null) {
  document.title = (editId ? 'Edit Dilemma' : 'Create a Dilemma') + ' — Afterthought';
  const my = navId;
  const slot = h('div');
  shell('dilemmas', h('div', { class: 'col' },
    h('a', { class: 'back', href: editId ? `#/dilemma/${editId}` : '#/dilemmas' }, icon('arrow-left', 18), editId ? 'Back to dilemma' : 'Back to dilemmas'),
    h('h1', { class: 'page-title' }, editId ? 'Edit Dilemma' : 'Create a Dilemma'),
    h('p', { class: 'muted', style: 'margin:-.5rem 0 1.2rem' }, 'One person shares a dilemma. Everyone shares their perspective—100% anonymously.'),
    slot));

  let existing = null;
  if (editId) {
    slot.textContent = 'Loading dilemma…';
    try {
      const res = await api('/dilemmas/' + editId);
      existing = res.dilemma;
    } catch (e) {
      fail(e);
      if (my === navId) location.hash = '#/dilemmas';
      return;
    }
    if (my !== navId) return;
    if (!existing.mine) {
      toast('You can only edit your own dilemmas.');
      location.hash = '#/dilemma/' + editId;
      return;
    }
  }

  let category = existing ? existing.category : 'relationship';
  let previewing = false;
  const optionsLocked = Boolean(existing && existing.totalVotes > 0);

  const titleInput = h('input', {
    class: 'input',
    id: 'dilemma-title-input',
    name: 'title',
    type: 'text',
    required: true,
    minlength: 8,
    maxlength: 180,
    placeholder: 'e.g., Should I take my dream job abroad if it means leaving someone I love?',
    value: existing ? existing.title : '',
  });
  const titleCount = h('span', { class: 'count' }, '0/180');

  const catChips = tabBar(
    DILEMMA_CATS.map((c) => [c.slug, `${c.emoji} ${c.label}`]),
    () => category,
    (k) => { category = k; renderPreview(); },
    'chips',
  );

  const optionRows = [];
  const optionsContainer = h('div', { class: 'dilemma-opt-inputs' });
  const addOptBtn = h('button', { type: 'button', class: 'btn ghost dilemma-add-opt' }, icon('plus', 16), 'Add option');

  function rebuildOptionRows() {
    optionsContainer.replaceChildren(...optionRows.map((row, idx) => {
      row.input.placeholder = `Option ${idx + 1}`;
      row.label.textContent = `Option ${idx + 1}`;
      row.input.id = `dilemma-opt-${idx + 1}`;
      row.label.setAttribute('for', row.input.id);
      row.removeBtn.hidden = optionRows.length <= 2 || optionsLocked;
      return row.wrap;
    }));
    addOptBtn.hidden = optionRows.length >= 4 || optionsLocked;
  }

  function addOptionInput(initialText = '') {
    if (optionRows.length >= 4) return;
    const idx = optionRows.length + 1;
    const label = h('label', { class: 'sr-only', for: `dilemma-opt-${idx}` }, `Option ${idx}`);
    const input = h('input', {
      class: 'input',
      id: `dilemma-opt-${idx}`,
      name: `option_${idx}`,
      type: 'text',
      required: true,
      maxlength: 100,
      disabled: optionsLocked,
      value: initialText,
      placeholder: `Option ${idx}`,
      oninput: () => { errorEl.hidden = true; renderPreview(); },
    });
    const removeBtn = h('button', {
      type: 'button',
      class: 'btn quiet dilemma-rem-opt',
      'aria-label': 'Remove option',
      onclick: () => {
        if (optionRows.length <= 2 || optionsLocked) return;
        const pos = optionRows.findIndex((r) => r.input === input);
        if (pos !== -1) optionRows.splice(pos, 1);
        rebuildOptionRows();
        renderPreview();
      },
    }, 'Remove');
    const wrap = h('div', { class: 'dilemma-opt-row' }, label, input, removeBtn);
    optionRows.push({ wrap, label, input, removeBtn });
    rebuildOptionRows();
  }

  const initialOpts = existing && existing.options.length
    ? existing.options.map((o) => o.text)
    : ['', ''];
  initialOpts.forEach((txt) => addOptionInput(txt));
  addOptBtn.addEventListener('click', () => { addOptionInput(''); optionRows[optionRows.length - 1].input.focus(); renderPreview(); });

  const allowReasoningChk = h('input', { type: 'checkbox', id: 'dlm-allow-reasoning', checked: existing ? existing.allowReasoning : true });
  const allowVoteChangeChk = h('input', { type: 'checkbox', id: 'dlm-allow-change', checked: existing ? existing.allowVoteChange : true });
  const hideResultsChk = h('input', { type: 'checkbox', id: 'dlm-hide-results', checked: existing ? existing.hideResultsUntilVote : true });

  function toLocalDatetimeValue(ts) {
    if (!ts) return '';
    const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  }
  const deadlineInput = h('input', {
    class: 'input',
    type: 'datetime-local',
    id: 'dlm-deadline',
    name: 'votingDeadline',
    value: existing && existing.votingDeadline ? toLocalDatetimeValue(existing.votingDeadline) : '',
  });
  const clearDeadlineBtn = h('button', {
    type: 'button',
    class: 'btn quiet',
    onclick: () => { deadlineInput.value = ''; renderPreview(); },
  }, 'Clear');

  const previewBox = h('section', { class: 'card dilemma-card dilemma-live-preview', 'aria-label': 'Live preview', hidden: true });
  function renderPreview() {
    const t = chars(titleInput.value.trim());
    titleCount.textContent = `${t}/180`;
    titleCount.classList.toggle('over', t > 180);
    if (!previewing) return;
    const opts = optionRows.map((r) => r.input.value.trim()).filter(Boolean);
    previewBox.replaceChildren(
      h('div', { class: 'dilemma-featured-badge' }, h('span', {}, 'Live Preview')),
      h('header', { class: 'card-head dilemma-head' },
        seal(true),
        h('div', { class: 'who' }, h('strong', {}, 'Anonymous'), h('span', { class: 'meta' }, 'just now')),
        h('div', { class: 'dilemma-pills' },
          h('span', { class: 'pill dilemma-status-pill open' }, 'Open to vote'),
          dilemmaCatPill(category))),
      h('h2', { class: 'dilemma-title' }, titleInput.value.trim() || 'Your dilemma question will appear here…'),
      existing && existing.description && h('p', { class: 'dilemma-desc' }, existing.description),
      h('div', { class: 'dilemma-options' },
        (opts.length ? opts : ['Option 1', 'Option 2']).map((txt) => h('div', { class: 'dilemma-opt' },
          h('span', { class: 'dilemma-opt-main' },
            h('span', { class: 'dilemma-opt-radio' }, '○'),
            h('span', { class: 'dilemma-opt-text' }, txt))))),
      h('p', { class: 'meta', style: 'margin-top:.55rem' },
        `${allowReasoningChk.checked ? 'Anonymous discussion enabled' : 'Discussion off'} · ${allowVoteChangeChk.checked ? 'Vote changes allowed' : 'Votes final'}${deadlineInput.value ? ' · Deadline set' : ''}`));
  }

  titleInput.addEventListener('input', () => { errorEl.hidden = true; renderPreview(); });
  [allowReasoningChk, allowVoteChangeChk, hideResultsChk, deadlineInput].forEach((el) => el.addEventListener('change', renderPreview));

  const previewBtn = h('button', {
    type: 'button',
    class: 'btn ghost',
    'aria-expanded': 'false',
    onclick: () => {
      previewing = !previewing;
      previewBox.hidden = !previewing;
      previewBtn.setAttribute('aria-expanded', String(previewing));
      previewBtn.textContent = previewing ? 'Hide Preview' : 'Live Preview';
      renderPreview();
    },
  }, 'Live Preview');

  const errorEl = h('p', { class: 'error', role: 'alert', hidden: true });
  const submitBtn = h('button', { type: 'submit', class: 'btn primary lg' }, editId ? 'Save Changes' : 'Publish Dilemma');

  const form = h('form', {
    class: 'panel dilemma-form',
    onsubmit: async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      const cleanTitle = titleInput.value.trim();
      const opts = optionRows.map((r) => r.input.value.trim()).filter(Boolean);
      if (chars(cleanTitle) < 8) {
        errorEl.textContent = 'Your dilemma question needs at least 8 characters.';
        errorEl.hidden = false;
        titleInput.focus();
        return;
      }
      if (!optionsLocked && opts.length < 2) {
        errorEl.textContent = 'Please provide at least 2 voting options.';
        errorEl.hidden = false;
        optionRows[0].input.focus();
        return;
      }
      let deadlineTs = null;
      if (deadlineInput.value) {
        const parsed = new Date(deadlineInput.value).getTime();
        if (!Number.isFinite(parsed) || parsed < Date.now() + 5 * 60e3) {
          errorEl.textContent = 'Choose a voting deadline at least 5 minutes in the future, or clear it.';
          errorEl.hidden = false;
          deadlineInput.focus();
          return;
        }
        deadlineTs = parsed;
      }
      submitBtn.disabled = true;
      try {
        const payload = {
          title: cleanTitle,
          description: existing ? existing.description || '' : '',
          category,
          ...(optionsLocked ? {} : { options: opts }),
          allowReasoning: allowReasoningChk.checked,
          allowVoteChange: allowVoteChangeChk.checked,
          hideResultsUntilVote: hideResultsChk.checked,
          votingDeadline: deadlineTs,
        };
        const res = editId
          ? await api('/dilemmas/' + editId, { method: 'PUT', body: payload })
          : await api('/dilemmas', { method: 'POST', body: payload });
        toast(editId ? 'Dilemma updated.' : 'Your dilemma is now live!');
        location.hash = '#/dilemma/' + res.dilemma.id;
      } catch (ex) {
        errorEl.textContent = ex.message;
        errorEl.hidden = false;
        submitBtn.disabled = false;
      }
    },
  },
  h('div', { class: 'dilemma-field' },
    h('div', { class: 'dilemma-label-row' },
      h('label', { class: 'field-label', for: 'dilemma-title-input' }, 'Question / Title *'),
      titleCount),
    titleInput),
  h('div', { class: 'dilemma-field' },
    h('span', { class: 'field-label' }, 'Category'),
    catChips),
  h('fieldset', { class: 'dilemma-fieldset' },
    h('legend', { class: 'field-label' }, 'Voting Options (2 to 4)'),
    optionsLocked && h('p', { class: 'field-hint' }, 'Options are locked because community votes have already been cast.'),
    optionsContainer,
    addOptBtn),
  h('fieldset', { class: 'dilemma-fieldset dilemma-settings-set' },
    h('legend', { class: 'field-label' }, 'Dilemma Settings'),
    h('label', { class: 'saved-check', for: 'dlm-allow-reasoning' }, allowReasoningChk, h('span', {}, 'Allow anonymous reasoning and discussion comments')),
    h('label', { class: 'saved-check', for: 'dlm-allow-change' }, allowVoteChangeChk, h('span', {}, 'Allow voters to change their vote later')),
    h('label', { class: 'saved-check', for: 'dlm-hide-results' }, hideResultsChk, h('span', {}, 'Hide results until a user casts their vote')),
    h('div', { class: 'dilemma-deadline-field' },
      h('label', { class: 'field-label', for: 'dlm-deadline' }, 'Optional voting deadline'),
      h('div', { class: 'dilemma-deadline-row' }, deadlineInput, clearDeadlineBtn))),
  errorEl,
  previewBox,
  h('div', { class: 'compose-actions' },
    submitBtn,
    previewBtn,
    h('a', { class: 'btn quiet', href: editId ? `#/dilemma/${editId}` : '#/dilemmas' }, 'Cancel')));

  slot.replaceChildren(form);
  renderPreview();
  titleInput.focus();
}

function dilemmaCommentComposer(placeholder, buttonLabel, onSubmit, onCancel) {
  const ta = h('textarea', { class: 'input', rows: 3, maxlength: 600, placeholder, 'aria-label': placeholder });
  const cnt = h('span', { class: 'count' }, '0/600');
  const btn = h('button', { class: 'btn primary', type: 'button', disabled: true }, buttonLabel);
  const sync = () => {
    const n = chars(ta.value.trim());
    cnt.textContent = `${n}/600`;
    cnt.classList.toggle('over', n > 600);
    btn.disabled = n < 1 || n > 600;
  };
  ta.addEventListener('input', sync);
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await onSubmit(ta.value.trim());
      ta.value = '';
      sync();
    } catch (e) {
      fail(e);
      sync();
    }
  });
  return h('div', { class: 'ccomposer' },
    ta,
    h('div', { class: 'row' },
      cnt,
      h('span', { class: 'grow' }),
      onCancel && h('button', { class: 'btn quiet', type: 'button', onclick: onCancel }, 'Cancel'),
      btn));
}

function dilemmaCommentEl(cm, replies, dilemmaId, allowReasoning, refresh) {
  const replySlot = h('div');
  const rxGroup = h('div', { class: 'dilemma-crx-bar', role: 'group', 'aria-label': 'Comment reactions' },
    DILEMMA_CRX.map(([key, em, label]) => {
      const active = cm.myReaction === key;
      const count = (cm.reactions && cm.reactions[key]) || 0;
      return h('button', {
        type: 'button',
        class: 'dilemma-crx-btn' + (active ? ' on' : ''),
        'aria-pressed': String(active),
        onclick: async (ev) => {
          const b = ev.currentTarget;
          b.disabled = true;
          try {
            const res = active
              ? await api(`/dilemma-comments/${cm.id}/reaction`, { method: 'DELETE' })
              : await api(`/dilemma-comments/${cm.id}/reaction`, { method: 'PUT', body: { reactionType: key } });
            cm.reactions = res.reactions;
            cm.myReaction = res.myReaction;
            await refresh();
          } catch (e) { fail(e); b.disabled = false; }
        },
      }, `${em} ${label}`, count > 0 && h('strong', {}, String(count)));
    }));

  const actions = h('div', { class: 'c-actions dilemma-c-actions' }, rxGroup);
  if (!cm.parentId && allowReasoning) {
    actions.append(h('button', {
      class: 'link',
      type: 'button',
      onclick: () => {
        if (replySlot.firstChild) { replySlot.replaceChildren(); return; }
        replySlot.replaceChildren(dilemmaCommentComposer('Reply anonymously with your perspective…', 'Reply', async (content) => {
          await api(`/dilemmas/${dilemmaId}/comments`, { method: 'POST', body: { content, parentId: cm.id } });
          toast('Reply posted anonymously.');
          await refresh();
        }, () => replySlot.replaceChildren()));
        replySlot.querySelector('textarea')?.focus();
      },
    }, 'Reply'));
  }
  if (cm.mine) {
    actions.append(h('button', {
      class: 'link',
      type: 'button',
      onclick: async () => {
        if (!(await confirmDialog('Delete this perspective?', 'Any replies to it will also be removed.'))) return;
        try {
          await api('/dilemma-comments/' + cm.id, { method: 'DELETE' });
          toast('Comment deleted.');
          await refresh();
        } catch (e) { fail(e); }
      },
    }, 'Delete'));
  } else {
    actions.append(h('button', {
      class: 'link',
      type: 'button',
      onclick: () => reportDialog('dilemma_comment', cm.id),
    }, 'Report'));
  }

  return h('div', { class: 'comment dilemma-comment' },
    h('div', { class: 'c-head' }, seal(true), h('strong', {}, 'Anonymous'), h('span', { class: 'meta' }, ago(cm.createdAt))),
    h('p', { class: 'c-body' }, cm.content),
    actions,
    replySlot,
    replies.length > 0 && h('div', { class: 'replies' }, replies.map((r) => dilemmaCommentEl(r, [], dilemmaId, allowReasoning, refresh))));
}

function viewDilemmaDetail(id) {
  document.title = 'Dilemma — Afterthought';
  const my = navId;
  const slot = h('div', {}, h('p', { class: 'muted', role: 'status' }, 'Loading dilemma…'));
  shell('dilemmas', h('div', { class: 'col' },
    h('a', { class: 'back', href: '#/dilemmas' }, icon('arrow-left', 18), 'Back to dilemmas'),
    slot));

  async function loadDetail() {
    try {
      const [{ dilemma }, cm] = await Promise.all([
        api('/dilemmas/' + id),
        api(`/dilemmas/${id}/comments`),
      ]);
      if (my !== navId) return;
      document.title = `${dilemma.title} — Anonymous Dilemma`;
      const byParent = {};
      cm.items.forEach((x) => { (byParent[x.parentId || 0] = byParent[x.parentId || 0] || []).push(x); });

      const discussionSection = h('section', { class: 'comments dilemma-discussion', 'aria-label': 'Anonymous discussion' },
        h('div', { class: 'comments-head' },
          h('h2', {}, `Anonymous Perspectives (${cm.items.length})`)),
        dilemma.allowReasoning
          ? dilemmaCommentComposer('Share why you voted that way or offer an anonymous perspective…', 'Share Perspective', async (content) => {
            await api(`/dilemmas/${id}/comments`, { method: 'POST', body: { content } });
            toast('Perspective shared anonymously.');
            await loadDetail();
          })
          : h('p', { class: 'panel muted' }, 'The creator turned off anonymous comments for this dilemma.'),
        cm.items.length
          ? h('div', { class: 'dilemma-comments-list' },
            (byParent[0] || []).map((topCm) => dilemmaCommentEl(topCm, byParent[topCm.id] || [], id, dilemma.allowReasoning, loadDetail)))
          : (dilemma.allowReasoning && h('p', { class: 'muted' }, 'No perspectives shared yet. Be the first to explain how you see this choice.')));

      slot.replaceChildren(
        dilemmaCard(dilemma, {
          full: true,
          onGone: () => { location.hash = '#/dilemmas'; },
          onUpdate: (updated) => { dilemma.commentsCount = updated.commentsCount; },
        }),
        discussionSection);
    } catch (e) {
      if (my !== navId || e.silent) return;
      slot.replaceChildren(emptyState('Dilemma not found', 'It may have been deleted or removed by a moderator.', ['Browse Dilemmas', '#/dilemmas']));
    }
  }
  loadDetail();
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
  [/^\/dilemmas$/, () => viewDilemmas()],
  [/^\/dilemmas\/new$/, () => viewDilemmaCompose()],
  [/^\/dilemmas\/(\d+)\/edit$/, (m) => viewDilemmaCompose(Number(m[1]))],
  [/^\/dilemma\/(\d+)$/, (m) => viewDilemmaDetail(Number(m[1]))],
  [/^\/explore$/, () => { location.hash = '#/dilemmas'; }],
  [/^\/notifications$/, () => viewNotifications()],
  [/^\/feedback$/, () => viewFeedback()],
  [/^\/user\/([^/]+)$/, (m) => viewUserProfile(decodeURIComponent(m[1]))],
  [/^\/questions$/, () => viewQuestions()],
  [/^\/questions\/(\d+)$/, (m) => viewQuestionResponses(Number(m[1]))],
  [/^\/create$/, () => viewCompose()],
  [/^\/edit\/(\d+)$/, (m) => viewCompose(Number(m[1]))],
  [/^\/confession\/(\d+)$/, (m) => viewDetail(Number(m[1]))],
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
        st.name = account.name; st.username = account.username; st.isAdmin = Boolean(account.isAdmin);
        st.blocked = Boolean(account.blocked); st.blockedReason = account.blockedReason || '';
        store.del(KEY.legacyToken); store.del(KEY.legacyName);
        refreshUnreadCount();
      } catch (e) {
        if (e.status !== 401) throw e;
        st.name = null; st.username = null; st.isAdmin = false; st.blocked = false; st.blockedReason = '';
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
