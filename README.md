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

## Login API

The API uses the same server-side session and CSRF protection as the dashboard. First request `GET /api/csrf`, retaining the session cookie. Send a JSON `POST /api/login` containing `email` and `password`, the cookie, and the token in the `X-CSRF-Token` header. On success the response contains `ok` and a new `csrfToken`; retain the new session cookie and use the new token for subsequent state-changing requests. `POST /api/logout` requires that cookie and token. Login is rate limited. The API does not issue bearer tokens.

## Production

- Set `NODE_ENV=production`, `DATABASE_URL`, and a strong, random `SESSION_SECRET` of at least 32 characters. Production will not start without these.
- Serve the application over HTTPS. Secure cookies require HTTPS; set `TRUST_PROXY=1` only if exactly one trusted reverse proxy terminates TLS before the app. Follow your cloud provider's PostgreSQL TLS and certificate requirements; never disable certificate verification.
- Apply the schema before starting the application, configure backups, restrict database access, and keep secrets in the hosting provider's secret manager. Set `PORT` if required by the host.
- Rate limits use process memory. For multiple instances or restarts, configure a shared rate-limit store and edge protections before production use. Review authorization, monitoring, privacy requirements, dependencies and security regularly. No software or dependency audit can guarantee zero vulnerabilities.
- The site uses Google Fonts and illustrative remote images; replace or self-host assets as appropriate for your privacy and licensing requirements.

## Checks

Run `npm test` for the preview and request-protection tests and `npm audit --omit=dev` for known production dependency advisories. Database-backed integration tests require a configured PostgreSQL environment and are not included in the preview tests.