INSERT INTO public.portfolio_content_revisions (
  entry_id, version, payload, body_markdown, body_document, body_format, status, created_by, created_at
)
SELECT
  entry.entry_id, entry.version, entry.payload, entry.body_markdown, entry.body_document,
  entry.body_format, entry.status, entry.created_by, entry.created_at
FROM public.portfolio_content_entries AS entry
WHERE NOT EXISTS (
  SELECT 1 FROM public.portfolio_content_revisions AS revision
  WHERE revision.entry_id = entry.entry_id AND revision.version = entry.version
)
ON CONFLICT (entry_id, version) DO NOTHING;

INSERT INTO public.portfolio_schema_migrations (id)
VALUES ('0004_portfolio_initial_revisions')
ON CONFLICT (id) DO NOTHING;
