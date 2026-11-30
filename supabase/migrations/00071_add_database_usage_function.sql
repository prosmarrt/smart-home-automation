-- Database usage report for the admin "Database Usage" / "Remaining Limit" buttons.
-- Returns the real size of the database, the size of every public table and the size of stored files.
-- Admin only (same is_admin() helper used by the rest of the app).

CREATE OR REPLACE FUNCTION get_database_usage()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_db_bytes bigint;
  v_tables jsonb;
  v_storage_bytes bigint := 0;
BEGIN
  IF NOT is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only admins can read database usage';
  END IF;

  v_db_bytes := pg_database_size(current_database());

  SELECT COALESCE(jsonb_agg(t ORDER BY t.total_bytes DESC), '[]'::jsonb)
  INTO v_tables
  FROM (
    SELECT
      c.relname::text AS name,
      pg_total_relation_size(c.oid) AS total_bytes,
      GREATEST(c.reltuples, 0)::bigint AS approx_rows
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  ) t;

  -- uploaded files (not part of the 500 MB database quota on Supabase, shown for information)
  BEGIN
    EXECUTE 'SELECT COALESCE(SUM((metadata->>''size'')::bigint), 0) FROM storage.objects'
    INTO v_storage_bytes;
  EXCEPTION WHEN OTHERS THEN
    v_storage_bytes := 0;
  END;

  RETURN jsonb_build_object(
    'database_bytes', v_db_bytes,
    'storage_bytes', v_storage_bytes,
    'tables', v_tables,
    'checked_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION get_database_usage() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_database_usage() TO authenticated;
