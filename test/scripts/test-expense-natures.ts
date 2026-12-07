import { ExpenseNaturesService } from '../../src/services/expense-natures/expense-natures.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing ExpenseNaturesService...${RESET}`);
  const mockExpenseNaturesRepo = {
    getAll: async () => [{ id: 'nature-1', name: 'Fixed' }],
    create: async (body: any, userId: string) => ({
      id: 'nature-2',
      ...body,
      user_id: userId,
    }),
  };
  const expenseNaturesService = new ExpenseNaturesService(
    mockExpenseNaturesRepo as any,
  );

  const natures = await expenseNaturesService.getAll();
  assert(
    natures.length === 1 && natures[0].id === 'nature-1',
    'ExpenseNaturesService.getAll resolves and fetches natures',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
