const $ = id => document.getElementById(id);
const form = $('demo');
let editing = null;
let logo = '';

function setLogo(value) {
  logo = value || '';
  $('logoPreview').hidden = !logo;
  if (logo) $('logoImg').src = logo; else $('logoImg').removeAttribute('src');
}
function syncColor() {
  const on = form.elements.customColor.checked;
  form.elements.color.hidden = !on;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(form.elements.color.value.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  $('colorWarning').hidden = !on || (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) / 0.0527 >= 3;
}
// Shrink the upload in the browser so every demo stays small.
async function shrink(file) {
  const image = await createImageBitmap(file).catch(() => { throw new Error('That file is not a readable image.'); });
  for (let width = 520; width >= 120; width = Math.floor(width * 0.75)) {
    const scale = Math.min(1, width / image.width, width / 2.5 / image.height);
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/webp', 0.9);
    if (url.length <= 150000) return url;
  }
  throw new Error('That logo is too large. Try a simpler image.');
}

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
  editing = null; form.reset(); setLogo(''); syncColor();
  try { form.email.value = localStorage.getItem('peterEmail') || ''; } catch {}
  $('formTitle').textContent = 'New demo'; $('save').textContent = 'Generate preview'; $('cancel').hidden = true;
}
function edit(demo) {
  editing = demo.id;
  form.reset();
  for (const [k, v] of Object.entries(demo.data)) if (form.elements[k] && !['color', 'logoBox'].includes(k)) form.elements[k].value = Array.isArray(v) ? v.join('\n') : v;
  setLogo(demo.data.logo);
  form.elements.logoBox.checked = Boolean(demo.data.logoBox);
  form.elements.customColor.checked = Boolean(demo.data.color);
  if (demo.data.color) form.elements.color.value = demo.data.color;
  syncColor();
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
  const { logoFile, customColor, ...data } = Object.fromEntries(new FormData(form));
  data.logo = logo;
  data.color = customColor ? data.color : '';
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
form.elements.customColor.onchange = syncColor;
form.elements.color.oninput = syncColor;
form.elements.logoFile.onchange = run(async e => {
  const file = e.target.files[0];
  if (!file) return;
  $('save').disabled = true;
  try { setLogo(await shrink(file)); say(''); } finally { $('save').disabled = false; e.target.value = ''; }
});
$('logoRemove').onclick = () => setLogo('');
$('logout').onclick = run(async () => { await api('/api/logout', 'POST', {}); show(false); say('Signed out.'); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
reset();
load().catch(e => { show(false); if (e.message !== 'Sign in to continue.') say(e.message); });
