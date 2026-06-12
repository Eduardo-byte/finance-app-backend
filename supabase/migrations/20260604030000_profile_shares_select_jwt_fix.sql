-- Upgrading the profile_shares select policy to use JWT claims directly, completely removing recursive subqueries on profiles table
drop policy if exists "Users can view profile shares sent to them" on public.profile_shares;

create policy "Users can view profile shares sent to them"
  on public.profile_shares for select
  using (
    shared_with_user_id = auth.uid() 
    or 
    lower(shared_with_email) = lower(auth.jwt() ->> 'email')
  );
