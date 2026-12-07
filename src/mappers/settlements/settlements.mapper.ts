import { Injectable } from '@nestjs/common';
import { SettlementRecord } from 'src/repositories/settlements/settlements.repository';

export interface MappedSettlementResponse extends SettlementRecord {
  amount: number;
}

@Injectable()
export class SettlementsMapper {
  toResponse(record: SettlementRecord): MappedSettlementResponse {
    const amountMinor = Number(record.amount_minor);
    return {
      ...record,
      amount_minor: amountMinor,
      amount: amountMinor / 100,
    };
  }

  toListResponse(records: SettlementRecord[]): MappedSettlementResponse[] {
    return records.map((record) => this.toResponse(record));
  }
}
