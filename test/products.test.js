'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const sharp = require('sharp');
const { categories, productSchema, prepareImage, isAmazonUrl } = require('../lib/products');

const product = { name: 'Baby care', category: 'Baby products', description: 'Everyday essentials', image_url: '', amazon_url: 'https://www.amazon.in/dp/B000000000?tag=example-21', link_type: 'affiliate' };

test('product validation accepts Amazon listings and rejects unsafe links', () => {
  assert.equal(productSchema.safeParse(product).success, true);
  assert.equal(productSchema.safeParse({ ...product, link_type: 'amazon' }).success, true);
  assert.equal(productSchema.safeParse({ ...product, amazon_url: '', link_type: 'none' }).success, true);
  for (const url of ['javascript:alert(1)', 'http://amazon.in/product', 'https://amazon.in.example.com/item', 'https://amazon.in@evil.example/item', 'https://evil.example/']) {
    assert.equal(isAmazonUrl(url), false, url);
    assert.equal(productSchema.safeParse({ ...product, amazon_url: url }).success, false, url);
  }
  assert.equal(productSchema.safeParse({ ...product, amazon_url: '', link_type: 'affiliate' }).success, false);
  assert.equal(productSchema.safeParse({ ...product, link_type: 'none' }).success, false);
  assert.equal(productSchema.safeParse({ ...product, image_url: 'data:image/svg+xml,bad' }).success, false);
});

test('image processing validates content and converts supported images to WebP', async () => {
  const input = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#225522' } }).png().toBuffer();
  const output = await prepareImage(input);
  assert.equal((await sharp(output).metadata()).format, 'webp');
  await assert.rejects(prepareImage(Buffer.from('<svg></svg>')), /valid JPEG/);
});

test('affiliate products display the disclosure and a protected Amazon link', async () => {
  const html = await ejs.renderFile(path.join(__dirname, '../views/index.ejs'), {
    settings: { hero_title: 'Welcome', hero_description: 'Essentials', location: 'Chennai', contact_email: '', contact_phone: '' },
    products: [{ ...product, id: 1, has_image: true }], categories, category: '', preview: false, csrf: 'token', sent: false, error: false
  });
  assert.match(html, /As an Amazon Associate I earn from qualifying purchases/);
  assert.match(html, /rel="sponsored nofollow noopener noreferrer"/);
  assert.match(html, /\/products\/1\/image/);
  assert.match(html, /Shop on Amazon/);
});