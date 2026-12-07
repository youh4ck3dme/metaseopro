-- Least-privilege follow-up to 0004_has_agency_plan_self_only.
-- service_role bypasses RLS and has no end-user auth.uid() context, so this
-- self-only helper always returns false for service_role. No application code
-- calls this RPC server-side; server code must query subscriptions directly.
-- Revoke the unnecessary grant without changing authenticated RLS policy use.
DO $migration$
BEGIN
  IF to_regprocedure('public.has_agency_plan(uuid)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.has_agency_plan(uuid) FROM service_role;
  END IF;
END
$migration$;
