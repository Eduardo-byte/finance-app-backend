-- Allow recipients of invitations to update (accept) or delete (decline/unlink) profile_shares
drop policy if exists "Recipients can update invitation status" on public.profile_shares;
drop policy if exists "Recipients can delete invitations" on public.profile_shares;

create policy "Recipients can update invitation status"
  on public.profile_shares for update
  using (
    shared_with_user_id = auth.uid() 
    or 
    lower(shared_with_email) = lower(auth.jwt() ->> 'email')
  )
  with check (
    status in ('pending', 'accepted')
  );

create policy "Recipients can delete invitations"
  on public.profile_shares for delete
  using (
    shared_with_user_id = auth.uid() 
    or 
    lower(shared_with_email) = lower(auth.jwt() ->> 'email')
  );
