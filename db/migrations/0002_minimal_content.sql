ALTER TABLE public.portfolio_labs
  ADD COLUMN IF NOT EXISTS written_on date,
  ALTER COLUMN topics SET DEFAULT ARRAY[]::text[],
  ALTER COLUMN evidence_ids SET DEFAULT ARRAY[]::text[],
  ALTER COLUMN limitations SET DEFAULT ARRAY[]::text[];

ALTER TABLE public.portfolio_labs
  DROP CONSTRAINT IF EXISTS portfolio_labs_evidence_ids_check,
  DROP CONSTRAINT IF EXISTS portfolio_labs_limitations_check;

UPDATE public.portfolio_labs
SET written_on = (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
WHERE written_on IS NULL;

ALTER TABLE public.portfolio_labs
  ALTER COLUMN written_on SET DEFAULT (timezone('Asia/Ho_Chi_Minh', now()))::date,
  ALTER COLUMN written_on SET NOT NULL;

ALTER TABLE public.portfolio_capabilities
  ADD COLUMN IF NOT EXISTS content text,
  ADD COLUMN IF NOT EXISTS written_on date,
  ALTER COLUMN project_slugs SET DEFAULT ARRAY[]::text[],
  ALTER COLUMN evidence_ids SET DEFAULT ARRAY[]::text[];

ALTER TABLE public.portfolio_capabilities
  DROP CONSTRAINT IF EXISTS portfolio_capabilities_evidence_ids_check;

UPDATE public.portfolio_capabilities
SET content = description,
    written_on = (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
WHERE content IS NULL OR written_on IS NULL;

ALTER TABLE public.portfolio_capabilities
  ALTER COLUMN content SET NOT NULL,
  ALTER COLUMN written_on SET DEFAULT (timezone('Asia/Ho_Chi_Minh', now()))::date,
  ALTER COLUMN written_on SET NOT NULL;
