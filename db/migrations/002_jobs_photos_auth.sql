-- Additive migration: retain existing work_orders, appointments, users, and invoices.
-- New user roles remain compatible with existing ADMIN/CUSTOMER/TECHNICIAN rows.
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'OWNER';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'OFFICE';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash text;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE
    CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_reset_tokens_user_expiry_idx
  ON password_reset_tokens(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_tokens_expiry_idx
  ON password_reset_tokens(expires_at)
  WHERE used_at IS NULL;

-- Keep jobs as a distinct concept; existing work_orders and invoices are not renamed.
CREATE TABLE IF NOT EXISTS jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id),
  vehicle_id uuid REFERENCES vehicles(id) ON DELETE SET NULL,
  work_order_id uuid UNIQUE REFERENCES work_orders(id) ON DELETE SET NULL,
  assigned_technician_id uuid REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'scheduled',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_customer_created_idx
  ON jobs(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_technician_status_idx
  ON jobs(assigned_technician_id, status);

CREATE TABLE IF NOT EXISTS job_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  item text NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  completed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  notes text,
  sort_order integer NOT NULL DEFAULT 0,
  CONSTRAINT job_checklist_completion_consistency
    CHECK ((completed = false AND completed_at IS NULL) OR completed = true)
);
CREATE INDEX IF NOT EXISTS job_checklist_job_order_idx
  ON job_checklist_items(job_id, sort_order, id);

-- A small estimate parent makes approvals referentially safe while preserving the
-- existing invoice model and allowing estimates to be linked to new jobs.
CREATE TABLE IF NOT EXISTS estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES jobs(id) ON DELETE SET NULL,
  customer_id uuid NOT NULL REFERENCES customers(id),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'approved', 'rejected', 'converted', 'expired')),
  subtotal_cents integer NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  tax_cents integer NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  total_cents integer GENERATED ALWAYS AS (subtotal_cents + tax_cents) STORED,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimates_customer_created_idx
  ON estimates(customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS estimate_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estimate_id uuid NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
  customer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  typed_name text,
  note text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimate_approvals_estimate_created_idx
  ON estimate_approvals(estimate_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_queue (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'in_app')),
  template_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notification_queue_ready_idx
  ON notification_queue(available_at, id)
  WHERE status = 'queued';

DO $$ BEGIN
  CREATE TYPE photo_phase AS ENUM ('before', 'during', 'after');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS job_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  phase photo_phase NOT NULL,
  storage_name text UNIQUE NOT NULL,
  content_type text NOT NULL DEFAULT 'image/jpeg'
    CHECK (content_type = 'image/jpeg'),
  byte_size integer NOT NULL CHECK (byte_size > 0),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  caption text,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  retention_until timestamptz,
  CONSTRAINT job_photos_storage_name_format
    CHECK (storage_name ~ '^[0-9a-f-]{36}\.jpg$')
);
CREATE INDEX IF NOT EXISTS job_photos_job_created_idx
  ON job_photos(job_id, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS job_photos_retention_idx
  ON job_photos(retention_until)
  WHERE deleted_at IS NOT NULL;
