import 'reflect-metadata';
import {
  AuthenticatedRequest,
  UserController,
} from 'src/controllers/user/user.controller';
import { UserService } from 'src/services/user/user.service';

describe('UserController', () => {
  const mockUserService = {
    getHello: jest.fn(() => 'Hello World!'),
    getProfile: jest.fn(),
    updateProfile: jest.fn(),
  };

  let controller: UserController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new UserController(mockUserService as unknown as UserService);
  });

  it('does not expose the removed GET /all template route', () => {
    expect('getAllUsers' in controller).toBe(false);

    const prototype = UserController.prototype as unknown as Record<
      string,
      unknown
    >;
    const routePaths = Object.getOwnPropertyNames(prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => {
        const handler = prototype[name];
        return typeof handler === 'function'
          ? (Reflect.getMetadata('path', handler) as string | undefined)
          : undefined;
      });

    expect(routePaths).not.toContain('/all');
    expect(routePaths).not.toContain('all');
  });

  it('delegates getHello, getProfile, and updateProfile to UserService', async () => {
    mockUserService.getProfile.mockResolvedValueOnce({
      id: 'user-1',
      payday_day: 25,
    });
    mockUserService.updateProfile.mockResolvedValueOnce({
      id: 'user-1',
      payday_day: 28,
      minimum_safe_buffer: 400,
    });

    const req = {
      user: { id: 'user-1' },
      token: 'jwt-token',
    } as unknown as AuthenticatedRequest;

    expect(controller.getHello()).toBe('Hello World!');
    await expect(controller.getProfile(req)).resolves.toEqual({
      id: 'user-1',
      payday_day: 25,
    });
    await expect(
      controller.updateProfile(
        { payday_day: 28, minimum_safe_buffer: 400 },
        req,
      ),
    ).resolves.toEqual({
      id: 'user-1',
      payday_day: 28,
      minimum_safe_buffer: 400,
    });

    expect(mockUserService.getProfile).toHaveBeenCalledWith('user-1');
    expect(mockUserService.updateProfile).toHaveBeenCalledWith('user-1', {
      payday_day: 28,
      minimum_safe_buffer: 400,
    });
  });
});
