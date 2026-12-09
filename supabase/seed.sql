-- Standalone database seed file for couples environment setup
-- Created at: 20260731210000

-- 1. Create Pre-confirmed Auth Users (Bypasses email verification)
-- Eduardo
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, 
  email_confirmed_at, recovery_sent_at, last_sign_in_at, 
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, 
  confirmation_token, email_change, email_change_token_new, recovery_token
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  'b39b1a84-98b9-41e6-884b-8f486d5d9433',
  'authenticated',
  'authenticated',
  'primary-member@example.com',
  extensions.crypt('DemoPass123!', extensions.gen_salt('bf')),
  now(),
  null,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"first_name":"Eduardo","last_name":"Brito"}',
  now(),
  now(),
  '',
  '',
  '',
  ''
) ON CONFLICT (id) DO NOTHING;

-- Monica
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, 
  email_confirmed_at, recovery_sent_at, last_sign_in_at, 
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, 
  confirmation_token, email_change, email_change_token_new, recovery_token
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  'f5a87f85-7e40-4877-84a1-8fe804315c0e',
  'authenticated',
  'authenticated',
  'partner-member@example.com',
  extensions.crypt('DemoPass123!', extensions.gen_salt('bf')),
  now(),
  null,
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"first_name":"Monica","last_name":"Santos"}',
  now(),
  now(),
  '',
  '',
  '',
  ''
) ON CONFLICT (id) DO NOTHING;

-- 1b. Create matching email identities so GoTrue v2 login and password updates work cleanly
INSERT INTO auth.identities (
  id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
)
VALUES
  (
    'b39b1a84-98b9-41e6-884b-8f486d5d9433',
    'b39b1a84-98b9-41e6-884b-8f486d5d9433',
    'b39b1a84-98b9-41e6-884b-8f486d5d9433',
    '{"sub":"b39b1a84-98b9-41e6-884b-8f486d5d9433","email":"primary-member@example.com","email_verified":true,"phone_verified":false}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    'f5a87f85-7e40-4877-84a1-8fe804315c0e',
    'f5a87f85-7e40-4877-84a1-8fe804315c0e',
    'f5a87f85-7e40-4877-84a1-8fe804315c0e',
    '{"sub":"f5a87f85-7e40-4877-84a1-8fe804315c0e","email":"partner-member@example.com","email_verified":true,"phone_verified":false}'::jsonb,
    'email',
    now(),
    now(),
    now()
  )
ON CONFLICT DO NOTHING;

-- 2. Explicitly backfill profiles with names (Triggers handles most, but we ensure correctness)
UPDATE public.profiles SET first_name = 'Eduardo', last_name = 'Brito' WHERE id = 'b39b1a84-98b9-41e6-884b-8f486d5d9433';
UPDATE public.profiles SET first_name = 'Monica', last_name = 'Santos' WHERE id = 'f5a87f85-7e40-4877-84a1-8fe804315c0e';

-- 3. Create Canonical Household unit and memberships
INSERT INTO public.households (id) VALUES ('554fc2dc-3b4f-4a50-abb6-f5b290d83ac8') ON CONFLICT DO NOTHING;

-- Remove any auto-provisioned single-user household memberships created by handle_new_user() during fresh reset
DELETE FROM public.household_members
WHERE user_id IN (
  'b39b1a84-98b9-41e6-884b-8f486d5d9433',
  'f5a87f85-7e40-4877-84a1-8fe804315c0e'
)
AND household_id <> '554fc2dc-3b4f-4a50-abb6-f5b290d83ac8';

INSERT INTO public.household_members (household_id, user_id, role)
VALUES 
  ('554fc2dc-3b4f-4a50-abb6-f5b290d83ac8', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 'member'),
  ('554fc2dc-3b4f-4a50-abb6-f5b290d83ac8', 'f5a87f85-7e40-4877-84a1-8fe804315c0e', 'member')
ON CONFLICT (household_id, user_id) DO NOTHING;

-- profile_shares bidirectional backfill
INSERT INTO public.profile_shares (sharer_id, shared_with_user_id, shared_with_email, status)
VALUES 
  ('b39b1a84-98b9-41e6-884b-8f486d5d9433', 'f5a87f85-7e40-4877-84a1-8fe804315c0e', 'partner-member@example.com', 'accepted'),
  ('f5a87f85-7e40-4877-84a1-8fe804315c0e', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 'primary-member@example.com', 'accepted')
ON CONFLICT DO NOTHING;

-- 4. Seed Couples Financial Accounts (Personal and Joint)
-- Eduardo Personal HSBC
INSERT INTO public.accounts (id, user_id, name, type, balance, included_in_safe_to_spend)
VALUES 
  ('c17b4246-d24d-49cf-8362-b30fc5f4c9fa', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 'HSBC Main', 'bank', 1500, true)
ON CONFLICT DO NOTHING;

-- Monica Personal Monzo
INSERT INTO public.accounts (id, user_id, name, type, balance, included_in_safe_to_spend)
VALUES 
  ('c43f7a62-e1c5-41c5-9459-74e6d2041a8f', 'f5a87f85-7e40-4877-84a1-8fe804315c0e', 'Monzo Private', 'bank', 1200, true)
ON CONFLICT DO NOTHING;

-- Joint Lloyds account (Joint account automatically triggers 50/50 membership split!)
INSERT INTO public.accounts (id, user_id, name, type, balance, is_joint, included_in_safe_to_spend)
VALUES 
  ('554fc2dc-3b4f-4a50-abb6-000000000001', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 'Lloyds Joint Current', 'bank', 3000, true, true)
ON CONFLICT DO NOTHING;

-- 5. Seed Core Categories & Budgets
INSERT INTO public.categories (id, user_id, name, type, icon)
VALUES 
  ('e0cd3cd9-8e18-409a-9e04-71e52a69bcd1', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 'Groceries', 'expense', 'shopping-cart'),
  ('e0cd3cd9-8e18-409a-9e04-71e52a69bcd2', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 'Dining Out', 'expense', 'coffee')
ON CONFLICT DO NOTHING;

-- Seed budgets for current month
INSERT INTO public.budgets (category_id, user_id, amount, month, year)
VALUES 
  ('e0cd3cd9-8e18-409a-9e04-71e52a69bcd1', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 400, EXTRACT(month FROM now())::int, EXTRACT(year FROM now())::int),
  ('e0cd3cd9-8e18-409a-9e04-71e52a69bcd2', 'b39b1a84-98b9-41e6-884b-8f486d5d9433', 200, EXTRACT(month FROM now())::int, EXTRACT(year FROM now())::int)
ON CONFLICT DO NOTHING;
