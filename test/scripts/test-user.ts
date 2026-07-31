import { UserService } from '../../src/services/user.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing UserService...${RESET}`);
  const mockUserRepo = {
    getAll: async () => [{ id: 'user-1', email: 'user@example.com' }],
  };
  const userService = new UserService(mockUserRepo as any);

  assert(
    userService.getHello() === 'Hello World!',
    'UserService.getHello returns "Hello World!" message',
  );
  const allUsers = await userService.getAll();
  assert(
    allUsers.length === 1 && allUsers[0].email === 'user@example.com',
    'UserService.getAll resolves and returns matching rows',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
