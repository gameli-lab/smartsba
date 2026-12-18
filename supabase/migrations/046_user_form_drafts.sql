CREATE TABLE IF NOT EXISTS public.user_form_drafts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  form_key TEXT NOT NULL CHECK (char_length(form_key) BETWEEN 1 AND 255),
  draft_data JSONB NOT NULL DEFAULT '{}'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  PRIMARY KEY (user_id, form_key)
);

CREATE INDEX IF NOT EXISTS idx_user_form_drafts_expiry
  ON public.user_form_drafts (expires_at);

ALTER TABLE public.user_form_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_form_drafts_select_own
  ON public.user_form_drafts
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY user_form_drafts_insert_own
  ON public.user_form_drafts
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY user_form_drafts_update_own
  ON public.user_form_drafts
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY user_form_drafts_delete_own
  ON public.user_form_drafts
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_form_drafts TO authenticated;

NOTIFY pgrst, 'reload schema';
