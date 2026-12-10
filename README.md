# Ultimate Detailing Solutions

Backend API starter for appointment scheduling, vehicles, work orders, jobs, checklists, estimates, invoicing, Stripe Checkout, audit logging, private job photos, and Docker-based deployment.

## Setup

1. Copy `.env.example` to `.env` and replace every placeholder. Never commit `.env` or live Stripe secrets.
2. Set `APP_URL` and `DOMAIN` to your HTTPS domain. Configure Stripe to send `checkout.session.completed` events to `https://<DOMAIN>/api/webhooks/stripe`.
3. Install dependencies with `npm install`.
4. Apply migrations with `npm run db:migrate` after PostgreSQL is available. The new migration is additive and leaves existing `work_orders`, invoices, appointments, and users intact.
5. Start locally with `npm start`, or deploy with `docker compose up --build -d`.

The API listens on port 3000. `GET /health` checks application/database availability. Run the test suite with `npm test`.

## Routes

- `GET /api/appointments/mine` — customer or technician appointments.
- `POST /api/appointments` — create an appointment; staff roles can supply `customerId`, customers are restricted to their own account.
- `GET /api/invoices/:id` — retrieve an invoice with paid and remaining totals, subject to ownership checks.
- `POST /api/invoices/:id/checkout` — create a Stripe Checkout session for the remaining invoice balance.
- `POST /api/webhooks/stripe` — verify and process Stripe's raw-body webhook idempotently.
- `POST /api/photos/jobs/:jobId/photos` — authenticated upload field `photo`, with `phase` (`before`, `during`, `after`) and optional `caption` fields. JPEG, PNG, and WebP inputs are decoded and normalized to JPEG; maximum upload size is 8 MiB.
- `GET /api/photos/:photoId` — authorized private image retrieval.
- `DELETE /api/photos/:photoId` — authorized soft delete.

Sessions use PostgreSQL-backed `express-session` storage. This starter still expects an external identity integration to establish `req.session.user`. `password_hash` and hashed, expiring password-reset token storage are prepared by migration, but password-reset delivery and account endpoints require that identity/email integration.

## Database and operations

Migrations are stored in `db/migrations`. The additive jobs migration adds `OWNER` and `OFFICE` roles while retaining `ADMIN`, `CUSTOMER`, and `TECHNICIAN`; introduces jobs linked optionally to existing work orders; and adds checklists, estimates/approvals, notification queue, reset-token storage, and job-photo metadata. Existing work orders are not automatically duplicated as jobs: application data should create or backfill jobs intentionally before switching workflows.

Photo bytes are kept outside the database in a private volume (`private_photos` in Compose); the database stores a random storage name, dimensions, byte size, and SHA-256 digest. The app normalizes images before storage and serves them only through authenticated, authorized routes. Back up the private volume together with PostgreSQL metadata. Do not mount it into Caddy or expose it as a static directory.

For production, use strong unique secrets, restrict database network access, store live Stripe keys in a secret manager, and ensure the webhook secret matches Stripe's endpoint configuration.
