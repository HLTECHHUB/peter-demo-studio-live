// In-memory stand-in for the few Supabase endpoints the server calls. Tests only.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
const demos = [];
export const fake = createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const body = raw ? JSON.parse(raw) : {};
  const url = new URL(req.url, 'http://x');
  const member = req.headers.authorization === 'Bearer member-token';
  const reply = (s, d) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  if (url.pathname === '/auth/v1/token') {
    if (body.password === 'test-pass') return reply(200, { access_token: 'member-token', refresh_token: 'r', expires_in: 3600 });
    return reply(400, {});
  }
  if (url.pathname === '/auth/v1/logout') return reply(200, {});
  if (url.pathname === '/rest/v1/rpc/peter_is_member') return reply(200, member);
  if (url.pathname === '/rest/v1/rpc/peter_preview') return reply(200, demos.find(d => d.slug === body.p_slug && d.active)?.data ?? null);
  if (!member) return reply(401, {});
  const id = url.searchParams.get('id')?.slice(3);
  if (req.method === 'POST') { const row = { id: randomUUID(), active: true, ...body }; demos.push(row); return reply(201, [row]); }
  if (req.method === 'PATCH') { const row = demos.find(d => d.id === id); if (row) Object.assign(row, body); return reply(200, row ? [row] : []); }
  return reply(200, id ? demos.filter(d => d.id === id) : demos);
});
