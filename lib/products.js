'use strict';

const sharp = require('sharp');
const { z } = require('zod');

const categories = ['Baby products', 'Women cosmetics', 'Networking', 'Computer peripherals', 'Stationery'];
const amazonDomains = ['amazon.in', 'amazon.com', 'amazon.co.uk', 'amazon.ca', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.ae', 'amazon.sa', 'amazon.sg', 'amazon.com.au', 'amazon.co.jp', 'amazon.com.br', 'amazon.com.mx', 'amzn.to', 'amzn.in', 'amzn.eu', 'a.co'];
const amazonShortDomains = ['amzn.to', 'amzn.in', 'amzn.eu', 'a.co'];
const text = (max) => z.string().trim().min(1).max(max);
function isAmazonUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && amazonDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch { return false; }
}
const httpsUrl = z.string().trim().max(2048).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
});
const pricePattern = /^\d{1,10}(?:\.\d{1,2})?$/;
const price = z.preprocess((value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') return value.trim() || null;
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
}, z.union([z.null(), z.string().regex(pricePattern)]));
function priceInPaise(value) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
const productSchema = z.preprocess((value) => {
  if (value && typeof value === 'object') {
    const product = { ...value };
    if (typeof product.amazon_url === 'string' && product.amazon_url.trim() && (!product.link_type || product.link_type === 'none')) product.link_type = 'affiliate';
    if (product.image_source === 'upload' || product.image_source === 'none') product.image_url = '';
    return product;
  }
  return value;
}, z.object({
  name: text(120),
  category: z.enum(categories),
  description: text(500),
  image_url: httpsUrl.default(''),
  image_source: z.enum(['upload', 'url', 'none']).optional(),
  amazon_url: httpsUrl.default(''),
  link_type: z.enum(['none', 'affiliate', 'amazon']).default('none'),
  price,
  original_price: price
})).superRefine((product, context) => {
  if (product.image_source === 'url' && !product.image_url) {
    context.addIssue({ code: 'custom', path: ['image_url'], message: 'Enter an HTTPS image URL.' });
  }
  if (product.link_type === 'none' && product.amazon_url) {
    context.addIssue({ code: 'custom', message: 'Select a link type for the Amazon URL.' });
  }
  if (product.link_type !== 'none') {
    if (!isAmazonUrl(product.amazon_url)) context.addIssue({ code: 'custom', path: ['amazon_url'], message: 'Enter a valid HTTPS Amazon link.' });
    else if (product.link_type === 'affiliate') {
      const url = new URL(product.amazon_url);
      const shortLink = amazonShortDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
      if (!shortLink && !url.searchParams.get('tag')?.trim()) context.addIssue({ code: 'custom', path: ['amazon_url'], message: 'Affiliate link is missing your Associates tag. Use an Amazon-generated affiliate link.' });
    }
  }
  if (product.original_price !== null && (product.price === null || (pricePattern.test(product.original_price) && pricePattern.test(product.price) && priceInPaise(product.original_price) <= priceInPaise(product.price)))) {
    context.addIssue({ code: 'custom', path: ['original_price'], message: 'Original price must be greater than the selling price.' });
  }
});

async function prepareImage(buffer) {
  try {
    const image = sharp(buffer, { limitInputPixels: 40000000, failOn: 'error' });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format) || metadata.pages > 1) throw new Error('Unsupported image');
    return await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new Error('Upload a valid JPEG, PNG or WebP image up to 10 MB and 40 megapixels.');
  }
}

async function prepareSocialImage(buffer) {
  return sharp(buffer, { limitInputPixels: 40000000, failOn: 'error' })
    .resize(1200, 630, { fit: 'contain', background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer();
}

module.exports = { categories, productSchema, prepareImage, prepareSocialImage, isAmazonUrl };