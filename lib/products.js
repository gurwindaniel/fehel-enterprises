'use strict';

const sharp = require('sharp');
const { z } = require('zod');

const categories = ['Baby products', 'Women cosmetics', 'Networking', 'Computer peripherals', 'Stationery'];
const amazonDomains = ['amazon.in', 'amazon.com', 'amazon.co.uk', 'amazon.ca', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.ae', 'amazon.sa', 'amazon.sg', 'amazon.com.au', 'amazon.co.jp', 'amazon.com.br', 'amazon.com.mx', 'amzn.to', 'amzn.in', 'a.co'];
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
const productSchema = z.object({
  name: text(120),
  category: z.enum(categories),
  description: text(500),
  image_url: httpsUrl.default(''),
  amazon_url: httpsUrl.default(''),
  link_type: z.enum(['none', 'affiliate', 'amazon']).default('none')
}).superRefine((product, context) => {
  if (product.link_type === 'none' && product.amazon_url) {
    context.addIssue({ code: 'custom', message: 'Select a link type for the Amazon URL.' });
  }
  if (product.link_type !== 'none') {
    if (!isAmazonUrl(product.amazon_url)) context.addIssue({ code: 'custom', message: 'Enter a valid HTTPS Amazon link.' });
  }
});

async function prepareImage(buffer) {
  try {
    const image = sharp(buffer, { limitInputPixels: 16000000, failOn: 'error' });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format) || metadata.pages > 1) throw new Error('Unsupported image');
    return await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new Error('Upload a valid JPEG, PNG or WebP image up to 4 MB and 16 megapixels.');
  }
}

module.exports = { categories, productSchema, prepareImage, isAmazonUrl };