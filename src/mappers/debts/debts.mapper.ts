import { Injectable } from '@nestjs/common';
import {
  DebtPaymentRecord,
  DebtRecord,
} from 'src/repositories/debts/debts.repository';
import {
  calculateDebtMetrics,
  DebtComputedMetrics,
} from 'src/utils/debts/debt-calculations.util';

export interface MappedDebtResponse extends DebtRecord {
  linked_account_name: string | null;
  original_amount: number;
  outstanding_balance: number;
  credit_limit: number | null;
  apr_percent: number;
  promo_apr_percent: number | null;
  min_monthly_payment: number;
  agreed_monthly_payment: number;
  early_settlement: number | null;
  metrics: DebtComputedMetrics;
}

export type MappedDebtPaymentResponse = DebtPaymentRecord & {
  total: number;
  principal: number;
  interest: number;
  fee: number;
};

function toMajor(minor: number): number {
  return Number((minor / 100).toFixed(2));
}

function extractAccountName(
  relation: { name: string } | { name: string }[] | null | undefined,
): string | null {
  if (!relation) return null;
  if (Array.isArray(relation)) return relation[0]?.name ?? null;
  return relation.name ?? null;
}

@Injectable()
export class DebtsMapper {
  toDebtResponse(record: DebtRecord, todayDate: string): MappedDebtResponse {
    const normalized: DebtRecord = {
      ...record,
      original_amount_minor: Number(record.original_amount_minor ?? 0),
      outstanding_balance_minor: Number(record.outstanding_balance_minor ?? 0),
      credit_limit_minor:
        record.credit_limit_minor !== null &&
        record.credit_limit_minor !== undefined
          ? Number(record.credit_limit_minor)
          : null,
      apr_bps: Number(record.apr_bps ?? 0),
      promo_apr_bps:
        record.promo_apr_bps !== null && record.promo_apr_bps !== undefined
          ? Number(record.promo_apr_bps)
          : null,
      min_monthly_payment_minor: Number(record.min_monthly_payment_minor ?? 0),
      agreed_monthly_payment_minor: Number(
        record.agreed_monthly_payment_minor ?? 0,
      ),
      early_settlement_minor:
        record.early_settlement_minor !== null &&
        record.early_settlement_minor !== undefined
          ? Number(record.early_settlement_minor)
          : null,
      transfer_fee_bps:
        record.transfer_fee_bps !== null &&
        record.transfer_fee_bps !== undefined
          ? Number(record.transfer_fee_bps)
          : 0,
    };

    const metrics = calculateDebtMetrics(normalized, todayDate);

    return {
      ...normalized,
      linked_account_name: extractAccountName(record.accounts),
      original_amount: toMajor(normalized.original_amount_minor),
      outstanding_balance: toMajor(normalized.outstanding_balance_minor),
      credit_limit:
        normalized.credit_limit_minor !== null
          ? toMajor(normalized.credit_limit_minor)
          : null,
      apr_percent: Number((normalized.apr_bps / 100).toFixed(2)),
      promo_apr_percent:
        normalized.promo_apr_bps !== null
          ? Number((normalized.promo_apr_bps / 100).toFixed(2))
          : null,
      min_monthly_payment: toMajor(normalized.min_monthly_payment_minor),
      agreed_monthly_payment: toMajor(normalized.agreed_monthly_payment_minor),
      early_settlement:
        normalized.early_settlement_minor !== null
          ? toMajor(normalized.early_settlement_minor)
          : null,
      metrics,
    };
  }

  toPaymentResponse(payment: DebtPaymentRecord): MappedDebtPaymentResponse {
    const totalMinor = Number(payment.total_minor);
    const principalMinor = Number(payment.principal_minor);
    const interestMinor = Number(payment.interest_minor);
    const feeMinor = Number(payment.fee_minor);
    return {
      ...payment,
      total_minor: totalMinor,
      principal_minor: principalMinor,
      interest_minor: interestMinor,
      fee_minor: feeMinor,
      total: toMajor(totalMinor),
      principal: toMajor(principalMinor),
      interest: toMajor(interestMinor),
      fee: toMajor(feeMinor),
    };
  }
}
