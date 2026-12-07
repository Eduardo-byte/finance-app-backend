import { AuthService } from '../../src/services/auth/auth.service';
import { assert, YELLOW, RESET } from './utils';

export async function run() {
  console.log(`${YELLOW}Testing AuthService...${RESET}`);
  const mockSupabaseClient = {
    auth: {
      signUp: async (credentials: any) => ({
        data: { user: { email: credentials.email } },
        error: null,
      }),
      signInWithPassword: async (credentials: any) => ({
        data: { session: { access_token: 'mock-session-token' } },
        error: null,
      }),
      refreshSession: async (payload: any) => ({
        data: { session: { access_token: 'refreshed-token' } },
        error: null,
      }),
    },
  };
  const mockSupabaseService = {
    getClient: () => ({
      auth: {
        updateUser: async (payload: any) => ({
          data: { success: true },
          error: null,
        }),
      },
    }),
  };
  const authService = new AuthService(
    mockSupabaseClient as any,
    mockSupabaseService as any,
  );

  const signUpRes = await authService.signUp('test@example.com', 'pass123');
  assert(
    signUpRes.user?.email === 'test@example.com',
    'AuthService.signUp creates a user cleanly',
  );

  const loginRes = await authService.login('test@example.com', 'pass123');
  assert(
    loginRes.session?.access_token === 'mock-session-token',
    'AuthService.login generates authorization session',
  );
}

if (require.main === module) {
  run().catch(console.error);
}
