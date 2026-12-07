-- Least-privilege follow-up to 20261117180000_has_agency_plan_self_only.
-- service_role bypasses RLS and has no end-user auth.uid() context, so this
-- self-only helper always returns false for service_role. Server code must
-- query public.subscriptions directly; authenticated RLS policy use is retained.
DO $migration$
BEGIN
  IF to_regprocedure('public.has_agency_plan(uuid)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.has_agency_plan(uuid) FROM service_role;
  END IF;
END
$migration$;
