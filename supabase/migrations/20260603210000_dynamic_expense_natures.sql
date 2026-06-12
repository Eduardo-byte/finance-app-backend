-- Dynamic Expense Natures and Partner Sharing Policies

-- 1. Create expense_natures table
create table public.expense_natures (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  name text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(user_id, name)
);

-- Enable RLS
alter table public.expense_natures enable row level security;

-- 2. Create the partnership helper function
-- Checks if two users share any account with an accepted status.
create or replace function public.are_users_partners(user_id_1 uuid, user_id_2 uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.account_shares s
    join public.accounts a on s.account_id = a.id
    where (a.user_id = $1 and s.shared_with_user_id = $2 and s.status = 'accepted')
    or (a.user_id = $2 and s.shared_with_user_id = $1 and s.status = 'accepted')
  );
end;
$$ language plpgsql security definer;

-- 3. Setup RLS Policies for expense_natures
create policy "Users can manage own natures"
  on public.expense_natures for all
  using (auth.uid() = user_id);

create policy "Users can view partner natures"
  on public.expense_natures for select
  using (public.are_users_partners(user_id, auth.uid()));

-- 4. Update Categories RLS Policies
-- Users can select/view categories that belong to themselves OR their active partners
drop policy if exists "Users manage own categories" on public.categories;

create policy "Users can manage own categories"
  on public.categories for all
  using (auth.uid() = user_id);

create policy "Users can view partner categories"
  on public.categories for select
  using (public.are_users_partners(user_id, auth.uid()));

-- 5. Seeding logic for default natures
create or replace function public.seed_default_natures(target_user_id uuid)
returns void as $$
begin
  insert into public.expense_natures (user_id, name)
  values 
    (target_user_id, 'one-off'),
    (target_user_id, 'essential'),
    (target_user_id, 'extra'),
    (target_user_id, 'recurring'),
    (target_user_id, 'direct-debit'),
    (target_user_id, 'subscription')
  on conflict (user_id, name) do nothing;
end;
$$ language plpgsql security definer;

-- Update the handle_new_user trigger to seed default natures automatically on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email);
  
  -- Seed default natures
  perform public.seed_default_natures(new.id);
  
  return new;
end;
$$ language plpgsql security definer;

-- Seed default natures for all existing user profiles right now
do $$
declare
  r record;
begin
  for r in select id from public.profiles loop
    perform public.seed_default_natures(r.id);
  end loop;
end;
$$;
