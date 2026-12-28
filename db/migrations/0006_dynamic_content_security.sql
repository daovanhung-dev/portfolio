ALTER TABLE public.portfolio_content_entries
  DROP CONSTRAINT IF EXISTS portfolio_content_entries_content_type_check;

ALTER TABLE public.portfolio_content_entries
  ADD CONSTRAINT portfolio_content_entries_content_type_check
  CHECK (content_type IN (
    'profile', 'projects', 'experiences', 'cases', 'articles', 'capabilities', 'labs',
    'education', 'contact', 'ubuntu-server', 'evidence', 'repositories',
    'ubuntu-guides', 'site-copy', 'site-settings'
  ));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'portfolio_api_public') THEN
    CREATE ROLE portfolio_api_public NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'portfolio_api_admin') THEN
    CREATE ROLE portfolio_api_admin NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;

GRANT portfolio_api_public, portfolio_api_admin TO neondb_owner;

CREATE TABLE IF NOT EXISTS public.portfolio_content_items (
  content_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_type text NOT NULL CHECK (content_type IN (
    'profile', 'projects', 'experiences', 'cases', 'articles', 'capabilities', 'labs',
    'education', 'contact', 'ubuntu-server', 'evidence', 'repositories',
    'ubuntu-guides', 'site-copy', 'site-settings'
  )),
  original_slug text NOT NULL CHECK (original_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (content_type, original_slug),
  UNIQUE (content_type, content_id)
);

INSERT INTO public.portfolio_content_items (content_type, original_slug)
SELECT DISTINCT content_type, slug
FROM public.portfolio_content_entries
ON CONFLICT DO NOTHING;

ALTER TABLE public.portfolio_content_entries
  ADD COLUMN IF NOT EXISTS content_id uuid;

UPDATE public.portfolio_content_entries AS entry
SET content_id = item.content_id
FROM public.portfolio_content_items AS item
WHERE item.content_type = entry.content_type
  AND item.original_slug = entry.slug
  AND entry.content_id IS NULL
;

ALTER TABLE public.portfolio_content_entries
  ALTER COLUMN content_id SET NOT NULL;

ALTER TABLE public.portfolio_content_entries
  ADD CONSTRAINT portfolio_content_entries_content_item_fk
    FOREIGN KEY (content_type, content_id)
    REFERENCES public.portfolio_content_items (content_type, content_id),
  ADD CONSTRAINT portfolio_content_entries_content_locale_unique UNIQUE (content_id, locale);

CREATE INDEX IF NOT EXISTS portfolio_content_items_type_created_idx
  ON public.portfolio_content_items (content_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.portfolio_content_relations (
  source_content_id uuid NOT NULL REFERENCES public.portfolio_content_items(content_id) ON DELETE CASCADE,
  target_content_id uuid NOT NULL REFERENCES public.portfolio_content_items(content_id) ON DELETE RESTRICT,
  relation_type text NOT NULL CHECK (relation_type ~ '^[a-z][a-z0-9_-]{1,47}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_content_id, target_content_id, relation_type),
  CHECK (source_content_id <> target_content_id)
);

CREATE INDEX IF NOT EXISTS portfolio_content_relations_target_idx
  ON public.portfolio_content_relations (target_content_id, relation_type);

INSERT INTO public.portfolio_content_relations (source_content_id, target_content_id, relation_type)
SELECT DISTINCT source.content_id, target.content_id, relationship.relation_type
FROM public.portfolio_content_entries AS entry
JOIN public.portfolio_content_items AS source
  ON source.content_type = entry.content_type AND source.content_id = entry.content_id
CROSS JOIN LATERAL (
  SELECT 'cases'::text AS target_type, 'caseSlugs'::text AS field_key, 'case-slugs'::text AS relation_type
  WHERE entry.content_type = 'projects'
  UNION ALL
  SELECT 'projects', 'projectSlugs', 'project-slugs'
  WHERE entry.content_type IN ('experiences', 'cases', 'capabilities')
  UNION ALL
  SELECT 'projects', 'aboutProjectSlugs', 'about-project-slugs'
  WHERE entry.content_type = 'profile'
  UNION ALL
  SELECT 'cases', 'relatedCaseSlugs', 'related-case-slugs'
  WHERE entry.content_type = 'cases'
  UNION ALL
  SELECT 'evidence', 'evidenceIds', 'evidence-ids'
  WHERE entry.content_type IN ('profile', 'projects', 'experiences', 'cases', 'capabilities', 'labs', 'education', 'contact', 'ubuntu-guides')
  UNION ALL
  SELECT 'repositories', 'repositoryIds', 'repository-ids'
  WHERE entry.content_type = 'projects'
) AS relationship
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(entry.payload->relationship.field_key) = 'array'
    THEN entry.payload->relationship.field_key ELSE '[]'::jsonb END
) AS slug(value)
JOIN public.portfolio_content_items AS target
  ON target.content_type = relationship.target_type
JOIN public.portfolio_content_entries AS target_entry
  ON target_entry.content_id = target.content_id
  AND target_entry.content_type = target.content_type
  AND target_entry.slug = slug.value
  AND target_entry.locale = entry.locale
WHERE entry.locale = 'vi'
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.portfolio_taxonomies (
  taxonomy_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  taxonomy_type text NOT NULL CHECK (taxonomy_type IN ('category', 'tag', 'technology')),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  label text NOT NULL CHECK (length(trim(label)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (taxonomy_type, slug)
);

CREATE TABLE IF NOT EXISTS public.portfolio_content_taxonomies (
  content_id uuid NOT NULL REFERENCES public.portfolio_content_items(content_id) ON DELETE CASCADE,
  taxonomy_id uuid NOT NULL REFERENCES public.portfolio_taxonomies(taxonomy_id) ON DELETE CASCADE,
  field_key text NOT NULL DEFAULT 'tags',
  display_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (content_id, taxonomy_id, field_key)
);

CREATE INDEX IF NOT EXISTS portfolio_content_taxonomies_lookup_idx
  ON public.portfolio_content_taxonomies (taxonomy_id, display_order, content_id);

CREATE TABLE IF NOT EXISTS public.portfolio_route_redirects (
  redirect_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_path text NOT NULL UNIQUE CHECK (source_path LIKE '/%'),
  locale text NOT NULL CHECK (locale IN ('vi', 'en')),
  destination_path text NOT NULL CHECK (destination_path LIKE '/%'),
  content_id uuid REFERENCES public.portfolio_content_items(content_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.portfolio_admin_audit_log (
  audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id text NOT NULL,
  action text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_-]{1,47}$'),
  content_id uuid REFERENCES public.portfolio_content_items(content_id) ON DELETE SET NULL,
  content_type text,
  locale text CHECK (locale IS NULL OR locale IN ('vi', 'en')),
  summary text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS portfolio_admin_audit_log_recent_idx
  ON public.portfolio_admin_audit_log (created_at DESC, actor_user_id);

CREATE TABLE IF NOT EXISTS public.portfolio_import_jobs (
  import_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id text NOT NULL,
  source_format text NOT NULL CHECK (source_format IN ('markdown', 'xlsx')),
  content_type text NOT NULL CHECK (content_type IN (
    'profile', 'projects', 'experiences', 'cases', 'articles', 'capabilities', 'labs',
    'education', 'contact', 'ubuntu-server', 'evidence', 'repositories', 'ubuntu-guides',
    'site-copy', 'site-settings'
  )),
  status text NOT NULL CHECK (status IN ('preview', 'confirmed', 'completed', 'failed', 'cancelled')),
  row_count integer NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  result jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(result) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS portfolio_import_jobs_actor_recent_idx
  ON public.portfolio_import_jobs (actor_user_id, created_at DESC);

ALTER TABLE public.portfolio_media_assets
  ALTER COLUMN public_url DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS staging_object_key text,
  ADD COLUMN IF NOT EXISTS published_at timestamptz;

DO $$
DECLARE
  table_name text;
  protected_tables text[] := ARRAY[
    'portfolio_admins', 'portfolio_labs', 'portfolio_capabilities', 'portfolio_content_entries',
    'portfolio_content_revisions', 'portfolio_media_assets', 'portfolio_publications',
    'portfolio_schema_migrations', 'portfolio_content_items', 'portfolio_content_relations',
    'portfolio_taxonomies', 'portfolio_content_taxonomies', 'portfolio_route_redirects',
    'portfolio_admin_audit_log', 'portfolio_import_jobs'
  ];
BEGIN
  FOREACH table_name IN ARRAY protected_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    IF table_name <> 'portfolio_schema_migrations' THEN
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS portfolio_admin_access ON public.%I', table_name);
    EXECUTE format(
      'CREATE POLICY portfolio_admin_access ON public.%I TO portfolio_api_admin USING (true) WITH CHECK (true)',
      table_name
    );
  END LOOP;
END
$$;

CREATE POLICY portfolio_published_entries_read
  ON public.portfolio_content_entries
  FOR SELECT TO portfolio_api_public
  USING (published_payload IS NOT NULL AND deleted_at IS NULL);

CREATE POLICY portfolio_public_route_redirects_read
  ON public.portfolio_route_redirects
  FOR SELECT TO portfolio_api_public
  USING (
    content_id IS NULL OR EXISTS (
      SELECT 1 FROM public.portfolio_content_entries AS entry
      WHERE entry.content_id = portfolio_route_redirects.content_id
        AND entry.published_payload IS NOT NULL AND entry.deleted_at IS NULL
    )
  );

REVOKE ALL ON public.portfolio_admins, public.portfolio_labs, public.portfolio_capabilities,
  public.portfolio_content_entries, public.portfolio_content_revisions, public.portfolio_media_assets,
  public.portfolio_publications, public.portfolio_schema_migrations, public.portfolio_content_items,
  public.portfolio_content_relations, public.portfolio_taxonomies, public.portfolio_content_taxonomies,
  public.portfolio_route_redirects, public.portfolio_admin_audit_log, public.portfolio_import_jobs FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO portfolio_api_public, portfolio_api_admin;
GRANT SELECT ON public.portfolio_content_entries, public.portfolio_route_redirects TO portfolio_api_public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.portfolio_admins, public.portfolio_labs,
  public.portfolio_capabilities, public.portfolio_content_entries, public.portfolio_content_revisions,
  public.portfolio_media_assets, public.portfolio_publications, public.portfolio_schema_migrations,
  public.portfolio_content_items, public.portfolio_content_relations, public.portfolio_taxonomies,
  public.portfolio_content_taxonomies, public.portfolio_route_redirects,
  public.portfolio_admin_audit_log, public.portfolio_import_jobs TO portfolio_api_admin;
GRANT USAGE, SELECT ON SEQUENCE public.portfolio_content_revisions_revision_id_seq TO portfolio_api_admin;
GRANT USAGE, SELECT ON SEQUENCE public.portfolio_admin_audit_log_audit_id_seq TO portfolio_api_admin;

INSERT INTO public.portfolio_schema_migrations (id)
VALUES ('0006_dynamic_content_security')
ON CONFLICT (id) DO NOTHING;
