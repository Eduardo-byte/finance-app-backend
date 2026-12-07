import { UserService } from '../../src/services/user/user.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing UserService...${RESET}`);
  const mockUserRepo = {
    getProfile: async (userId: string) => ({
      id: userId,
      payday_day: 25,
      minimum_safe_buffer: 500,
    }),
    updateProfile: async (
      userId: string,
      body: { payday_day?: number; minimum_safe_buffer?: number },
    ) => ({ id: userId, ...body }),
  };
  const userService = new UserService(mockUserRepo as any);

  assert(
    userService.getHello() === 'Hello World!',
    'UserService.getHello returns "Hello World!" message',
  );
  const profile = await userService.getProfile('user-1');
  assert(
    profile.id === 'user-1' && profile.payday_day === 25,
    'UserService.getProfile resolves and returns profile',
  );
  const updated = await userService.updateProfile('user-1', {
    payday_day: 28,
  });
  assert(
    updated.payday_day === 28,
    'UserService.updateProfile updates profile settings',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
