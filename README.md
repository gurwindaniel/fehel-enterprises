# Fehel Enterprises

A wholesale distribution website for networking products, computer peripherals and stationery. Built with Node.js, Express, EJS and PostgreSQL. The website includes a product catalog, quote inquiries, and an administrator dashboard.

## Requirements

- Node.js 22 or newer and npm
- PostgreSQL, locally or from a cloud provider

## Local setup

1. Run `npm ci`.
2. Create the database. For a local PostgreSQL installation, run `psql -U postgres -f database/create-database.sql`. For managed PostgreSQL, create a database using your provider's console; it may already provide one.
3. Run `psql -U postgres -d fehel_enterprises -f database/schema.sql`, or run the contents of `database/schema.sql` against your cloud database using its SQL console. The database user needs permission to create tables and indexes. For a cloud database, use your provider's connection and TLS instructions.
4. Optionally run `database/sample-products.sql` once against the same database to add example products. These are illustrative, not an inventory. Replace them with your actual products and images through the dashboard. Running this script again adds duplicates.
5. Copy `.env.example` to `.env`. Set `DATABASE_URL` to your PostgreSQL connection URL. Generate a session secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and set `SESSION_SECRET` to the result. Keep `.env` private.
6. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`, then run `npm run create-admin`. Use a unique password of at least 12 characters and at most 72 UTF-8 bytes. The command creates the account or updates its password. Remove `ADMIN_PASSWORD` from `.env` after the command completes.
7. Run `npm start` and open `http://localhost:3000`. Sign in at `/admin/login` to add or edit products, update the homepage and contact details, and read inquiries. Inquiries are stored in the database; email notifications are not configured.

Without `DATABASE_URL`, the public site runs in preview mode with example categories. Login and inquiries require a configured database. The sample images are illustrative and should be replaced with images you have permission to use.

## Existing Database Upgrade

Before starting the updated application against an existing installation, run `database/upgrade-products.sql` on the existing application database. The script keeps existing products, adds the Amazon and image columns, expands the category constraint, and updates the address to Vettuvankeni, Pandiyan Nagar, Chennai 600115. It is safe to run again. Back up the database before applying schema changes.

In the admin dashboard, choose an Amazon link type for each product: **My Amazon product**, **Affiliate link**, or **No Amazon link**. Paste your own HTTPS Amazon listing or affiliate link. The site labels affiliate links and shows an Amazon Associate disclosure. You are responsible for enrollment, qualifying disclosures and compliance with Amazon's current terms and local laws. Use only product images you have permission to publish.

Run `database/upgrade-pricing.sql` on an existing application database before using the version with pricing. In the product editor, choose **Upload image**, **Image URL**, or **No image**. Uploads accept JPEG, PNG or WebP (maximum 10 MB and 40 megapixels); they are converted to WebP and stored in PostgreSQL. Image URLs must be direct HTTPS links to images. Switching sources replaces the previous image. Database storage and backup requirements grow with uploaded images.

Add an optional selling price and higher original price in INR for your own products. Manually entered prices are hidden on Amazon-linked listings because this application does not retrieve Amazon prices through an approved API. Your own products can be listed with no Amazon link and customers can contact you to enquire.

## Sharing Products

Every active product has a Fehel page at `/products/:id`. Use the share icon in the catalog or **Copy product link** inside the product editor to share it on Facebook or WhatsApp. The visitor sees the product page and must choose **Shop on Amazon** to follow the exact stored Amazon URL; links do not automatically redirect to Amazon. Affiliate listings show a disclosure. Direct website products show their price and an enquiry button. Product pages include social-preview metadata where a public HTTPS origin is configured. Set `PUBLIC_BASE_URL` to your public website origin, for example `https://shop.example.com`; Render's `RENDER_EXTERNAL_URL` is used as a fallback. Localhost links work only on your own computer.

Use Amazon-generated affiliate links with your own Associates tag. Full Amazon affiliate URLs must contain a `tag`; Amazon short links cannot be verified locally. Ensure your Fehel site and social channels are approved for your Associates account, include disclosures when required, and use only images you have rights to publish. Amazon determines qualification and commissions; this application cannot guarantee either. Review the current [Amazon India linking requirements](https://affiliate-program.amazon.in/help/operating/linking) and [operating agreement](https://affiliate-program.amazon.in/help/operating/agreement).

## Login API

The API uses the same server-side session and CSRF protection as the dashboard. First request `GET /api/csrf`, retaining the session cookie. Send a JSON `POST /api/login` containing `email` and `password`, the cookie, and the token in the `X-CSRF-Token` header. On success the response contains `ok` and a new `csrfToken`; retain the new session cookie and use the new token for subsequent state-changing requests. `POST /api/logout` requires that cookie and token. Login is rate limited. The API does not issue bearer tokens.

Authenticated product endpoints are `GET /api/products`, `POST /api/products`, `PUT /api/products/:id`, and `DELETE /api/products/:id`. Send the session cookie with every request and `X-CSRF-Token` with every write. POST and PUT accept JSON or multipart form data with `name`, `category`, `description`, optional `image_source` (`upload`, `url`, or `none`), `image_url`, `amazon_url`, `link_type` (`none`, `amazon`, or `affiliate`), `price`, and `original_price` (INR, maximum two decimal places). Original price must be greater than selling price. An Amazon URL with no link type is treated as an affiliate link. For uploads, use multipart form data and send the file in the `image` field. With `image_source=upload`, an existing upload is kept when no new file is provided; with `url` or `none`, the previous upload is removed. Omitting `image_source` retains the earlier API behavior. Only HTTPS Amazon links are accepted. Product images are served at `GET /products/:id/image`.

## Production

- Set `NODE_ENV=production`, `DATABASE_URL`, and a strong, random `SESSION_SECRET` of at least 32 characters. Production will not start without these.
- Serve the application over HTTPS. Secure cookies require HTTPS; set `TRUST_PROXY=1` only if exactly one trusted reverse proxy terminates TLS before the app. Follow your cloud provider's PostgreSQL TLS and certificate requirements; never disable certificate verification.
- Apply the schema before starting the application, configure backups, restrict database access, and keep secrets in the hosting provider's secret manager. Set `PORT` if required by the host.
- Rate limits use process memory. For multiple instances or restarts, configure a shared rate-limit store and edge protections before production use. Review authorization, monitoring, privacy requirements, dependencies and security regularly. No software or dependency audit can guarantee zero vulnerabilities.
- The site uses Google Fonts and illustrative remote images; replace or self-host assets as appropriate for your privacy and licensing requirements.

## Checks

Run `npm test` for the preview, product validation, image processing, and request-protection tests, and `npm audit --omit=dev` for known production dependency advisories. To include the database-backed integration test, set `TEST_DATABASE_URL` to a PostgreSQL connection with permission to create schemas. The test creates a uniquely named schema and deletes only that schema afterward; use a test database when possible.