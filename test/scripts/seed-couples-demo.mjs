import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');

function loadEnv() {
  const envPath = path.join(BACKEND_ROOT, '.env');
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim();
    }
  }
}

loadEnv();

const PORT = process.env.SEED_PORT || '3968';
const BASE = `http://127.0.0.1:${PORT}`;
const EDUARDO_EMAIL = 'primary.member@example.com';
const MONICA_EMAIL = 'partner.member@example.com';

const admin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);
const anon = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_PUBLISHABLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

async function waitHealth() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Temporary NestJS server failed to start');
}

async function createSessionForEmail(email) {
  const { data: linkData, error: linkErr } =
    await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (linkErr) throw linkErr;

  const { data: verifyData, error: verifyErr } = await anon.auth.verifyOtp({
    type: 'magiclink',
    token_hash: linkData.properties.hashed_token,
  });
  if (verifyErr || !verifyData?.session?.access_token) {
    throw verifyErr || new Error(`Could not obtain session for ${email}`);
  }
  return {
    token: verifyData.session.access_token,
    userId: verifyData.user.id,
    email,
  };
}

function makeApi(session) {
  const headers = {
    Authorization: `Bearer ${session.token}`,
    'Content-Type': 'application/json',
  };
  return async (method, urlPath, body) => {
    const res = await fetch(`${BASE}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    if (!res.ok) {
      throw new Error(
        `[${session.email}] ${method} ${urlPath} failed (${res.status}): ${JSON.stringify(parsed)}`,
      );
    }
    return parsed;
  };
}

async function clearFinancialTables() {
  // Ordered strictly child -> parent so every FK constraint clears cleanly.
  // Auth users, profiles, households, household_members, profile_shares,
  // account_types, and expense_natures are preserved 100% untouched.
  const idTables = [
    'financial_alerts',
    'statement_import_rows',
    'statement_imports',
    'financial_scenarios',
    'settlements',
    'saving_goal_contributions',
    'saving_goals',
    'debt_payments',
    'debts',
    'planned_events',
    'income_sources',
    'temporary_budget_items',
    'temporary_budget_plans',
    'budgets',
    'transactions',
    'recurring_transactions',
    'categories',
    'accounts',
  ];

  for (const table of idTables) {
    if (table === 'accounts') {
      const { error: memErr } = await admin
        .from('account_members')
        .delete()
        .not('account_id', 'is', null);
      if (memErr) {
        throw new Error(`Failed clearing account_members: ${memErr.message}`);
      }
    }
    const { error } = await admin
      .from(table)
      .delete()
      .not('id', 'is', null);
    if (error) {
      throw new Error(`Failed clearing ${table}: ${error.message}`);
    }
  }

  const { error: alertPrefErr } = await admin
    .from('alert_preferences')
    .delete()
    .not('user_id', 'is', null);
  if (alertPrefErr) {
    throw new Error(`Failed clearing alert_preferences: ${alertPrefErr.message}`);
  }
}

async function run() {
  const srv = spawn('node', [path.join(BACKEND_ROOT, 'dist/main.js')], {
    env: { ...process.env, PORT },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitHealth();

    console.log('1. Clearing old financial demo rows (preserving auth, profiles & household)...');
    await clearFinancialTables();

    const eduardo = await createSessionForEmail(EDUARDO_EMAIL);
    const monica = await createSessionForEmail(MONICA_EMAIL);
    const edApi = makeApi(eduardo);
    const moApi = makeApi(monica);

    // 2. Profile & Payday Settings
    console.log('2. Updating Eduardo & Monica profile settings in Supabase...');
    await edApi('PUT', '/user/profile', {
      first_name: 'Eduardo',
      last_name: 'Brito',
      payday_day: 25,
      payday_weekend_adjustment: 'previous_working_day',
      reporting_cycle_mode: 'payday',
      minimum_safe_buffer: 250,
      show_ai_insights: true,
      ai_provider_order: ['openai', 'gemini', 'ollama'],
      selected_ai_model_id: 'auto',
    });
    await moApi('PUT', '/user/profile', {
      first_name: 'Monica',
      last_name: 'Santos',
      payday_day: 28,
      payday_weekend_adjustment: 'previous_working_day',
      reporting_cycle_mode: 'payday',
      minimum_safe_buffer: 200,
      show_ai_insights: true,
      ai_provider_order: ['openai', 'gemini', 'ollama'],
      selected_ai_model_id: 'auto',
    });

    // 3. Accounts (7 UK accounts across Eduardo, Joint 50/50 & Monica)
    // Starting balances chosen so after posted Nov/Dec transactions & transfers,
    // current balances land cleanly at realistic UK levels!
    console.log('3. Creating 7 UK accounts (HSBC, Chase, Marcus, Barclaycard, Lloyds Joint, Monzo)...');
    const hsbc = await edApi('POST', '/accounts', {
      name: 'HSBC Current',
      type: 'bank',
      balance: 1450,
      is_joint: false,
      included_in_safe_to_spend: true,
      account_purpose: 'spending',
      overdraft_limit_minor: 50000,
      institution: 'hsbc',
    });
    const chase = await edApi('POST', '/accounts', {
      name: 'Chase Everyday',
      type: 'bank',
      balance: 920,
      is_joint: false,
      included_in_safe_to_spend: true,
      account_purpose: 'spending',
      institution: 'chase',
    });
    const marcus = await edApi('POST', '/accounts', {
      name: 'Marcus Emergency Fund',
      type: 'savings',
      balance: 3750,
      is_joint: false,
      included_in_safe_to_spend: false,
      account_purpose: 'emergency_fund',
      institution: 'other',
    });
    const barclaycard = await edApi('POST', '/accounts', {
      name: 'Barclaycard 0% Promo',
      type: 'credit_card',
      balance: 0,
      is_joint: false,
      included_in_safe_to_spend: false,
      account_purpose: 'credit_card',
      credit_limit_minor: 400000,
      institution: 'other',
    });
    const lloydsJoint = await edApi('POST', '/accounts', {
      name: 'Lloyds Joint Bills',
      type: 'bank',
      balance: 1850,
      is_joint: true,
      included_in_safe_to_spend: true,
      account_purpose: 'spending',
      institution: 'lloyds',
    });
    const monzoPersonal = await moApi('POST', '/accounts', {
      name: 'Monzo Personal',
      type: 'bank',
      balance: 1350,
      is_joint: false,
      included_in_safe_to_spend: true,
      account_purpose: 'spending',
      institution: 'monzo',
    });
    const monzoIsa = await moApi('POST', '/accounts', {
      name: 'Monzo Savings ISA',
      type: 'isa',
      balance: 2150,
      is_joint: false,
      included_in_safe_to_spend: false,
      account_purpose: 'savings',
      institution: 'monzo',
    });

    // 4. Categories (12 UK categories)
    console.log('4. Creating 12 UK income & expense categories...');
    const catDefs = [
      ['Salary', 'income', '#10B981'],
      ['Side Income', 'income', '#059669'],
      ['Rent & Mortgage', 'expense', '#6366F1'],
      ['Council Tax & Utilities', 'expense', '#3B82F6'],
      ['Groceries', 'expense', '#14B8A6'],
      ['Dining Out & Coffee', 'expense', '#F59E0B'],
      ['Transport & Fuel', 'expense', '#8B5CF6'],
      ['Subscriptions', 'expense', '#EC4899'],
      ['Shopping', 'expense', '#F97316'],
      ['Travel & Holidays', 'expense', '#06B6D4'],
      ['Health & Gym', 'expense', '#22C55E'],
      ['Personal Treats', 'expense', '#A855F7'],
    ];
    const cats = {};
    for (const [name, type] of catDefs) {
      cats[name] = await edApi('POST', '/categories', { name, type });
    }

    // 5. Income Sources (3 — demonstrating Rule F4 salary privacy + household visibility)
    console.log('5. Creating 3 income sources...');
    await edApi('POST', '/income-sources', {
      name: 'Eduardo Primary Salary',
      account_id: hsbc.id,
      expected_amount: 2850,
      frequency: 'monthly',
      payday_day: 25,
      weekend_adjustment: 'previous_working_day',
      next_expected_date: '2026-12-24',
      is_primary: true,
      is_household_visible: false,
    });
    await edApi('POST', '/income-sources', {
      name: 'Side Consulting Retainer',
      account_id: chase.id,
      expected_amount: 350,
      frequency: 'monthly',
      payday_day: 15,
      weekend_adjustment: 'previous_working_day',
      next_expected_date: '2026-12-15',
      is_primary: false,
      is_household_visible: true,
    });
    await moApi('POST', '/income-sources', {
      name: 'Monica Primary Salary',
      account_id: monzoPersonal.id,
      expected_amount: 2450,
      frequency: 'monthly',
      payday_day: 28,
      weekend_adjustment: 'previous_working_day',
      next_expected_date: '2026-12-28',
      is_primary: true,
      is_household_visible: false,
    });

    // 6. Monthly Budgets (Nov 2026 & Dec 2026 for Analytics & Safe-to-Spend)
    console.log('6. Creating Nov & Dec 2026 personal and shared budgets...');
    for (const month of [11, 12]) {
      await edApi('POST', '/budgets', {
        category_id: cats['Groceries'].id,
        amount: 550,
        month,
        year: 2026,
        is_shared: true,
        expense_kind: 'variable',
      });
      await edApi('POST', '/budgets', {
        category_id: cats['Council Tax & Utilities'].id,
        amount: 310,
        month,
        year: 2026,
        is_shared: true,
        expense_kind: 'fixed',
      });
      await edApi('POST', '/budgets', {
        category_id: cats['Dining Out & Coffee'].id,
        amount: 180,
        month,
        year: 2026,
        is_shared: true,
        expense_kind: 'variable',
      });
      await edApi('POST', '/budgets', {
        category_id: cats['Transport & Fuel'].id,
        amount: 110,
        month,
        year: 2026,
        is_shared: false,
        expense_kind: 'variable',
      });
      await edApi('POST', '/budgets', {
        category_id: cats['Personal Treats'].id,
        amount: 120,
        month,
        year: 2026,
        is_shared: false,
        expense_kind: 'variable',
      });
      await moApi('POST', '/budgets', {
        category_id: cats['Shopping'].id,
        amount: 150,
        month,
        year: 2026,
        is_shared: false,
        expense_kind: 'variable',
      });
      await moApi('POST', '/budgets', {
        category_id: cats['Health & Gym'].id,
        amount: 65,
        month,
        year: 2026,
        is_shared: false,
        expense_kind: 'fixed',
      });
    }

    // 7. Temporary / Holiday Budget Plan (December Festive Break)
    console.log('7. Creating active Holiday / Temporary Budget Override plan...');
    await edApi('POST', '/temporary-budgets', {
      name: 'December Festive & Family Break',
      cycle_start: '2026-12-20',
      cycle_end: '2026-12-31',
      safety_buffer: 150,
      savings_contribution: 400,
      is_shared: true,
      status: 'active',
      items: [
        {
          category_id: cats['Groceries'].id,
          label: 'Festive Groceries & Hosting',
          item_kind: 'override_expense',
          planned_amount: 180,
          planned_date: '2026-12-22',
          replaces_standard_category: true,
        },
        {
          category_id: cats['Transport & Fuel'].id,
          label: 'Holiday Fuel & Train Tickets',
          item_kind: 'holiday_expense',
          planned_amount: 85,
          planned_date: '2026-12-23',
        },
        {
          category_id: cats['Travel & Holidays'].id,
          label: 'Festive Markets & Family Outings',
          item_kind: 'holiday_expense',
          planned_amount: 140,
          planned_date: '2026-12-26',
        },
        {
          category_id: cats['Travel & Holidays'].id,
          label: 'Station Parking',
          item_kind: 'travel_fixed_bill',
          planned_amount: 45,
          planned_date: '2026-12-23',
        },
      ],
    });

    // 8. Recurring Bills (5 realistic UK bills)
    console.log('8. Creating 5 UK recurring bills...');
    await moApi('POST', '/transactions/recurring', {
      account_id: monzoPersonal.id,
      category_id: cats['Rent & Mortgage'].id,
      amount: 1200,
      type: 'expense',
      frequency: 'monthly',
      next_run_date: '2027-01-01',
      note: 'Monthly Flat Rent',
    });
    await edApi('POST', '/transactions/recurring', {
      account_id: lloydsJoint.id,
      category_id: cats['Council Tax & Utilities'].id,
      amount: 195,
      type: 'expense',
      frequency: 'monthly',
      next_run_date: '2027-01-02',
      note: 'Council Tax Direct Debit',
    });
    await edApi('POST', '/transactions/recurring', {
      account_id: lloydsJoint.id,
      category_id: cats['Council Tax & Utilities'].id,
      amount: 115,
      type: 'expense',
      frequency: 'monthly',
      next_run_date: '2026-12-15',
      note: 'Octopus Energy Electricity & Gas',
    });
    await edApi('POST', '/transactions/recurring', {
      account_id: lloydsJoint.id,
      category_id: cats['Subscriptions'].id,
      amount: 42,
      type: 'expense',
      frequency: 'monthly',
      next_run_date: '2026-12-16',
      note: 'Virgin Media Fibre Broadband',
    });
    await edApi('POST', '/transactions/recurring', {
      account_id: chase.id,
      category_id: cats['Health & Gym'].id,
      amount: 35,
      type: 'expense',
      frequency: 'monthly',
      next_run_date: '2026-12-19',
      note: 'PureGym Membership',
    });

    // 9. Transactions (Nov & Dec 2026 — Income, Agreed Bills, 50/50 Splits, Transfers, Refund, Private Shield)
    console.log('9. Creating 22 realistic UK transactions across Nov & Dec 2026...');
    // --- November 2026 History (powers Analytics month-over-month trends) ---
    await edApi('POST', '/transactions', {
      account_id: hsbc.id,
      category_id: cats['Salary'].id,
      amount: 2850,
      type: 'income',
      date: '2026-11-25',
      note: 'November Salary - Eduardo',
      scope: 'household',
      responsibility_type: 'personal',
    });
    await moApi('POST', '/transactions', {
      account_id: monzoPersonal.id,
      category_id: cats['Salary'].id,
      amount: 2450,
      type: 'income',
      date: '2026-11-27',
      note: 'November Salary - Monica',
      scope: 'household',
      responsibility_type: 'personal',
    });
    await moApi('POST', '/transactions', {
      account_id: monzoPersonal.id,
      category_id: cats['Rent & Mortgage'].id,
      amount: 1200,
      type: 'expense',
      date: '2026-11-01',
      note: 'November Flat Rent',
      scope: 'household',
      responsibility_type: 'agreed_responsibility',
    });
    await edApi('POST', '/transactions', {
      account_id: lloydsJoint.id,
      category_id: cats['Council Tax & Utilities'].id,
      amount: 310,
      type: 'expense',
      date: '2026-11-05',
      note: 'Council Tax & Octopus Energy (Nov)',
      scope: 'household',
      responsibility_type: 'agreed_responsibility',
    });
    await edApi('POST', '/transactions', {
      account_id: chase.id,
      category_id: cats['Groceries'].id,
      amount: 485,
      type: 'expense',
      date: '2026-11-18',
      note: 'Tesco & Sainsbury Monthly Shop (Nov)',
      scope: 'household',
      responsibility_type: 'agreed_responsibility',
    });
    await edApi('POST', '/transactions', {
      account_id: chase.id,
      category_id: cats['Dining Out & Coffee'].id,
      amount: 142,
      type: 'expense',
      date: '2026-11-21',
      note: 'Dishoom & Pret Coffee (Nov)',
      scope: 'household',
      responsibility_type: 'agreed_responsibility',
    });
    await edApi('POST', '/transactions', {
      account_id: hsbc.id,
      category_id: cats['Transport & Fuel'].id,
      amount: 92,
      type: 'expense',
      date: '2026-11-14',
      note: 'Shell Petrol & TfL (Nov)',
      scope: 'household',
      responsibility_type: 'personal',
    });

    // --- December 2026 Current Cycle ---
    // Agreed responsibilities (Rule F3: accrue £0 partner debt!)
    await moApi('POST', '/transactions', {
      account_id: monzoPersonal.id,
      category_id: cats['Rent & Mortgage'].id,
      amount: 1200,
      type: 'expense',
      date: '2026-12-01',
      note: 'December Flat Rent',
      scope: 'household',
      responsibility_type: 'agreed_responsibility',
    });
    await edApi('POST', '/transactions', {
      account_id: lloydsJoint.id,
      category_id: cats['Council Tax & Utilities'].id,
      amount: 195,
      type: 'expense',
      date: '2026-12-02',
      note: 'Council Tax Direct Debit',
      scope: 'household',
      responsibility_type: 'agreed_responsibility',
    });
    await edApi('POST', '/transactions', {
      account_id: hsbc.id,
      category_id: cats['Side Income'].id,
      amount: 350,
      type: 'income',
      date: '2026-12-03',
      note: 'Freelance UI Review',
      scope: 'household',
      responsibility_type: 'personal',
    });

    // Reimbursable 50/50 Splits (Couple Ledger math: +74 +43 -27 = +90 owed to Eduardo)
    await edApi('POST', '/transactions', {
      account_id: chase.id,
      category_id: cats['Groceries'].id,
      amount: 148,
      type: 'expense',
      date: '2026-12-03',
      note: 'Waitrose & Tesco Weekly Groceries',
      scope: 'shared',
      responsibility_type: 'reimbursable_split',
      allocation_mode: 'equal_split',
    });
    await edApi('POST', '/transactions', {
      account_id: chase.id,
      category_id: cats['Dining Out & Coffee'].id,
      amount: 86,
      type: 'expense',
      date: '2026-12-05',
      note: 'Nandos & Flat White Date Night',
      scope: 'shared',
      responsibility_type: 'reimbursable_split',
      allocation_mode: 'equal_split',
    });
    await moApi('POST', '/transactions', {
      account_id: monzoPersonal.id,
      category_id: cats['Transport & Fuel'].id,
      amount: 54,
      type: 'expense',
      date: '2026-12-06',
      note: 'BP Fuel & Car Wash',
      scope: 'shared',
      responsibility_type: 'reimbursable_split',
      allocation_mode: 'equal_split',
    });

    // Everyday personal expenses
    await edApi('POST', '/transactions', {
      account_id: chase.id,
      category_id: cats['Dining Out & Coffee'].id,
      amount: 14.5,
      type: 'expense',
      date: '2026-12-07',
      note: 'Pret Coffee & Croissant',
      scope: 'household',
      responsibility_type: 'personal',
    });
    await edApi('POST', '/transactions', {
      account_id: hsbc.id,
      category_id: cats['Transport & Fuel'].id,
      amount: 46.8,
      type: 'expense',
      date: '2026-12-04',
      note: 'TfL Contactless Commute',
      scope: 'household',
      responsibility_type: 'personal',
    });
    await moApi('POST', '/transactions', {
      account_id: monzoPersonal.id,
      category_id: cats['Shopping'].id,
      amount: 64,
      type: 'expense',
      date: '2026-12-05',
      note: 'Uniqlo Winter Jumper',
      scope: 'household',
      responsibility_type: 'personal',
    });
    await moApi('POST', '/transactions', {
      account_id: monzoPersonal.id,
      category_id: cats['Health & Gym'].id,
      amount: 42,
      type: 'expense',
      date: '2026-12-02',
      note: 'Pilates Studio Pass',
      scope: 'household',
      responsibility_type: 'personal',
    });

    // Internal transfer (Rule F5: zero inflation of income/expenses!)
    await edApi('POST', '/transactions', {
      account_id: hsbc.id,
      transfer_to_account_id: marcus.id,
      amount: 300,
      type: 'transfer',
      date: '2026-12-04',
      note: 'Monthly Emergency Fund Top-Up',
      scope: 'household',
      responsibility_type: 'personal',
    });

    // Refund (credits account & nets spending cleanly)
    await edApi('POST', '/transactions', {
      account_id: chase.id,
      category_id: cats['Shopping'].id,
      amount: 32.5,
      type: 'refund',
      date: '2026-12-07',
      note: 'Amazon Returned Cable Refund',
      scope: 'household',
      responsibility_type: 'personal',
    });

    // Strict RLS Privacy Shield (scope = 'private')
    await edApi('POST', '/transactions', {
      account_id: chase.id,
      category_id: cats['Personal Treats'].id,
      amount: 65,
      type: 'expense',
      date: '2026-12-07',
      note: 'Secret Anniversary Gift for Monica',
      scope: 'private',
      responsibility_type: 'personal',
    });
    await moApi('POST', '/transactions', {
      account_id: monzoPersonal.id,
      category_id: cats['Personal Treats'].id,
      amount: 48,
      type: 'expense',
      date: '2026-12-07',
      note: 'Secret Birthday Surprise for Eduardo',
      scope: 'private',
      responsibility_type: 'personal',
    });

    // 10. Partial Couple Settlement (£40 Monica -> Eduardo; leaves £50 net owed to Eduardo!)
    console.log('10. Recording partial couple settlement (£40.00)...');
    await moApi('POST', '/settlements', {
      from_user_id: monica.userId,
      to_user_id: eduardo.userId,
      amount: 40,
      settled_at: '2026-12-07',
      note: 'Partial settle-up for groceries',
    });

    // 11. Debts (3 realistic UK liabilities + 1 payment)
    console.log('11. Creating 3 debts (Barclaycard 0% expiring Feb 2027, Monzo Loan finishing Jul 2027, Monica Card)...');
    const barclayDebt = await edApi('POST', '/debts', {
      linked_account_id: barclaycard.id,
      creditor: 'Barclaycard 0% Balance Transfer',
      debt_type: 'credit_card',
      repayment_structure: 'revolving',
      owner_scope: 'personal',
      original_amount: 2400,
      outstanding_balance: 1835,
      credit_limit: 4000,
      apr_percent: 24.9,
      promo_apr_percent: 0,
      promo_expiry_date: '2027-02-15',
      min_monthly_payment: 45,
      agreed_monthly_payment: 185,
      payment_day: 20,
      notes: '0% promotional period ends 15 Feb 2027 — clear before 24.9% APR kicks in.',
    });
    await edApi('POST', `/debts/${barclayDebt.id}/payments`, {
      amount: 185,
      payment_kind: 'scheduled',
      payment_date: '2026-12-05',
      from_account_id: hsbc.id,
      create_transaction: false,
      note: 'December 0% promo repayment',
    });

    await edApi('POST', '/debts', {
      creditor: 'Monzo Personal Loan',
      debt_type: 'personal_loan',
      repayment_structure: 'fixed_term',
      owner_scope: 'personal',
      original_amount: 3200,
      outstanding_balance: 1908,
      apr_percent: 6.9,
      min_monthly_payment: 127.23,
      agreed_monthly_payment: 127.23,
      payment_day: 14,
      expected_completion_date: '2027-07-14',
      notes: 'Finishes July 2027 — frees £127.23/month personal disposable cash.',
    });

    await moApi('POST', '/debts', {
      creditor: 'Virgin Money 0% Card',
      debt_type: 'credit_card',
      repayment_structure: 'fixed_term',
      owner_scope: 'personal',
      original_amount: 1400,
      outstanding_balance: 900,
      apr_percent: 21.9,
      promo_apr_percent: 0,
      promo_expiry_date: '2027-07-20',
      min_monthly_payment: 35,
      agreed_monthly_payment: 100,
      payment_day: 20,
      expected_completion_date: '2027-07-20',
      notes: 'Monica separate 0% credit card — excluded from Eduardo Personal forecast.',
    });

    // 12. Financial Calendar Planned Events (6 upcoming Dec 2026 & Jan 2027 events)
    console.log('12. Creating 6 upcoming financial calendar planned events...');
    await edApi('POST', '/calendar/events', {
      account_id: lloydsJoint.id,
      category_id: cats['Council Tax & Utilities'].id,
      title: 'Octopus Energy Bill',
      event_type: 'direct_debit',
      direction: 'outflow',
      amount: 115,
      due_date: '2026-12-15',
      status: 'due',
      responsibility_type: 'agreed_responsibility',
      scope: 'household',
      note: 'Winter electricity & gas direct debit',
    });
    await edApi('POST', '/calendar/events', {
      account_id: hsbc.id,
      category_id: cats['Transport & Fuel'].id,
      title: 'Annual Car MOT & Service',
      event_type: 'one_off',
      direction: 'outflow',
      amount: 240,
      due_date: '2026-12-18',
      status: 'planned',
      responsibility_type: 'personal',
      scope: 'household',
      note: 'Booked at local garage 09:00',
    });
    await edApi('POST', '/calendar/events', {
      account_id: hsbc.id,
      debt_id: barclayDebt.id,
      title: 'Barclaycard 0% Promo Payment',
      event_type: 'credit_card_payment',
      direction: 'outflow',
      amount: 185,
      due_date: '2026-12-20',
      status: 'planned',
      responsibility_type: 'personal',
      scope: 'household',
    });
    await edApi('POST', '/calendar/events', {
      account_id: chase.id,
      category_id: cats['Groceries'].id,
      title: 'Christmas Food & Drink Shop',
      event_type: 'planned_shopping',
      direction: 'outflow',
      amount: 140,
      due_date: '2026-12-22',
      status: 'planned',
      responsibility_type: 'reimbursable_split',
      scope: 'shared',
    });
    await edApi('POST', '/calendar/events', {
      account_id: hsbc.id,
      category_id: cats['Salary'].id,
      title: 'Eduardo December Salary (Early Payday)',
      event_type: 'income',
      direction: 'inflow',
      amount: 2850,
      due_date: '2026-12-24',
      status: 'planned',
      responsibility_type: 'personal',
      scope: 'private',
    });
    await edApi('POST', '/calendar/events', {
      account_id: hsbc.id,
      category_id: cats['Transport & Fuel'].id,
      title: 'Annual Car Insurance Renewal',
      event_type: 'bill',
      direction: 'outflow',
      amount: 480,
      due_date: '2027-01-12',
      status: 'planned',
      responsibility_type: 'personal',
      scope: 'household',
    });

    // 13. Savings Goals & Contributions (4 goals)
    console.log('13. Creating 4 savings goals & initial contributions...');
    const emergencyGoal = await edApi('POST', '/savings', {
      name: 'Emergency Fund (6 Months)',
      target_amount: 6000,
      current_amount: 4050,
      target_date: '2027-06-30',
      goal_type: 'emergency_fund',
      is_protected: true,
      is_shared: false,
      priority: 1,
      monthly_contribution: 300,
      linked_account_id: marcus.id,
    });
    await edApi('POST', `/savings/${emergencyGoal.id}/contribute`, {
      amount: 150,
      from_account_id: hsbc.id,
      contribution_date: '2026-12-06',
      note: 'Early December emergency top-up',
    });

    await edApi('POST', '/savings', {
      name: 'Summer Portugal Holiday',
      target_amount: 2500,
      current_amount: 1350,
      target_date: '2027-07-01',
      goal_type: 'holiday',
      is_protected: false,
      is_shared: true,
      priority: 2,
      monthly_contribution: 250,
    });

    await edApi('POST', '/savings', {
      name: 'Annual MOT & Car Fund',
      target_amount: 600,
      current_amount: 280,
      target_date: '2027-11-30',
      goal_type: 'annual_mot',
      is_protected: false,
      is_shared: false,
      priority: 3,
      monthly_contribution: 50,
    });

    const houseGoal = await moApi('POST', '/savings', {
      name: 'House Deposit ISA',
      target_amount: 10000,
      current_amount: 2150,
      target_date: '2028-12-31',
      goal_type: 'house_deposit',
      is_protected: true,
      is_shared: true,
      priority: 1,
      monthly_contribution: 250,
      linked_account_id: monzoIsa.id,
    });
    await moApi('POST', `/savings/${houseGoal.id}/contribute`, {
      amount: 250,
      from_account_id: monzoPersonal.id,
      contribution_date: '2026-12-06',
      note: 'December ISA deposit',
    });

    // 14. Saved What-If Scenarios (2)
    console.log('14. Creating 2 saved What-If scenarios...');
    await edApi('POST', '/scenarios', {
      name: 'New Living Room Sofa (£1,200 @ 0% 12m)',
      scenario_type: 'purchase',
      assumptions_mode: 'expected',
      owner_scope: 'household',
      parameters_json: {
        total_cost_minor: 120000,
        deposit_minor: 0,
        financed_amount_minor: 120000,
        monthly_payment_minor: 10000,
        term_months: 12,
        apr_bps: 0,
        start_date: '2027-01-01',
      },
    });
    await edApi('POST', '/scenarios', {
      name: 'Family Car Upgrade (£180/mo 36m)',
      scenario_type: 'vehicle',
      assumptions_mode: 'expected',
      owner_scope: 'household',
      parameters_json: {
        total_cost_minor: 750000,
        deposit_minor: 100000,
        financed_amount_minor: 650000,
        monthly_payment_minor: 18000,
        monthly_running_cost_minor: 4500,
        term_months: 36,
        apr_bps: 690,
        start_date: '2027-03-01',
      },
    });

    // 15. Calm Alert Preferences & Trigger Live Evaluation
    console.log('15. Configuring calm alert preferences & evaluating live alerts...');
    await edApi('PUT', '/alerts/preferences', {
      promo_expiry_notice_days: [90, 60, 30, 7],
      upcoming_bill_notice_days: 14,
      low_balance_threshold: 250,
      notify_overdraft_risk: true,
      notify_loan_completion: true,
      notify_missed_savings: true,
      notify_annual_expenses: true,
    });
    await moApi('PUT', '/alerts/preferences', {
      promo_expiry_notice_days: [90, 60, 30, 7],
      upcoming_bill_notice_days: 14,
      low_balance_threshold: 200,
      notify_overdraft_risk: true,
      notify_loan_completion: true,
      notify_missed_savings: true,
      notify_annual_expenses: true,
    });

    // 16. Live End-to-End Verification as BOTH Eduardo and Monica
    console.log('\n=== LIVE VERIFICATION SUMMARY ===');
    const [edPersonal, edHousehold, moPersonal, edAlerts, moAlerts, edDebts, edResilience, edForecast, edTxs, moTxs] =
      await Promise.all([
        edApi('GET', '/dashboard/summary?showAiInsights=false&view=personal'),
        edApi('GET', '/dashboard/summary?showAiInsights=false&view=household'),
        moApi('GET', '/dashboard/summary?showAiInsights=false&view=personal'),
        edApi('GET', '/alerts?view=personal&refresh=true'),
        moApi('GET', '/alerts?view=personal&refresh=true'),
        edApi('GET', '/debts/summary?view=personal'),
        edApi('GET', '/savings/resilience?view=personal'),
        edApi('GET', '/forecast?months=24&view=personal&mode=expected'),
        edApi('GET', '/transactions'),
        moApi('GET', '/transactions'),
      ]);

    // Verify strict RLS privacy shield
    const edSeesMoPrivate = edTxs.some((t) =>
      String(t.note || '').includes('Secret Birthday Surprise'),
    );
    const moSeesEdPrivate = moTxs.some((t) =>
      String(t.note || '').includes('Secret Anniversary Gift'),
    );
    if (edSeesMoPrivate || moSeesEdPrivate) {
      throw new Error(
        `RLS PRIVACY FAILURE! edSeesMoPrivate=${edSeesMoPrivate}, moSeesEdPrivate=${moSeesEdPrivate}`,
      );
    }

    console.log('RLS Privacy Shield: PASS (neither partner sees the other\'s private surprise gift)');
    console.log('Eduardo Personal Dashboard:', JSON.stringify({
      availableCashToday: edPersonal.availableCashToday,
      committedBeforePayday: edPersonal.committedBeforePayday,
      safeToSpendToday: edPersonal.safeToSpendToday,
      projectedAfterPayday: edPersonal.projectedAfterPayday,
      excludedNonSpendableBalance: edPersonal.excludedNonSpendableBalance,
      coupleLedger: edPersonal.partnerDebt,
      daysUntilPayday: edPersonal.daysUntilPayday,
    }));
    console.log('Eduardo Household Dashboard:', JSON.stringify({
      availableCashToday: edHousehold.availableCashToday,
      committedBeforePayday: edHousehold.committedBeforePayday,
      safeToSpendToday: edHousehold.safeToSpendToday,
      excludedNonSpendableBalance: edHousehold.excludedNonSpendableBalance,
    }));
    console.log('Monica Personal Dashboard:', JSON.stringify({
      availableCashToday: moPersonal.availableCashToday,
      committedBeforePayday: moPersonal.committedBeforePayday,
      safeToSpendToday: moPersonal.safeToSpendToday,
      coupleLedger: moPersonal.partnerDebt,
      daysUntilPayday: moPersonal.daysUntilPayday,
    }));
    console.log('Eduardo Active Alerts:', edAlerts.counts.active, (edAlerts.alerts || []).map((a) => `${a.severity}:${a.title}`));
    console.log('Monica Active Alerts:', moAlerts.counts.active, (moAlerts.alerts || []).map((a) => `${a.severity}:${a.title}`));
    console.log('Eduardo Debts Summary:', JSON.stringify({
      activeCount: edDebts.activeCount,
      totalOutstanding: edDebts.totalOutstanding,
      monthlyDebtCommitments: edDebts.monthlyDebtCommitments,
      promoDeadlines: edDebts.upcomingPromoDeadlines?.length || 0,
    }));
    console.log('Eduardo Savings Resilience:', JSON.stringify({
      emergencyFundCoverageMonths: edResilience.emergencyFundCoverageMonths,
      protectedSavings: edResilience.protectedSavings,
      totalSavings: edResilience.totalSavings,
    }));
    console.log('Eduardo 24-Month Forecast months generated:', edForecast.months?.length || 0);
  } finally {
    srv.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('SEED FAILED:', err?.message || err);
  process.exit(1);
});
