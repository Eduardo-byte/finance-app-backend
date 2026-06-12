-- Milestone 2: Sharing and Recurring Expenses

-- 1. Add privacy flag to transactions
alter table public.transactions add column is_hidden boolean default false not null;

-- 2. Account Sharing table
create table public.account_shares (
  id uuid default gen_random_uuid() primary key,
  account_id uuid references public.accounts(id) on delete cascade not null,
  shared_with_email text not null,
  shared_with_user_id uuid references public.profiles(id) on delete cascade,
  status text default 'pending' not null, -- 'pending', 'accepted'
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(account_id, shared_with_email)
);

-- 3. Recurring Transactions table
create table public.recurring_transactions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  account_id uuid references public.accounts(id) on delete cascade not null,
  category_id uuid references public.categories(id) on delete set null,
  amount numeric not null,
  type text not null, -- 'income' or 'expense'
  expense_nature text default 'recurring' not null,
  note text,
  frequency text not null, -- 'daily', 'weekly', 'monthly', 'yearly'
  next_run_date date not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS
alter table public.account_shares enable row level security;
alter table public.recurring_transactions enable row level security;

-- RLS Policies for account_shares
create policy "Users can manage shares for their own accounts"
  on account_shares for all
  using (exists (
    select 1 from accounts where id = account_shares.account_id and user_id = auth.uid()
  ));

create policy "Users can see shares sent to them"
  on account_shares for select
  using (
    shared_with_user_id = auth.uid() 
    or 
    shared_with_email in (select email from profiles where id = auth.uid())
  );

-- RLS Policies for recurring_transactions
create policy "Users can manage their own recurring transactions"
  on recurring_transactions for all
  using (user_id = auth.uid());

-- UPDATING RLS for accounts
drop policy if exists "Users manage own accounts" on accounts;

create policy "Owners have full access to accounts"
  on accounts for all
  using (user_id = auth.uid());

create policy "Shared users can view accounts"
  on accounts for select
  using (exists (
    select 1 from account_shares 
    where account_id = accounts.id 
    and shared_with_user_id = auth.uid()
    and status = 'accepted'
  ));

-- UPDATING RLS for transactions
drop policy if exists "Users manage own transactions" on transactions;

create policy "Owners have full access to transactions"
  on transactions for all
  using (user_id = auth.uid());

create policy "Shared users can view non-hidden transactions"
  on transactions for select
  using (
    exists (
      select 1 from account_shares 
      where account_id = transactions.account_id 
      and shared_with_user_id = auth.uid()
      and status = 'accepted'
    )
    and is_hidden = false
  );

create policy "Shared users can insert transactions into shared accounts"
  on transactions for insert
  with check (
    exists (
      select 1 from account_shares 
      where account_id = transactions.account_id 
      and shared_with_user_id = auth.uid()
      and status = 'accepted'
    )
  );
