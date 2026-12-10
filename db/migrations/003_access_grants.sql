CREATE TYPE access_level AS ENUM ('READ', 'WRITE', 'ADMIN');
CREATE TYPE access_effect AS ENUM ('ALLOW', 'DENY');
CREATE TYPE access_target_type AS ENUM ('GITHUB', 'SHAREPOINT', 'ONEDRIVE', 'TOMMY_USER');

CREATE TABLE IF NOT EXISTS access_github_targets (
  id text PRIMARY KEY,
  owner text NOT NULL,
  repository text,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS access_sharepoint_targets (
  id text PRIMARY KEY,
  tenant_id text,
  site_id text NOT NULL,
  drive_id text,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS access_onedrive_targets (
  id text PRIMARY KEY,
  tenant_id text,
  drive_id text NOT NULL,
  item_id text,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tommy_users (
  id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  email text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type access_target_type NOT NULL,
  target_id text NOT NULL,
  target_name text NOT NULL,
  access_level access_level NOT NULL,
  effect access_effect NOT NULL DEFAULT 'ALLOW',
  expires_at timestamptz,
  granted_by uuid NOT NULL REFERENCES users(id),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  revocation_reason text CHECK (length(revocation_reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS access_grants_subject_active_idx
  ON access_grants (subject_user_id, target_type, target_id)
  WHERE revoked_at IS NULL;

