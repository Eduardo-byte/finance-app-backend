-- Function to update account balance on transaction changes
create or replace function public.update_account_balance()
returns trigger as $$
begin
  if (tg_op = 'INSERT') then
    if (new.type = 'income') then
      update public.accounts
      set balance = balance + new.amount
      where id = new.account_id;
    else
      update public.accounts
      set balance = balance - new.amount
      where id = new.account_id;
    end if;
  elsif (tg_op = 'UPDATE') then
    -- Reverse the old transaction
    if (old.type = 'income') then
      update public.accounts
      set balance = balance - old.amount
      where id = old.account_id;
    else
      update public.accounts
      set balance = balance + old.amount
      where id = old.account_id;
    end if;
    -- Apply the new transaction
    if (new.type = 'income') then
      update public.accounts
      set balance = balance + new.amount
      where id = new.account_id;
    else
      update public.accounts
      set balance = balance - new.amount
      where id = new.account_id;
    end if;
  elsif (tg_op = 'DELETE') then
    if (old.type = 'income') then
      update public.accounts
      set balance = balance - old.amount
      where id = old.account_id;
    else
      update public.accounts
      set balance = balance + old.amount
      where id = old.account_id;
    end if;
  end if;
  return null;
end;
$$ language plpgsql security definer;

-- Trigger for transactions
create trigger on_transaction_change
  after insert or update or delete on public.transactions
  for each row execute procedure public.update_account_balance();
