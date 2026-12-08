import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fake } from './fake-supabase.mjs';
import { render } from '../render.mjs';

const base = 'http://127.0.0.1:3456';
let app, cookie;
before(async () => {
  await new Promise(r => fake.listen(3457, r));
  app = spawn('node', [new URL('../server.mjs', import.meta.url).pathname], { env: { ...process.env, PORT: '3456', SUPABASE_URL: 'http://127.0.0.1:3457', SUPABASE_PUBLISHABLE_KEY: 'k' } });
  await new Promise(r => app.stdout.once('data', r));
});
after(() => { app.kill(); fake.close(); fake.closeAllConnections(); });
const call = (path, method = 'GET', body) => fetch(base + path, { method, headers: { cookie: cookie ?? '', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
const shop = { template: 'luxe', businessName: '<script>alert(1)</script> Shine', serviceArea: 'Sampletown', services: 'Window Tint\nWax', email: 'peter@example.com' };

test('sales walkthrough', async () => {
  assert.equal((await call('/api/demos')).status, 401);
  assert.equal((await call('/api/login', 'POST', { email: 'a@b.co', password: 'no' })).status, 401);
  const login = await call('/api/login', 'POST', { email: 'a@b.co', password: 'test-pass' });
  cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');

  const demo = await (await call('/api/demos', 'POST', shop)).json();
  const saved = cookie; cookie = '';
  const page = await call(`/p/${demo.slug}`);           // prospect, signed out
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('mailto:peter@example.com'));
  assert.ok(html.includes('"tint":true'));
  cookie = saved;

  await call(`/api/demos/${demo.id}`, 'PATCH', { data: { ...shop, businessName: 'Renamed' } });
  assert.match(await (await call(`/p/${demo.slug}`)).text(), /Renamed/);
  await call(`/api/demos/${demo.id}`, 'PATCH', { active: false });
  assert.equal((await call(`/p/${demo.slug}`)).status, 404);
  await call(`/api/demos/${demo.id}`, 'PATCH', { active: true });
  assert.equal((await call(`/p/${demo.slug}`)).status, 200);
  assert.match((await call(`/api/demos/${demo.id}/html`)).headers.get('content-disposition'), /renamed\.html/);
});

test('logo and color', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const html = render({ ...shop, template: 'street', logo: png, color: '#112a66' });
  assert.ok(html.includes(png) && html.includes('#112A66') && !html.includes('#FF4D16'));
  assert.ok(html.includes('background:#112A66;color:#FFFFFF'));
  assert.ok(render({ ...shop, color: '' }).includes('#C9A15A'));
  assert.throws(() => render({ ...shop, logo: 'data:image/svg+xml;base64,AAAA' }), /PNG/);
  assert.throws(() => render({ ...shop, color: 'red;}' }), /color/);
});

test('input validation', () => {
  assert.throws(() => render({ ...shop, businessName: ' ' }), /required/);
  assert.throws(() => render({ ...shop, email: 'a@b.co?bcc=x@y.co' }), /valid/);
  assert.throws(() => render({ ...shop, services: 'x\n'.repeat(11) }), /ten/);
  assert.ok(render({ ...shop, template: 'street', services: 'Wax' }).includes('"tint":false'));
});
