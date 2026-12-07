import { Injectable } from '@nestjs/common';
import {
  StatementImportRecord,
  StatementImportRowRecord,
} from 'src/repositories/imports/imports.repository';
import { StatementReconciliationSummary } from 'src/utils/statement-parsers';

export interface MappedStatementImportDetail {
  import: StatementImportRecord;
  rows: StatementImportRowRecord[];
  reconciliation: StatementReconciliationSummary;
  warnings: string[];
  alreadyImported?: boolean;
}

export interface MappedConfirmImportResult {
  import: StatementImportRecord;
  rows: StatementImportRowRecord[];
  committedCount: number;
  skippedCount: number;
  duplicateCount: number;
  reconciledPlannedEventsCount: number;
  alreadyConfirmed: boolean;
}

@Injectable()
export class ImportsMapper {
  toListResponse(records: StatementImportRecord[]): StatementImportRecord[] {
    return records.map((record) => ({ ...record }));
  }

  toRowResponse(row: StatementImportRowRecord): StatementImportRowRecord {
    return { ...row };
  }

  toDetailResponse(params: {
    importRecord: StatementImportRecord;
    rows: StatementImportRowRecord[];
    reconciliation: StatementReconciliationSummary;
    warnings: string[];
    alreadyImported?: boolean;
  }): MappedStatementImportDetail {
    return {
      import: { ...params.importRecord },
      rows: params.rows.map((row) => this.toRowResponse(row)),
      reconciliation: params.reconciliation,
      warnings: params.warnings,
      ...(params.alreadyImported !== undefined
        ? { alreadyImported: params.alreadyImported }
        : {}),
    };
  }

  toConfirmResponse(params: {
    importRecord: StatementImportRecord;
    rows: StatementImportRowRecord[];
    committedCount: number;
    skippedCount: number;
    duplicateCount: number;
    reconciledPlannedEventsCount: number;
    alreadyConfirmed: boolean;
  }): MappedConfirmImportResult {
    return {
      import: { ...params.importRecord },
      rows: params.rows.map((row) => this.toRowResponse(row)),
      committedCount: params.committedCount,
      skippedCount: params.skippedCount,
      duplicateCount: params.duplicateCount,
      reconciledPlannedEventsCount: params.reconciledPlannedEventsCount,
      alreadyConfirmed: params.alreadyConfirmed,
    };
  }
}
