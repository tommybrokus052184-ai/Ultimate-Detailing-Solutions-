# Ultimate Detailing Solutions

Backend starter for appointment scheduling, vehicles, work orders, invoicing, Stripe Checkout, payment webhooks, audit logging, and Docker-based deployment.

## Setup

1. Copy `.env.example` to `.env` and replace every placeholder. Never commit `.env` or live Stripe secrets.
2. Set `APP_URL` and `DOMAIN` to your actual HTTPS domain. Configure Stripe to send `checkout.session.completed` events to `https://<DOMAIN>/api/webhooks/stripe`.
3. Install dependencies with `npm install`.
4. Apply the initial database schema with `npm run db:migrate` after PostgreSQL is available.
5. Start locally with `npm start`, or deploy with `docker compose up --build -d`.

The API listens on port 3000. `GET /health` checks application/database availability.

## Routes

- `GET /api/appointments/mine` — customer or technician's appointments.
- `POST /api/appointments` — create an appointment; request JSON includes `technicianId`, `startAt`, and `endAt`. Customers use their session's `customerId`; administrators must also send `customerId`. Time conflicts use the half-open interval rule `existing start < requested end AND existing end > requested start`, guarded by a per-technician transaction lock.
- `GET /api/invoices/:id` — retrieve an invoice and paid/balance totals, subject to ownership checks.
- `POST /api/invoices/:id/checkout` — create a Stripe Checkout session for the remaining invoice balance.
- `POST /api/webhooks/stripe` — verify and process Stripe's raw-body webhook, idempotently.
 - `GET /api/admin/access/grants` — list active GitHub, SharePoint, OneDrive, and Tommy user grants (OWNER/ADMIN).
 - `POST /api/admin/access/grants` — create an allow or explicit-deny grant with optional expiration (OWNER/ADMIN).
 - `DELETE /api/admin/access/grants/:id` — revoke a grant and write an audit record (OWNER/ADMIN).

Sessions use PostgreSQL-backed `express-session` storage. This starter deliberately does not implement a login/identity provider; your authentication integration must establish `req.session.user` with `id`, `role` (`CUSTOMER`, `TECHNICIAN`, or `ADMIN`), and, for customers, `customerId`. Until that is integrated, protected routes return 401.

## Database and operations

The initial migration creates the supporting customers, users, appointments, vehicles, work orders, invoices, payments, and audit-log tables, plus invoice and appointment status types and Stripe webhook idempotency storage. Apply migrations once and verify your database before attempting to rerun them. Database migrations should be backed up and run as a deployment step, not automatically on every app start.

For production, use strong unique secrets, restrict database network access, use Stripe live keys only in the production secret store, and ensure the webhook secret matches Stripe's endpoint configuration. Caddy obtains TLS certificates for `DOMAIN`; DNS must point to the host and ports 80/443 must be reachable.
