import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { UserMapper } from 'src/mappers/user/user.mapper';
import {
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

    const mappedUpdates = this.userMapper.toUpdatePersistence(updates);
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
