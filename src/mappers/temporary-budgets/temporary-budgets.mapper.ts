import { Injectable } from '@nestjs/common';
import {
  TemporaryBudgetItemRecord,
  TemporaryBudgetPlanRecord,
} from 'src/repositories/temporary-budgets/temporary-budgets.repository';

export interface MappedTemporaryBudgetItem extends TemporaryBudgetItemRecord {
  planned_amount: number;
}

export interface MappedTemporaryBudgetPlan extends TemporaryBudgetPlanRecord {
  safety_buffer: number;
  savings_contribution: number;
  expected_income_override: number | null;
  fixed_commitments_override: number | null;
  items: MappedTemporaryBudgetItem[];
}

@Injectable()
export class TemporaryBudgetsMapper {
  toItemResponse(item: TemporaryBudgetItemRecord): MappedTemporaryBudgetItem {
    const minor = Number(item.planned_amount_minor);
    return {
      ...item,
      planned_amount_minor: minor,
      planned_amount: minor / 100,
    };
  }

  toPlanResponse(
    plan: TemporaryBudgetPlanRecord,
    items: TemporaryBudgetItemRecord[],
  ): MappedTemporaryBudgetPlan {
    const safetyBufferMinor = Number(plan.safety_buffer_minor);
    const savingsContributionMinor = Number(plan.savings_contribution_minor);
    const expectedIncomeOverrideMinor =
      plan.expected_income_override_minor !== null &&
      plan.expected_income_override_minor !== undefined
        ? Number(plan.expected_income_override_minor)
        : null;
    const fixedCommitmentsOverrideMinor =
      plan.fixed_commitments_override_minor !== null &&
      plan.fixed_commitments_override_minor !== undefined
        ? Number(plan.fixed_commitments_override_minor)
        : null;

    return {
      ...plan,
      safety_buffer_minor: safetyBufferMinor,
      safety_buffer: safetyBufferMinor / 100,
      savings_contribution_minor: savingsContributionMinor,
      savings_contribution: savingsContributionMinor / 100,
      expected_income_override_minor: expectedIncomeOverrideMinor,
      expected_income_override:
        expectedIncomeOverrideMinor !== null
          ? expectedIncomeOverrideMinor / 100
          : null,
      fixed_commitments_override_minor: fixedCommitmentsOverrideMinor,
      fixed_commitments_override:
        fixedCommitmentsOverrideMinor !== null
          ? fixedCommitmentsOverrideMinor / 100
          : null,
      items: items.map((item) => this.toItemResponse(item)),
    };
  }
}
