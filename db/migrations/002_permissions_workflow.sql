ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'OWNER';

CREATE TABLE IF NOT EXISTS user_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission text NOT NULL,
  granted_by uuid REFERENCES users(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id, permission)
);

CREATE INDEX IF NOT EXISTS user_permissions_active_idx
  ON user_permissions (user_id, permission)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS job_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  item text NOT NULL CHECK (length(item) BETWEEN 1 AND 500),
  sort_order integer NOT NULL DEFAULT 0,
  completed boolean NOT NULL DEFAULT false,
  completed_by uuid REFERENCES users(id),
  completed_at timestamptz,
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS job_checklist_items_job_order_idx
  ON job_checklist_items (job_id, sort_order, created_at);

ALTER TABLE work_orders
  ADD COLUMN IF NOT EXISTS workflow_approved_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS workflow_approved_at timestamptz;
