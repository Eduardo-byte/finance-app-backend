-- Migration: Fix infinite recursion on household_members RLS Policy
-- Created at: 20260731180000

-- 1. Create a non-recursive SECURITY DEFINER function to fetch household IDs for a user
CREATE OR REPLACE FUNCTION public.get_user_household_ids(usr_id uuid)
RETURNS TABLE(household_id uuid) AS $$
BEGIN
  -- SECURITY DEFINER bypasses RLS for this specific execution, completely avoiding recursion!
  RETURN QUERY
  SELECT hm.household_id 
  FROM public.household_members hm 
  WHERE hm.user_id = usr_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Drop and recreate the SELECT policy on household_members using the secure helper function
DROP POLICY IF EXISTS "Members can view household member lists" ON public.household_members;
CREATE POLICY "Members can view household member lists" ON public.household_members
  FOR SELECT USING (
    household_id IN (SELECT public.get_user_household_ids(auth.uid()))
  );
