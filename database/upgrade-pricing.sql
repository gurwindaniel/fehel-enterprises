BEGIN;

ALTER TABLE products ADD COLUMN IF NOT EXISTS price NUMERIC(12, 2);
ALTER TABLE products ADD COLUMN IF NOT EXISTS original_price NUMERIC(12, 2);

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_price_check;
ALTER TABLE products ADD CONSTRAINT products_price_check CHECK (price IS NULL OR price >= 0);

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_original_price_check;
ALTER TABLE products ADD CONSTRAINT products_original_price_check
  CHECK (original_price IS NULL OR (price IS NOT NULL AND original_price > price));

COMMIT;