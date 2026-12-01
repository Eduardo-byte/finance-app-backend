import * as fs from 'fs';
import * as path from 'path';

describe('Transfers, Settlements, Account Purposes & Responsibility Modes Migration (Milestone 3.1)', () => {
  const migrationPath = path.resolve(
    __dirname,
    '../../supabase/migrations/20261201114500_transfers_settlements_account_purposes_responsibility.sql',
  );
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');

  it('adds account_purpose, credit_limit_minor, overdraft_limit_minor, and institution to public.accounts with constraints and backfill', () => {
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS account_purpose TEXT NOT NULL DEFAULT 'spending'",
    );
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS credit_limit_minor BIGINT NOT NULL DEFAULT 0',
    );
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS overdraft_limit_minor BIGINT NOT NULL DEFAULT 0',
    );
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS institution TEXT');
    expect(migrationSql).toContain(
      "CHECK (account_purpose IN ('spending', 'savings', 'emergency_fund', 'credit_card', 'investment'))",
    );
    expect(migrationSql).toContain('CHECK (credit_limit_minor >= 0)');
    expect(migrationSql).toContain('CHECK (overdraft_limit_minor >= 0)');
    expect(migrationSql).toContain(
      "CHECK (institution IS NULL OR institution IN ('hsbc', 'chase', 'revolut', 'lloyds', 'monzo', 'other'))",
    );
    expect(migrationSql).toContain(
      "WHEN lower(type) = 'savings' THEN 'savings'",
    );
    expect(migrationSql).toContain(
      "WHEN lower(type) IN ('credit', 'credit_card') THEN 'credit_card'",
    );
  });

  it('adds transfer, recurring, responsibility, status, merchant, and import fingerprint columns + indexes to public.transactions', () => {
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS transfer_to_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL',
    );
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS linked_recurring_id UUID REFERENCES public.recurring_transactions(id) ON DELETE SET NULL',
    );
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS responsibility_type TEXT NOT NULL DEFAULT 'personal'",
    );
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'posted'",
    );
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS merchant_normalized TEXT',
    );
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS import_fingerprint TEXT',
    );
    expect(migrationSql).toContain(
      "CHECK (responsibility_type IN ('personal', 'agreed_responsibility', 'reimbursable_split'))",
    );
    expect(migrationSql).toContain("CHECK (status IN ('pending', 'posted'))");
    expect(migrationSql).toContain(
      'CHECK (transfer_to_account_id IS NULL OR transfer_to_account_id <> account_id)',
    );
    expect(migrationSql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_account_import_fingerprint',
    );
    expect(migrationSql).toContain(
      "SET responsibility_type = 'reimbursable_split'",
    );
  });

  it('extends public.settlements with to_account_id and note and hardens household INSERT + DELETE RLS policies', () => {
    expect(migrationSql).toContain(
      'ADD COLUMN IF NOT EXISTS to_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL',
    );
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS note TEXT');
    expect(migrationSql).toContain(
      'CHECK (from_account_id IS NULL OR to_account_id IS NULL OR from_account_id <> to_account_id)',
    );
    expect(migrationSql).toContain(
      'CREATE POLICY "Users can create settlements they are part of"',
    );
    expect(migrationSql).toContain(
      'AND from_user_id IN (SELECT public.get_household_member_ids(auth.uid()))',
    );
    expect(migrationSql).toContain(
      'AND to_user_id IN (SELECT public.get_household_member_ids(auth.uid()))',
    );
    expect(migrationSql).toContain(
      'CREATE POLICY "Users can delete settlements they are part of"',
    );
  });

  it('guards transfer_to_account_id in transactions RLS via SECURITY DEFINER can_access_account helper', () => {
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.can_access_account(target_account_id uuid, usr_id uuid)',
    );
    expect(migrationSql).toContain(
      'OR public.can_access_account(public.transactions.transfer_to_account_id, auth.uid())',
    );
  });

  it('upgrades update_account_balance() for posted status, internal transfers, and refunds with clean reversal', () => {
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.update_account_balance()',
    );
    expect(migrationSql).toContain("IF (NEW.status = 'posted') THEN");
    expect(migrationSql).toContain("IF (OLD.status = 'posted') THEN");
    expect(migrationSql).toContain("IF (NEW.type = 'transfer') THEN");
    expect(migrationSql).toContain("IF (OLD.type = 'transfer') THEN");
    expect(migrationSql).toContain('WHERE id = NEW.transfer_to_account_id;');
    expect(migrationSql).toContain('WHERE id = OLD.transfer_to_account_id;');
    expect(migrationSql).toContain(
      "ELSIF (NEW.type IN ('income', 'refund')) THEN",
    );
    expect(migrationSql).toContain(
      "ELSIF (OLD.type IN ('income', 'refund')) THEN",
    );
    expect(migrationSql).toContain('SECURITY DEFINER SET search_path = public');
  });
});
