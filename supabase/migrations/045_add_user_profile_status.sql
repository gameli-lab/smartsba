ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';

CREATE INDEX IF NOT EXISTS idx_user_profiles_status
  ON public.user_profiles (status);

NOTIFY pgrst, 'reload schema';
