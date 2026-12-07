import { AccountsService } from '../../src/services/accounts/accounts.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing AccountsService...${RESET}`);
  const mockAccountsRepo = {
    getAll: async () => [{ id: 'acc-1', name: 'Savings' }],
    create: async (body: any, userId: string) => ({
      id: 'acc-2',
      ...body,
      user_id: userId,
    }),
    update: async (id: string, body: any, userId: string) => ({
      id,
      ...body,
      user_id: userId,
    }),
    delete: async (id: string, userId: string) => ({ success: true }),
  };
  const accountsService = new AccountsService(mockAccountsRepo as any);

  const accs = await accountsService.getAll();
  assert(
    accs.length === 1 && accs[0].id === 'acc-1',
    'AccountsService.getAll returns all accounts',
  );

  const newAcc = await accountsService.create({ name: 'Investment' }, 'user-1');
  assert(
    newAcc.id === 'acc-2',
    'AccountsService.create creates investment account',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
