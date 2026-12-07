import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import {
  DebtOwnerScope,
  DebtPaymentKind,
  DebtStatus,
  DebtType,
  RepaymentStructure,
} from 'src/utils/debts/debt-schema.util';

export interface DebtRecord {
  id: string;
  user_id: string;
  linked_account_id: string | null;
  creditor: string;
  debt_type: DebtType;
  repayment_structure: RepaymentStructure;
  owner_scope: DebtOwnerScope;
  original_amount_minor: number;
  outstanding_balance_minor: number;
  credit_limit_minor: number | null;
  apr_bps: number;
  promo_apr_bps: number | null;
  promo_expiry_date: string | null;
  min_monthly_payment_minor: number;
  agreed_monthly_payment_minor: number;
  payment_day: number | null;
  expected_completion_date: string | null;
  early_settlement_minor: number | null;
  transfer_fee_bps: number | null;
  status: DebtStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  accounts?: { name: string } | { name: string }[] | null;
}

export interface DebtPaymentRecord {
  id: string;
  debt_id: string;
  user_id: string;
  transaction_id: string | null;
  payment_date: string;
  total_minor: number;
  principal_minor: number;
  interest_minor: number;
  fee_minor: number;
  payment_kind: DebtPaymentKind;
  note: string | null;
  created_at: string;
}

export interface CreateDebtInsert {
  user_id: string;
  linked_account_id: string | null;
  creditor: string;
  debt_type: DebtType;
  repayment_structure: RepaymentStructure;
  owner_scope: DebtOwnerScope;
  original_amount_minor: number;
  outstanding_balance_minor: number;
  credit_limit_minor: number | null;
  apr_bps: number;
  promo_apr_bps: number | null;
  promo_expiry_date: string | null;
  min_monthly_payment_minor: number;
  agreed_monthly_payment_minor: number;
  payment_day: number | null;
  expected_completion_date: string | null;
  early_settlement_minor: number | null;
  transfer_fee_bps: number | null;
  status: DebtStatus;
  notes: string | null;
}

export interface CreateDebtPaymentInsert {
  debt_id: string;
  user_id: string;
  transaction_id: string | null;
  payment_date: string;
  total_minor: number;
  principal_minor: number;
  interest_minor: number;
  fee_minor: number;
  payment_kind: DebtPaymentKind;
  note: string | null;
}

const DEBT_COLUMNS =
  'id, user_id, linked_account_id, creditor, debt_type, repayment_structure, owner_scope, original_amount_minor, outstanding_balance_minor, credit_limit_minor, apr_bps, promo_apr_bps, promo_expiry_date, min_monthly_payment_minor, agreed_monthly_payment_minor, payment_day, expected_completion_date, early_settlement_minor, transfer_fee_bps, status, notes, created_at, updated_at, accounts!linked_account_id(name)';

const DEBT_PAYMENT_COLUMNS =
  'id, debt_id, user_id, transaction_id, payment_date, total_minor, principal_minor, interest_minor, fee_minor, payment_kind, note, created_at';

@Injectable()
export class DebtsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async getAll(
    userId: string,
    includeHousehold = false,
    status?: string,
  ): Promise<DebtRecord[]> {
    let query = this.getClient().from('debts').select(DEBT_COLUMNS);

    if (!includeHousehold) {
      query = query.eq('user_id', userId);
    }
    if (status) {
      query = query.eq('status', status);
    }

    const response = await query
      .order('status', { ascending: true })
      .order('created_at', { ascending: true });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findById(id: string): Promise<DebtRecord | null> {
    const response = await this.getClient()
      .from('debts')
      .select(DEBT_COLUMNS)
      .eq('id', id)
      .maybeSingle<DebtRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async findAccessibleAccount(
    accountId: string,
  ): Promise<{ id: string; name: string } | null> {
    const response = await this.getClient()
      .from('accounts')
      .select('id, name')
      .eq('id', accountId)
      .maybeSingle<{ id: string; name: string }>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async create(payload: CreateDebtInsert): Promise<DebtRecord> {
    const response = await this.getClient()
      .from('debts')
      .insert(payload)
      .select(DEBT_COLUMNS)
      .single<DebtRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async update(
    id: string,
    payload: Partial<Omit<CreateDebtInsert, 'user_id'>> & {
      updated_at?: string;
    },
  ): Promise<DebtRecord> {
    const response = await this.getClient()
      .from('debts')
      .update({
        ...payload,
        updated_at: payload.updated_at ?? new Date().toISOString(),
      })
      .eq('id', id)
      .select(DEBT_COLUMNS)
      .maybeSingle<DebtRecord>();

    if (response.error) throw response.error;
    if (!response.data) {
      throw new NotFoundException('Debt not found or permission denied.');
    }
    return response.data;
  }

  async delete(id: string, userId: string): Promise<{ success: boolean }> {
    const { data, error } = await this.getClient()
      .from('debts')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException('Debt not found or permission denied.');
    }
    return { success: true };
  }

  async getPaymentsForDebt(debtId: string): Promise<DebtPaymentRecord[]> {
    const response = await this.getClient()
      .from('debt_payments')
      .select(DEBT_PAYMENT_COLUMNS)
      .eq('debt_id', debtId)
      .order('payment_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async getPaymentsSince(fromDate: string): Promise<DebtPaymentRecord[]> {
    const response = await this.getClient()
      .from('debt_payments')
      .select(DEBT_PAYMENT_COLUMNS)
      .gte('payment_date', fromDate)
      .order('payment_date', { ascending: false });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async createPayment(
    payload: CreateDebtPaymentInsert,
  ): Promise<DebtPaymentRecord> {
    const response = await this.getClient()
      .from('debt_payments')
      .insert(payload)
      .select(DEBT_PAYMENT_COLUMNS)
      .single<DebtPaymentRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async deletePayment(paymentId: string, userId: string): Promise<void> {
    const { error } = await this.getClient()
      .from('debt_payments')
      .delete()
      .eq('id', paymentId)
      .eq('user_id', userId);

    if (error) throw error;
  }
}
