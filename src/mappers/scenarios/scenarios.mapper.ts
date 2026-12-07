import { Injectable } from '@nestjs/common';
import { PlannedEventRecord } from 'src/repositories/calendar/calendar.repository';
import { DebtRecord } from 'src/repositories/debts/debts.repository';
import { FinancialScenarioRecord } from 'src/repositories/scenarios/scenarios.repository';

export interface MappedConvertScenarioResult {
  scenario: FinancialScenarioRecord;
  createdPlannedEvents: PlannedEventRecord[];
  createdDebts: DebtRecord[];
  convertedAt: string;
}

@Injectable()
export class ScenariosMapper {
  toResponse(record: FinancialScenarioRecord): FinancialScenarioRecord {
    return { ...record };
  }

  toListResponse(
    records: FinancialScenarioRecord[],
  ): FinancialScenarioRecord[] {
    return records.map((record) => this.toResponse(record));
  }

  toConvertResult(params: {
    scenario: FinancialScenarioRecord;
    createdPlannedEvents: PlannedEventRecord[];
    createdDebts: DebtRecord[];
    convertedAt: string;
  }): MappedConvertScenarioResult {
    return {
      scenario: this.toResponse(params.scenario),
      createdPlannedEvents: params.createdPlannedEvents,
      createdDebts: params.createdDebts,
      convertedAt: params.convertedAt,
    };
  }
}
