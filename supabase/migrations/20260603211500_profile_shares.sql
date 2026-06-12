-- Create Profile Shares Table and policies for full App-level Sharing

-- 1. Create profile_shares table
create table public.profile_shares (
  id uuid default gen_random_uuid() primary key,
  sharer_id uuid references public.profiles(id) on delete cascade not null,
  shared_with_email text not null,
  shared_with_user_id uuid references public.profiles(id) on delete cascade,
  status text default 'pending' not null, -- 'pending', 'accepted'
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(sharer_id, shared_with_email)
);

-- Enable RLS
alter table public.profile_shares enable row level security;

-- 2. Setup RLS Policies for profile_shares
create policy "Users can manage own profile shares"
  on public.profile_shares for all
  using (auth.uid() = sharer_id);

create policy "Users can view profile shares sent to them"
  on public.profile_shares for select
  using (
    shared_with_user_id = auth.uid() 
    or 
    shared_with_email in (select email from public.profiles where id = auth.uid())
  );

-- 3. Create helper security definer functions to break RLS infinite recursion
create or replace function public.is_profile_shared_with_user(sharer_user_id uuid, viewer_user_id uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.profile_shares
    where profile_shares.sharer_id = $1
    and (
      profile_shares.shared_with_user_id = $2
      or 
      profile_shares.shared_with_email = (select email from public.profiles where id = $2)
    )
    and profile_shares.status = 'accepted'
  );
end;
$$ language plpgsql security definer;

-- Checks if two users are partners (either sharing their profile with the other)
create or replace function public.are_users_partners(user_id_1 uuid, user_id_2 uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.profile_shares
    where (profile_shares.sharer_id = $1 and profile_shares.shared_with_user_id = $2 and profile_shares.status = 'accepted')
    or (profile_shares.sharer_id = $2 and profile_shares.shared_with_user_id = $1 and profile_shares.status = 'accepted')
  );
end;
$$ language plpgsql security definer;

-- Checks if a user has access to a specific account (owns it OR the owner shares their profile with them)
create or replace function public.can_user_access_account(account_id uuid, user_id uuid)
returns boolean as $$
declare
  acc_owner_id uuid;
begin
  select accounts.user_id into acc_owner_id from public.accounts where id = account_id;
  if acc_owner_id is null then
    return false;
  end if;
  return acc_owner_id = user_id or public.is_profile_shared_with_user(acc_owner_id, user_id);
end;
$$ language plpgsql security definer;

-- 4. Update Trigger to link pending shares automatically when a profile is created
create or replace function public.link_profile_shares_on_signup()
returns trigger as $$
begin
  update public.profile_shares
  set shared_with_user_id = new.id
  where shared_with_email = new.email;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_profile_created_link_shares on public.profiles;
create trigger on_profile_created_link_shares
  after insert on public.profiles
  for each row execute procedure public.link_profile_shares_on_signup();

-- Link any existing user profiles to existing shares right now
update public.profile_shares s
set shared_with_user_id = p.id
from public.profiles p
where s.shared_with_email = p.email;

-- 5. Completely Re-architect RLS Policies for Accounts, Transactions, Categories, and Expense Natures to rely on profile_shares

-- ACCOUNTS RLS
drop policy if exists "Owners have full access to accounts" on public.accounts;
drop policy if exists "Shared users can view accounts" on public.accounts;

create policy "Owners have full access to accounts"
  on public.accounts for all
  using (user_id = auth.uid());

create policy "Shared users can view accounts"
  on public.accounts for select
  using (public.is_profile_shared_with_user(user_id, auth.uid()));

-- TRANSACTIONS RLS
drop policy if exists "Owners have full access to transactions" on public.transactions;
drop policy if exists "Shared users can view non-hidden transactions" on public.transactions;
drop policy if exists "Shared users can insert transactions into shared accounts" on public.transactions;

create policy "Owners have full access to transactions"
  on public.transactions for all
  using (user_id = auth.uid());

create policy "Shared users can view non-hidden transactions"
  on public.transactions for select
  using (
    (user_id = auth.uid() or public.is_profile_shared_with_user(user_id, auth.uid()))
    and is_hidden = false
  );

create policy "Shared users can insert transactions into shared accounts"
  on public.transactions for insert
  with check (
    user_id = auth.uid()
    and public.can_user_access_account(account_id, auth.uid())
  );

-- CATEGORIES RLS
drop policy if exists "Users can view partner categories" on public.categories;
create policy "Users can view partner categories"
  on public.categories for select
  using (public.are_users_partners(user_id, auth.uid()));

-- EXPENSE NATURES RLS
drop policy if exists "Users can view partner natures" on public.expense_natures;
create policy "Users can view partner natures"
  on public.expense_natures for select
  using (public.are_users_partners(user_id, auth.uid()));
