ALTER TABLE public.portfolio_content_entries
  DROP CONSTRAINT IF EXISTS portfolio_content_entries_content_type_check;

ALTER TABLE public.portfolio_content_entries
  ADD CONSTRAINT portfolio_content_entries_content_type_check
  CHECK (content_type IN (
    'profile', 'projects', 'experiences', 'cases', 'capabilities', 'labs', 'education', 'contact',
    'ubuntu-server', 'evidence', 'repositories', 'ubuntu-guides', 'site-copy'
  ));

ALTER TABLE public.portfolio_content_entries
  ADD COLUMN IF NOT EXISTS published_payload jsonb,
  ADD COLUMN IF NOT EXISTS published_body_markdown text,
  ADD COLUMN IF NOT EXISTS published_body_document jsonb,
  ADD COLUMN IF NOT EXISTS published_body_format text,
  ADD COLUMN IF NOT EXISTS published_version integer,
  ADD COLUMN IF NOT EXISTS published_sort_order integer;

UPDATE public.portfolio_content_entries
SET published_payload = payload,
    published_body_markdown = body_markdown,
    published_body_document = body_document,
    published_body_format = body_format,
    published_version = version,
    published_sort_order = sort_order
WHERE status = 'published'
  AND deleted_at IS NULL
  AND published_payload IS NULL;

CREATE INDEX IF NOT EXISTS portfolio_content_published_snapshot_idx
  ON public.portfolio_content_entries (content_type, locale, published_sort_order, slug)
  WHERE published_payload IS NOT NULL AND deleted_at IS NULL;

INSERT INTO public.portfolio_schema_migrations (id)
VALUES ('0005_portfolio_full_content_cms')
ON CONFLICT (id) DO NOTHING;
