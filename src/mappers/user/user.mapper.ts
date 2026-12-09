import { Injectable } from '@nestjs/common';
import {
  normalizeProviderOrder,
  sanitizeAiTierModels,
} from 'src/ai/core/models';
import {
  UpdateUserProfileDto,
  UserDto,
  UserProfileResponseDto,
} from 'src/models/user.dto';
import { UpdateUserProfilePayload } from 'src/repositories/user/user.repository';

export interface UserEntity {
  id?: bigint;
  created_at?: Date;
  name: string;
  email: string;
}

@Injectable()
export class UserMapper {
  entityToListDto(data: UserEntity[]): UserDto[] {
    return data.map((user: UserEntity) => ({
      id: user.id,
      createdAt: user.created_at,
      name: user.name,
      email: user.email,
    }));
  }

  toDomain(data: UserEntity): UserDto {
    return {
      id: data.id,
      createdAt: data.created_at,
      name: data.name,
      email: data.email,
    };
  }

  toProfileResponse(row: Record<string, unknown>): UserProfileResponseDto {
    const result: UserProfileResponseDto = { ...row };
    if (row.role === 'super_admin' || row.role === 'user') {
      result.role = row.role;
    }
    if (typeof row.show_ai_insights === 'boolean') {
      result.show_ai_insights = row.show_ai_insights;
    }
    if (Array.isArray(row.ai_provider_order)) {
      const rawOrder = row.ai_provider_order.filter(
        (item): item is string => typeof item === 'string',
      );
      result.ai_provider_order = normalizeProviderOrder(rawOrder);
    }
    if (typeof row.ai_local_only === 'boolean') {
      result.ai_local_only = row.ai_local_only;
    }
    if (
      row.ai_tier_models &&
      typeof row.ai_tier_models === 'object' &&
      !Array.isArray(row.ai_tier_models)
    ) {
      result.ai_tier_models = sanitizeAiTierModels(row.ai_tier_models);
    }
    if (typeof row.selected_ai_model_id === 'string') {
      result.selected_ai_model_id = row.selected_ai_model_id.trim() || 'auto';
    }
    if (row.theme_mode === 'light' || row.theme_mode === 'dark') {
      result.theme_mode = row.theme_mode;
    }
    return result;
  }

  toUpdatePersistence(
    dto: UpdateUserProfileDto | UpdateUserProfilePayload,
  ): UpdateUserProfilePayload {
    const persistence: UpdateUserProfilePayload = {};

    if (dto.payday_day !== undefined) {
      persistence.payday_day = Number(dto.payday_day);
    }
    if (dto.minimum_safe_buffer !== undefined) {
      persistence.minimum_safe_buffer = Number(dto.minimum_safe_buffer);
    }
    if (dto.payday_weekend_adjustment !== undefined) {
      persistence.payday_weekend_adjustment = dto.payday_weekend_adjustment;
    }
    if (dto.reporting_cycle_mode !== undefined) {
      persistence.reporting_cycle_mode = dto.reporting_cycle_mode;
    }
    if ('first_name' in dto && dto.first_name !== undefined) {
      persistence.first_name = dto.first_name;
    }
    if ('last_name' in dto && dto.last_name !== undefined) {
      persistence.last_name = dto.last_name;
    }
    if (dto.show_ai_insights !== undefined) {
      persistence.show_ai_insights = Boolean(dto.show_ai_insights);
    }
    if (dto.ai_provider_order !== undefined) {
      persistence.ai_provider_order = normalizeProviderOrder(
        dto.ai_provider_order,
      );
    }
    if (dto.ai_local_only !== undefined) {
      persistence.ai_local_only = Boolean(dto.ai_local_only);
    }
    if (dto.ai_tier_models !== undefined) {
      persistence.ai_tier_models = sanitizeAiTierModels(dto.ai_tier_models);
    }
    if (dto.selected_ai_model_id !== undefined) {
      persistence.selected_ai_model_id = dto.selected_ai_model_id.trim();
    }
    if (dto.theme_mode !== undefined) {
      persistence.theme_mode = dto.theme_mode;
    }

    return persistence;
  }
}
