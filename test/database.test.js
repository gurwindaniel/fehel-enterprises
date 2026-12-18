'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const { Client } = require('pg');

test('database-backed admin, image and Amazon workflows', { skip: !process.env.TEST_DATABASE_URL, timeout: 90000 }, async () => {
  const root = path.join(__dirname, '..');
  const schema = `fehel_test_${crypto.randomBytes(8).toString('hex')}`;
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL, connectionTimeoutMillis: 10000 });
  let created = false;
  let child;
  try {
    await client.connect();
    await client.query(`CREATE SCHEMA ${schema}`);
    created = true;
    await client.query(`SET search_path TO ${schema}`);
    await client.query(fs.readFileSync(path.join(root, 'database/schema.sql'), 'utf8'));
    const email = 'test-admin@example.com';
    const password = crypto.randomBytes(18).toString('hex');
    await client.query('INSERT INTO admins (email, password_hash) VALUES ($1, $2)', [email, await bcrypt.hash(password, 10)]);
    const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
    databaseUrl.searchParams.set('options', `-csearch_path=${schema}`);
    child = spawn(process.execPath, ['-e', "const app=require('./server'); const server=app.listen(0,()=>process.send({port:server.address().port})); process.on('message',()=>server.close(()=>process.exit(0)));"] , {
      cwd: root,
      env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: databaseUrl.toString() },
      stdio: ['ignore', 'ignore', 'inherit', 'ipc']
    });
    const [{ port }] = await once(child, 'message');
    const base = `http://127.0.0.1:${port}`;
    const initial = await fetch(`${base}/api/csrf`);
    const initialCookie = initial.headers.get('set-cookie').split(';')[0];
    const { csrfToken } = await initial.json();
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: initialCookie, 'x-csrf-token': csrfToken }, body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const token = (await login.json()).csrfToken;
    const dashboard = await fetch(`${base}/admin`, { headers: { cookie } });
    assert.equal(dashboard.status, 200);
    assert.match(await dashboard.text(), /Upload product image/);
    const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#225522' } }).png().toBuffer();
    const form = new FormData();
    for (const [key, value] of Object.entries({ name: 'Test baby product', category: 'Baby products', description: 'Test product', amazon_url: 'https://amzn.eu/d/example?tag=test-21', link_type: 'none', price: '499.50', original_price: '799.99' })) form.append(key, value);
    form.append('image', new Blob([image], { type: 'image/png' }), 'product.png');
    const createdProduct = await fetch(`${base}/api/products`, { method: 'POST', headers: { cookie, 'x-csrf-token': token }, body: form });
    assert.equal(createdProduct.status, 201);
    const { id } = await createdProduct.json();
    const stored = await client.query('SELECT image_data, link_type, price, original_price FROM products WHERE id = $1', [id]);
    assert.equal(stored.rows[0].link_type, 'affiliate');
    assert.equal(stored.rows[0].price, '499.50');
    assert.equal(stored.rows[0].original_price, '799.99');
    assert.equal((await sharp(stored.rows[0].image_data).metadata()).format, 'webp');
    const largerImage = await sharp(crypto.randomBytes(1200 * 1200 * 3), { raw: { width: 1200, height: 1200, channels: 3 } }).png().toBuffer();
    assert.ok(largerImage.length > 4 * 1024 * 1024);
    const largerForm = new FormData();
    for (const [key, value] of Object.entries({ name: 'Larger upload', category: 'Baby products', description: 'Valid larger image', link_type: 'none' })) largerForm.append(key, value);
    largerForm.append('image', new Blob([largerImage], { type: 'image/png' }), 'larger.png');
    const largerResponse = await fetch(`${base}/api/products`, { method: 'POST', headers: { cookie, 'x-csrf-token': token }, body: largerForm });
    assert.equal(largerResponse.status, 201);
    const largerId = (await largerResponse.json()).id;
    const oversizedForm = new FormData();
    oversizedForm.append('image', new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: 'image/png' }), 'oversized.png');
    const oversizedResponse = await fetch(`${base}/api/products`, { method: 'POST', headers: { cookie, 'x-csrf-token': token }, body: oversizedForm });
    assert.equal(oversizedResponse.status, 400);
    assert.match((await oversizedResponse.json()).error, /10 MB/);
    const imageResponse = await fetch(`${base}/products/${id}/image`);
    assert.equal(imageResponse.status, 200);
    assert.match(imageResponse.headers.get('content-type'), /image\/webp/);
    const adminForm = new FormData();
    for (const [key, value] of Object.entries({ _csrf: token, name: 'Dashboard product', category: 'Women cosmetics', description: 'Dashboard upload', image_url: '', amazon_url: '', link_type: 'none', price: '125.00', original_price: '150.00' })) adminForm.append(key, value);
    adminForm.append('image', new Blob([image], { type: 'image/png' }), 'dashboard.png');
    const adminCreated = await fetch(`${base}/admin/products`, { method: 'POST', headers: { cookie }, body: adminForm, redirect: 'manual' });
    assert.equal(adminCreated.status, 302);
    const dashboardProduct = await client.query('SELECT id, amazon_url, price, image_data IS NOT NULL AS has_image FROM products WHERE name = $1', ['Dashboard product']);
    assert.equal(dashboardProduct.rows[0].has_image, true);
    assert.equal(dashboardProduct.rows[0].amazon_url, '');
    assert.equal(dashboardProduct.rows[0].price, '125.00');
    const invalidForm = new FormData();
    for (const [key, value] of Object.entries({ _csrf: token, name: 'Unfinished product', category: 'Baby products', description: 'Image test', image_url: '', amazon_url: '', link_type: 'none', price: '50', original_price: '100' })) invalidForm.append(key, value);
    invalidForm.append('image', new Blob(['not an image'], { type: 'image/png' }), 'invalid.png');
    const invalidUpload = await fetch(`${base}/admin/products`, { method: 'POST', headers: { cookie }, body: invalidForm, redirect: 'manual' });
    assert.equal(invalidUpload.status, 302);
    const errorPage = await (await fetch(`${base}/admin?error=1`, { headers: { cookie } })).text();
    assert.match(errorPage, /Upload a valid JPEG, PNG or WebP image/);
    assert.match(errorPage, /value="Unfinished product"/);
    const invalidLink = new FormData();
    for (const [key, value] of Object.entries({ _csrf: token, name: 'Link draft', category: 'Baby products', description: 'Link test', image_url: '', amazon_url: 'https://example.com/product', link_type: 'affiliate' })) invalidLink.append(key, value);
    const invalidLinkResponse = await fetch(`${base}/admin/products`, { method: 'POST', headers: { cookie }, body: invalidLink, redirect: 'manual' });
    assert.equal(invalidLinkResponse.status, 302);
    const linkErrorPage = await (await fetch(`${base}/admin?error=1`, { headers: { cookie } })).text();
    assert.match(linkErrorPage, /Enter a valid HTTPS Amazon product or affiliate link/);
    assert.match(linkErrorPage, /value="Link draft"/);
    const invalidPrice = await fetch(`${base}/api/products`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': token }, body: JSON.stringify({ name: 'Price draft', category: 'Baby products', description: 'Price test', price: '200', original_price: '100' }) });
    assert.equal(invalidPrice.status, 400);
    assert.match((await invalidPrice.json()).error, /original price greater than the selling price/i);
    const home = await (await fetch(base)).text();
    assert.match(home, /Test baby product/);
    assert.match(home, /As an Amazon Associate I earn from qualifying purchases/);
    assert.match(home, /tag=test-21/);
    assert.match(home, /499\.50/);
    assert.match(home, /<del>[^<]*799\.99<\/del>/);
    const updated = await fetch(`${base}/api/products/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': token }, body: JSON.stringify({ name: 'Updated product', category: 'Women cosmetics', description: 'Updated', image_url: '', amazon_url: 'https://www.amazon.in/dp/B000000000', link_type: 'amazon', remove_image: true }) });
    assert.equal(updated.status, 200);
    assert.equal((await fetch(`${base}/products/${id}/image`)).status, 404);
    const removed = await fetch(`${base}/api/products/${id}`, { method: 'DELETE', headers: { cookie, 'x-csrf-token': token } });
    assert.equal(removed.status, 200);
    const largerDeleted = await fetch(`${base}/api/products/${largerId}`, { method: 'DELETE', headers: { cookie, 'x-csrf-token': token } });
    assert.equal(largerDeleted.status, 200);
    const adminDeleted = await fetch(`${base}/admin/products/${dashboardProduct.rows[0].id}/delete`, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _csrf: token }), redirect: 'manual' });
    assert.equal(adminDeleted.status, 302);
    assert.equal((await client.query('SELECT count(*) AS total FROM products')).rows[0].total, '0');
  } finally {
    if (child) {
      child.kill();
      await once(child, 'exit').catch(() => {});
    }
    if (created) await client.query(`DROP SCHEMA ${schema} CASCADE`);
    await client.end();
  }
});