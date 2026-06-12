-- Upgrading profile share triggers to be case-insensitive to avoid linking failures due to casing differences
create or replace function public.auto_populate_shared_user_id()
returns trigger as $$
begin
  if new.shared_with_user_id is null then
    select id into new.shared_with_user_id 
    from public.profiles 
    where lower(email) = lower(new.shared_with_email);
  end if;
  return new;
end;
$$ language plpgsql security definer;

create or replace function public.link_profile_shares_on_signup()
returns trigger as $$
begin
  update public.profile_shares
  set shared_with_user_id = new.id
  where lower(shared_with_email) = lower(new.email);
  return new;
end;
$$ language plpgsql security definer;

-- Retroactively link any remaining unlinked user IDs case-insensitively
update public.profile_shares s
set shared_with_user_id = p.id
from public.profiles p
where lower(s.shared_with_email) = lower(p.email)
and s.shared_with_user_id is null;
