'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const sharp = require('sharp');
const { categories, productSchema, prepareImage, prepareSocialImage, isAmazonUrl } = require('../lib/products');

const product = { name: 'Baby care', category: 'Baby products', description: 'Everyday essentials', image_url: '', amazon_url: 'https://www.amazon.in/dp/B000000000?tag=example-21', link_type: 'affiliate' };

test('a pasted Amazon affiliate link works with the default form selection', () => {
  const parsed = productSchema.safeParse({ ...product, link_type: 'none', amazon_url: 'https://amzn.eu/d/example' });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.link_type, 'affiliate');
});

test('product validation accepts Amazon listings and rejects unsafe links', () => {
  assert.equal(productSchema.safeParse(product).success, true);
  assert.equal(productSchema.safeParse({ ...product, link_type: 'amazon' }).success, true);
  assert.equal(productSchema.safeParse({ ...product, amazon_url: '', link_type: 'none' }).success, true);
  for (const url of ['javascript:alert(1)', 'http://amazon.in/product', 'https://amazon.in.example.com/item', 'https://amazon.in@evil.example/item', 'https://evil.example/']) {
    assert.equal(isAmazonUrl(url), false, url);
    assert.equal(productSchema.safeParse({ ...product, amazon_url: url }).success, false, url);
  }
  assert.equal(productSchema.safeParse({ ...product, amazon_url: '', link_type: 'affiliate' }).success, false);
  assert.equal(productSchema.safeParse({ ...product, amazon_url: 'https://www.amazon.in/dp/B000000000', link_type: 'affiliate' }).success, false);
  assert.equal(productSchema.safeParse({ ...product, amazon_url: 'https://www.amazon.in/dp/B000000000?tag=', link_type: 'affiliate' }).success, false);
  assert.equal(productSchema.safeParse({ ...product, amazon_url: 'https://amzn.eu/d/example', link_type: 'affiliate' }).success, true);
  assert.equal(productSchema.safeParse({ ...product, amazon_url: 'https://www.amazon.in/dp/B000000000', link_type: 'amazon' }).success, true);
  assert.equal(productSchema.parse({ ...product, link_type: 'none' }).link_type, 'affiliate');
  assert.equal(productSchema.safeParse({ ...product, image_url: 'data:image/svg+xml,bad' }).success, false);
});

test('image processing validates content and converts supported images to WebP', async () => {
  const input = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#225522' } }).png().toBuffer();
  const output = await prepareImage(input);
  assert.equal((await sharp(output).metadata()).format, 'webp');
  const social = await prepareSocialImage(output);
  const metadata = await sharp(social).metadata();
  assert.equal(metadata.format, 'jpeg');
  assert.equal(metadata.width, 1200);
  assert.equal(metadata.height, 630);
  await assert.rejects(prepareImage(Buffer.from('<svg></svg>')), /valid JPEG/);
});

test('affiliate products display the disclosure and a protected Amazon link', async () => {
  const html = await ejs.renderFile(path.join(__dirname, '../views/index.ejs'), {
    settings: { hero_title: 'Welcome', hero_description: 'Essentials', location: 'Chennai', contact_email: '', contact_phone: '' },
    products: [{ ...product, id: 1, has_image: true, price: '499.50', original_price: '799.99' }, { ...product, id: 2, name: 'Our product', amazon_url: '', link_type: 'none', price: '125.00', original_price: '150.00' }], categories, category: '', preview: false, csrf: 'token', sent: false, error: false
  });
  assert.match(html, /As an Amazon Associate I earn from qualifying purchases/);
  assert.match(html, /rel="sponsored nofollow noopener"/);
  assert.match(html, /\/products\/1\/image/);
  assert.match(html, /Shop on Amazon/);
  assert.doesNotMatch(html, /499\.50/);
  assert.doesNotMatch(html, /799\.99/);
  assert.match(html, /Our product/);
  assert.match(html, /125\.00/);
  assert.match(html, /<del>[^<]*150\.00<\/del>/);
  assert.match(html, /Enquire about this product/);
});

test('prices are optional, accept rupee amounts, and require a higher original price', () => {
  const ownProduct = { ...product, amazon_url: '', link_type: 'none' };
  assert.equal(productSchema.parse(ownProduct).price, null);
  assert.equal(productSchema.parse({ ...ownProduct, price: '499.50', original_price: '799.99' }).original_price, '799.99');
  assert.equal(productSchema.parse({ ...ownProduct, price: 99.5 }).price, '99.5');
  for (const invalid of [{ price: '-1' }, { price: '1.999' }, { price: '10000000000' }, { original_price: '500' }, { price: '500', original_price: '500' }, { price: '501', original_price: '500' }, { price: 'invalid', original_price: '500' }, { price: '500', original_price: 'invalid' }]) {
    assert.equal(productSchema.safeParse({ ...ownProduct, ...invalid }).success, false);
  }
});

test('image source choices validate URLs and ignore inactive image URLs', () => {
  assert.equal(productSchema.safeParse({ ...product, image_source: 'url', image_url: '' }).success, false);
  assert.equal(productSchema.safeParse({ ...product, image_source: 'url', image_url: 'https://example.com/image.jpg' }).success, true);
  assert.equal(productSchema.parse({ ...product, image_source: 'upload', image_url: 'http://old.example/image.jpg' }).image_url, '');
  assert.equal(productSchema.parse({ ...product, image_source: 'none', image_url: 'https://example.com/image.jpg' }).image_url, '');
  assert.equal(productSchema.safeParse({ ...product, image_source: 'other' }).success, false);
});

test('admin product form offers separate image choices', async () => {
  const html = await ejs.renderFile(path.join(__dirname, '../views/partials/product-fields.ejs'), { product: { id: 1, has_image: true }, categories });
  assert.match(html, /value="upload" checked/);
  assert.match(html, /value="url"/);
  assert.match(html, /value="none"/);
  assert.match(html, /\/products\/1\/image/);
});