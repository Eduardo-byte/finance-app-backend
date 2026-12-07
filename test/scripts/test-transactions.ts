import { TransactionsService } from '../../src/services/transactions/transactions.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing TransactionsService...${RESET}`);
  const mockTransactionsRepo = {
    getAll: async (filter: any) => [
      { id: 'tx-1', amount: 50, month: filter.month, year: filter.year },
    ],
    create: async (body: any, userId: string) => ({
      id: 'tx-2',
      ...body,
      user_id: userId,
    }),
    update: async (id: string, body: any, userId: string) => ({
      id,
      ...body,
      user_id: userId,
    }),
    delete: async (id: string, userId: string) => ({ success: true }),
    getRecurring: async (userId: string) => [
      { id: 'rec-1', amount: 100, user_id: userId },
    ],
    createRecurring: async (body: any, userId: string) => ({
      id: 'rec-2',
      ...body,
      user_id: userId,
    }),
    deleteRecurring: async (id: string, userId: string) => ({ success: true }),
  };
  const transactionsService = new TransactionsService(
    mockTransactionsRepo as any,
  );

  const txs = await transactionsService.getAll('06', '2026');
  assert(
    txs.length === 1 && txs[0].id === 'tx-1',
    'TransactionsService.getAll resolves and filters correctly',
  );

  const newTx = await transactionsService.create({ amount: 200 }, 'user-1');
  assert(
    newTx.id === 'tx-2' && newTx.amount === 200,
    'TransactionsService.create resolves and saves row',
  );

  const recurring = await transactionsService.getRecurring('user-1');
  assert(
    recurring.length === 1 && recurring[0].id === 'rec-1',
    'TransactionsService.getRecurring resolves and fetches bills',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
