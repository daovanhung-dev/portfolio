ALTER TABLE public.portfolio_labs
  ADD COLUMN IF NOT EXISTS title_en text,
  ADD COLUMN IF NOT EXISTS description_en text,
  ADD COLUMN IF NOT EXISTS body_markdown_en text;

ALTER TABLE public.portfolio_capabilities
  ADD COLUMN IF NOT EXISTS label_en text,
  ADD COLUMN IF NOT EXISTS description_en text;

CREATE TABLE IF NOT EXISTS public.portfolio_content_entries (
  entry_id text PRIMARY KEY CHECK (entry_id ~ '^[a-z][a-z0-9_-]{1,31}/[a-z0-9]+(?:-[a-z0-9]+)*/(?:vi|en)$'),
  content_type text NOT NULL CHECK (content_type IN ('profile', 'projects', 'experiences', 'cases', 'capabilities', 'labs', 'education', 'contact', 'ubuntu-server')),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  locale text NOT NULL DEFAULT 'vi' CHECK (locale IN ('vi', 'en')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  body_markdown text NOT NULL DEFAULT '',
  body_document jsonb,
  body_format text NOT NULL DEFAULT 'legacy-mdx' CHECK (body_format IN ('legacy-mdx', 'markdown', 'tiptap')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  sort_order integer NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  deleted_by text,
  published_at timestamptz,
  created_by text,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (content_type, slug, locale)
);

CREATE INDEX IF NOT EXISTS portfolio_content_public_idx
  ON public.portfolio_content_entries (content_type, locale, sort_order, slug)
  WHERE status = 'published' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.portfolio_content_revisions (
  revision_id bigserial PRIMARY KEY,
  entry_id text NOT NULL REFERENCES public.portfolio_content_entries(entry_id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  body_markdown text NOT NULL DEFAULT '',
  body_document jsonb,
  body_format text NOT NULL CHECK (body_format IN ('legacy-mdx', 'markdown', 'tiptap')),
  status text NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entry_id, version)
);

CREATE INDEX IF NOT EXISTS portfolio_content_revisions_history_idx
  ON public.portfolio_content_revisions (entry_id, version DESC);

CREATE TABLE IF NOT EXISTS public.portfolio_media_assets (
  media_id text PRIMARY KEY CHECK (media_id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  object_key text NOT NULL UNIQUE,
  public_url text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/avif', 'image/jpeg', 'image/png', 'image/webp', 'image/svg+xml')),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  width integer CHECK (width > 0),
  height integer CHECK (height > 0),
  alt_text text NOT NULL CHECK (length(trim(alt_text)) > 0),
  credit text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_by text,
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.portfolio_publications (
  publication_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  workflow_run_id bigint,
  workflow_url text,
  message text NOT NULL DEFAULT '',
  requested_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.portfolio_content_entries (
  entry_id, content_type, slug, locale, payload, body_markdown, body_format, status, sort_order, created_at, updated_at
)
SELECT 'labs/' || lab.id || '/vi', 'labs', lab.id, 'vi', jsonb_build_object(
  'id', lab.id,
  'title', lab.title,
  'titleEn', lab.title_en,
  'description', lab.description,
  'descriptionEn', lab.description_en,
  'topics', lab.topics,
  'evidenceIds', lab.evidence_ids,
  'state', lab.state,
  'limitations', lab.limitations,
  'writtenOn', lab.written_on
), lab.body_markdown, 'legacy-mdx', 'published', lab.sort_order, lab.created_at, lab.updated_at
FROM public.portfolio_labs AS lab
ON CONFLICT (entry_id) DO NOTHING;

INSERT INTO public.portfolio_content_entries (
  entry_id, content_type, slug, locale, payload, body_markdown, body_format, status, sort_order, created_at, updated_at
)
SELECT 'capabilities/' || capability.id || '/vi', 'capabilities', capability.id, 'vi', jsonb_build_object(
  'id', capability.id,
  'label', capability.label,
  'labelEn', capability.label_en,
  'description', capability.description,
  'descriptionEn', capability.description_en,
  'projectSlugs', capability.project_slugs,
  'evidenceIds', capability.evidence_ids,
  'state', capability.state
), capability.content, 'legacy-mdx', 'published', capability.sort_order, capability.created_at, capability.updated_at
FROM public.portfolio_capabilities AS capability
ON CONFLICT (entry_id) DO NOTHING;

UPDATE public.portfolio_content_entries AS entry
SET deleted_at = lab.deleted_at,
    status = CASE WHEN lab.deleted_at IS NULL THEN 'published' ELSE 'archived' END
FROM public.portfolio_labs AS lab
WHERE entry.entry_id = 'labs/' || lab.id || '/vi'
  AND lab.deleted_at IS NOT NULL;

UPDATE public.portfolio_content_entries AS entry
SET deleted_at = capability.deleted_at,
    status = CASE WHEN capability.deleted_at IS NULL THEN 'published' ELSE 'archived' END
FROM public.portfolio_capabilities AS capability
WHERE entry.entry_id = 'capabilities/' || capability.id || '/vi'
  AND capability.deleted_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.portfolio_schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.portfolio_schema_migrations (id)
VALUES ('0003_portfolio_cms')
ON CONFLICT (id) DO NOTHING;
