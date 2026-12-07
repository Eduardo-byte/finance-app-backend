import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CalendarRepository } from 'src/repositories/calendar/calendar.repository';
import { DebtsRepository } from 'src/repositories/debts/debts.repository';
import {
  FinancialScenarioRecord,
  ScenariosRepository,
} from 'src/repositories/scenarios/scenarios.repository';
import { ForecastService } from 'src/services/forecast/forecast.service';
import { ScenariosService } from 'src/services/scenarios/scenarios.service';
import { ForecastInput } from 'src/utils/forecast/forecast.util';
import {
  simulateWhatIfScenario,
  VALID_SCENARIO_TYPES,
} from 'src/utils/forecast/scenario-simulator.util';

const USER_ID = 'user-eduardo';

function buildBaselineInput(
  overrides: Partial<ForecastInput> = {},
): ForecastInput {
  return {
    viewMode: 'personal',
    mode: 'expected',
    currentUserId: USER_ID,
    startDate: '2026-08-01',
    months: 24,
    includeDaily: false,
    minimumSafeBufferMinor: 25000, // £250
    savingsContributionDay: 28,
    accounts: [
      {
        id: 'acc-checking',
        user_id: USER_ID,
        name: 'HSBC Main',
        type: 'checking',
        account_purpose: 'spending',
        balance_minor: 200000, // £2,000
        included_in_safe_to_spend: true,
        is_joint: false,
      },
      {
        id: 'acc-savings',
        user_id: USER_ID,
        name: 'Chase Emergency Fund',
        type: 'savings',
        account_purpose: 'emergency_fund',
        balance_minor: 400000, // £4,000
        included_in_safe_to_spend: false,
        is_joint: false,
      },
    ],
    memberships: [
      {
        account_id: 'acc-checking',
        user_id: USER_ID,
        ownership_percentage: 100,
      },
      {
        account_id: 'acc-savings',
        user_id: USER_ID,
        ownership_percentage: 100,
      },
    ],
    incomeSources: [
      {
        id: 'inc-salary',
        user_id: USER_ID,
        account_id: 'acc-checking',
        name: 'Primary Salary',
        expected_amount_minor: 244000, // £2,440
        frequency: 'monthly',
        payday_day: 25,
        weekend_adjustment: 'none',
        next_expected_date: '2026-08-25',
        is_household_visible: true,
        is_active: true,
      },
    ],
    recurringBills: [
      {
        id: 'rec-bills',
        user_id: USER_ID,
        account_id: 'acc-checking',
        category_id: 'cat-bills',
        amount: 739.5,
        type: 'expense',
        note: 'Fixed Bills',
        frequency: 'monthly',
        next_run_date: '2026-08-05',
        is_active: true,
        is_shared: true,
        responsibility_type: 'agreed_responsibility',
        event_type: 'direct_debit',
      },
    ],
    budgets: [
      {
        id: 'bud-groceries',
        user_id: USER_ID,
        category_id: 'cat-groceries',
        category_name: 'Groceries',
        amount: 600,
        is_shared: true,
        expense_kind: 'variable',
      },
      {
        id: 'bud-fuel',
        user_id: USER_ID,
        category_id: 'cat-fuel',
        category_name: 'Fuel',
        amount: 100,
        is_shared: true,
        expense_kind: 'variable',
      },
    ],
    savingGoals: [
      {
        id: 'goal-ef',
        user_id: USER_ID,
        name: 'Emergency Fund',
        target_amount: 10000,
        current_amount: 4000,
        is_shared: false,
        goal_type: 'emergency_fund',
        monthly_contribution_minor: 50000, // £500/mo
        linked_account_id: 'acc-savings',
        is_protected: true,
      },
    ],
    debts: [
      {
        id: 'debt-card-high',
        user_id: USER_ID,
        creditor: 'Barclaycard Standard',
        debt_type: 'credit_card',
        repayment_structure: 'revolving',
        owner_scope: 'personal',
        outstanding_balance_minor: 240000, // £2,400 at 24.9% APR
        apr_bps: 2490,
        promo_apr_bps: null,
        promo_expiry_date: null,
        min_monthly_payment_minor: 7500,
        agreed_monthly_payment_minor: 15000, // £150/mo
        payment_day: 15,
        expected_completion_date: null,
        status: 'active',
      },
      {
        id: 'debt-loan-fixed',
        user_id: USER_ID,
        creditor: 'Personal Loan',
        debt_type: 'personal_loan',
        repayment_structure: 'fixed_term',
        owner_scope: 'personal',
        outstanding_balance_minor: 12723 * 12,
        apr_bps: 790,
        promo_apr_bps: null,
        promo_expiry_date: null,
        min_monthly_payment_minor: 12723,
        agreed_monthly_payment_minor: 12723,
        payment_day: 18,
        expected_completion_date: '2027-07-18',
        status: 'active',
      },
    ],
    ...overrides,
  };
}

describe('Isolated What-If Scenario Simulator & ScenariosService (Milestone 7.3)', () => {
  it('defines public.financial_scenarios migration with all 14 scenario types and strict RLS', () => {
    const sql = fs.readFileSync(
      path.resolve(
        __dirname,
        '../../supabase/migrations/20261204131500_financial_scenarios.sql',
      ),
      'utf8',
    );

    expect(sql).toContain(
      'CREATE TABLE IF NOT EXISTS public.financial_scenarios',
    );
    for (const type of VALID_SCENARIO_TYPES) {
      expect(sql).toContain(`'${type}'`);
    }
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('get_household_member_ids(auth.uid())');
    expect(sql).toContain("owner_scope = 'household'");
    expect(sql).toContain('trg_financial_scenarios_updated_at');
  });

  it('supports purchase, vehicle, phone_finance, personal_loan, and keeps baseline strictly immutable', () => {
    const baselineInput = buildBaselineInput();
    const snapshotBefore = JSON.stringify(baselineInput);

    // 1. Purchase (Sofa: £500 upfront + £1,200 0% over 12 months)
    const sofa = simulateWhatIfScenario({
      scenarioName: 'New Sofa',
      scenarioType: 'purchase',
      parameters: {
        start_date: '2026-09-01',
        upfront_amount_minor: 50000,
        financed_amount_minor: 120000,
        term_months: 12,
        apr_bps: 0,
      },
      baselineInput,
    });
    expect(sofa.mutatedRealData).toBe(false);
    expect(JSON.stringify(baselineInput)).toBe(snapshotBefore);
    expect(sofa.comparison.endingSpendableDeltaMinor).toBe(-170000); // £500 + £1,200 paid off within 24m
    expect(sofa.comparison.endingDebtDeltaMinor).toBe(0); // 12m finance completes by Aug 2027
    expect(sofa.convertibleActionsPreview).toHaveLength(2); // 1 planned event + 1 debt

    // 2. Vehicle (deposit + trade-in + finance + £120/mo running cost)
    const car = simulateWhatIfScenario({
      scenarioName: 'Family Car',
      scenarioType: 'vehicle',
      parameters: {
        start_date: '2026-09-01',
        upfront_deposit_minor: 150000,
        trade_in_minor: 50000,
        financed_amount_minor: 600000,
        term_months: 36,
        apr_bps: 790,
        monthly_running_cost_minor: 12000,
      },
      baselineInput,
    });
    expect(car.comparison.endingDebtDeltaMinor).toBeGreaterThan(0);
    expect(car.comparison.firstMonthDisposableDeltaMinor).toBe(0); // starts Sep 2026, not Aug 2026!
    expect(car.comparison.monthlyDeltas[1].disposableDeltaMinor).toBeLessThan(
      0,
    );

    // 3. Phone finance (£99 upfront + £720 0% over 24m + £15/mo airtime)
    const phone = simulateWhatIfScenario({
      scenarioName: 'Pixel 11 Pro',
      scenarioType: 'phone_finance',
      parameters: {
        start_date: '2026-08-10',
        upfront_amount_minor: 9900,
        financed_amount_minor: 72000,
        term_months: 24,
        apr_bps: 0,
        monthly_plan_delta_minor: 1500,
      },
      baselineInput,
    });
    expect(phone.comparison.endingSpendableDeltaMinor).toBe(
      -(9900 + 72000 + 1500 * 24),
    );

    // 4. Personal loan (£3,000 over 24m at 6.9% APR with £3,000 proceeds kept in cash)
    const loan = simulateWhatIfScenario({
      scenarioName: 'Home Improvement Loan',
      scenarioType: 'personal_loan',
      parameters: {
        start_date: '2026-08-05',
        principal_minor: 300000,
        net_cash_proceeds_minor: 300000,
        term_months: 24,
        apr_bps: 690,
      },
      baselineInput,
    });
    expect(loan.comparison.totalInterestDeltaMinor).toBeGreaterThan(0);
    expect(
      loan.unconfirmedAssumptions.some((a) => /not guaranteed/i.test(a)),
    ).toBe(true);
  });

  it('supports credit_payoff, balance_transfer, asset_sale, savings_change, and debt_consolidation', () => {
    const baselineInput = buildBaselineInput();

    // 5. Credit payoff (pay off £2,400 Barclaycard from savings -> saves all future card interest!)
    const payoff = simulateWhatIfScenario({
      scenarioName: 'Clear Barclaycard from Savings',
      scenarioType: 'credit_payoff',
      parameters: {
        debt_id: 'debt-card-high',
        lump_sum_minor: 240000,
        from_savings: true,
      },
      baselineInput,
    });
    expect(payoff.comparison.totalInterestDeltaMinor).toBeLessThan(0);
    expect(payoff.comparison.endingSavingsDeltaMinor).toBe(-240000);
    expect(
      payoff.comparison.endingNetFinancialPositionDeltaMinor,
    ).toBeGreaterThan(0);
    expect(
      payoff.unconfirmedAssumptions.some((a) => /emergency fund/i.test(a)),
    ).toBe(true);

    // 6. Balance transfer (2.9% fee + 18m 0% promo -> lower interest & explicit approval assumption)
    const bt = simulateWhatIfScenario({
      scenarioName: '0% Transfer Offer',
      scenarioType: 'balance_transfer',
      parameters: {
        debt_id: 'debt-card-high',
        transfer_fee_bps: 290,
        new_promo_months: 18,
      },
      baselineInput,
    });
    expect(bt.comparison.totalInterestDeltaMinor).toBeLessThan(0);
    expect(
      bt.unconfirmedAssumptions.some((a) => /approval.*unconfirmed/i.test(a)),
    ).toBe(true);

    // 7. Asset sale (£1,800 sale - £50 fees routed to savings + £40/mo cost saved)
    const sale = simulateWhatIfScenario({
      scenarioName: 'Sell Second Bike',
      scenarioType: 'asset_sale',
      parameters: {
        sale_date: '2026-09-10',
        sale_proceeds_minor: 180000,
        selling_fees_minor: 5000,
        route_to_savings: true,
        monthly_cost_saved_minor: 4000,
      },
      baselineInput,
    });
    expect(sale.comparison.endingSavingsDeltaMinor).toBe(175000);
    expect(sale.comparison.endingSpendableDeltaMinor).toBe(4000 * 23);

    // 8. Savings change (+£100/mo savings target -> +£2,400 savings, -£2,400 spendable, £0 net worth delta!)
    const savingsChange = simulateWhatIfScenario({
      scenarioName: 'Boost Savings by £100/mo',
      scenarioType: 'savings_change',
      parameters: {
        monthly_savings_delta_minor: 10000,
      },
      baselineInput,
    });
    expect(savingsChange.comparison.endingSavingsDeltaMinor).toBe(240000);
    expect(savingsChange.comparison.endingSpendableDeltaMinor).toBe(-240000);
    expect(savingsChange.comparison.endingNetFinancialPositionDeltaMinor).toBe(
      0,
    );

    // 9. Debt consolidation (combine both debts into 1 single 5.9% loan over 24m)
    const consolidation = simulateWhatIfScenario({
      scenarioName: 'Single Consolidation Loan',
      scenarioType: 'debt_consolidation',
      parameters: {
        new_apr_bps: 590,
        term_months: 24,
      },
      baselineInput,
    });
    expect(consolidation.comparison.totalInterestDeltaMinor).toBeLessThan(0);
    expect(consolidation.convertibleActionsPreview).toHaveLength(1);
    expect(consolidation.convertibleActionsPreview[0].kind).toBe('debt');
  });

  it('supports holiday (Rule F11 isolation), salary_change, income_loss (shortages), unexpected_repair, and composite', () => {
    const baselineInput = buildBaselineInput();

    // 10. Holiday (Oct 2026: £900 trip, -£330 groceries & -£60 fuel strictly in Oct 2026!)
    const holiday = simulateWhatIfScenario({
      scenarioName: 'Portugal Trip',
      scenarioType: 'holiday',
      parameters: {
        start_date: '2026-10-10',
        total_cost_minor: 90000,
        temporary_groceries_delta_minor: -33000,
        temporary_fuel_delta_minor: -6000,
      },
      baselineInput,
    });
    const oct = holiday.scenario.months.find((m) => m.month === '2026-10')!;
    const nov = holiday.scenario.months.find((m) => m.month === '2026-11')!;
    expect(oct.variableSpendingMinor).toBe(70000 - 39000); // £310 only in Oct
    expect(oct.oneOffPlannedExpensesMinor).toBe(90000);
    expect(nov.variableSpendingMinor).toBe(70000); // Standard £700 untouched in Nov (Rule F11)!

    // 11. Salary change (+£250/mo net pay from Jan 2027 + £1,000 bonus)
    const raise = simulateWhatIfScenario({
      scenarioName: '2027 Promotion',
      scenarioType: 'salary_change',
      parameters: {
        effective_date: '2027-01-01',
        monthly_net_delta_minor: 25000,
        one_off_bonus_minor: 100000,
      },
      baselineInput,
    });
    // Jan 2027 .. Jul 2028 = 19 months * £250 + £1,000 bonus = £5,750
    expect(raise.comparison.endingSpendableDeltaMinor).toBe(
      25000 * 19 + 100000,
    );

    // 12. Income loss (100% loss for 3 months starting Sep 2026 -> triggers cash shortage!)
    const loss = simulateWhatIfScenario({
      scenarioName: '3-Month Income Gap',
      scenarioType: 'income_loss',
      parameters: {
        start_date: '2026-09-01',
        duration_months: 3,
        reduction_percent_bps: 10000,
      },
      baselineInput,
    });
    expect(loss.comparison.introducesNewCashShortage).toBe(true);
    expect(loss.comparison.firstNewShortageDate).not.toBeNull();
    expect(loss.comparison.endingSpendableDeltaMinor).toBe(-(244000 * 3));

    // 13. Unexpected repair (£1,800 funded £1,000 from savings + £800 from cash)
    const repair = simulateWhatIfScenario({
      scenarioName: 'Boiler Breakdown',
      scenarioType: 'unexpected_repair',
      parameters: {
        event_date: '2026-09-15',
        repair_cost_minor: 180000,
        use_savings_minor: 100000,
      },
      baselineInput,
    });
    expect(repair.comparison.endingSavingsDeltaMinor).toBe(-100000);
    expect(repair.comparison.endingSpendableDeltaMinor).toBe(-80000);

    // 14. Composite (Salary raise + Sofa cash purchase combined)
    const composite = simulateWhatIfScenario({
      scenarioName: 'Raise + Sofa',
      scenarioType: 'composite',
      parameters: {
        steps: [
          {
            scenario_type: 'salary_change',
            name: 'Raise',
            parameters: {
              effective_date: '2026-08-01',
              monthly_net_delta_minor: 10000, // +£100/mo * 24 = +£2,400
            },
          },
          {
            scenario_type: 'purchase',
            name: 'Sofa',
            parameters: {
              start_date: '2026-09-01',
              total_cost_minor: 100000, // -£1,000
            },
          },
        ],
      },
      baselineInput,
    });
    expect(composite.comparison.endingSpendableDeltaMinor).toBe(
      10000 * 24 - 100000,
    );
  });

  it('enforces confirmation gate, 409 idempotency, and compensating rollback in ScenariosService.convert', async () => {
    const savedScenario: FinancialScenarioRecord = {
      id: 'scen-1',
      user_id: USER_ID,
      name: 'Sofa Upgrade',
      scenario_type: 'purchase',
      assumptions_mode: 'expected',
      parameters_json: {
        start_date: '2026-09-01',
        upfront_amount_minor: 40000,
        financed_amount_minor: 120000,
        term_months: 12,
        apr_bps: 0,
      },
      owner_scope: 'personal',
      converted_at: null,
      created_at: '2026-08-01T00:00:00.000Z',
      updated_at: '2026-08-01T00:00:00.000Z',
    };

    const scenariosRepository = {
      getAll: jest.fn().mockResolvedValue([savedScenario]),
      findById: jest.fn().mockResolvedValue(savedScenario),
      create: jest.fn().mockResolvedValue(savedScenario),
      update: jest.fn().mockResolvedValue(savedScenario),
      markConverted: jest.fn().mockResolvedValue({
        ...savedScenario,
        converted_at: '2026-08-01T12:00:00.000Z',
      }),
      delete: jest.fn().mockResolvedValue({ success: true }),
    } as unknown as ScenariosRepository;

    const forecastService = {
      buildForecastInput: jest.fn().mockResolvedValue(buildBaselineInput()),
    } as unknown as ForecastService;

    const calendarRepository = {
      create: jest.fn().mockResolvedValue({ id: 'evt-created-1' }),
      delete: jest.fn().mockResolvedValue({ success: true }),
    } as unknown as CalendarRepository;

    const debtsRepository = {
      create: jest.fn().mockResolvedValue({ id: 'debt-created-1' }),
      delete: jest.fn().mockResolvedValue({ success: true }),
    } as unknown as DebtsRepository;

    const service = new ScenariosService(
      scenariosRepository,
      forecastService,
      calendarRepository,
      debtsRepository,
    );

    // 1. Conversion MUST fail with 400 unless { confirm: true } is explicitly passed
    await expect(service.convert('scen-1', USER_ID, {})).rejects.toThrow(
      BadRequestException,
    );
    expect(calendarRepository.create).not.toHaveBeenCalled();
    expect(debtsRepository.create).not.toHaveBeenCalled();

    // 2. Explicit { confirm: true } converts cleanly and stamps converted_at
    const converted = await service.convert(
      'scen-1',
      USER_ID,
      { confirm: true },
      new Date('2026-08-01T12:00:00.000Z'),
    );
    expect(converted.createdPlannedEvents).toHaveLength(1);
    expect(converted.createdDebts).toHaveLength(1);
    expect(converted.scenario.converted_at).toBe('2026-08-01T12:00:00.000Z');

    // 3. Re-converting an already-converted scenario throws 409 ConflictException
    (scenariosRepository.findById as jest.Mock).mockResolvedValueOnce({
      ...savedScenario,
      converted_at: '2026-08-01T12:00:00.000Z',
    });
    await expect(
      service.convert('scen-1', USER_ID, { confirm: true }),
    ).rejects.toThrow(ConflictException);

    // 4. Compensating rollback cleans up created event & debt if markConverted fails
    (scenariosRepository.findById as jest.Mock).mockResolvedValueOnce(
      savedScenario,
    );
    (scenariosRepository.markConverted as jest.Mock).mockRejectedValueOnce(
      new Error('Simulated DB write failure'),
    );
    await expect(
      service.convert('scen-1', USER_ID, { confirm: true }),
    ).rejects.toThrow('Simulated DB write failure');
    expect(calendarRepository.delete).toHaveBeenCalledWith(
      'evt-created-1',
      USER_ID,
    );
    expect(debtsRepository.delete).toHaveBeenCalledWith(
      'debt-created-1',
      USER_ID,
    );
  });
});
