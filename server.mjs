import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { render, validate, ValidationError } from './render.mjs';

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: KEY, PORT = 3000, HOST = '0.0.0.0' } = process.env;
if (!SUPABASE_URL || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.'); process.exit(1); }

const files = Object.fromEntries([
  ['/', 'index.html', 'text/html; charset=utf-8'], ['/app.js', 'app.js', 'text/javascript'], ['/app.css', 'app.css', 'text/css'],
  ['/sw.js', 'sw.js', 'text/javascript'], ['/manifest.webmanifest', 'manifest.webmanifest', 'application/manifest+json'],
  ['/icon-192.png', 'icon-192.png', 'image/png'], ['/icon-512.png', 'icon-512.png', 'image/png'],
].map(([path, file, type]) => [path, { type, body: readFileSync(new URL(`./public/${file}`, import.meta.url)) }]));

const APP_CSP = "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
// Preview pages may run only the template's own script, identified by its hash.
const pageCsp = html => {
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  return `default-src 'none'; script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'; ` +
    "style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
    "img-src data: https://images.unsplash.com https://images.leadconnectorhq.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
};

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
};
const json = (res, status, data, headers = {}) => send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json', ...headers });
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function supabase(path, { token, method = 'GET', body, prefer } = {}) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(SUPABASE_URL + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const data = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, data };
}
const rows = r => { if (!r.ok) { console.error('Supabase', r.status, r.data); throw new HttpError(502, 'The database request failed. Try again.'); } return r.data; };

// Session: Supabase tokens held in HttpOnly cookies, so page scripts never see them.
function sessionCookies(req, session) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  const c = (n, v, age) => `${n}=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure}`;
  return session
    ? [c('at', session.access_token, session.expires_in ?? 3600), c('rt', session.refresh_token, 60 * 60 * 24 * 14)]
    : [c('at', '', 0), c('rt', '', 0)];
}
const cookie = (req, n) => (req.headers.cookie ?? '').split(/;\s*/).find(c => c.startsWith(n + '='))?.slice(n.length + 1);
const isMember = async token => (await supabase('/rest/v1/rpc/peter_is_member', { token, method: 'POST', body: {} })).data === true;

async function requireMember(req, res) {
  let token = cookie(req, 'at');
  if (token && await isMember(token)) return token;
  const refresh = cookie(req, 'rt');
  if (refresh) {
    const r = await supabase('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: refresh } });
    if (r.ok && await isMember(r.data.access_token)) {
      res.setHeader('Set-Cookie', sessionCookies(req, r.data));
      return r.data.access_token;
    }
  }
  throw new HttpError(401, 'Sign in to continue.');
}

const attempts = new Map();
function limitLogin(req) {
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').pop().trim();
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter(t => now - t < 15 * 60000);
  if (recent.length >= 10) throw new HttpError(429, 'Too many sign-in attempts. Wait 15 minutes.');
  attempts.set(ip, [...recent, now]);
}

async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 220000) throw new HttpError(413, 'Request is too large.'); }
  try { return JSON.parse(raw || '{}') ?? {}; } catch { throw new HttpError(400, 'Invalid JSON.'); }
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SELECT = 'select=id,slug,data,active,updated_at';

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://x');
  const method = req.method;

  if (method === 'GET' && pathname === '/healthz') return send(res, 200, 'ok');
  if (method === 'GET' && files[pathname]) return send(res, 200, files[pathname].body, { 'Content-Type': files[pathname].type, 'Content-Security-Policy': APP_CSP });

  const preview = pathname.match(/^\/p\/([A-Za-z0-9_-]{16,64})$/);
  if (method === 'GET' && preview) {
    const data = rows(await supabase('/rest/v1/rpc/peter_preview', { method: 'POST', body: { p_slug: preview[1] } }));
    if (!data) return send(res, 404, 'This preview is not available.', { 'Content-Type': 'text/plain; charset=utf-8' });
    const html = render(data);
    return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': pageCsp(html), 'X-Robots-Tag': 'noindex, nofollow' });
  }

  if (method === 'POST' && pathname === '/api/login') {
    limitLogin(req);
    const { email, password } = await readJson(req);
    const r = await supabase('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
    if (!r.ok || !await isMember(r.data.access_token)) throw new HttpError(401, 'Wrong email or password, or this account has no studio access.');
    return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookies(req, r.data) });
  }
  if (method === 'POST' && pathname === '/api/logout') {
    await readJson(req);
    const token = cookie(req, 'at');
    if (token) await supabase('/auth/v1/logout?scope=local', { token, method: 'POST' });
    return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookies(req, null) });
  }

  if (pathname === '/api/demos') {
    const token = await requireMember(req, res);
    if (method === 'GET') return json(res, 200, rows(await supabase(`/rest/v1/peter_demos?${SELECT}&order=updated_at.desc&limit=200`, { token })));
    if (method === 'POST') {
      const data = validate(await readJson(req));
      const slug = randomBytes(16).toString('base64url');
      const [row] = rows(await supabase(`/rest/v1/peter_demos?${SELECT}`, { token, method: 'POST', prefer: 'return=representation', body: { slug, data } }));
      return json(res, 201, row);
    }
  }

  const item = pathname.match(new RegExp(`^/api/demos/(${UUID})(/html)?$`));
  if (item) {
    const token = await requireMember(req, res);
    const [, id, download] = item;
    const url = `/rest/v1/peter_demos?id=eq.${id}&${SELECT}`;
    if (method === 'GET' && download) {
      const [row] = rows(await supabase(url, { token }));
      if (!row) throw new HttpError(404, 'Demo not found.');
      const name = row.data.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'demo';
      return send(res, 200, render(row.data), { 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.html"` });
    }
    if (method === 'PATCH' && !download) {
      const body = await readJson(req);
      const change = { updated_at: new Date().toISOString() };
      if (typeof body.active === 'boolean') change.active = body.active;
      if (body.data) change.data = validate(body.data);
      const [row] = rows(await supabase(url, { token, method: 'PATCH', prefer: 'return=representation', body: change }));
      if (!row) throw new HttpError(404, 'Demo not found.');
      return json(res, 200, row);
    }
  }
  throw new HttpError(404, 'Not found.');
}

createServer((req, res) => handle(req, res).catch(e => {
  const status = e instanceof ValidationError ? 400 : e.status ?? 500;
  if (status === 500) console.error(e);
  json(res, status, { error: status === 500 ? 'Something went wrong.' : e.message });
})).listen(PORT, HOST, () => console.log(`Studio on http://localhost:${PORT}`));
