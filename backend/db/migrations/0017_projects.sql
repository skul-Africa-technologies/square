CREATE SCHEMA IF NOT EXISTS projects;

CREATE TABLE IF NOT EXISTS projects.projects (
  id text PRIMARY KEY,
  asset_id text NOT NULL REFERENCES assets.assets(id) ON DELETE CASCADE,
  owner_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  status text NOT NULL CHECK (status IN ('idea','building','launched')),
  description text NOT NULL DEFAULT '',
  needs text[] NOT NULL DEFAULT '{}',
  roles_needed text[] NOT NULL DEFAULT '{}',
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS projects_asset_created_idx
  ON projects.projects(asset_id,created_at DESC)
  WHERE deleted_at IS NULL;
