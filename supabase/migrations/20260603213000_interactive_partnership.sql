-- Interactive Partnership Trigger & Upgraded RLS Edit Policies

-- 1. Create a trigger on profile_shares to auto-populate shared_with_user_id on INSERT/UPDATE
create or replace function public.auto_populate_shared_user_id()
returns trigger as $$
begin
  if new.shared_with_user_id is null then
    select id into new.shared_with_user_id 
    from public.profiles 
    where email = new.shared_with_email;
  end if;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_profile_share_insert on public.profile_shares;
create trigger on_profile_share_insert
  before insert or update on public.profile_shares
  for each row execute procedure public.auto_populate_shared_user_id();

-- 2. Retroactively link user IDs for any existing shares right now
update public.profile_shares
set shared_with_user_id = p.id
from public.profiles p
where shared_with_email = p.email
and shared_with_user_id is null;

-- 3. Upgrade are_users_partners and can_user_access_account to be fully bidirectional
create or replace function public.are_users_partners(user_id_1 uuid, user_id_2 uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.profile_shares
    where (
      (profile_shares.sharer_id = $1 and profile_shares.shared_with_user_id = $2)
      or 
      (profile_shares.sharer_id = $2 and profile_shares.shared_with_user_id = $1)
    )
    and profile_shares.status = 'accepted'
  );
end;
$$ language plpgsql security definer;

create or replace function public.can_user_access_account(account_id uuid, user_id uuid)
returns boolean as $$
declare
  acc_owner_id uuid;
begin
  select accounts.user_id into acc_owner_id from public.accounts where id = account_id;
  if acc_owner_id is null then
    return false;
  end if;
  return acc_owner_id = user_id or public.are_users_partners(acc_owner_id, user_id);
end;
$$ language plpgsql security definer;

-- 4. Re-architect profile sharing viewer function to check the mutual partnership
create or replace function public.is_profile_shared_with_user(sharer_user_id uuid, viewer_user_id uuid)
returns boolean as $$
begin
  return public.are_users_partners(sharer_user_id, viewer_user_id);
end;
$$ language plpgsql security definer;

-- 5. Add transactional UPDATE & DELETE RLS policies so partners can edit and categorize transactions on linked accounts
drop policy if exists "Owners have full access to transactions" on public.transactions;
drop policy if exists "Shared users can view non-hidden transactions" on public.transactions;
drop policy if exists "Shared users can insert transactions into shared accounts" on public.transactions;
drop policy if exists "Partners can update transactions on shared accounts" on public.transactions;
drop policy if exists "Partners can delete transactions on shared accounts" on public.transactions;

-- Select policies
create policy "Users can view transactions if they have access to the account"
  on public.transactions for select
  using (
    (user_id = auth.uid() or public.can_user_access_account(account_id, auth.uid()))
    and is_hidden = false
  );

-- Insert policies
create policy "Users can insert transactions into accounts they have access to"
  on public.transactions for insert
  with check (
    user_id = auth.uid()
    and public.can_user_access_account(account_id, auth.uid())
  );

-- Update policies (allowing partners to edit categories, amounts, notes etc on joint accounts)
create policy "Users can update transactions on accounts they have access to"
  on public.transactions for update
  using (
    user_id = auth.uid() or public.can_user_access_account(account_id, auth.uid())
  )
  with check (
    public.can_user_access_account(account_id, auth.uid())
  );

-- Delete policies
create policy "Users can delete transactions on accounts they have access to"
  on public.transactions for delete
  using (
    user_id = auth.uid() or public.can_user_access_account(account_id, auth.uid())
  );
