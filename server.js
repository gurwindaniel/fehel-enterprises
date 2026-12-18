'use strict';

require('dotenv').config({ quiet: true });
const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const { z } = require('zod');
const multer = require('multer');
const { categories, productSchema, prepareImage, prepareSocialImage, isAmazonUrl } = require('./lib/products');

const app = express();
const production = process.env.NODE_ENV === 'production';
if (production && (!process.env.DATABASE_URL || !process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('Production requires DATABASE_URL and a SESSION_SECRET of at least 32 characters.');
}
const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;
if (pool) pool.on('error', (error) => console.error('Database pool error:', error.message));
const exampleProducts = [
  { name: 'Baby essentials', category: 'Baby products', description: 'Everyday essentials for your little one.', image_url: 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=800&q=80', price: '499.00', original_price: '699.00' },
  { name: 'Beauty essentials', category: 'Women cosmetics', description: 'Cosmetic essentials for your daily routine.', image_url: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=800&q=80', price: '299.00' },
  { name: 'Network switches', category: 'Networking', description: 'Connect devices across your workplace network.', image_url: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=800&q=80' },
  { name: 'Cables & connectivity', category: 'Networking', description: 'The essential connections behind reliable systems.', image_url: '' },
  { name: 'Computer accessories', category: 'Computer peripherals', description: 'Everyday peripherals for productive workspaces.', image_url: 'https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=800&q=80' },
  { name: 'Office stationery', category: 'Stationery', description: 'Practical supplies for the way your team works.', image_url: 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=800&q=80' }
];
const defaultSettings = {
  hero_title: 'Essentials for every day.',
  hero_description: 'Discover networking products, computer peripherals, stationery, baby products and cosmetics.',
  contact_email: '',
  contact_phone: '',
  location: 'Vettuvankeni, Pandiyan Nagar, Chennai 600115'
};

app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(helmet({ referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'https:', 'data:'], styleSrc: ["'self'", 'https://fonts.googleapis.com'], fontSrc: ["'self'", 'https://fonts.gstatic.com'], scriptSrc: ["'self'"], objectSrc: ["'none'"], upgradeInsecureRequests: production ? [] : null } } }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));
app.use(express.json({ limit: '16kb' }));
app.use('/assets', express.static(path.join(__dirname, 'public'), { maxAge: production ? '1d' : 0 }));
app.use('/icons', express.static(path.join(__dirname, 'node_modules/lucide-static/icons'), { maxAge: '7d' }));
const PgStore = connectPgSimple(session);
app.use(session({
  store: pool ? new PgStore({ pool, tableName: 'user_sessions', createTableIfMissing: false }) : undefined,
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: production, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 }
}));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });
const inquiryLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false });
const text = (max) => z.string().trim().min(1).max(max);
const inquirySchema = z.object({ name: text(120), email: z.email().max(254), company: z.string().trim().max(120), message: text(2000) });
const productUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 12, fieldSize: 16 * 1024, parts: 14 } }).single('image');

function productFailure(request, response, message, next) {
  if (request.path.startsWith('/api/')) return response.status(400).json({ error: message });
  const fields = ['name', 'category', 'description', 'image_url', 'image_source', 'amazon_url', 'link_type', 'price', 'original_price'];
  request.session.productDraft = Object.fromEntries(fields.filter((field) => typeof request.body?.[field] === 'string').map((field) => [field, request.body[field].slice(0, 2048)]));
  request.session.productDraftId = request.params.id || '';
  request.session.productError = message;
  request.session.save((error) => error ? next(error) : response.redirect('/admin?error=1#products'));
}

function parseUpload(request, response, next) {
  productUpload(request, response, (error) => {
    if (!error) return next();
    return productFailure(request, response, error.code === 'LIMIT_FILE_SIZE' ? 'The image exceeds the 10 MB limit. Choose a smaller image.' : 'The upload could not be processed. Choose one JPEG, PNG or WebP image.', next);
  });
}

function csrfToken(request) {
  if (!request.session.csrfToken) request.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return request.session.csrfToken;
}
function csrf(request, response, next) {
  const expected = request.session.csrfToken;
  const supplied = request.get('x-csrf-token') || request.body?._csrf;
  if (!expected || typeof supplied !== 'string' || !/^[a-f0-9]{64}$/.test(supplied) || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return response.status(403).send('Invalid or expired form token. Refresh the page and try again.');
  }
  next();
}
function requireAdmin(request, response, next) {
  if (request.session.adminId) return next();
  if (request.path.startsWith('/api/')) return response.status(401).json({ error: 'Authentication required' });
  response.redirect('/admin/login');
}
function requireDatabase(request, response, next) {
  if (!pool) return response.status(503).send('Database not configured. See the setup instructions.');
  next();
}
async function getSettings() {
  if (!pool) return defaultSettings;
  const result = await pool.query('SELECT key, value FROM site_settings');
  return { ...defaultSettings, ...Object.fromEntries(result.rows.map((row) => [row.key, row.value])) };
}
function regenerate(request) {
  return new Promise((resolve, reject) => request.session.regenerate((error) => error ? reject(error) : resolve()));
}
function validProductId(id) {
  return /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n;
}
function publicOrigin(request) {
  const configured = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL;
  if (configured) {
    try {
      const url = new URL(configured);
      if ((url.protocol === 'https:' || (!production && url.protocol === 'http:')) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return url.origin;
    } catch { return ''; }
    return '';
  }
  const host = request.get('host') || '';
  return !production && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) ? `${request.protocol}://${host}` : '';
}

app.use((request, response, next) => {
  response.locals.publicBase = publicOrigin(request);
  next();
});

app.get('/', async (request, response, next) => {
  try {
    const category = categories.includes(request.query.category) ? request.query.category : '';
    const settings = await getSettings();
    let products = exampleProducts;
    if (pool) {
      const result = await pool.query('SELECT id, name, category, description, image_url, amazon_url, link_type, price, original_price, image_data IS NOT NULL AS has_image FROM products WHERE is_active = TRUE ORDER BY id DESC');
      products = result.rows;
    }
    if (category) products = products.filter((product) => product.category === category);
    products = products.map((product) => ({ ...product, amazon_url: isAmazonUrl(product.amazon_url) ? product.amazon_url : '' }));
    response.render('index', { settings, products, categories, category, preview: !pool, csrf: csrfToken(request), sent: request.query.sent === '1', error: request.query.error === '1' });
  } catch (error) { next(error); }
});

app.get('/products/:id/image', requireDatabase, async (request, response, next) => {
  if (!/^\d+$/.test(request.params.id)) return response.sendStatus(400);
  try {
    const result = await pool.query('SELECT image_data FROM products WHERE id = $1 AND is_active = TRUE', [request.params.id]);
    if (!result.rows[0]?.image_data) return response.sendStatus(404);
    response.set('Cache-Control', 'no-cache').type('image/webp').send(result.rows[0].image_data);
  } catch (error) { next(error); }
});

app.get('/products/:id/social-image.jpg', requireDatabase, async (request, response, next) => {
  if (!validProductId(request.params.id)) return response.sendStatus(404);
  try {
    const result = await pool.query('SELECT image_data FROM products WHERE id = $1 AND is_active = TRUE', [request.params.id]);
    if (!result.rows[0]?.image_data) return response.sendStatus(404);
    response.set('Cache-Control', 'public, max-age=300').type('image/jpeg').send(await prepareSocialImage(result.rows[0].image_data));
  } catch (error) { next(error); }
});

app.get('/p/:id', requireDatabase, async (request, response, next) => {
  if (!validProductId(request.params.id)) return response.sendStatus(404);
  try {
    const result = await pool.query('SELECT id FROM products WHERE id = $1 AND is_active = TRUE', [request.params.id]);
    if (!result.rows[0]) return response.sendStatus(404);
    response.set('Cache-Control', 'no-store').redirect(302, `/products/${result.rows[0].id}`);
  } catch (error) { next(error); }
});

app.get('/products/:id', requireDatabase, async (request, response, next) => {
  if (!validProductId(request.params.id)) return response.status(404).render('error', { status: 404, message: 'Product not found.' });
  try {
    const result = await pool.query('SELECT id, name, category, description, image_url, amazon_url, link_type, price, original_price, image_data IS NOT NULL AS has_image FROM products WHERE id = $1 AND is_active = TRUE', [request.params.id]);
    if (!result.rows[0]) return response.status(404).render('error', { status: 404, message: 'Product not found.' });
    const product = result.rows[0];
    product.amazon_url = isAmazonUrl(product.amazon_url) ? product.amazon_url : '';
    const origin = publicOrigin(request);
    const pageUrl = origin ? `${origin}/products/${product.id}` : '';
    const imageUrl = product.has_image ? (origin ? `${origin}/products/${product.id}/social-image.jpg` : '') : (product.image_url || (origin ? `${origin}/assets/logo.jpg` : ''));
    response.render('product', { product, pageUrl, imageUrl, origin });
  } catch (error) { next(error); }
});

app.post('/inquiries', inquiryLimiter, csrf, requireDatabase, async (request, response, next) => {
  const parsed = inquirySchema.safeParse(request.body);
  if (!parsed.success) return response.redirect('/?error=1#contact');
  try {
    const { name, email, company, message } = parsed.data;
    await pool.query('INSERT INTO inquiries (name, email, company, message) VALUES ($1, $2, $3, $4)', [name, email, company, message]);
    response.redirect('/?sent=1#contact');
  } catch (error) { next(error); }
});

app.use(['/admin', '/api'], (request, response, next) => { response.set('Cache-Control', 'no-store'); next(); });
app.get('/api/csrf', (request, response) => response.json({ csrfToken: csrfToken(request) }));
app.get('/admin/login', (request, response) => response.render('login', { csrf: csrfToken(request), error: request.query.error === '1' }));
async function login(request, response, next) {
  const email = typeof request.body.email === 'string' ? request.body.email.trim().toLowerCase() : '';
  const password = typeof request.body.password === 'string' ? request.body.password : '';
  if (email.length > 254 || Buffer.byteLength(password, 'utf8') > 72) return response.status(400).send('Invalid credentials.');
  try {
    const result = await pool.query('SELECT id, password_hash FROM admins WHERE email = $1', [email]);
    const valid = await bcrypt.compare(password, result.rows[0]?.password_hash || '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6Ttx2U5Y/5MxWmY3NptfwS3t7jUoK');
    if (!result.rows[0] || !valid) {
      return request.path.startsWith('/api/') ? response.status(401).json({ error: 'Invalid credentials' }) : response.redirect('/admin/login?error=1');
    }
    await regenerate(request);
    request.session.adminId = result.rows[0].id;
    if (request.path.startsWith('/api/')) return response.json({ ok: true, csrfToken: csrfToken(request) });
    response.redirect('/admin');
  } catch (error) { next(error); }
}
app.post('/admin/login', loginLimiter, csrf, requireDatabase, login);
app.post('/api/login', loginLimiter, csrf, requireDatabase, login);
app.post('/admin/logout', csrf, requireAdmin, (request, response, next) => request.session.destroy((error) => error ? next(error) : response.redirect('/admin/login')));
app.post('/api/logout', csrf, requireAdmin, (request, response, next) => request.session.destroy((error) => error ? next(error) : response.json({ ok: true })));

app.get('/admin', requireAdmin, requireDatabase, async (request, response, next) => {
  try {
    const [products, inquiries, settings] = await Promise.all([
      pool.query('SELECT id, name, category, description, image_url, amazon_url, link_type, price, original_price, is_active, image_data IS NOT NULL AS has_image FROM products ORDER BY id DESC'),
      pool.query('SELECT * FROM inquiries ORDER BY created_at DESC LIMIT 100'),
      getSettings()
    ]);
    const productError = request.session.productError;
    const productDraft = request.session.productDraft;
    const productDraftId = request.session.productDraftId;
    delete request.session.productError;
    delete request.session.productDraft;
    delete request.session.productDraftId;
    response.render('admin', { products: products.rows, inquiries: inquiries.rows, settings, categories, csrf: csrfToken(request), error: request.query.error === '1', productError, productDraft, productDraftId });
  } catch (error) { next(error); }
});
async function saveProduct(request, response, next) {
  const api = request.path.startsWith('/api/');
  const editing = Boolean(request.params.id);
  const parsed = productSchema.safeParse(request.body);
  if ((editing && !/^\d+$/.test(request.params.id)) || !parsed.success) {
    const field = parsed.success ? '' : parsed.error.issues[0]?.path[0];
    const errors = { name: 'Enter a product name up to 120 characters.', category: 'Choose a valid product category.', description: 'Enter a product description up to 500 characters.', image_url: 'Enter a valid HTTPS image URL.', image_source: 'Choose a valid image option.', amazon_url: 'Enter a valid HTTPS Amazon product or affiliate link.', link_type: 'Choose a valid Amazon link type.', price: 'Enter a valid selling price with up to two decimal places.', original_price: 'Enter a valid original price greater than the selling price.' };
    const message = field === 'amazon_url' && parsed.error.issues[0]?.message.startsWith('Affiliate link is missing') ? parsed.error.issues[0].message : errors[field];
    return productFailure(request, response, message || 'Check the product details and try again.', next);
  }
  let image = null;
  if (request.file && (!parsed.data.image_source || parsed.data.image_source === 'upload')) {
    try { image = await prepareImage(request.file.buffer); } catch (error) {
      return productFailure(request, response, error.message, next);
    }
  }
  try {
    const { name, category, description, image_url, image_source, amazon_url, link_type, price, original_price } = parsed.data;
    if (image_source === 'upload' && !image) {
      if (!editing) return productFailure(request, response, 'Choose an image to upload.', next);
      const current = await pool.query('SELECT image_data IS NOT NULL AS has_image FROM products WHERE id = $1', [request.params.id]);
      if (!current.rowCount) return api ? response.status(404).json({ error: 'Product not found.' }) : response.sendStatus(404);
      if (!current.rows[0].has_image) return productFailure(request, response, 'Choose an image to upload.', next);
    }
    const values = [name, category, description, image_url, amazon_url, link_type, price, original_price, image];
    let result;
    if (editing) {
      const removeImage = image_source === 'url' || image_source === 'none' || request.body.remove_image === 'on' || request.body.remove_image === 'true' || request.body.remove_image === true;
      result = await pool.query('UPDATE products SET name = $1, category = $2, description = $3, image_url = $4, amazon_url = $5, link_type = $6, price = $7, original_price = $8, image_data = CASE WHEN $9::bytea IS NOT NULL THEN $9::bytea WHEN $10::boolean THEN NULL ELSE image_data END WHERE id = $11 RETURNING id', [...values, removeImage, request.params.id]);
      if (!result.rowCount) return api ? response.status(404).json({ error: 'Product not found.' }) : response.sendStatus(404);
    } else {
      result = await pool.query('INSERT INTO products (name, category, description, image_url, amazon_url, link_type, price, original_price, image_data) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id', values);
    }
    if (api) return response.status(editing ? 200 : 201).json({ id: result.rows[0].id });
    response.redirect('/admin#products');
  } catch (error) { next(error); }
}
app.post('/admin/products', requireAdmin, requireDatabase, parseUpload, csrf, saveProduct);
app.post('/admin/products/:id', requireAdmin, requireDatabase, parseUpload, csrf, saveProduct);
app.post('/admin/products/:id/delete', requireAdmin, csrf, requireDatabase, async (request, response, next) => {
  if (!/^\d+$/.test(request.params.id)) return response.sendStatus(400);
  try { await pool.query('DELETE FROM products WHERE id = $1', [request.params.id]); response.redirect('/admin#products'); } catch (error) { next(error); }
});
app.post('/admin/settings', requireAdmin, csrf, requireDatabase, async (request, response, next) => {
  const schema = z.object({ hero_title: text(120), hero_description: text(300), contact_email: z.union([z.literal(''), z.email().max(254)]), contact_phone: z.string().trim().max(50), location: z.string().trim().max(120) });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.redirect('/admin?error=1#settings');
  try {
    await pool.query('INSERT INTO site_settings (key, value) SELECT * FROM unnest($1::text[], $2::text[]) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [Object.keys(parsed.data), Object.values(parsed.data)]);
    response.redirect('/admin#settings');
  } catch (error) { next(error); }
});
app.post('/admin/inquiries/:id/delete', requireAdmin, csrf, requireDatabase, async (request, response, next) => {
  if (!/^\d+$/.test(request.params.id)) return response.sendStatus(400);
  try { await pool.query('DELETE FROM inquiries WHERE id = $1', [request.params.id]); response.redirect('/admin#inquiries'); } catch (error) { next(error); }
});

app.get('/api/products', requireAdmin, requireDatabase, async (request, response, next) => {
  try {
    const result = await pool.query('SELECT id, name, category, description, image_url, amazon_url, link_type, price, original_price, image_data IS NOT NULL AS has_image FROM products ORDER BY id DESC');
    response.json(result.rows);
  } catch (error) { next(error); }
});
app.post('/api/products', requireAdmin, csrf, requireDatabase, parseUpload, saveProduct);
app.put('/api/products/:id', requireAdmin, csrf, requireDatabase, parseUpload, saveProduct);
app.delete('/api/products/:id', requireAdmin, csrf, requireDatabase, async (request, response, next) => {
  if (!/^\d+$/.test(request.params.id)) return response.status(400).json({ error: 'Invalid product ID.' });
  try {
    const result = await pool.query('DELETE FROM products WHERE id = $1 RETURNING id', [request.params.id]);
    if (!result.rowCount) return response.status(404).json({ error: 'Product not found.' });
    response.json({ ok: true });
  } catch (error) { next(error); }
});

app.use((request, response) => response.status(404).render('error', { status: 404, message: 'Page not found.' }));
app.use((error, request, response, next) => {
  console.error(error);
  if (response.headersSent) return next(error);
  response.status(error.status === 400 ? 400 : 500).render('error', { status: error.status === 400 ? 400 : 500, message: 'Something went wrong. Please try again later.' });
});

if (require.main === module) app.listen(process.env.PORT || 3000, () => console.log(`Fehel Enterprises listening on port ${process.env.PORT || 3000}`));
module.exports = app;