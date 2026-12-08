import { Injectable } from '@nestjs/common';
import { buildUniversalActionDraft } from '../core/draft-builder';
import { SystemContext } from '../core/prompts';
import { AgentAction, AiActionDraft, AiChoiceOption } from '../core/types';
import {
  AiModelOptionDto,
  AiModelsDiscoveryResponseDto,
} from '../models/ai-chat.dto';
import { AiModelsDiscoveryData } from '../services/ai.service';

export interface LoadedSlice<T = unknown> {
  loaded: boolean;
  data: T | null;
}

export interface AiFetchedState {
  accounts: LoadedSlice<Record<string, unknown>[]>;
  accountTypes?: LoadedSlice<Record<string, unknown>[]>;
  categories: LoadedSlice<Record<string, unknown>[]>;
  expenseNatures?: LoadedSlice<Record<string, unknown>[]>;
  recentTransactions: LoadedSlice<Record<string, unknown>[]>;
  budgets: LoadedSlice<Record<string, unknown>[]>;
  temporaryBudgets?: LoadedSlice<{
    plans: Record<string, unknown>[];
    affordability: Record<string, unknown> | null;
  }>;
  recurringBills: LoadedSlice<Record<string, unknown>[]>;
  savingGoals: LoadedSlice<Record<string, unknown>[]>;
  savingsResilience?: LoadedSlice<Record<string, unknown>>;
  incomeSources?: LoadedSlice<{
    sources: Record<string, unknown>[];
    cycleWindow: Record<string, unknown> | null;
  }>;
  calendarEvents?: LoadedSlice<Record<string, unknown>[]>;
  calendarProjection?: LoadedSlice<Record<string, unknown>>;
  debts?: LoadedSlice<Record<string, unknown>[]>;
  debtSummary?: LoadedSlice<Record<string, unknown>>;
  balanceTransferSimulation?: LoadedSlice<Record<string, unknown>>;
  settlements?: LoadedSlice<Record<string, unknown>[]>;
  household?: LoadedSlice<{
    status: Record<string, unknown> | null;
    profile: Record<string, unknown> | null;
    jointTopUp: Record<string, unknown> | null;
  }>;
  dashboardSummary?: LoadedSlice<Record<string, unknown>>;
  forecast?: LoadedSlice<Record<string, unknown>>;
  scenarios?: LoadedSlice<Record<string, unknown>[]>;
  whatIfSimulation?: LoadedSlice<Record<string, unknown>>;
  analytics?: LoadedSlice<Record<string, unknown>>;
  alerts?: LoadedSlice<Record<string, unknown>>;
  alertPreferences?: LoadedSlice<Record<string, unknown>>;
  toolErrors?: string[];
}

export function createEmptyAiFetchedState(): AiFetchedState {
  return {
    accounts: { loaded: false, data: null },
    accountTypes: { loaded: false, data: null },
    categories: { loaded: false, data: null },
    expenseNatures: { loaded: false, data: null },
    recentTransactions: { loaded: false, data: null },
    budgets: { loaded: false, data: null },
    temporaryBudgets: { loaded: false, data: null },
    recurringBills: { loaded: false, data: null },
    savingGoals: { loaded: false, data: null },
    savingsResilience: { loaded: false, data: null },
    incomeSources: { loaded: false, data: null },
    calendarEvents: { loaded: false, data: null },
    calendarProjection: { loaded: false, data: null },
    debts: { loaded: false, data: null },
    debtSummary: { loaded: false, data: null },
    balanceTransferSimulation: { loaded: false, data: null },
    settlements: { loaded: false, data: null },
    household: { loaded: false, data: null },
    dashboardSummary: { loaded: false, data: null },
    forecast: { loaded: false, data: null },
    scenarios: { loaded: false, data: null },
    whatIfSimulation: { loaded: false, data: null },
    analytics: { loaded: false, data: null },
    alerts: { loaded: false, data: null },
    alertPreferences: { loaded: false, data: null },
    toolErrors: [],
  };
}

function asNum(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function asStr(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

function fmtGbp(value: unknown): string {
  const num = asNum(value, 0);
  const abs = Math.abs(num).toFixed(2);
  return num < 0 ? `-£${abs}` : `£${abs}`;
}

function fmtMinorGbp(minor: unknown): string {
  return fmtGbp(asNum(minor, 0) / 100);
}

function asObj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function asObjArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

const LEADING_PILL_PREFIX_RE =
  /^(?:please\s+)?(?:use|choose|select|pick|pay\s+from|log\s+from|spend\s+from|from|with|set\s+to|make\s+it|switch\s+to)\s+/i;

function normalizePillText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}£.\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingPillPrefix(normalized: string): string {
  let current = normalized;
  let previous = '';
  while (current !== previous) {
    previous = current;
    current = current.replace(LEADING_PILL_PREFIX_RE, '').trim();
  }
  return current;
}

function isChoiceOption(item: unknown): item is AiChoiceOption {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.text === 'string' &&
    candidate.text.trim().length > 0 &&
    typeof candidate.value === 'string' &&
    candidate.value.trim().length > 0
  );
}

export function dedupeChoiceAndNextStepPills(
  rawChoices: unknown,
  rawNextSteps: AiChoiceOption[] | null | undefined,
  hasPendingDraft: boolean,
): {
  choices: AiChoiceOption[] | null;
  nextSteps: AiChoiceOption[] | null;
} {
  const seenKeys = new Set<string>();

  const registerAndCheck = (option: AiChoiceOption): boolean => {
    const normText = normalizePillText(option.text);
    const normVal = normalizePillText(option.value);
    const strippedText = stripLeadingPillPrefix(normText);
    const strippedVal = stripLeadingPillPrefix(normVal);

    const keys = [normText, normVal, strippedText, strippedVal].filter(Boolean);
    if (keys.some((k) => seenKeys.has(k))) {
      return false;
    }
    for (const k of keys) {
      seenKeys.add(k);
    }
    return true;
  };

  const cleanedChoices: AiChoiceOption[] = [];
  if (Array.isArray(rawChoices)) {
    for (const item of rawChoices) {
      if (!isChoiceOption(item)) continue;
      const cleanOption: AiChoiceOption = {
        text: item.text.trim(),
        value: item.value.trim(),
      };
      if (registerAndCheck(cleanOption)) {
        cleanedChoices.push(cleanOption);
      }
    }
  }

  const cleanedNextSteps: AiChoiceOption[] = [];
  if (!hasPendingDraft && Array.isArray(rawNextSteps)) {
    for (const item of rawNextSteps) {
      if (!isChoiceOption(item)) continue;
      const cleanOption: AiChoiceOption = {
        text: item.text.trim(),
        value: item.value.trim(),
      };
      if (registerAndCheck(cleanOption)) {
        cleanedNextSteps.push(cleanOption);
      }
    }
  }

  return {
    choices: cleanedChoices.length > 0 ? cleanedChoices : null,
    nextSteps: cleanedNextSteps.length > 0 ? cleanedNextSteps : null,
  };
}

@Injectable()
export class AiChatMapper {
  toSystemContext(
    fetchedState: AiFetchedState,
    householdMembers?: { id: string; display_name: string }[],
  ): SystemContext {
    const context: SystemContext = {};

    if (householdMembers && householdMembers.length > 0) {
      context.householdMembers = householdMembers.map((member) => ({
        id: member.id,
        displayName: member.display_name,
      }));
    }

    if (fetchedState.accounts?.loaded) {
      const list = fetchedState.accounts.data || [];
      context.totalBalance = list.reduce(
        (sum, acc) => sum + asNum(acc.balance, 0),
        0,
      );
      context.formattedAccounts =
        list
          .map((acc) => {
            const id = asStr(acc.id, 'unknown');
            const name = asStr(acc.name, 'Unnamed');
            const type = asStr(acc.type, 'bank');
            const purpose = asStr(acc.account_purpose, 'spending');
            const safe = acc.included_in_safe_to_spend === false ? 'no' : 'yes';
            const joint = acc.is_joint === true ? 'yes' : 'no';
            const inst = asStr(acc.institution);
            const extras = [
              `purpose: ${purpose}`,
              `type: ${type}`,
              `safe_to_spend: ${safe}`,
              `joint: ${joint}`,
              ...(inst ? [`institution: ${inst}`] : []),
            ].join(', ');
            return `- [UUID: "${id}"] ${name} (${extras}): ${fmtGbp(acc.balance)}`;
          })
          .join('\n') || 'No accounts linked';
    }

    if (fetchedState.categories?.loaded) {
      const list = fetchedState.categories.data || [];
      context.formattedCategories =
        list
          .map((cat) => {
            const id = asStr(cat.id, 'unknown');
            const name = asStr(cat.name, 'Unnamed');
            const type = asStr(cat.type, 'expense');
            const nature = asStr(cat.nature_of_expense);
            return `- [UUID: "${id}"] ${name} (type: ${type}${nature ? `, nature: ${nature}` : ''})`;
          })
          .join('\n') || 'No custom categories created';
    }

    if (fetchedState.recentTransactions?.loaded) {
      const list = fetchedState.recentTransactions.data || [];
      context.formattedTransactions =
        list
          .map((tx) => {
            const id = asStr(tx.id, 'unknown');
            const catRaw = tx.categories;
            const cat = Array.isArray(catRaw)
              ? asObj(catRaw[0])
              : asObj(catRaw);
            const catName = asStr(cat.name, 'Uncategorized');
            const txType = asStr(tx.type, 'expense');
            const scope = asStr(tx.scope, 'shared');
            const responsibility = asStr(tx.responsibility_type, 'personal');
            const accId = asStr(tx.account_id);
            const note = asStr(tx.note);
            const date = asStr(tx.date);
            return `- [UUID: "${id}"] ${txType}: ${fmtGbp(tx.amount)} on ${date} | Category: "${catName}" | AccountUUID: "${accId}" | Scope: ${scope} | Responsibility: ${responsibility} | Note: "${note}"`;
          })
          .join('\n') || 'No recent transactions';
    }

    if (fetchedState.budgets?.loaded) {
      const list = fetchedState.budgets.data || [];
      context.formattedBudgets =
        list
          .map((b) => {
            const id = asStr(b.id, 'unknown');
            const catRaw = b.categories;
            const cat = Array.isArray(catRaw)
              ? asObj(catRaw[0])
              : asObj(catRaw);
            const catName = asStr(cat.name, 'Category');
            const catId = asStr(b.category_id);
            const shared = b.is_shared === true ? 'yes' : 'no';
            const kind = asStr(b.expense_kind, 'variable');
            return `- [UUID: "${id}"] Budget for "${catName}" (CategoryUUID: "${catId}", shared: ${shared}, kind: ${kind}): Limit ${fmtGbp(b.amount)} (Month: ${asNum(b.month)}/${asNum(b.year)})`;
          })
          .join('\n') || 'No category budgets set';
    }

    if (fetchedState.recurringBills?.loaded) {
      const list = fetchedState.recurringBills.data || [];
      context.formattedBills =
        list
          .map((b) => {
            const id = asStr(b.id, 'unknown');
            const note = asStr(b.note, 'Recurring bill');
            const freq = asStr(b.frequency, 'monthly');
            const nextDate = asStr(b.next_run_date, 'N/A');
            const txType = asStr(b.type, 'expense');
            return `- [UUID: "${id}"] ${note} (${txType}, ${freq}): ${fmtGbp(b.amount)}, Next due: ${nextDate}`;
          })
          .join('\n') || 'No active recurring bills or subscriptions';
    }

    if (fetchedState.savingGoals?.loaded) {
      const list = fetchedState.savingGoals.data || [];
      context.formattedSavingGoals =
        list
          .map((s) => {
            const id = asStr(s.id, 'unknown');
            const name = asStr(s.name, 'Goal');
            const goalType = asStr(s.goal_type, 'general');
            const protectedFlag = s.is_protected === true ? 'yes' : 'no';
            const monthlyMinor = asNum(s.monthly_contribution_minor, 0);
            const monthlyStr =
              monthlyMinor > 0
                ? `, Monthly target: ${fmtMinorGbp(monthlyMinor)}`
                : '';
            return `- [UUID: "${id}"] "${name}" (type: ${goalType}, protected: ${protectedFlag}): Saved ${fmtGbp(s.current_amount)} / Target ${fmtGbp(s.target_amount)}${monthlyStr} (Target Date: ${asStr(s.target_date, 'N/A')})`;
          })
          .join('\n') || 'No saving goals set';
    }

    // --- Extended Confirmed Facts Sections ---
    const factSections: string[] = [];

    if (
      fetchedState.dashboardSummary?.loaded &&
      fetchedState.dashboardSummary.data
    ) {
      const d = fetchedState.dashboardSummary.data;
      const cycle = asObj(d.cycleWindow);
      const breakdown = asObjArray(d.safeToSpendBreakdown);
      const lines = [
        `DASHBOARD SAFE-TO-SPEND v2 (view: ${asStr(d.viewMode, 'personal')}, cycle: ${asStr(d.cycleMode, 'payday')} ${asStr(cycle.startDate)} to ${asStr(cycle.endDate)}, daysUntilPayday: ${asNum(d.daysUntilPayday)}):`,
        `- Available Cash Today: ${fmtGbp(d.availableCashToday)}`,
        `- Committed Before Payday: ${fmtGbp(d.committedBeforePayday)}`,
        `- Safe to Spend Today: ${fmtGbp(d.safeToSpendToday)}`,
        `- Projected Balance Before Payday: ${fmtGbp(d.projectedBeforePayday)}`,
        `- Projected Balance After Payday: ${fmtGbp(d.projectedAfterPayday)}`,
        `- Minimum Safe Buffer: ${fmtGbp(d.minimumSafeBuffer)}`,
        `- Emergency Fund Coverage: ${d.emergencyFundMonths !== null && d.emergencyFundMonths !== undefined ? `${asNum(d.emergencyFundMonths).toFixed(1)} months` : 'N/A'}`,
      ];
      if (d.partnerDebt && typeof d.partnerDebt === 'object') {
        const pd = asObj(d.partnerDebt);
        lines.push(
          `- Couple Reimbursable Ledger: ${asStr(pd.direction, 'settled')} (${fmtGbp(pd.amount)})`,
        );
      }
      if (breakdown.length > 0) {
        lines.push('  Breakdown lines:');
        for (const item of breakdown.slice(0, 10)) {
          lines.push(
            `  * ${asStr(item.label)}: ${fmtGbp(item.amount)} (${asStr(item.type, 'item')})`,
          );
        }
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.household?.loaded && fetchedState.household.data) {
      const { status, profile, jointTopUp } = fetchedState.household.data;
      const lines = ['HOUSEHOLD & PROFILE SETTINGS:'];
      if (profile) {
        lines.push(
          `- Your Profile [UUID: "${asStr(profile.id)}"]: Payday day ${asNum(profile.payday_day, 1)}, Weekend shift: ${asStr(profile.payday_weekend_adjustment, 'none')}, Reporting cycle: ${asStr(profile.reporting_cycle_mode, 'payday')}, Minimum safe buffer: ${fmtGbp(profile.minimum_safe_buffer)}`,
        );
      }
      if (status) {
        const partner = status.partner ? asObj(status.partner) : null;
        lines.push(
          partner
            ? `- Linked Partner: "${asStr(partner.displayName)}" [UUID: "${asStr(partner.id)}"]`
            : '- Linked Partner: None',
        );
      }
      if (jointTopUp) {
        lines.push(
          `- Joint Top-Up Recommendation: Total ${fmtGbp(jointTopUp.recommendedTotalTopUp)} (Your share: ${fmtGbp(asObj(jointTopUp.myContribution).recommendedTopUp)}, Funding gap: ${fmtGbp(jointTopUp.fundingGap)})`,
        );
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.accountTypes?.loaded) {
      const list = fetchedState.accountTypes.data || [];
      factSections.push(
        `ACCOUNT TYPES:\n${list.map((t) => `- [UUID: "${asStr(t.id)}"] ${asStr(t.name)}`).join('\n') || 'None'}`,
      );
    }

    if (fetchedState.expenseNatures?.loaded) {
      const list = fetchedState.expenseNatures.data || [];
      factSections.push(
        `EXPENSE NATURES:\n${list.map((n) => `- [UUID: "${asStr(n.id)}"] ${asStr(n.name)}`).join('\n') || 'None'}`,
      );
    }

    if (fetchedState.incomeSources?.loaded && fetchedState.incomeSources.data) {
      const { sources, cycleWindow } = fetchedState.incomeSources.data;
      const lines = ['INCOME SOURCES & PAYDAY CYCLE:'];
      if (cycleWindow) {
        lines.push(
          `- Active Payday Cycle: ${asStr(cycleWindow.cycleStartDate)} to ${asStr(cycleWindow.cycleEndDate)} (Next payday: ${asStr(cycleWindow.nextPaydayDate)}, days left: ${asNum(cycleWindow.daysUntilPayday)})`,
        );
      }
      if (sources.length === 0) {
        lines.push('- No income sources configured');
      } else {
        for (const src of sources) {
          lines.push(
            `- [UUID: "${asStr(src.id)}"] "${asStr(src.name)}": ${fmtMinorGbp(src.expected_amount_minor)} (${asStr(src.frequency, 'monthly')}, payday day ${asNum(src.payday_day)}, next: ${asStr(src.next_expected_date)}, household_visible: ${src.is_household_visible === true ? 'yes' : 'no'})`,
          );
        }
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.debts?.loaded) {
      const list = fetchedState.debts.data || [];
      const lines = ['DEBTS & CREDIT LIABILITIES:'];
      if (list.length === 0) {
        lines.push('- No debts recorded');
      } else {
        for (const debt of list) {
          const metrics = asObj(debt.metrics);
          const promoDate = asStr(debt.promo_expiry_date);
          const promoPart = promoDate
            ? `, 0% Promo ends ${promoDate} (required/mo to clear: ${fmtMinorGbp(metrics.requiredMonthlyToClearPromoMinor)})`
            : '';
          const compDate =
            asStr(debt.expected_completion_date) ||
            asStr(metrics.projectedPayoffDate);
          const compPart = compDate ? `, finishes ${compDate}` : '';
          lines.push(
            `- [UUID: "${asStr(debt.id)}"] "${asStr(debt.creditor)}" (${asStr(debt.debt_type)}, ${asStr(debt.repayment_structure)}, scope: ${asStr(debt.owner_scope)}, status: ${asStr(debt.status)}): Balance ${fmtGbp(debt.outstanding_balance)}, Monthly ${fmtGbp(debt.agreed_monthly_payment || debt.min_monthly_payment)}, APR ${asNum(debt.apr_percent).toFixed(2)}%${promoPart}${compPart}`,
          );
        }
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.debtSummary?.loaded && fetchedState.debtSummary.data) {
      const ds = fetchedState.debtSummary.data;
      const promoList = asObjArray(ds.upcomingPromoDeadlines);
      const milestones = asObjArray(ds.completionMilestones);
      const lines = [
        `DEBT SUMMARY & MILESTONES:`,
        `- Total Outstanding Debt: ${fmtGbp(ds.totalOutstandingDebt)} | Monthly Commitments: ${fmtGbp(ds.totalMonthlyCommitments)}`,
      ];
      for (const p of promoList.slice(0, 5)) {
        lines.push(
          `  * Promo Deadline [DebtUUID: "${asStr(p.debtId)}"] ${asStr(p.creditor)}: ${fmtGbp(p.outstandingBalance)} remaining, ends ${asStr(p.promoExpiryDate)} (${asNum(p.daysUntilPromoExpiry)} days left), needs ${fmtGbp(p.requiredMonthlyToClearPromo)}/mo`,
        );
      }
      for (const m of milestones.slice(0, 5)) {
        lines.push(
          `  * Completion [DebtUUID: "${asStr(m.debtId)}"] ${asStr(m.creditor)}: completes ${asStr(m.completionDate)}, recovers ${fmtGbp(m.monthlyDisposableRecovered)}/mo`,
        );
      }
      factSections.push(lines.join('\n'));
    }

    if (
      fetchedState.savingsResilience?.loaded &&
      fetchedState.savingsResilience.data
    ) {
      const sr = fetchedState.savingsResilience.data;
      const lines = [
        'SAVINGS & EMERGENCY FUND RESILIENCE:',
        `- Emergency Fund Coverage: ${sr.emergencyFundCoverageMonths !== null && sr.emergencyFundCoverageMonths !== undefined ? `${asNum(sr.emergencyFundCoverageMonths).toFixed(1)} months` : 'N/A'} (Essential monthly baseline: ${fmtGbp(sr.essentialMonthlyExpenses)})`,
        `- Protected Savings: ${fmtGbp(sr.protectedSavings)} | Allocated Goals: ${fmtGbp(sr.allocatedSavings)} | Unallocated Savings: ${fmtGbp(sr.unallocatedSavings)}`,
        `- Planned vs Actual Net Monthly Savings: Planned ${fmtGbp(sr.plannedMonthlySavings)} vs Actual ${fmtGbp(sr.actualNetMonthlySavings)}`,
        `- Repeated Emergency Withdrawals Flag: ${sr.hasRepeatedEmergencyWithdrawals === true ? 'YES' : 'no'}`,
      ];
      factSections.push(lines.join('\n'));
    }

    if (
      fetchedState.temporaryBudgets?.loaded &&
      fetchedState.temporaryBudgets.data
    ) {
      const { plans, affordability } = fetchedState.temporaryBudgets.data;
      const lines = ['TEMPORARY / HOLIDAY BUDGET PLANS:'];
      if (plans.length === 0) {
        lines.push('- No temporary or holiday budget plans');
      } else {
        for (const p of plans) {
          lines.push(
            `- [UUID: "${asStr(p.id)}"] "${asStr(p.name)}" (${asStr(p.cycle_start)} to ${asStr(p.cycle_end)}, status: ${asStr(p.status)}, shared: ${p.is_shared === true ? 'yes' : 'no'})`,
          );
        }
      }
      if (affordability) {
        lines.push(
          `- Affordability Breakdown: Safe Holiday Allocation ${fmtGbp(affordability.safeHolidayAllocation)}, Planned Holiday Spend ${fmtGbp(affordability.totalHolidayItems)}, Remaining Headroom ${fmtGbp(affordability.remainingHeadroom)}`,
        );
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.calendarEvents?.loaded) {
      const list = fetchedState.calendarEvents.data || [];
      const lines = ['FINANCIAL CALENDAR / PLANNED EVENTS:'];
      if (list.length === 0) {
        lines.push('- No planned events in requested window');
      } else {
        for (const ev of list.slice(0, 25)) {
          lines.push(
            `- [UUID: "${asStr(ev.id)}"] ${asStr(ev.due_date)} | "${asStr(ev.title)}" (${asStr(ev.event_type)}, ${asStr(ev.direction)}, status: ${asStr(ev.status)}): ${fmtGbp(ev.amount)}`,
          );
        }
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.settlements?.loaded) {
      const list = fetchedState.settlements.data || [];
      const lines = ['COUPLE SETTLEMENTS:'];
      if (list.length === 0) {
        lines.push('- No recorded settlements');
      } else {
        for (const s of list.slice(0, 15)) {
          lines.push(
            `- [UUID: "${asStr(s.id)}"] ${asStr(s.date || s.created_at)}: ${fmtGbp(s.amount)} (from "${asStr(s.from_user_id)}" to "${asStr(s.to_user_id)}"${s.note ? `, note: "${asStr(s.note)}"` : ''})`,
          );
        }
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.analytics?.loaded && fetchedState.analytics.data) {
      const an = fetchedState.analytics.data;
      const summary = asObj(an.cashFlowSummary || an.summary);
      const topMerchants = asObjArray(an.topMerchants);
      const insights = asObjArray(an.factualInsights);
      const lines = [
        `ANALYTICS v2 (view: ${asStr(an.filter || an.view)}, cycle: ${asStr(an.cycleMode)}):`,
        `- Total Income: ${fmtGbp(summary.totalIncome ?? an.totalIncome)} | Total Spend: ${fmtGbp(summary.totalExpenses ?? an.totalSpend)} | Net Cash Flow: ${fmtGbp(summary.netCashFlow)}`,
        `- Fixed Spend: ${fmtGbp(summary.fixedSpend)} | Variable Spend: ${fmtGbp(summary.variableSpend)} | Essential: ${fmtGbp(summary.essentialSpend)} | Discretionary: ${fmtGbp(summary.discretionarySpend)}`,
        `- Debt Repayments: ${fmtGbp(summary.debtRepayments)} | Actual Net Savings: ${fmtGbp(summary.actualNetSavings)}`,
      ];
      if (topMerchants.length > 0) {
        lines.push(
          `  Top Merchants: ${topMerchants
            .slice(0, 5)
            .map((m) => `${asStr(m.merchant)} (${fmtGbp(m.total)})`)
            .join(', ')}`,
        );
      }
      for (const ins of insights.slice(0, 5)) {
        lines.push(
          `  * Insight (${asStr(ins.severity)}): ${asStr(ins.message || ins.title)}`,
        );
      }
      factSections.push(lines.join('\n'));
    }

    if (fetchedState.alerts?.loaded && fetchedState.alerts.data) {
      const al = fetchedState.alerts.data;
      const list = asObjArray(al.alerts);
      const lines = [`CALM FINANCIAL ALERTS (${list.length} returned):`];
      if (list.length === 0) {
        lines.push('- No active alerts');
      } else {
        for (const item of list.slice(0, 15)) {
          lines.push(
            `- [UUID: "${asStr(item.id)}"] [${asStr(item.severity)} / ${asStr(item.alert_type)}] (${asStr(item.trigger_date)}, dismissed: ${item.is_dismissed === true ? 'yes' : 'no'}) ${asStr(item.title)}: ${asStr(item.message)}`,
          );
        }
      }
      factSections.push(lines.join('\n'));
    }

    if (
      fetchedState.alertPreferences?.loaded &&
      fetchedState.alertPreferences.data
    ) {
      const p = fetchedState.alertPreferences.data;
      const days = Array.isArray(p.promo_expiry_notice_days)
        ? p.promo_expiry_notice_days.join(', ')
        : '90, 60, 30, 7';
      factSections.push(
        `ALERT PREFERENCES:\n- Promo expiry notice days: [${days}], Upcoming bill lead time: ${asNum(p.upcoming_bill_notice_days)} days, Low balance threshold: ${fmtGbp(p.low_balance_threshold)}, Overdraft risk: ${p.notify_overdraft_risk === true ? 'on' : 'off'}, Loan completion: ${p.notify_loan_completion === true ? 'on' : 'off'}, Missed savings: ${p.notify_missed_savings === true ? 'on' : 'off'}, Annual expenses: ${p.notify_annual_expenses === true ? 'on' : 'off'}`,
      );
    }

    if (fetchedState.scenarios?.loaded) {
      const list = fetchedState.scenarios.data || [];
      const lines = ['SAVED WHAT-IF SCENARIOS:'];
      if (list.length === 0) {
        lines.push('- No saved scenarios');
      } else {
        for (const sc of list) {
          lines.push(
            `- [UUID: "${asStr(sc.id)}"] "${asStr(sc.name)}" (type: ${asStr(sc.scenario_type)}, mode: ${asStr(sc.assumptions_mode)}, scope: ${asStr(sc.owner_scope)}, converted: ${sc.converted_at ? 'yes' : 'no'})`,
          );
        }
      }
      factSections.push(lines.join('\n'));
    }

    if (factSections.length > 0) {
      context.formattedExtendedFacts = factSections.join('\n\n');
    }

    // --- Deterministic Projections & Simulations (Rule F14: Explicitly Separated!) ---
    const projectionSections: string[] = [];

    if (
      fetchedState.calendarProjection?.loaded &&
      fetchedState.calendarProjection.data
    ) {
      const cp = fetchedState.calendarProjection.data;
      const lowDays = asObjArray(cp.lowBufferDates || cp.days).filter(
        (d) => d.belowBuffer === true || d.isNegative === true,
      );
      const lines = [
        `DAILY CALENDAR PROJECTION (${asStr(cp.from)} to ${asStr(cp.to)}, view: ${asStr(cp.view)}):`,
        `- Starting Cash: ${fmtGbp(cp.startingBalance)} | Ending Projected Cash: ${fmtGbp(cp.endingBalance)} | Lowest Projected Cash: ${fmtGbp(cp.lowestBalance)} on ${asStr(cp.lowestBalanceDate, 'N/A')}`,
        `- Days Below Buffer or Negative: ${lowDays.length}`,
      ];
      projectionSections.push(lines.join('\n'));
    }

    if (fetchedState.forecast?.loaded && fetchedState.forecast.data) {
      const f = fetchedState.forecast.data;
      const summary = asObj(f.summary);
      const months = asObjArray(f.months);
      const milestones = asObjArray(f.milestones);
      const lines = [
        `24-MONTH DETERMINISTIC FORECAST (view: ${asStr(f.view)}, mode: ${asStr(f.mode)}, months: ${months.length}):`,
        `- Starting Cash: ${fmtGbp(summary.startingSpendableCash)} -> Ending Cash: ${fmtGbp(summary.endingSpendableCash)}`,
        `- Ending Savings: ${fmtGbp(summary.endingSavings)} | Ending Debt: ${fmtGbp(summary.endingDebt)} | Ending Net Position: ${fmtGbp(summary.endingNetPosition)}`,
        `- Lowest Projected Balance: ${fmtGbp(summary.lowestProjectedBalance)} on ${asStr(summary.lowestBalanceMonth, 'N/A')} | Cash Shortage Months: ${asNum(summary.cashShortageMonths)}`,
      ];
      if (milestones.length > 0) {
        lines.push('  Milestones:');
        for (const ms of milestones.slice(0, 8)) {
          lines.push(
            `  * ${asStr(ms.month || ms.date)}: ${asStr(ms.description || ms.title)}`,
          );
        }
      }
      if (months.length > 0) {
        lines.push('  Sample Trajectory (first 6 & final month):');
        const sample = [
          ...months.slice(0, 6),
          ...(months.length > 6 ? [months[months.length - 1]] : []),
        ];
        for (const m of sample) {
          lines.push(
            `  * ${asStr(m.month)}: Cash ${fmtGbp(m.endingSpendableCash)}, Disposable ${fmtGbp(m.monthlyDisposableIncome)}, Debt ${fmtGbp(m.endingDebt)}, Net ${fmtGbp(m.netPosition)}`,
          );
        }
      }
      projectionSections.push(lines.join('\n'));
    }

    if (
      fetchedState.balanceTransferSimulation?.loaded &&
      fetchedState.balanceTransferSimulation.data
    ) {
      const bt = fetchedState.balanceTransferSimulation.data;
      const assumptions = Array.isArray(bt.unconfirmedAssumptions)
        ? (bt.unconfirmedAssumptions as string[])
        : [];
      const lines = [
        '0% BALANCE TRANSFER SIMULATION (Projection — NOT guaranteed credit approval):',
        `- Transfer Fee: ${fmtGbp(bt.transferFee)} | New Balance: ${fmtGbp(bt.newTransferredBalance)} | Required Monthly Payment to Clear Before Promo Ends: ${fmtGbp(bt.requiredMonthlyPaymentToClearPromo)}`,
        `- Estimated Total Cost (Transfer): ${fmtGbp(bt.transferTotalCost)} vs Current Trajectory: ${fmtGbp(bt.currentTrajectoryTotalCost)} | Net Savings: ${fmtGbp(bt.netInterestSavings)}`,
        `- Monthly Cash-Flow Delta: ${fmtGbp(bt.monthlyCashFlowDelta)}`,
      ];
      if (assumptions.length > 0) {
        lines.push(`- Unconfirmed Assumptions: ${assumptions.join(' | ')}`);
      }
      projectionSections.push(lines.join('\n'));
    }

    if (
      fetchedState.whatIfSimulation?.loaded &&
      fetchedState.whatIfSimulation.data
    ) {
      const wi = fetchedState.whatIfSimulation.data;
      const comp = asObj(wi.comparison);
      const assumptions = Array.isArray(wi.unconfirmedAssumptions)
        ? (wi.unconfirmedAssumptions as string[])
        : [];
      const lines = [
        `WHAT-IF SCENARIO SIMULATION (Isolated — real data untouched: ${wi.mutatedRealData === false ? 'yes' : 'unknown'}):`,
        `- Ending Cash Delta: ${fmtGbp(comp.endingSpendableCashDelta)} | Ending Savings Delta: ${fmtGbp(comp.endingSavingsDelta)} | Ending Debt Delta: ${fmtGbp(comp.endingDebtDelta)} | Net Position Delta: ${fmtGbp(comp.endingNetPositionDelta)}`,
        `- First-Month Disposable Delta: ${fmtGbp(comp.firstMonthDisposableDelta)} | Average Monthly Disposable Delta: ${fmtGbp(comp.averageMonthlyDisposableDelta)} | Introduces Cash Shortage: ${comp.introducesCashShortage === true ? 'YES' : 'no'}`,
      ];
      if (assumptions.length > 0) {
        lines.push(`- Unconfirmed Assumptions: ${assumptions.join(' | ')}`);
      }
      projectionSections.push(lines.join('\n'));
    }

    if (projectionSections.length > 0) {
      context.formattedProjections = projectionSections.join('\n\n');
    }

    if (fetchedState.toolErrors && fetchedState.toolErrors.length > 0) {
      context.toolErrors = [...fetchedState.toolErrors];
    }

    return context;
  }

  toActionDraft(
    action: AgentAction,
    fetchedState: AiFetchedState,
    now: Date = new Date(),
  ): AiActionDraft {
    return buildUniversalActionDraft(action, fetchedState, now);
  }

  toChatResponse(params: {
    reply: string;
    actionExecuted: unknown;
    actionsExecuted: unknown[];
    choices: unknown;
    nextSteps?: AiChoiceOption[] | null;
    draft?: AiActionDraft | null;
    providerUsed?: string;
    modelUsed?: string;
  }): Record<string, unknown> {
    const { choices, nextSteps } = dedupeChoiceAndNextStepPills(
      params.choices,
      params.nextSteps,
      Boolean(params.draft),
    );

    return {
      reply: params.reply,
      actionExecuted: params.actionExecuted,
      actionsExecuted: params.actionsExecuted,
      choices,
      nextSteps,
      ...(params.draft ? { draft: params.draft } : {}),
      ...(params.providerUsed ? { providerUsed: params.providerUsed } : {}),
      ...(params.modelUsed ? { modelUsed: params.modelUsed } : {}),
    };
  }

  toModelsDiscoveryResponse(
    data: AiModelsDiscoveryData,
  ): AiModelsDiscoveryResponseDto {
    const installedLower = new Set(
      data.providers.ollama.installedModels.map((tag) => tag.toLowerCase()),
    );
    const anyProviderReady =
      data.providers.openai.configured ||
      data.providers.gemini.configured ||
      data.providers.ollama.reachable;

    const mappedModels: AiModelOptionDto[] = data.catalog.map((entry) => {
      let available = false;
      if (entry.provider === 'auto') {
        available = anyProviderReady;
      } else if (entry.provider === 'openai') {
        available = data.providers.openai.configured;
      } else if (entry.provider === 'gemini') {
        available = data.providers.gemini.configured;
      } else if (entry.provider === 'ollama') {
        available =
          data.providers.ollama.reachable &&
          (installedLower.size === 0 ||
            installedLower.has(entry.model.toLowerCase()));
      }

      return {
        id: entry.id,
        name: entry.name,
        provider: entry.provider,
        model: entry.model,
        group: entry.group,
        tier: entry.tier,
        bestFor: entry.bestFor,
        isDefault: Boolean(entry.isDefault),
        available,
        discoveredDynamically: Boolean(entry.discoveredDynamically),
      };
    });

    // Dynamically append any extra Ollama tags installed on the active Mac host
    const catalogOllamaModels = new Set(
      mappedModels
        .filter((entry) => entry.provider === 'ollama')
        .map((entry) => entry.model.toLowerCase()),
    );

    for (const installedTag of data.providers.ollama.installedModels) {
      const normalized = installedTag.toLowerCase();
      if (!catalogOllamaModels.has(normalized)) {
        catalogOllamaModels.add(normalized);
        mappedModels.push({
          id: `ollama-${normalized.replace(/[^a-z0-9._-]+/g, '-')}`,
          name: `Ollama ${installedTag}`,
          provider: 'ollama',
          model: installedTag,
          group: 'ollama',
          tier: 'Installed Local',
          bestFor: 'Installed locally on your reachable Mac Ollama host',
          isDefault: false,
          available: data.providers.ollama.reachable,
          discoveredDynamically: true,
        });
      }
    }

    // Sort installed/available local Ollama models ahead of uninstalled catalog tags
    const nonOllamaModels = mappedModels.filter(
      (entry) => entry.provider !== 'ollama',
    );
    const ollamaModels = mappedModels.filter(
      (entry) => entry.provider === 'ollama',
    );
    const orderedModels: AiModelOptionDto[] = [
      ...nonOllamaModels,
      ...ollamaModels.filter((entry) => entry.available),
      ...ollamaModels.filter((entry) => !entry.available),
    ];

    return {
      defaultProviderOrder: [...data.defaultProviderOrder],
      providerOrderPresets: data.presets.map((preset) => ({
        ...preset,
        order: [...preset.order],
      })),
      providers: {
        openai: { ...data.providers.openai },
        gemini: { ...data.providers.gemini },
        ollama: {
          reachable: data.providers.ollama.reachable,
          activeHost: data.providers.ollama.activeHost,
          hostsChecked: data.providers.ollama.hostsChecked,
          installedModels: [...data.providers.ollama.installedModels],
          defaultModel: data.providers.ollama.defaultModel,
        },
      },
      models: orderedModels,
    };
  }
}
