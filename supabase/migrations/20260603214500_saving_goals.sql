-- Create Saving Goals Table and collaborative policies

-- 1. Create saving_goals table
create table public.saving_goals (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  name text not null,
  target_amount numeric not null,
  current_amount numeric default 0 not null,
  target_date date,
  icon text,
  color text,
  is_shared boolean default false not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS
alter table public.saving_goals enable row level security;

-- 2. Setup RLS Policies for saving_goals
create policy "Users can manage own saving goals"
  on public.saving_goals for all
  using (auth.uid() = user_id);

create policy "Users can view shared partner saving goals"
  on public.saving_goals for select
  using (
    is_shared = true 
    and public.are_users_partners(user_id, auth.uid())
  );

-- 3. Seed some realistic goals/pots for existing profiles
do $$
declare
  r record;
begin
  for r in select id from public.profiles loop
    insert into public.saving_goals (user_id, name, target_amount, current_amount, target_date, icon, color, is_shared)
    values
      (r.id, 'Emergency Fund 🛡️', 5000, 1200, '2026-12-31', 'shield', '#10b981', false),
      (r.id, 'Holiday Portugal ✈️', 1500, 450, '2026-08-15', 'plane', '#f97316', true),
      (r.id, 'New Car Fund 🚗', 12000, 3000, '2027-06-30', 'car', '#8b5cf6', true)
    on conflict do nothing;
  end loop;
end;
$$;
