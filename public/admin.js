(() => {
'use strict';
const root = document.getElementById('root');
const LABEL = { inappropriate: 'Inappropriate', harassment: 'Harassment', hate: 'Hate speech', spam: 'Spam', personal_info: 'Personal info', threat: 'Threat / harm' };
let token = sessionStorage.getItem('unsaid.admin') || '';

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (v === true) el.setAttribute(k, ''); else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
function toast(m) { const t = h('div', { class: 'toast', role: 'status' }, m); document.getElementById('toasts').append(t); setTimeout(() => t.remove(), 3000); }
function cookie(name) {
  const part = document.cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith(name + '='));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : '';
}
function eyeIcon(open) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', '20');
  s.setAttribute('height', '20');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = open
    ? '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/>'
    : '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>';
  return s;
}
function passwordField(id, labelText, autocomplete = 'current-password') {
  const input = h('input', { class: 'input', id, type: 'password', required: true, autocomplete });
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
      toggle.replaceChildren(eyeIcon(show));
    },
  }, eyeIcon(false));
  return {
    input,
    label: h('label', { class: 'field-label', for: id }, labelText),
    control: h('div', { class: 'pw-field' }, input, toggle),
  };
}
async function api(path, body, method) {
  const m = method || (body ? 'POST' : 'GET');
  const headers = {
    ...(token ? { 'x-admin-token': token } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(m !== 'GET' ? { 'X-CSRF-Token': cookie('confess_csrf') } : {}),
  };
  const res = await fetch('/api/admin' + path, {
    method: m,
    credentials: 'same-origin',
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.status = res.status; throw e; }
  return data;
}
function login(msg) {
  const userInput = h('input', { class: 'input', id: 'admin-username', type: 'text', required: true, autocomplete: 'username', placeholder: 'admin' });
  const pw = passwordField('admin-password', 'Password', 'current-password');
  const err = h('p', { class: 'error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in to Admin Dashboard');
  root.replaceChildren(
    h('div', { class: 'admin-head' },
      h('h1', {}, 'Admin Dashboard'),
      h('a', { class: 'btn ghost', href: '/' }, 'Back to site')),
    h('form', {
      class: 'panel auth-form',
      onsubmit: async (e) => {
        e.preventDefault();
        err.hidden = true;
        submit.disabled = true;
        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: userInput.value, password: pw.input.value }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.isAdmin) {
            throw new Error(data.error || 'Admin credentials required.');
          }
          load();
        } catch (ex) {
          err.textContent = ex.message;
          err.hidden = false;
          submit.disabled = false;
        }
      },
    },
    h('p', { class: 'muted' }, msg || 'Restricted area. Sign in with your admin account to continue.'),
    h('label', { class: 'field-label', for: 'admin-username' }, 'Admin Username'),
    userInput,
    pw.label,
    pw.control,
    err,
    h('div', { class: 'row' }, submit)));
  userInput.focus();
}
async function logout() {
  token = '';
  sessionStorage.removeItem('unsaid.admin');
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-CSRF-Token': cookie('confess_csrf') },
  }).catch(() => {});
  location.href = '/#/login';
}
async function resolve(it, action) {
  try { await api('/resolve', { targetType: it.targetType, targetId: it.targetId, action }); toast(action === 'remove' ? 'Content removed.' : 'Reports dismissed.'); load(); }
  catch (e) { toast(e.message); }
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
    class: 'btn ghost',
    type: 'button',
    hidden: true,
    onclick: () => {
      editingId = null;
      qInput.value = '';
      dInput.value = '';
      dateInput.value = today;
      activeCheck.checked = true;
      submitBtn.textContent = 'Add Question';
      cancelBtn.hidden = true;
    },
  }, 'Cancel edit');

  const form = h('form', {
    class: 'dq-admin-form',
    onsubmit: async (e) => {
      e.preventDefault();
      submitBtn.disabled = true;
      try {
        const payload = {
          question: qInput.value.trim(),
          description: dInput.value.trim(),
          scheduledDate: dateInput.value,
          active: activeCheck.checked,
        };
        if (editingId) {
          await api('/daily-questions/' + editingId, payload, 'PUT');
          toast('Daily question updated.');
        } else {
          await api('/daily-questions', payload, 'POST');
          toast('Daily question saved.');
        }
        load();
      } catch (ex) {
        toast(ex.message);
        submitBtn.disabled = false;
      }
    },
  },
  qInput,
  dInput,
  h('div', { class: 'dq-admin-row' },
    dateInput,
    h('label', { class: 'saved-check', for: 'dq-active' }, activeCheck, 'Active'),
    submitBtn,
    cancelBtn));

  const list = questions.length === 0
    ? h('p', { class: 'muted' }, 'No daily questions created yet.')
    : h('ul', { class: 'dq-admin-list', role: 'list' }, questions.map((q) => {
      const status = !q.active ? 'Inactive' : q.scheduledDate > today ? 'Scheduled' : 'Active';
      return h('li', { class: 'dq-admin-item' },
        h('div', { class: 'dq-admin-meta' },
          h('span', { class: 'pill' }, status),
          h('span', { class: 'meta' }, q.scheduledDate),
          h('span', { class: 'meta' }, `${q.responseCount} ${q.responseCount === 1 ? 'response' : 'responses'}`)),
        h('strong', {}, q.question),
        q.description && h('p', { class: 'muted' }, q.description),
        h('div', { class: 'row' },
          h('button', {
            class: 'btn ghost',
            type: 'button',
            onclick: () => {
              editingId = q.id;
              qInput.value = q.question;
              dInput.value = q.description || '';
              dateInput.value = q.scheduledDate;
              activeCheck.checked = q.active;
              submitBtn.textContent = 'Save Changes';
              cancelBtn.hidden = false;
              qInput.focus();
            },
          }, 'Edit'),
          h('button', {
            class: 'btn ghost',
            type: 'button',
            onclick: async () => {
              try {
                await api('/daily-questions/' + q.id, { active: !q.active }, 'PUT');
                toast(q.active ? 'Question deactivated.' : 'Question activated.');
                load();
              } catch (ex) { toast(ex.message); }
            },
          }, q.active ? 'Deactivate' : 'Activate'),
          h('button', {
            class: 'btn danger',
            type: 'button',
            onclick: async () => {
              try {
                await api('/daily-questions/' + q.id, null, 'DELETE');
                toast('Daily question deleted.');
                load();
              } catch (ex) { toast(ex.message); }
            },
          }, 'Delete')));
    }));

  return h('section', { class: 'panel dq-admin-panel' },
    h('h2', {}, 'Daily Questions'),
    h('p', { class: 'muted' }, 'Create, edit, schedule, or manage Question of the Day prompts.'),
    form,
    list);
}

async function load() {
  try {
    const [{ items, stats, analytics }, dqRes] = await Promise.all([
      api('/reports'),
      api('/daily-questions').catch(() => ({ items: [] })),
    ]);
    root.replaceChildren(
      h('div', { class: 'admin-head' },
        h('div', {},
          h('h1', {}, 'Admin Dashboard'),
          h('p', { class: 'muted' }, `${items.length} reported item${items.length === 1 ? '' : 's'} waiting for review.`)),
        h('div', { class: 'row' },
          h('a', { class: 'btn ghost', href: '/#/feed' }, 'View Feed'),
          h('button', { class: 'btn danger', type: 'button', onclick: logout }, 'Log out'))),
      stats && h('div', { class: 'admin-stats' },
        h('div', { class: 'panel stat-card' }, h('span', { class: 'muted' }, 'Confessions'), h('strong', {}, stats.confessions)),
        h('div', { class: 'panel stat-card' }, h('span', { class: 'muted' }, 'Comments'), h('strong', {}, stats.comments)),
        h('div', { class: 'panel stat-card' }, h('span', { class: 'muted' }, 'Accounts'), h('strong', {}, stats.accounts)),
        h('div', { class: 'panel stat-card' }, h('span', { class: 'muted' }, 'Open Reports'), h('strong', {}, stats.openReports))),
      analytics && h('div', { class: 'admin-analytics' },
        h('section', { class: 'panel' },
          h('h2', {}, 'Confessions by category'),
          analytics.byCategory.length
            ? h('ul', { class: 'analytics-list', role: 'list' }, analytics.byCategory.map((c) => h('li', {}, h('span', {}, c.category), h('strong', {}, c.count))))
            : h('p', { class: 'muted' }, 'No confessions yet.')),
        h('section', { class: 'panel' },
          h('h2', {}, 'Reports by reason'),
          analytics.byReason.length
            ? h('ul', { class: 'analytics-list', role: 'list' }, analytics.byReason.map((r) => h('li', {}, h('span', {}, LABEL[r.reason] || r.reason), h('strong', {}, r.count))))
            : h('p', { class: 'muted' }, 'No reports recorded yet.'))),
      dailyQuestionsSection(dqRes.items || []),
      items.length === 0 ? h('p', { class: 'panel' }, 'The moderation queue is clear.') : items.map((it) => h('section', { class: 'panel item' },
        h('strong', {}, `${it.targetType === 'confession' ? 'Confession' : 'Comment'} by ${it.content.author}`), ' ', h('span', { class: 'meta' }, `${it.count} report${it.count === 1 ? '' : 's'}`),
        h('blockquote', {}, it.content.body),
        h('div', { class: 'reasons' }, it.reports.map((r) => (LABEL[r.reason] || r.reason) + (r.details ? `: ${r.details}` : '')).join(' | ')),
        h('div', { class: 'row' },
          h('button', { class: 'btn danger', onclick: () => resolve(it, 'remove') }, 'Remove content'),
          h('button', { class: 'btn ghost', onclick: () => resolve(it, 'dismiss') }, 'Dismiss reports')))));
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      token = '';
      sessionStorage.removeItem('unsaid.admin');
      login(e.status === 403 ? 'Access denied. Only the admin account can open this dashboard.' : undefined);
    } else toast(e.message);
  }
}
load();
})();
