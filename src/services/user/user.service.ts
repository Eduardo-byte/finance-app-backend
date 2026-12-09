import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import {
  isAiProviderTier,
  normalizeProviderOrder,
  sanitizeAiTierModels,
  VALID_AI_PROVIDER_TIERS,
} from 'src/ai/core/models';
import { UserMapper } from 'src/mappers/user/user.mapper';
import {
  THEME_MODES,
  UpdateUserProfileDto,
  UserProfileResponseDto,
} from 'src/models/user.dto';
import {
  UpdateUserProfilePayload,
  UserRepository,
} from 'src/repositories/user/user.repository';
import {
  VALID_PAYDAY_WEEKEND_ADJUSTMENTS,
  VALID_REPORTING_CYCLE_MODES,
} from 'src/utils/common/payday-cycle.util';

const VALID_PROVIDER_SET = new Set<string>(VALID_AI_PROVIDER_TIERS);
const VALID_THEME_MODE_SET = new Set<string>(THEME_MODES);

@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: UserRepository,
    @Optional() private readonly userMapper: UserMapper = new UserMapper(),
  ) {}

  async getProfile(userId: string): Promise<UserProfileResponseDto> {
    const profile = await this.userRepository.getProfile(userId);
    return this.userMapper.toProfileResponse(profile);
  }

  async updateProfile(
    userId: string,
    body: UpdateUserProfileDto | UpdateUserProfilePayload,
  ): Promise<UserProfileResponseDto> {
    const updates: UpdateUserProfilePayload = {};

    if (body.payday_day !== undefined) {
      const payday = Number(body.payday_day);
      if (!Number.isInteger(payday) || payday < 1 || payday > 31) {
        throw new BadRequestException(
          'payday_day must be an integer between 1 and 31.',
        );
      }
      updates.payday_day = payday;
    }

    if (body.minimum_safe_buffer !== undefined) {
      const buffer = Number(body.minimum_safe_buffer);
      if (!Number.isFinite(buffer) || buffer < 0) {
        throw new BadRequestException(
          'minimum_safe_buffer must be a non-negative number.',
        );
      }
      updates.minimum_safe_buffer = buffer;
    }

    if (body.payday_weekend_adjustment !== undefined) {
      if (
        typeof body.payday_weekend_adjustment !== 'string' ||
        !VALID_PAYDAY_WEEKEND_ADJUSTMENTS.has(body.payday_weekend_adjustment)
      ) {
        throw new BadRequestException(
          'Invalid payday_weekend_adjustment. Expected none, previous_working_day, or next_working_day.',
        );
      }
      updates.payday_weekend_adjustment = body.payday_weekend_adjustment;
    }

    if (body.reporting_cycle_mode !== undefined) {
      if (
        typeof body.reporting_cycle_mode !== 'string' ||
        !VALID_REPORTING_CYCLE_MODES.has(body.reporting_cycle_mode)
      ) {
        throw new BadRequestException(
          'Invalid reporting_cycle_mode. Expected payday or calendar.',
        );
      }
      updates.reporting_cycle_mode = body.reporting_cycle_mode;
    }

    if (body.first_name !== undefined) {
      updates.first_name = body.first_name;
    }
    if (body.last_name !== undefined) {
      updates.last_name = body.last_name;
    }

    if (body.show_ai_insights !== undefined) {
      if (typeof body.show_ai_insights !== 'boolean') {
        throw new BadRequestException('show_ai_insights must be a boolean.');
      }
      updates.show_ai_insights = body.show_ai_insights;
    }

    if (body.ai_provider_order !== undefined) {
      if (
        !Array.isArray(body.ai_provider_order) ||
        body.ai_provider_order.length === 0
      ) {
        throw new BadRequestException(
          'Invalid ai_provider_order. Expected a non-empty array of on_device, ollama, openai, and gemini.',
        );
      }

      const cleanedProviders: string[] = [];
      for (const rawProvider of body.ai_provider_order) {
        if (typeof rawProvider !== 'string') {
          throw new BadRequestException(
            'Invalid ai_provider_order. Expected any order of on_device, ollama, openai, and gemini.',
          );
        }
        const normalized = rawProvider.trim().toLowerCase();
        if (!VALID_PROVIDER_SET.has(normalized)) {
          throw new BadRequestException(
            `Invalid AI provider "${rawProvider}". Expected on_device, ollama, openai, or gemini.`,
          );
        }
        cleanedProviders.push(normalized);
      }
      updates.ai_provider_order = normalizeProviderOrder(cleanedProviders);
    }

    if (body.ai_local_only !== undefined) {
      if (typeof body.ai_local_only !== 'boolean') {
        throw new BadRequestException('ai_local_only must be a boolean.');
      }
      updates.ai_local_only = body.ai_local_only;
    }

    if (body.ai_tier_models !== undefined) {
      if (
        !body.ai_tier_models ||
        typeof body.ai_tier_models !== 'object' ||
        Array.isArray(body.ai_tier_models)
      ) {
        throw new BadRequestException(
          'ai_tier_models must be an object mapping provider tiers to model names.',
        );
      }

      for (const [rawTier, rawModel] of Object.entries(body.ai_tier_models)) {
        const tier = rawTier.trim().toLowerCase();
        if (!isAiProviderTier(tier)) {
          throw new BadRequestException(
            `Invalid AI tier "${rawTier}". Expected on_device, ollama, openai, or gemini.`,
          );
        }
        if (rawModel === null) {
          continue;
        }
        if (typeof rawModel !== 'string') {
          throw new BadRequestException(
            `Model override for "${tier}" must be a string or null.`,
          );
        }
        if (rawModel.trim().length > 120) {
          throw new BadRequestException(
            `Model override for "${tier}" must be at most 120 characters.`,
          );
        }
      }
      updates.ai_tier_models = sanitizeAiTierModels(body.ai_tier_models);
    }

    if (body.selected_ai_model_id !== undefined) {
      if (typeof body.selected_ai_model_id !== 'string') {
        throw new BadRequestException(
          'selected_ai_model_id must be a non-empty string.',
        );
      }
      const trimmedModelId = body.selected_ai_model_id.trim();
      if (!trimmedModelId || trimmedModelId.length > 120) {
        throw new BadRequestException(
          'selected_ai_model_id must be between 1 and 120 characters.',
        );
      }
      updates.selected_ai_model_id = trimmedModelId;
    }

    if (body.theme_mode !== undefined) {
      if (
        typeof body.theme_mode !== 'string' ||
        !VALID_THEME_MODE_SET.has(body.theme_mode)
      ) {
        throw new BadRequestException(
          'Invalid theme_mode. Expected light or dark.',
        );
      }
      updates.theme_mode = body.theme_mode;
    }

    const mappedUpdates = this.userMapper.toUpdatePersistence(updates);
    if (Object.keys(mappedUpdates).length === 0) {
      throw new BadRequestException(
        'No valid profile fields were provided to update.',
      );
    }
    const updated = await this.userRepository.updateProfile(
      userId,
      mappedUpdates,
    );
    return this.userMapper.toProfileResponse(updated);
  }

  getHello(): string {
    return 'Hello World!';
  }
}
