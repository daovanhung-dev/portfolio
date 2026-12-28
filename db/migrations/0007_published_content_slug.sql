ALTER TABLE public.portfolio_content_entries
  ADD COLUMN IF NOT EXISTS published_slug text;

UPDATE public.portfolio_content_entries
SET published_slug = slug
WHERE published_payload IS NOT NULL AND published_slug IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'portfolio_content_entries_published_slug_check'
      AND conrelid = 'public.portfolio_content_entries'::regclass
  ) THEN
    ALTER TABLE public.portfolio_content_entries
      ADD CONSTRAINT portfolio_content_entries_published_slug_check
      CHECK (published_slug IS NULL OR published_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'portfolio_content_entries_published_slug_snapshot_check'
      AND conrelid = 'public.portfolio_content_entries'::regclass
  ) THEN
    ALTER TABLE public.portfolio_content_entries
      ADD CONSTRAINT portfolio_content_entries_published_slug_snapshot_check
      CHECK ((published_payload IS NULL AND published_slug IS NULL)
        OR (published_payload IS NOT NULL AND published_slug IS NOT NULL));
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS portfolio_content_published_slug_idx
  ON public.portfolio_content_entries (content_type, locale, published_slug)
  WHERE published_payload IS NOT NULL AND deleted_at IS NULL;

INSERT INTO public.portfolio_schema_migrations (id)
VALUES ('0007_published_content_slug')
ON CONFLICT (id) DO NOTHING;
