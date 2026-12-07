import { Injectable } from '@nestjs/common';
import {
  CreateSavingGoalDto,
  UpdateSavingGoalDto,
} from 'src/models/savings.dto';
import {
  SavingGoalContributionRecord,
  SavingGoalRecord,
} from 'src/repositories/savings/savings.repository';

export type MappedSavingGoalContribution = SavingGoalContributionRecord & {
  amount: number;
};

const ALLOWED_SAVING_GOAL_WRITE_KEYS = [
  'name',
  'target_amount',
  'current_amount',
  'target_date',
  'icon',
  'color',
  'is_shared',
  'goal_type',
  'is_protected',
  'priority',
  'monthly_contribution',
  'monthly_contribution_minor',
  'linked_account_id',
] as const;

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

@Injectable()
export class SavingsMapper {
  toGoalResponse(row: SavingGoalRecord): SavingGoalRecord {
    return { ...row };
  }

  toGoalListResponse(rows: SavingGoalRecord[]): SavingGoalRecord[] {
    return rows.map((row) => this.toGoalResponse(row));
  }

  toContributionResponse(
    row: SavingGoalContributionRecord,
  ): MappedSavingGoalContribution {
    const minor = Number(row.amount_minor);
    return {
      ...row,
      amount_minor: minor,
      amount: toMajor(minor),
    };
  }

  toContributionListResponse(
    rows: SavingGoalContributionRecord[],
  ): MappedSavingGoalContribution[] {
    return rows.map((row) => this.toContributionResponse(row));
  }

  toGoalPersistence(
    dto: CreateSavingGoalDto | UpdateSavingGoalDto | Record<string, unknown>,
  ): Record<string, unknown> {
    const source = dto as Record<string, unknown>;
    const payload: Record<string, unknown> = {};

    for (const key of ALLOWED_SAVING_GOAL_WRITE_KEYS) {
      if (source[key] !== undefined) {
        payload[key] = source[key];
      }
    }

    return payload;
  }
}
