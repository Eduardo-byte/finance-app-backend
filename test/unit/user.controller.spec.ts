import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import {
  AuthenticatedRequest,
  UserController,
} from 'src/controllers/user/user.controller';
import { UserRepository } from 'src/repositories/user/user.repository';
import { UserService } from 'src/services/user/user.service';

describe('UserController & UserService Profile Preferences', () => {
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
      show_ai_insights: true,
      ai_provider_order: ['ollama', 'openai', 'gemini'],
      selected_ai_model_id: 'gpt-5.4-mini',
      theme_mode: 'dark',
    });
    mockUserService.updateProfile.mockResolvedValueOnce({
      id: 'user-1',
      payday_day: 28,
      minimum_safe_buffer: 400,
      show_ai_insights: true,
    });

    const req = {
      user: { id: 'user-1' },
      token: 'jwt-token',
    } as unknown as AuthenticatedRequest;

    expect(controller.getHello()).toBe('Hello World!');
    await expect(controller.getProfile(req)).resolves.toEqual({
      id: 'user-1',
      payday_day: 25,
      show_ai_insights: true,
      ai_provider_order: ['ollama', 'openai', 'gemini'],
      selected_ai_model_id: 'gpt-5.4-mini',
      theme_mode: 'dark',
    });
    await expect(
      controller.updateProfile(
        {
          payday_day: 28,
          minimum_safe_buffer: 400,
          show_ai_insights: true,
        },
        req,
      ),
    ).resolves.toEqual({
      id: 'user-1',
      payday_day: 28,
      minimum_safe_buffer: 400,
      show_ai_insights: true,
    });

    expect(mockUserService.getProfile).toHaveBeenCalledWith('user-1');
    expect(mockUserService.updateProfile).toHaveBeenCalledWith('user-1', {
      payday_day: 28,
      minimum_safe_buffer: 400,
      show_ai_insights: true,
    });
  });

  it('validates and normalizes AI & UI preferences in UserService.updateProfile', async () => {
    const repoMock = {
      getProfile: jest.fn(),
      updateProfile: jest
        .fn()
        .mockImplementation(
          async (_userId: string, body: Record<string, unknown>) => ({
            id: 'user-1',
            ...body,
          }),
        ),
    };
    const service = new UserService(repoMock as unknown as UserRepository);

    const updated = await service.updateProfile('user-1', {
      show_ai_insights: true,
      ai_provider_order: ['ollama', 'gemini'],
      selected_ai_model_id: '  gpt-5.4-mini  ',
      theme_mode: 'dark',
    });

    expect(repoMock.updateProfile).toHaveBeenCalledWith('user-1', {
      show_ai_insights: true,
      ai_provider_order: ['ollama', 'gemini', 'openai'],
      selected_ai_model_id: 'gpt-5.4-mini',
      theme_mode: 'dark',
    });
    expect(updated).toEqual({
      id: 'user-1',
      show_ai_insights: true,
      ai_provider_order: ['ollama', 'gemini', 'openai'],
      selected_ai_model_id: 'gpt-5.4-mini',
      theme_mode: 'dark',
    });

    await expect(
      service.updateProfile('user-1', {
        ai_provider_order: ['anthropic', 'openai'],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateProfile('user-1', {
        selected_ai_model_id: '   ',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateProfile('user-1', {
        theme_mode: 'neon' as 'light',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
