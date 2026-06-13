-- Migration: Case-insensitive category deduplication trigger
-- This enforces that for a given user, category names must be case-insensitively unique.

create or replace function public.prevent_duplicate_category()
returns trigger as $$
begin
  if exists (
    select 1 from public.categories
    where user_id = new.user_id
    and lower(name) = lower(new.name)
    and type = new.type
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) then
    raise exception 'Category with name "%" already exists for this user (case-insensitive match).', new.name;
  end if;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists trigger_prevent_duplicate_category on public.categories;
create trigger trigger_prevent_duplicate_category
  before insert or update on public.categories
  for each row execute procedure public.prevent_duplicate_category();
