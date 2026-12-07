import { Injectable } from '@nestjs/common';
import { IncomeSourceRecord } from 'src/repositories/income-sources/income-sources.repository';
import { normalizeRecurringToMonthlyMinor } from 'src/utils/accounts/account-eligibility.util';

export interface MappedIncomeSourceResponse extends IncomeSourceRecord {
  expected_amount: number;
  monthly_equivalent_minor: number;
  monthly_equivalent: number;
  account_name: string | null;
}

@Injectable()
export class IncomeSourcesMapper {
  toResponse(record: IncomeSourceRecord): MappedIncomeSourceResponse {
    const amountMinor = Number(record.expected_amount_minor);
    const monthlyMinor = normalizeRecurringToMonthlyMinor(
      amountMinor,
      record.frequency,
    );
    const accountObj = Array.isArray(record.accounts)
      ? record.accounts[0]
      : record.accounts;

    return {
      ...record,
      expected_amount_minor: amountMinor,
      expected_amount: amountMinor / 100,
      monthly_equivalent_minor: monthlyMinor,
      monthly_equivalent: monthlyMinor / 100,
      account_name: accountObj?.name ?? null,
    };
  }

  toListResponse(records: IncomeSourceRecord[]): MappedIncomeSourceResponse[] {
    return records.map((record) => this.toResponse(record));
  }
}
