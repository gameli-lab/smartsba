-- Atomic academic session switching RPC (relies on partial unique index from migration 021)

CREATE UNIQUE INDEX IF NOT EXISTS unique_current_session_per_school_true
  ON academic_sessions (school_id)
  WHERE is_current = TRUE;

CREATE OR REPLACE FUNCTION set_current_academic_session(
  p_school_id UUID,
  p_session_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_found UUID;
BEGIN
  SELECT id
  INTO v_found
  FROM academic_sessions
  WHERE id = p_session_id
    AND school_id = p_school_id
  FOR UPDATE;

  IF v_found IS NULL THEN
    RAISE EXCEPTION 'Academic session not found for school';
  END IF;

  -- Lock and clear any previously current session for this school within the same transaction
  UPDATE academic_sessions
  SET is_current = FALSE,
      updated_at = NOW()
  WHERE school_id = p_school_id
    AND is_current = TRUE
    AND id <> p_session_id;

  UPDATE academic_sessions
  SET is_current = TRUE,
      updated_at = NOW()
  WHERE id = p_session_id
    AND school_id = p_school_id;
END;
$$;
