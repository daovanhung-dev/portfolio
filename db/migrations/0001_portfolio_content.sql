CREATE TABLE IF NOT EXISTS public.portfolio_labs (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  description text NOT NULL CHECK (length(trim(description)) > 0),
  topics text[] NOT NULL DEFAULT ARRAY[]::text[],
  evidence_ids text[] NOT NULL CHECK (cardinality(evidence_ids) > 0),
  state text NOT NULL CHECK (state IN ('learning', 'source-only', 'planned')),
  limitations text[] NOT NULL CHECK (cardinality(limitations) > 0),
  body_markdown text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS portfolio_labs_public_order_idx
  ON public.portfolio_labs (sort_order, title)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.portfolio_capabilities (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  label text NOT NULL CHECK (length(trim(label)) > 0),
  description text NOT NULL CHECK (length(trim(description)) > 0),
  project_slugs text[] NOT NULL DEFAULT ARRAY[]::text[],
  evidence_ids text[] NOT NULL CHECK (cardinality(evidence_ids) > 0),
  state text NOT NULL CHECK (state IN (
    'implemented', 'partial', 'placeholder', 'source-only', 'design',
    'deployed-verified', 'historical'
  )),
  sort_order integer NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS portfolio_capabilities_public_order_idx
  ON public.portfolio_capabilities (sort_order, label)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.portfolio_admins (
  auth_user_id text PRIMARY KEY CHECK (length(trim(auth_user_id)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
