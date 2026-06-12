-- Upgrading the profiles select policy to use JWT claims instead of self-selecting profiles table to resolve the subtle RLS infinite recursion
drop policy if exists "Users view own or partner profiles" on public.profiles;

create policy "Users view own or partner profiles" on public.profiles
for select
using (
  id = auth.uid()
  or exists (
    select 1 from public.profile_shares
    where (sharer_id = public.profiles.id and (shared_with_user_id = auth.uid() or lower(shared_with_email) = lower(auth.jwt() ->> 'email')))
    or (sharer_id = auth.uid() and shared_with_user_id = public.profiles.id)
  )
);
