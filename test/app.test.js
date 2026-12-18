'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL = '';
process.env.NODE_ENV = 'test';
const app = require('../server');
let server;
let base;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

test('homepage renders the preview catalog and registration number', async () => {
  const response = await fetch(base);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /UDYAM-TN-08-0155415/);
  assert.match(html, /Preview catalog/);
  assert.match(html, /Network switches/);
  assert.match(html, /Baby products/);
  assert.match(html, /Women cosmetics/);
  assert.match(html, /Vettuvankeni, Pandiyan Nagar, Chennai 600115/);
  assert.ok(response.headers.get('content-security-policy'));
  assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
});

test('category filter shows only matching products', async () => {
  const html = await (await fetch(`${base}/?category=Stationery`)).text();
  assert.match(html, /Office stationery/);
  assert.doesNotMatch(html, /Network switches/);
});

test('admin requires authentication', async () => {
  const response = await fetch(`${base}/admin`, { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/admin/login');
});

test('product API requires authentication for reads and changes', async () => {
  for (const [method, route] of [['GET', '/api/products'], ['POST', '/api/products'], ['PUT', '/api/products/1'], ['DELETE', '/api/products/1']]) {
    const response = await fetch(`${base}${route}`, { method });
    assert.equal(response.status, 401, `${method} ${route}`);
  }
});

test('login rejects missing or malformed CSRF tokens and requires a database', async () => {
  const tokenResponse = await fetch(`${base}/api/csrf`);
  const cookie = tokenResponse.headers.get('set-cookie').split(';')[0];
  const { csrfToken } = await tokenResponse.json();
  const send = (token) => fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': token }, body: JSON.stringify({ email: 'admin@example.com', password: 'not-a-real-password' }) });
  assert.equal((await send('invalid')).status, 403);
  assert.equal((await send('é'.repeat(64))).status, 403);
  assert.equal((await send(csrfToken)).status, 503);
});