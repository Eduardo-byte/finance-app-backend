import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from 'src/db/supabase.service';
import {
  StatementFileFormat,
  StatementImportRowStatus,
  StatementInstitution,
  SuggestedImportTransactionType,
} from 'src/utils/statement-parsers';

export type StatementImportStatus = 'review' | 'confirmed' | 'cancelled';

export interface StatementImportRecord {
  id: string;
  user_id: string;
  account_id: string;
  institution: StatementInstitution;
  file_format: StatementFileFormat;
  file_name: string | null;
  file_hash: string;
  opening_balance_minor: number | null;
  closing_balance_minor: number | null;
  reconciled_balance_diff_minor: number | null;
  statement_period_start: string | null;
  statement_period_end: string | null;
  status: StatementImportStatus;
  created_at: string;
  confirmed_at: string | null;
}

export interface StatementImportRowRecord {
  id: string;
  import_id: string;
  row_index: number;
  tx_date: string;
  raw_description: string;
  merchant_normalized: string | null;
  amount_minor: number;
  balance_after_minor: number | null;
  suggested_type: SuggestedImportTransactionType;
  suggested_category_id: string | null;
  suggested_transfer_account_id: string | null;
  suggested_debt_id: string | null;
  confidence_score: number;
  row_status: StatementImportRowStatus;
  fingerprint: string;
  committed_transaction_id: string | null;
}

export interface CreateStatementImportInsert {
  user_id: string;
  account_id: string;
  institution: StatementInstitution;
  file_format: StatementFileFormat;
  file_name: string | null;
  file_hash: string;
  opening_balance_minor: number | null;
  closing_balance_minor: number | null;
  reconciled_balance_diff_minor: number | null;
  statement_period_start: string | null;
  statement_period_end: string | null;
  status: StatementImportStatus;
}

export interface CreateStatementImportRowInsert {
  import_id: string;
  row_index: number;
  tx_date: string;
  raw_description: string;
  merchant_normalized: string | null;
  amount_minor: number;
  balance_after_minor: number | null;
  suggested_type: SuggestedImportTransactionType;
  suggested_category_id: string | null;
  suggested_transfer_account_id: string | null;
  suggested_debt_id: string | null;
  confidence_score: number;
  row_status: StatementImportRowStatus;
  fingerprint: string;
}

export interface AccessibleImportAccount {
  id: string;
  user_id: string;
  name: string;
  type: string | null;
  account_purpose: string | null;
  institution: string | null;
  is_joint: boolean;
}

const IMPORT_COLUMNS =
  'id, user_id, account_id, institution, file_format, file_name, file_hash, opening_balance_minor, closing_balance_minor, reconciled_balance_diff_minor, statement_period_start, statement_period_end, status, created_at, confirmed_at';

const IMPORT_ROW_COLUMNS =
  'id, import_id, row_index, tx_date, raw_description, merchant_normalized, amount_minor, balance_after_minor, suggested_type, suggested_category_id, suggested_transfer_account_id, suggested_debt_id, confidence_score, row_status, fingerprint, committed_transaction_id';

@Injectable()
export class ImportsRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient(): SupabaseClient {
    return this.supabaseService.getClient();
  }

  async findAccessibleAccount(
    accountId: string,
  ): Promise<AccessibleImportAccount | null> {
    const response = await this.getClient()
      .from('accounts')
      .select('id, user_id, name, type, account_purpose, institution, is_joint')
      .eq('id', accountId)
      .maybeSingle<AccessibleImportAccount>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async listImports(accountId?: string): Promise<StatementImportRecord[]> {
    let query = this.getClient()
      .from('statement_imports')
      .select(IMPORT_COLUMNS);

    if (accountId) {
      query = query.eq('account_id', accountId);
    }

    const response = await query.order('created_at', { ascending: false });
    if (response.error) throw response.error;
    return response.data || [];
  }

  async findImportById(id: string): Promise<StatementImportRecord | null> {
    const response = await this.getClient()
      .from('statement_imports')
      .select(IMPORT_COLUMNS)
      .eq('id', id)
      .maybeSingle<StatementImportRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async findImportByAccountAndHash(
    accountId: string,
    fileHash: string,
  ): Promise<StatementImportRecord | null> {
    const response = await this.getClient()
      .from('statement_imports')
      .select(IMPORT_COLUMNS)
      .eq('account_id', accountId)
      .eq('file_hash', fileHash)
      .maybeSingle<StatementImportRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async createImport(
    payload: CreateStatementImportInsert,
  ): Promise<StatementImportRecord> {
    const response = await this.getClient()
      .from('statement_imports')
      .insert(payload)
      .select(IMPORT_COLUMNS)
      .single<StatementImportRecord>();

    if (response.error) throw response.error;
    return response.data;
  }

  async updateImport(
    id: string,
    patch: Partial<{
      status: StatementImportStatus;
      confirmed_at: string | null;
      reconciled_balance_diff_minor: number | null;
    }>,
  ): Promise<StatementImportRecord> {
    const response = await this.getClient()
      .from('statement_imports')
      .update(patch)
      .eq('id', id)
      .select(IMPORT_COLUMNS)
      .maybeSingle<StatementImportRecord>();

    if (response.error) throw response.error;
    if (!response.data) {
      throw new NotFoundException(
        'Statement import not found or permission denied.',
      );
    }
    return response.data;
  }

  async deleteImport(
    id: string,
    userId: string,
  ): Promise<{ success: boolean }> {
    const { data, error } = await this.getClient()
      .from('statement_imports')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new NotFoundException(
        'Statement import not found or permission denied.',
      );
    }
    return { success: true };
  }

  async insertRows(
    rows: CreateStatementImportRowInsert[],
  ): Promise<StatementImportRowRecord[]> {
    if (rows.length === 0) return [];

    const response = await this.getClient()
      .from('statement_import_rows')
      .insert(rows)
      .select(IMPORT_ROW_COLUMNS);

    if (response.error) throw response.error;
    return ((response.data as StatementImportRowRecord[]) || []).sort(
      (a, b) => a.row_index - b.row_index,
    );
  }

  async getRowsByImportId(
    importId: string,
  ): Promise<StatementImportRowRecord[]> {
    const response = await this.getClient()
      .from('statement_import_rows')
      .select(IMPORT_ROW_COLUMNS)
      .eq('import_id', importId)
      .order('row_index', { ascending: true });

    if (response.error) throw response.error;
    return response.data || [];
  }

  async findRowById(
    importId: string,
    rowId: string,
  ): Promise<StatementImportRowRecord | null> {
    const response = await this.getClient()
      .from('statement_import_rows')
      .select(IMPORT_ROW_COLUMNS)
      .eq('import_id', importId)
      .eq('id', rowId)
      .maybeSingle<StatementImportRowRecord>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async updateRow(
    importId: string,
    rowId: string,
    patch: Partial<{
      merchant_normalized: string | null;
      suggested_type: SuggestedImportTransactionType;
      suggested_category_id: string | null;
      suggested_transfer_account_id: string | null;
      suggested_debt_id: string | null;
      row_status: StatementImportRowStatus;
      committed_transaction_id: string | null;
    }>,
  ): Promise<StatementImportRowRecord> {
    const response = await this.getClient()
      .from('statement_import_rows')
      .update(patch)
      .eq('import_id', importId)
      .eq('id', rowId)
      .select(IMPORT_ROW_COLUMNS)
      .maybeSingle<StatementImportRowRecord>();

    if (response.error) throw response.error;
    if (!response.data) {
      throw new NotFoundException(
        'Statement import row not found or permission denied.',
      );
    }
    return response.data;
  }

  async findTransactionByAccountAndFingerprint(
    accountId: string,
    fingerprint: string,
  ): Promise<{ id: string } | null> {
    const response = await this.getClient()
      .from('transactions')
      .select('id')
      .eq('account_id', accountId)
      .eq('import_fingerprint', fingerprint)
      .maybeSingle<{ id: string }>();

    if (response.error) throw response.error;
    return response.data ?? null;
  }

  async stampTransactionMetadata(
    transactionId: string,
    patch: {
      import_fingerprint?: string | null;
      linked_debt_id?: string | null;
      merchant_normalized?: string | null;
    },
  ): Promise<void> {
    const { error } = await this.getClient()
      .from('transactions')
      .update(patch)
      .eq('id', transactionId);

    if (error) throw error;
  }
}
