'use strict';

require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const { z } = require('zod');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!process.env.DATABASE_URL || !z.email().safeParse(email).success || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Set DATABASE_URL, a valid ADMIN_EMAIL, and ADMIN_PASSWORD of at least 12 characters and at most 72 UTF-8 bytes.');
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const hash = await bcrypt.hash(password, 12);
    await pool.query('INSERT INTO admins (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash', [email, hash]);
    console.log('Administrator created or password updated. Remove ADMIN_PASSWORD from your environment.');
  } finally { await pool.end(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });