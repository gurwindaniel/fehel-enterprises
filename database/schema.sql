CREATE TABLE IF NOT EXISTS admins (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(50) NOT NULL CHECK (category IN ('Networking', 'Computer peripherals', 'Stationery', 'Baby products', 'Women cosmetics')),
  description VARCHAR(500) NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  image_data BYTEA,
  amazon_url TEXT NOT NULL DEFAULT '',
  link_type VARCHAR(16) NOT NULL DEFAULT 'none' CHECK (link_type IN ('none', 'affiliate', 'amazon')),
  price NUMERIC(12, 2) CHECK (price IS NULL OR price >= 0),
  original_price NUMERIC(12, 2) CHECK (original_price IS NULL OR (price IS NOT NULL AND original_price > price)),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inquiries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  company VARCHAR(120) NOT NULL DEFAULT '',
  message VARCHAR(2000) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
  sid VARCHAR NOT NULL PRIMARY KEY,
  sess JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS user_sessions_expire_idx ON user_sessions (expire);