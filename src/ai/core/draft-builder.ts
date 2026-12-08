import { AI_DESTRUCTIVE_TOOLS } from '../services/tool-registry.service';
import {
  AgentAction,
  AiActionDraft,
  AiChoiceOption,
  AiDraftEditableField,
  AiDraftRiskLevel,
  getBoolParam,
  getFloatParam,
  getIntParam,
  getStringParam,
} from './types';
import type { AiFetchedState } from '../mappers/ai-chat.mapper';

const ACTION_DOMAIN_MAP: Record<string, string> = {
  create_account: 'accounts',
  update_account: 'accounts',
  delete_account: 'accounts',
  create_account_type: 'account_types',
  update_account_type: 'account_types',
  delete_account_type: 'account_types',
  create_category: 'categories',
  update_category: 'categories',
  delete_category: 'categories',
  create_expense_nature: 'expense_natures',
  update_expense_nature: 'expense_natures',
  delete_expense_nature: 'expense_natures',
  create_transaction: 'transactions',
  update_transaction: 'transactions',
  delete_transaction: 'transactions',
  create_recurring_transaction: 'recurring_bills',
  update_recurring_transaction: 'recurring_bills',
  pay_recurring_transaction: 'recurring_bills',
  delete_recurring_transaction: 'recurring_bills',
  create_budget: 'budgets',
  update_budget: 'budgets',
  delete_budget: 'budgets',
  create_temporary_budget: 'temporary_budgets',
  update_temporary_budget: 'temporary_budgets',
  delete_temporary_budget: 'temporary_budgets',
  create_income_source: 'income_sources',
  update_income_source: 'income_sources',
  delete_income_source: 'income_sources',
  create_calendar_event: 'calendar',
  update_calendar_event: 'calendar',
  reconcile_calendar_event: 'calendar',
  delete_calendar_event: 'calendar',
  create_debt: 'debts',
  update_debt: 'debts',
  record_debt_payment: 'debts',
  mark_debt_paid: 'debts',
  delete_debt: 'debts',
  create_saving_goal: 'savings',
  update_saving_goal: 'savings',
  contribute_saving_goal: 'savings',
  withdraw_saving_goal: 'savings',
  delete_saving_goal: 'savings',
  create_settlement: 'settlements',
  delete_settlement: 'settlements',
  create_scenario: 'scenarios',
  update_scenario: 'scenarios',
  convert_scenario: 'scenarios',
  delete_scenario: 'scenarios',
  dismiss_alert: 'alerts',
  update_alert_preferences: 'alerts',
  update_user_profile: 'profile',
};

function fmtGbp(val: unknown): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return '£0.00';
  const abs = Math.abs(num).toFixed(2);
  return num < 0 ? `-£${abs}` : `£${abs}`;
}

function getRecStr(rec: Record<string, unknown>, key: string): string {
  const val = rec[key];
  return typeof val === 'string' ? val : '';
}

function findByIdOrName(
  list: Record<string, unknown>[] | null | undefined,
  idVal: string,
  nameVal: string,
  nameKey = 'name',
): Record<string, unknown> | undefined {
  if (!Array.isArray(list)) return undefined;
  if (idVal) {
    const byId = list.find((r) => getRecStr(r, 'id') === idVal);
    if (byId) return byId;
  }
  if (nameVal) {
    const lower = nameVal.trim().toLowerCase();
    const exact = list.find(
      (r) => getRecStr(r, nameKey).trim().toLowerCase() === lower,
    );
    if (exact) return exact;
    return list.find((r) =>
      getRecStr(r, nameKey).trim().toLowerCase().includes(lower),
    );
  }
  return undefined;
}

function humanizeActionTitle(actionType: string): string {
  return actionType
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function resolveDomainForAction(actionType: string): string {
  return ACTION_DOMAIN_MAP[actionType] || 'general';
}

export function buildNextStepsForDomain(domain: string): AiChoiceOption[] {
  switch (domain) {
    case 'budgets':
      return [
        { text: 'View all budgets', value: 'Show my current budgets' },
        {
          text: 'Check Safe to Spend',
          value: 'What is my Safe to Spend today?',
        },
      ];
    case 'transactions':
      return [
        {
          text: 'Check Safe to Spend',
          value: 'What is my Safe to Spend today?',
        },
        { text: 'Recent transactions', value: 'Show my last 10 transactions' },
      ];
    case 'accounts':
    case 'account_types':
      return [
        {
          text: 'View all accounts',
          value: 'Show all my accounts and balances',
        },
        {
          text: 'Check Safe to Spend',
          value: 'What is my Safe to Spend today?',
        },
      ];
    case 'debts':
      return [
        {
          text: 'View debt summary',
          value: 'Show my debt summary and promo deadlines',
        },
        {
          text: 'Simulate 0% transfer',
          value: 'Simulate a 0% balance transfer',
        },
      ];
    case 'savings':
      return [
        { text: 'Check resilience', value: 'Check my emergency fund coverage' },
        { text: 'View saving goals', value: 'Show all my saving goals' },
      ];
    case 'calendar':
    case 'recurring_bills':
      return [
        {
          text: 'Upcoming bills',
          value: 'Show my upcoming bills for the next 30 days',
        },
        {
          text: 'Check Safe to Spend',
          value: 'What is my Safe to Spend today?',
        },
      ];
    case 'scenarios':
      return [
        {
          text: 'View 24-month forecast',
          value: 'Show my 24-month cash flow forecast',
        },
        {
          text: 'View saved scenarios',
          value: 'Show my saved what-if scenarios',
        },
      ];
    case 'alerts':
      return [
        {
          text: 'View active alerts',
          value: 'Show my active financial alerts',
        },
        {
          text: 'Check Safe to Spend',
          value: 'What is my Safe to Spend today?',
        },
      ];
    default:
      return [
        {
          text: 'Check Safe to Spend',
          value: 'What is my Safe to Spend today?',
        },
        { text: 'View accounts', value: 'Show my accounts' },
      ];
  }
}

/**
 * Strips hallucinated "please review below and tap Confirm" copy whenever no
 * actual draft confirmation card is attached to the response.
 */
export function stripGhostConfirmText(
  reply: string,
  hasDraft: boolean,
): string {
  if (hasDraft || !reply) return reply;
  const ghostSentenceRegex =
    /(?:^|\s+)(?:please\s+)?(?:review\s+the\s+details\s+below|check\s+the\s+(?:draft|details)\s+below)[^.!?\n]*?(?:confirm|save\s+it|proceed)[^.!?\n]*[.!?]?/gi;
  const cleaned = reply
    .replace(ghostSentenceRegex, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : reply;
}

/**
 * Converts ANY mutation tool into a 100% human-in-the-loop AiActionDraft.
 * Keeps legacy flat keys on `create_transaction` and `create_account` for
 * seamless compatibility with the current live mobile APK.
 */
export function buildUniversalActionDraft(
  action: AgentAction,
  fetchedState: AiFetchedState,
  now: Date = new Date(),
): AiActionDraft {
  const actionType = action.type;
  const params = action.parameters || {};
  const domain = resolveDomainForAction(actionType);
  const riskLevel: AiDraftRiskLevel = AI_DESTRUCTIVE_TOOLS.has(actionType)
    ? 'destructive'
    : 'normal';

  const accounts = fetchedState.accounts?.data || [];
  const categories = fetchedState.categories?.data || [];
  const savingGoals = fetchedState.savingGoals?.data || [];
  const budgets = fetchedState.budgets?.data || [];
  const debts = fetchedState.debts?.data || [];
  const recurring = fetchedState.recurringBills?.data || [];
  const calendarEvents = fetchedState.calendarEvents?.data || [];
  const transactions = fetchedState.recentTransactions?.data || [];
  const incomeSources = fetchedState.incomeSources?.data?.sources || [];
  const scenarios = fetchedState.scenarios?.data || [];
  const alerts = Array.isArray(fetchedState.alerts?.data?.alerts)
    ? (fetchedState.alerts?.data?.alerts as Record<string, unknown>[])
    : [];

  const accountOptions = accounts.map((a) => ({
    label: getRecStr(a, 'name') || 'Account',
    value: getRecStr(a, 'id'),
  }));
  const categoryOptions = categories.map((c) => ({
    label: getRecStr(c, 'name') || 'Category',
    value: getRecStr(c, 'id'),
  }));

  // 1. CREATE TRANSACTION (keeps legacy flat TransactionDraft fields + universal envelope)
  if (actionType === 'create_transaction') {
    const amountVal = getFloatParam(params, ['amount', 'value'], 0);
    const txType = getStringParam(
      params,
      ['type', 'transaction_type'],
      'expense',
    );
    const categoryNameParam = getStringParam(params, [
      'category_name',
      'category',
      'categoryName',
    ]).trim();
    const categoryIdParam = getStringParam(params, [
      'category_id',
      'categoryId',
    ]).trim();
    const matchedCat = findByIdOrName(
      categories,
      categoryIdParam,
      categoryNameParam,
    );
    const categoryId = matchedCat
      ? getRecStr(matchedCat, 'id') || undefined
      : categoryIdParam || undefined;
    const categoryName = matchedCat
      ? getRecStr(matchedCat, 'name')
      : categoryNameParam || 'Uncategorized';

    const accountNameParam = getStringParam(params, [
      'account_name',
      'account',
    ]).trim();
    const accountIdParam = getStringParam(params, [
      'account_id',
      'accountId',
    ]).trim();
    let matchedAcc = findByIdOrName(accounts, accountIdParam, accountNameParam);
    if (!matchedAcc && accounts.length === 1) {
      matchedAcc = accounts[0];
    }
    const accountId = matchedAcc
      ? getRecStr(matchedAcc, 'id') || undefined
      : accountIdParam || undefined;
    const accountName = matchedAcc ? getRecStr(matchedAcc, 'name') : '';

    const transferNameParam = getStringParam(params, [
      'transfer_to_account_name',
      'to_account_name',
    ]).trim();
    const transferIdParam = getStringParam(params, [
      'transfer_to_account_id',
      'to_account_id',
    ]).trim();
    const matchedTransferAcc = findByIdOrName(
      accounts,
      transferIdParam,
      transferNameParam,
    );
    const transferToAccountId = matchedTransferAcc
      ? getRecStr(matchedTransferAcc, 'id') || undefined
      : transferIdParam || undefined;

    const savingGoalNameParam = getStringParam(params, [
      'saving_goal_name',
      'saving_goal',
      'goal',
    ]).trim();
    const savingGoalIdParam = getStringParam(params, [
      'saving_goal_id',
      'savingGoalId',
    ]).trim();
    const matchedGoal = findByIdOrName(
      savingGoals,
      savingGoalIdParam,
      savingGoalNameParam,
    );
    const savingGoalId = matchedGoal
      ? getRecStr(matchedGoal, 'id') || undefined
      : savingGoalIdParam || undefined;

    const description = getStringParam(
      params,
      ['note', 'description', 'memo'],
      categoryName !== 'Uncategorized' ? categoryName : 'Logged via AI Copilot',
    );
    const date = getStringParam(
      params,
      ['date'],
      now.toISOString().split('T')[0],
    );
    const scopeRaw = getStringParam(params, ['scope', 'transaction_scope']);
    const scope =
      scopeRaw === 'private' ||
      scopeRaw === 'shared' ||
      scopeRaw === 'household'
        ? scopeRaw
        : 'household';
    const responsibilityType = getStringParam(
      params,
      ['responsibility_type', 'responsibilityType'],
      'personal',
    );
    const status = getStringParam(params, ['status'], 'posted');
    const payerId = getStringParam(params, ['payer_id', 'payerId']);
    const allocatedUserId = getStringParam(params, [
      'allocated_user_id',
      'allocatedUserId',
    ]);
    const allocationMode = getStringParam(params, [
      'allocation_mode',
      'allocationMode',
    ]);

    const payload: Record<string, unknown> = {
      amount: amountVal,
      type: txType,
      note: description,
      date,
      scope,
      responsibility_type: responsibilityType,
      status,
      ...(categoryId ? { category_id: categoryId } : {}),
      ...(categoryNameParam ? { category_name: categoryName } : {}),
      ...(accountId ? { account_id: accountId } : {}),
      ...(transferToAccountId
        ? { transfer_to_account_id: transferToAccountId }
        : {}),
      ...(savingGoalId ? { saving_goal_id: savingGoalId } : {}),
      ...(payerId ? { paid_by_id: payerId } : {}),
      ...(allocatedUserId ? { allocated_user_id: allocatedUserId } : {}),
      ...(allocationMode ? { allocation_mode: allocationMode } : {}),
    };

    const payerOptions: { label: string; value: string }[] = [];
    const selfProfile = fetchedState.household?.data?.profile;
    const selfId = selfProfile ? getRecStr(selfProfile, 'id') : '';
    if (selfId) {
      const selfLabel = getRecStr(selfProfile || {}, 'first_name') || 'Me';
      payerOptions.push({ label: selfLabel, value: selfId });
    }
    const partnerRaw = fetchedState.household?.data?.status?.partner;
    if (partnerRaw && typeof partnerRaw === 'object') {
      const partnerObj = partnerRaw as Record<string, unknown>;
      const partnerId = getRecStr(partnerObj, 'id');
      if (partnerId && partnerId !== selfId) {
        const partnerLabel =
          getRecStr(partnerObj, 'displayName') ||
          getRecStr(partnerObj, 'firstName') ||
          'Partner';
        payerOptions.push({ label: partnerLabel, value: partnerId });
      }
    }

    const editableFields: AiDraftEditableField[] = [
      {
        key: 'type',
        label: 'Type',
        fieldType: 'select',
        value: txType,
        options: [
          { label: 'Expense', value: 'expense' },
          { label: 'Income', value: 'income' },
          { label: 'Transfer', value: 'transfer' },
          { label: 'Refund', value: 'refund' },
        ],
      },
      {
        key: 'amount',
        label: 'Amount (£)',
        fieldType: 'number',
        value: amountVal,
        required: true,
      },
      {
        key: 'note',
        label: 'Description',
        fieldType: 'text',
        value: description,
      },
      { key: 'date', label: 'Date', fieldType: 'date', value: date },
      {
        key: 'account_id',
        label: 'Account',
        fieldType: 'select',
        value: accountId || '',
        options: accountOptions,
      },
      {
        key: 'transfer_to_account_id',
        label: 'Transfer To',
        fieldType: 'select',
        value: transferToAccountId || '',
        options: accountOptions,
      },
      {
        key: 'category_id',
        label: 'Category',
        fieldType: 'select',
        value: categoryId || '',
        options: categoryOptions,
      },
      ...(payerOptions.length > 1
        ? [
            {
              key: 'paid_by_id',
              label: 'Paid By',
              fieldType: 'select' as const,
              value: payerId || selfId,
              options: payerOptions,
            },
          ]
        : []),
      {
        key: 'responsibility_type',
        label: 'Responsibility',
        fieldType: 'select',
        value: responsibilityType,
        options: [
          { label: 'Personal', value: 'personal' },
          { label: 'Agreed', value: 'agreed_responsibility' },
          { label: 'Reimbursable Split', value: 'reimbursable_split' },
        ],
      },
      {
        key: 'allocation_mode',
        label: 'Split Mode',
        fieldType: 'select',
        value:
          allocationMode === 'single_user' ? 'mine' : allocationMode || 'mine',
        options: [
          { label: '100% Mine', value: 'mine' },
          { label: '50/50 Split', value: 'equal_split' },
        ],
      },
      {
        key: 'scope',
        label: 'Privacy Scope',
        fieldType: 'select',
        value: scope,
        options: [
          { label: 'Household', value: 'household' },
          { label: 'Shared', value: 'shared' },
          { label: 'Private', value: 'private' },
        ],
      },
    ];

    return {
      // Universal envelope
      actionType,
      domain,
      title: `Log ${humanizeActionTitle(txType)}`,
      summary: `${humanizeActionTitle(txType)} of ${fmtGbp(amountVal)} for "${description}" (${categoryName})${accountName ? ` from ${accountName}` : ''} on ${date}.`,
      riskLevel: 'normal',
      editableFields,
      payload,
      confidence: 0.95,
      needsConfirmation: true,
      // Legacy flat TransactionDraftCard keys (omit empty strings so they never clobber payload)
      amount: amountVal,
      description,
      categoryName,
      ...(categoryId ? { categoryId } : {}),
      ...(accountId ? { accountId } : {}),
      ...(savingGoalId ? { savingGoalId } : {}),
      type: txType,
      scope,
      date,
      ...(payerId ? { payerId } : {}),
      ...(allocatedUserId ? { allocatedUserId } : {}),
      ...(allocationMode
        ? {
            allocationMode:
              allocationMode === 'single_user' ? 'mine' : allocationMode,
          }
        : {}),
      responsibility_type: responsibilityType,
      ...(transferToAccountId
        ? { transfer_to_account_id: transferToAccountId }
        : {}),
      status,
    };
  }

  // 2. CREATE ACCOUNT (keeps legacy flat AccountDraftCard fields + universal envelope)
  if (actionType === 'create_account') {
    const name = getStringParam(params, [
      'name',
      'account_name',
      'accountName',
    ]).trim();
    const accType = getStringParam(
      params,
      ['type', 'account_type', 'accountType'],
      'bank',
    );
    const balanceVal = getFloatParam(
      params,
      ['balance', 'initial_balance', 'value'],
      0,
    );
    const accountPurpose = getStringParam(
      params,
      ['account_purpose', 'purpose'],
      accType === 'credit_card'
        ? 'credit_card'
        : accType === 'savings' || accType === 'isa'
          ? 'savings'
          : 'spending',
    );
    const includedInSafe = getBoolParam(
      params,
      ['included_in_safe_to_spend'],
      accountPurpose === 'spending',
    );
    const isJoint = getBoolParam(params, ['is_joint'], false);
    const institution = getStringParam(params, ['institution']);

    const payload: Record<string, unknown> = {
      name,
      type: accType,
      balance: balanceVal,
      account_purpose: accountPurpose,
      included_in_safe_to_spend: includedInSafe,
      is_joint: isJoint,
      ...(institution ? { institution } : {}),
    };

    return {
      actionType,
      domain,
      title: `Create Account "${name || 'New Account'}"`,
      summary: `Create ${isJoint ? 'joint ' : ''}${accType} account "${name || 'New Account'}" (${accountPurpose}) with starting balance ${fmtGbp(balanceVal)}.`,
      riskLevel: 'normal',
      editableFields: [
        {
          key: 'name',
          label: 'Account Name',
          fieldType: 'text',
          value: name,
          required: true,
        },
        {
          key: 'type',
          label: 'Account Type',
          fieldType: 'text',
          value: accType,
        },
        {
          key: 'balance',
          label: 'Starting Balance (£)',
          fieldType: 'number',
          value: balanceVal,
        },
        {
          key: 'account_purpose',
          label: 'Purpose',
          fieldType: 'select',
          value: accountPurpose,
          options: [
            { label: 'Spending', value: 'spending' },
            { label: 'Savings', value: 'savings' },
            { label: 'Emergency Fund', value: 'emergency_fund' },
            { label: 'Credit Card', value: 'credit_card' },
            { label: 'Investment', value: 'investment' },
          ],
        },
        {
          key: 'is_joint',
          label: 'Joint Account (50/50)',
          fieldType: 'boolean',
          value: Boolean(isJoint),
        },
      ],
      payload,
      confidence: 0.95,
      needsConfirmation: true,
      // Legacy AccountDraftCard keys
      type: 'create_account',
      name,
      account_type: accType,
      balance: balanceVal,
      is_joint: isJoint,
    };
  }

  // 3. CREATE / UPDATE / DELETE BUDGET
  if (actionType === 'create_budget') {
    const categoryNameParam = getStringParam(params, [
      'category_name',
      'category',
      'categoryName',
    ]).trim();
    const categoryIdParam = getStringParam(params, [
      'category_id',
      'categoryId',
    ]);
    const matchedCat = findByIdOrName(
      categories,
      categoryIdParam,
      categoryNameParam,
    );
    const categoryId = matchedCat
      ? getRecStr(matchedCat, 'id')
      : categoryIdParam;
    const categoryName = matchedCat
      ? getRecStr(matchedCat, 'name')
      : categoryNameParam || 'Category';
    const amount = getFloatParam(params, ['amount', 'limit'], 0);
    const month = getIntParam(params, ['month'], now.getUTCMonth() + 1);
    const year = getIntParam(params, ['year'], now.getUTCFullYear());
    const isShared = getBoolParam(params, ['is_shared'], false) ?? false;
    const expenseKind = getStringParam(params, ['expense_kind'], 'variable');

    const payload: Record<string, unknown> = {
      ...(categoryId ? { category_id: categoryId } : {}),
      category_name: categoryName,
      amount,
      month,
      year,
      is_shared: isShared,
      expense_kind: expenseKind,
    };

    return {
      actionType,
      domain,
      title: `Create ${categoryName} Budget`,
      summary: `Set a ${isShared ? 'shared ' : ''}${fmtGbp(amount)} ${expenseKind} budget for "${categoryName}" in ${month}/${year}.`,
      riskLevel: 'normal',
      editableFields: [
        {
          key: 'category_name',
          label: 'Category',
          fieldType: 'text',
          value: categoryName,
          required: true,
        },
        {
          key: 'amount',
          label: 'Budget Limit (£)',
          fieldType: 'number',
          value: amount,
          required: true,
        },
        {
          key: 'month',
          label: 'Month (1-12)',
          fieldType: 'number',
          value: month,
        },
        { key: 'year', label: 'Year', fieldType: 'number', value: year },
        {
          key: 'is_shared',
          label: 'Shared Budget',
          fieldType: 'boolean',
          value: isShared,
        },
      ],
      payload,
      confidence: 0.95,
      needsConfirmation: true,
    };
  }

  if (actionType === 'update_budget') {
    const id = getStringParam(params, ['id', 'budget_id']);
    const existing = findByIdOrName(budgets, id, '');
    const amount = getFloatParam(
      params,
      ['amount', 'limit'],
      Number(existing?.amount ?? 0),
    );
    const isShared = getBoolParam(params, ['is_shared']);
    const expenseKind = getStringParam(params, ['expense_kind']);
    const payload: Record<string, unknown> = {
      id,
      amount,
      ...(isShared !== undefined ? { is_shared: isShared } : {}),
      ...(expenseKind ? { expense_kind: expenseKind } : {}),
    };
    return {
      actionType,
      domain,
      title: 'Update Budget',
      summary: `Update budget (${id || 'selected'}) limit to ${fmtGbp(amount)}.`,
      riskLevel: 'normal',
      editableFields: [
        {
          key: 'amount',
          label: 'New Budget Limit (£)',
          fieldType: 'number',
          value: amount,
          required: true,
        },
      ],
      payload,
      confidence: 0.95,
      needsConfirmation: true,
    };
  }

  if (actionType === 'delete_budget') {
    const id = getStringParam(params, ['id', 'budget_id']);
    const existing = findByIdOrName(budgets, id, '');
    const existingMonth = Number(existing?.month ?? 0);
    const existingYear = Number(existing?.year ?? 0);
    const existingLabel = existing
      ? `${fmtGbp(existing.amount)} (${existingMonth}/${existingYear})`
      : id;
    return {
      actionType,
      domain,
      title: 'Delete Budget',
      summary: `Permanently delete budget ${existingLabel}. This cannot be undone.`,
      riskLevel: 'destructive',
      editableFields: [],
      payload: { id },
      confidence: 0.95,
      needsConfirmation: true,
    };
  }

  // 4. GENERIC HANDLER COVERING ALL REMAINING 46 WRITE/UPDATE/DELETE/ACTION TOOLS
  const recordId = getStringParam(params, [
    'id',
    'debt_id',
    'goal_id',
    'event_id',
    'scenario_id',
    'alert_id',
    'plan_id',
    'source_id',
    'recurring_id',
    'account_id',
    'category_id',
    'transaction_id',
  ]);

  // Enrich destructive delete labels from loaded state when available
  let targetLabel =
    getStringParam(params, ['name', 'title', 'creditor', 'note', 'label']) ||
    recordId;
  if (!targetLabel || targetLabel === recordId) {
    const poolByDomain: Record<string, Record<string, unknown>[]> = {
      accounts,
      categories,
      transactions,
      recurring_bills: recurring,
      debts,
      savings: savingGoals,
      calendar: calendarEvents,
      income_sources: incomeSources,
      scenarios,
      alerts,
    };
    const match = findByIdOrName(poolByDomain[domain], recordId, '');
    if (match) {
      targetLabel =
        getRecStr(match, 'name') ||
        getRecStr(match, 'title') ||
        getRecStr(match, 'creditor') ||
        getRecStr(match, 'note') ||
        recordId;
    }
  }

  const normalizedPayload: Record<string, unknown> = { ...params };
  if (recordId && !normalizedPayload.id) {
    normalizedPayload.id = recordId;
  }

  // Build concise inline editable fields for non-destructive scalar parameters
  const editableFields: AiDraftEditableField[] = [];
  if (riskLevel !== 'destructive') {
    for (const [key, val] of Object.entries(normalizedPayload)) {
      if (
        key === 'id' ||
        key.endsWith('_id') ||
        val === undefined ||
        val === null ||
        typeof val === 'object'
      ) {
        continue;
      }
      const fieldType: AiDraftEditableField['fieldType'] =
        typeof val === 'boolean'
          ? 'boolean'
          : typeof val === 'number'
            ? 'number'
            : key.includes('date')
              ? 'date'
              : 'text';
      editableFields.push({
        key,
        label: humanizeActionTitle(key),
        fieldType,
        value: val,
      });
      if (editableFields.length >= 6) break;
    }
  }

  const amountMention =
    params.amount !== undefined
      ? ` (${fmtGbp(params.amount)})`
      : params.outstanding_balance !== undefined
        ? ` (${fmtGbp(params.outstanding_balance)})`
        : params.target_amount !== undefined
          ? ` (Target ${fmtGbp(params.target_amount)})`
          : params.expected_amount !== undefined
            ? ` (${fmtGbp(params.expected_amount)})`
            : '';

  const title = humanizeActionTitle(actionType);
  const summary =
    actionType === 'convert_scenario'
      ? `Convert What-If scenario "${targetLabel}" into real planned events and/or debts. Review carefully before confirming.`
      : riskLevel === 'destructive'
        ? `Permanently delete ${domain.replace(/_/g, ' ')} record "${targetLabel}". This cannot be undone.`
        : `${title}${targetLabel ? `: "${targetLabel}"` : ''}${amountMention}.`;

  return {
    actionType,
    domain,
    title,
    summary,
    riskLevel,
    editableFields,
    payload: normalizedPayload,
    confidence: 0.95,
    needsConfirmation: true,
  };
}
