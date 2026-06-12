-- Fix profiles RLS select policy to allow partners/inviters to view each other's profiles (especially emails)
drop policy if exists "Users view own profile" on public.profiles;

create policy "Users view own or partner profiles" on public.profiles
for select
using (
  id = auth.uid()
  or exists (
    select 1 from public.profile_shares
    where (sharer_id = public.profiles.id and (shared_with_user_id = auth.uid() or shared_with_email = (select email from public.profiles where id = auth.uid())))
    or (sharer_id = auth.uid() and shared_with_user_id = public.profiles.id)
  )
);
