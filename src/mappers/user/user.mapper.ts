import { Injectable } from '@nestjs/common';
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
    return { ...row };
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

    return persistence;
  }
}
