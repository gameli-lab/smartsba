-- Keep one teacher per class/subject/year while allowing multiple subjects
-- to be assigned to the same class in the same academic year.
ALTER TABLE public.teacher_assignments
  DROP CONSTRAINT IF EXISTS unique_teacher_subject_assignment;

ALTER TABLE public.teacher_assignments
  DROP CONSTRAINT IF EXISTS unique_class_teacher_per_class;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.teacher_assignments'::regclass
      AND conname = 'unique_class_subject_assignment'
  ) THEN
    ALTER TABLE public.teacher_assignments
      ADD CONSTRAINT unique_class_subject_assignment
      UNIQUE (class_id, subject_id, academic_year);
  END IF;
END;
$$;
