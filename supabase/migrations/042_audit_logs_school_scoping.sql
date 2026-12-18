-- Unify audit_logs schema and enforce per-school tenant isolation for school admins

ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS actor_role TEXT,
  ADD COLUMN IF NOT EXISTS action_type TEXT,
  ADD COLUMN IF NOT EXISTS entity_type TEXT,
  ADD COLUMN IF NOT EXISTS entity_id UUID,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_audit_logs_school_created
  ON audit_logs(school_id, created_at DESC);

-- Replace overly broad school_admin policy with strict school_id match
DROP POLICY IF EXISTS "School admins can read their school audit logs" ON audit_logs;

CREATE POLICY "School admins can read their school audit logs"
  ON audit_logs
  FOR SELECT
  TO authenticated
  USING (
    school_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.user_id = auth.uid()
        AND user_profiles.role = 'school_admin'
        AND user_profiles.school_id = audit_logs.school_id
    )
  );

-- Extend log_audit_action helper with optional p_school_id while keeping existing callers compatible
CREATE OR REPLACE FUNCTION log_audit_action(
  p_actor_user_id UUID,
  p_actor_role TEXT,
  p_action_type TEXT,
  p_entity_type TEXT,
  p_entity_id UUID DEFAULT NULL,
  p_metadata JSONB DEFAULT NULL,
  p_school_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_log_id UUID;
  v_school_id UUID;
BEGIN
  v_school_id := COALESCE(
    p_school_id,
    CASE
      WHEN p_metadata IS NOT NULL AND (p_metadata ? 'schoolId') AND (p_metadata->>'schoolId') ~* '^[0-9a-f-]{36}$'
        THEN (p_metadata->>'schoolId')::UUID
      WHEN p_metadata IS NOT NULL AND (p_metadata ? 'school_id') AND (p_metadata->>'school_id') ~* '^[0-9a-f-]{36}$'
        THEN (p_metadata->>'school_id')::UUID
      ELSE NULL
    END
  );

  INSERT INTO audit_logs (
    actor_user_id,
    actor_role,
    action_type,
    entity_type,
    entity_id,
    metadata,
    school_id
  ) VALUES (
    p_actor_user_id,
    p_actor_role,
    p_action_type,
    p_entity_type,
    p_entity_id,
    p_metadata,
    v_school_id
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;
