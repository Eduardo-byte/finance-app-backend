-- Migration: Add Dynamic Custom Account Types Table
-- Created at: 20260731200000

-- 1. Create account_types table
CREATE TABLE IF NOT EXISTS public.account_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE (user_id, name)
);

-- 2. Enable RLS
ALTER TABLE public.account_types ENABLE ROW LEVEL SECURITY;

-- 3. Create RLS Policies
DROP POLICY IF EXISTS "Users can manage own account types" ON public.account_types;
CREATE POLICY "Users can manage own account types" ON public.account_types
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view partner account types" ON public.account_types;
CREATE POLICY "Users can view partner account types" ON public.account_types
  FOR SELECT USING (
    user_id IN (SELECT public.get_user_household_ids(auth.uid()))
  );

-- 4. Create seeding function for default account types
CREATE OR REPLACE FUNCTION public.seed_default_account_types(target_user_id uuid)
RETURNS void AS $$
BEGIN
  INSERT INTO public.account_types (user_id, name)
  VALUES 
    (target_user_id, 'bank'),
    (target_user_id, 'credit_card'),
    (target_user_id, 'cash'),
    (target_user_id, 'investment'),
    (target_user_id, 'isa'),
    (target_user_id, 'savings')
  ON CONFLICT (user_id, name) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Seed default account types for all existing profiles right now
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM public.profiles LOOP
    PERFORM public.seed_default_account_types(r.id);
  END LOOP;
END;
$$;

-- 6. Update handle_new_user signup trigger to seed default account types automatically
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (new.id, new.email);
  
  -- Seed default natures
  PERFORM public.seed_default_natures(new.id);
  
  -- Seed default account types
  PERFORM public.seed_default_account_types(new.id);
  
  RETURN new;
END;
$$ LANGUAGE plpgsql security definer;
