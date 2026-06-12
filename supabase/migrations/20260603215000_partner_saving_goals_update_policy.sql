-- Create policy allowing accepted partners to update shared saving goals for contributions

create policy "Partners can update shared saving goals"
  on public.saving_goals for update
  using (
    is_shared = true 
    and public.are_users_partners(user_id, auth.uid())
  )
  with check (
    is_shared = true 
    and public.are_users_partners(user_id, auth.uid())
  );
