import * as fs from 'fs';
import * as path from 'path';

describe('Couples RLS & Household Signup Migration (Milestone 2.1)', () => {
  const migrationPath = path.resolve(
    __dirname,
    '../../supabase/migrations/20261130164739_couples_rls_and_household_signup_fixes.sql',
  );
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');

  it('defines non-recursive SECURITY DEFINER helpers with locked search_path', () => {
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.get_household_member_ids(usr_id uuid)',
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.user_has_transaction_allocation(tx_id uuid, usr_id uuid)',
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.is_transaction_visible_to_user(tx_id uuid, usr_id uuid)',
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.can_manage_transaction_allocations(tx_id uuid, usr_id uuid)',
    );
    expect(migrationSql).toContain('SECURITY DEFINER SET search_path = public');
  });

  it('drops legacy transactions SELECT leak and enforces scope <> private shield', () => {
    expect(migrationSql).toContain(
      'DROP POLICY IF EXISTS "Users can view transactions if they have access to the account" ON public.transactions;',
    );
    expect(migrationSql).toContain(
      'CREATE POLICY "Members can read visible transactions"',
    );
    expect(migrationSql).toContain(
      "is_hidden = false\n      AND scope <> 'private'",
    );
  });

  it('allows household members to insert, update, and delete partner allocations safely', () => {
    expect(migrationSql).toContain(
      'CREATE POLICY "Users can view allocations in their household"',
    );
    expect(migrationSql).toContain(
      'CREATE POLICY "Users can insert allocations in their household"',
    );
    expect(migrationSql).toContain(
      'CREATE POLICY "Users can update allocations in their household"',
    );
    expect(migrationSql).toContain(
      'CREATE POLICY "Users can delete allocations in their household"',
    );
    expect(migrationSql).toContain(
      'public.can_manage_transaction_allocations(transaction_id, auth.uid())',
    );
    expect(migrationSql).toContain(
      'user_id IN (SELECT public.get_household_member_ids(auth.uid()))',
    );
  });

  it('fixes account_types partner SELECT policy to match household member user_ids', () => {
    expect(migrationSql).toContain(
      'CREATE POLICY "Users can view partner account types"\n  ON public.account_types FOR SELECT\n  USING (\n    user_id IN (SELECT public.get_household_member_ids(auth.uid()))\n  );',
    );
  });

  it('updates handle_new_user() to provision personal households and backfills existing profiles', () => {
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.handle_new_user()',
    );
    expect(migrationSql).toContain(
      'INSERT INTO public.households DEFAULT VALUES RETURNING id INTO new_household_id;',
    );
    expect(migrationSql).toContain(
      'INSERT INTO public.household_members (household_id, user_id, role)',
    );
    expect(migrationSql).toContain(
      'PERFORM public.seed_default_natures(new.id);',
    );
    expect(migrationSql).toContain(
      'PERFORM public.seed_default_account_types(new.id);',
    );
  });
});
