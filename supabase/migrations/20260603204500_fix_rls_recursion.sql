-- Fix infinite recursion in Row-Level Security (RLS) policies

-- 1. Create helper security definer functions to break infinite recursion
-- Security definer functions bypass RLS during execution, allowing secure querying across tables without triggering recursive policy evaluations.
create or replace function public.is_account_shared_with_user(account_id uuid, user_id uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.account_shares
    where account_shares.account_id = $1
    and account_shares.shared_with_user_id = $2
    and account_shares.status = 'accepted'
  );
end;
$$ language plpgsql security definer;

create or replace function public.is_account_owner(account_id uuid, user_id uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.accounts
    where accounts.id = $1
    and accounts.user_id = $2
  );
end;
$$ language plpgsql security definer;

-- 2. Drop and recreate policies for account_shares to use is_account_owner helper
drop policy if exists "Users can manage shares for their own accounts" on public.account_shares;
create policy "Users can manage shares for their own accounts"
  on public.account_shares for all
  using (public.is_account_owner(account_id, auth.uid()));

-- 3. Drop and recreate policies for accounts to use is_account_shared_with_user helper
drop policy if exists "Shared users can view accounts" on public.accounts;
create policy "Shared users can view accounts"
  on public.accounts for select
  using (public.is_account_shared_with_user(id, auth.uid()));

-- 4. Drop and recreate policies for transactions to use is_account_shared_with_user helper
drop policy if exists "Shared users can view non-hidden transactions" on public.transactions;
create policy "Shared users can view non-hidden transactions"
  on public.transactions for select
  using (
    public.is_account_shared_with_user(account_id, auth.uid())
    and is_hidden = false
  );

drop policy if exists "Shared users can insert transactions into shared accounts" on public.transactions;
create policy "Shared users can insert transactions into shared accounts"
  on public.transactions for insert
  with check (
    public.is_account_shared_with_user(account_id, auth.uid())
  );
