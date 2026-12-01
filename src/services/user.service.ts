import { BadRequestException, Injectable } from '@nestjs/common';
import {
  UpdateUserProfilePayload,
  UserRepository,
} from 'src/repositories/user.repository';
import {
  VALID_PAYDAY_WEEKEND_ADJUSTMENTS,
  VALID_REPORTING_CYCLE_MODES,
} from 'src/utils/payday-cycle.util';

@Injectable()
export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  async getProfile(userId: string): Promise<Record<string, unknown>> {
    return this.userRepository.getProfile(userId);
  }

  async updateProfile(
    userId: string,
    body: UpdateUserProfilePayload,
  ): Promise<Record<string, unknown>> {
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

    return this.userRepository.updateProfile(userId, updates);
  }

  getHello(): string {
    return 'Hello World!';
  }
}
