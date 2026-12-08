const $ = id => document.getElementById(id);
const form = $('demo');
let editing = null;

const say = text => { $('message').textContent = text; };
function show(signedIn) {
  $('login').hidden = signedIn; $('studio').hidden = !signedIn; $('logout').hidden = !signedIn;
}
async function api(path, method = 'GET', body) {
  const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('No connection to the server.'); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) show(false); throw new Error(data.error || 'Request failed.'); }
  return data;
}
const run = fn => async (...args) => { try { await fn(...args); } catch (e) { say(e.message); } };

function el(tag, text, props = {}) {
  const node = Object.assign(document.createElement(tag), props);
  if (text) node.textContent = text;
  return node;
}
function reset() {
  editing = null; form.reset();
  try { form.email.value = localStorage.getItem('peterEmail') || ''; } catch {}
  $('formTitle').textContent = 'New demo'; $('save').textContent = 'Generate preview'; $('cancel').hidden = true;
}
function edit(demo) {
  editing = demo.id;
  for (const [k, v] of Object.entries(demo.data)) if (form.elements[k]) form.elements[k].value = Array.isArray(v) ? v.join('\n') : v;
  $('formTitle').textContent = `Editing ${demo.data.businessName}`; $('save').textContent = 'Save changes'; $('cancel').hidden = false;
  form.scrollIntoView({ behavior: 'smooth' });
}
function item(demo) {
  const url = `${location.origin}/p/${demo.slug}`;
  const li = el('li');
  li.append(el('strong', demo.data.businessName), el('p', `${demo.data.serviceArea} · ${demo.active ? 'Live' : 'Deactivated'}`));
  const row = el('div', '', { className: 'row' });
  const button = (label, fn) => row.append(el('button', label, { type: 'button', onclick: run(fn) }));
  if (demo.active) {
    row.append(el('a', 'Open', { href: url, target: '_blank', rel: 'noopener', className: 'link' }));
    button('Copy link', async () => {
      try { await navigator.clipboard.writeText(url); say('Link copied.'); } catch { say(`Copy this link: ${url}`); }
    });
  }
  button('Edit', async () => edit(demo));
  button(demo.active ? 'Deactivate' : 'Reactivate', async () => {
    await api(`/api/demos/${demo.id}`, 'PATCH', { active: !demo.active }); say(demo.active ? 'Link taken down.' : 'Link is live again.'); await load();
  });
  row.append(el('a', 'Download HTML', { href: `/api/demos/${demo.id}/html`, className: 'link' }));
  li.append(row);
  return li;
}
async function load() {
  const demos = await api('/api/demos');
  show(true);
  $('history').replaceChildren(...(demos.length ? demos.map(item) : [el('li', 'No demos yet. Generate your first preview.')]));
}

$('login').onsubmit = run(async e => {
  e.preventDefault();
  await api('/api/login', 'POST', Object.fromEntries(new FormData(e.target)));
  e.target.reset(); say(''); reset(); await load();
});
form.onsubmit = run(async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  $('save').disabled = true;
  try {
    if (editing) await api(`/api/demos/${editing}`, 'PATCH', { data });
    else await api('/api/demos', 'POST', data);
    try { localStorage.setItem('peterEmail', data.email); } catch {}
    say(editing ? 'Saved. The same link now shows the changes.' : 'Preview generated. Open it from Demo history.');
    reset(); await load();
  } finally { $('save').disabled = false; }
});
$('cancel').onclick = reset;
$('logout').onclick = run(async () => { await api('/api/logout', 'POST', {}); show(false); say('Signed out.'); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
reset();
load().catch(e => { show(false); if (e.message !== 'Sign in to continue.') say(e.message); });
