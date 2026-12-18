-- Reconcile score weight constraints and add school_settings & results_publication_status tables

-- 1. Reconcile scores CA/Exam bounds (supporting configurable school weights e.g. 30/70 or 40/60)
ALTER TABLE scores DROP CONSTRAINT IF EXISTS scores_ca_score_check;
ALTER TABLE scores DROP CONSTRAINT IF EXISTS scores_exam_score_check;
ALTER TABLE scores DROP CONSTRAINT IF EXISTS scores_combined_total_check;

ALTER TABLE scores
  ADD CONSTRAINT scores_ca_score_check
  CHECK (ca_score IS NULL OR (ca_score >= 0 AND ca_score <= 100));

ALTER TABLE scores
  ADD CONSTRAINT scores_exam_score_check
  CHECK (exam_score IS NULL OR (exam_score >= 0 AND exam_score <= 100));

ALTER TABLE scores
  ADD CONSTRAINT scores_combined_total_check
  CHECK ((COALESCE(ca_score, 0) + COALESCE(exam_score, 0)) <= 100);

-- 2. School-level configuration overrides
CREATE TABLE IF NOT EXISTS school_settings (
  school_id UUID PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  grading_scheme TEXT NOT NULL DEFAULT 'default' CHECK (grading_scheme IN ('default', 'custom')),
  ca_weight INTEGER NOT NULL DEFAULT 40 CHECK (ca_weight >= 0 AND ca_weight <= 100),
  exam_weight INTEGER NOT NULL DEFAULT 60 CHECK (exam_weight >= 0 AND exam_weight <= 100),
  show_positions BOOLEAN NOT NULL DEFAULT TRUE,
  show_promotion_term3 BOOLEAN NOT NULL DEFAULT TRUE,
  report_template TEXT NOT NULL DEFAULT 'standard' CHECK (report_template IN ('standard', 'compact')),
  qr_verification BOOLEAN NOT NULL DEFAULT TRUE,
  enable_exports BOOLEAN NOT NULL DEFAULT TRUE,
  result_visibility TEXT NOT NULL DEFAULT 'parent_enabled' CHECK (result_visibility IN ('parent_enabled', 'published_only', 'restricted')),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT school_settings_weights_sum_100 CHECK (ca_weight + exam_weight = 100)
);

ALTER TABLE school_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins manage all school settings" ON school_settings;
CREATE POLICY "Super admins manage all school settings"
  ON school_settings
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'super_admin'
    )
  );

DROP POLICY IF EXISTS "School admins manage own school settings" ON school_settings;
CREATE POLICY "School admins manage own school settings"
  ON school_settings
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'school_admin'
        AND user_profiles.school_id = school_settings.school_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'school_admin'
        AND user_profiles.school_id = school_settings.school_id
    )
  );

DROP POLICY IF EXISTS "School members read own school settings" ON school_settings;
CREATE POLICY "School members read own school settings"
  ON school_settings
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.school_id = school_settings.school_id
    )
  );

-- 3. Results publication lifecycle per class and session
CREATE TABLE IF NOT EXISTS results_publication_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'locked', 'published')),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uniq_results_publication_session_class UNIQUE (session_id, class_id)
);

CREATE INDEX IF NOT EXISTS idx_results_publication_school_session
  ON results_publication_status(school_id, session_id);

ALTER TABLE results_publication_status ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins manage all results publication status" ON results_publication_status;
CREATE POLICY "Super admins manage all results publication status"
  ON results_publication_status
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'super_admin'
    )
  );

DROP POLICY IF EXISTS "School admins manage own results publication status" ON results_publication_status;
CREATE POLICY "School admins manage own results publication status"
  ON results_publication_status
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'school_admin'
        AND user_profiles.school_id = results_publication_status.school_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'school_admin'
        AND user_profiles.school_id = results_publication_status.school_id
    )
  );

DROP POLICY IF EXISTS "School members read own results publication status" ON results_publication_status;
CREATE POLICY "School members read own results publication status"
  ON results_publication_status
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.school_id = results_publication_status.school_id
    )
  );
