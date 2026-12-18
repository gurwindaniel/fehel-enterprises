BEGIN;

ALTER TABLE products ADD COLUMN IF NOT EXISTS image_data BYTEA;
ALTER TABLE products ADD COLUMN IF NOT EXISTS amazon_url TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS link_type VARCHAR(16) NOT NULL DEFAULT 'none';

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_category_check;
ALTER TABLE products ADD CONSTRAINT products_category_check
  CHECK (category IN ('Networking', 'Computer peripherals', 'Stationery', 'Baby products', 'Women cosmetics'));

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_link_type_check;
ALTER TABLE products ADD CONSTRAINT products_link_type_check
  CHECK (link_type IN ('none', 'affiliate', 'amazon'));

INSERT INTO site_settings (key, value)
VALUES ('location', 'Vettuvankeni, Pandiyan Nagar, Chennai 600115')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

UPDATE site_settings
SET value = 'Discover networking products, computer peripherals, stationery, baby products and cosmetics.'
WHERE key = 'hero_description'
  AND value = 'Your wholesale source for networking products, computer peripherals and everyday office essentials.';

UPDATE site_settings
SET value = 'Essentials for every day.'
WHERE key = 'hero_title'
  AND value = 'Connections that keep business moving.';

COMMIT;