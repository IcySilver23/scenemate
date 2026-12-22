-- Run this once in the Supabase SQL editor for an existing project.
-- The daily keep-alive workflow runs a real SELECT so Free-plan inactivity
-- pausing does not trigger. RLS has no policy for anon, so anon still gets no rows.
grant select on public.profiles to anon;
