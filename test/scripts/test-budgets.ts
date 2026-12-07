import { BudgetsService } from '../../src/services/budgets/budgets.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing BudgetsService...${RESET}`);
  const mockBudgetsRepo = {
    getAll: async (userId: string) => [
      { id: 'bud-1', amount: 300, user_id: userId },
    ],
    create: async (body: any, userId: string) => ({
      id: 'bud-2',
      ...body,
      user_id: userId,
    }),
    update: async (id: string, amount: number, userId: string) => ({
      id,
      amount,
      user_id: userId,
    }),
    delete: async (id: string, userId: string) => ({ success: true }),
  };
  const budgetsService = new BudgetsService(mockBudgetsRepo as any);

  const buds = await budgetsService.getAll('user-1');
  assert(
    buds.length === 1 && buds[0].id === 'bud-1',
    'BudgetsService.getAll fetches budgets correctly',
  );

  const updatedBud = await budgetsService.update('bud-1', 400, 'user-1');
  assert(
    updatedBud.amount === 400,
    'BudgetsService.update updates budget limit',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
