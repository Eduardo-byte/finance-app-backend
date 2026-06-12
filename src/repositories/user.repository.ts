import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { UserException } from 'src/exceptions/user.exception';
import { UserMapper, UserEntity } from 'src/mappers/user.mapper';
import { UserDto } from 'src/models/user.dto';

@Injectable()
export class UserRepository {
  private readonly logger = new Logger(UserRepository.name);
  private readonly TABLE_USER = 'users';

  constructor(
    @Inject('SUPABASE_CLIENT') private readonly supabase: SupabaseClient,
    @Inject() private readonly mapper: UserMapper,
  ) {
    // Initialized
  }

  async getAll(): Promise<UserDto[]> {
    const { data, error } = await this.supabase
      .from(this.TABLE_USER)
      .select('*');

    if (error) {
      const errorMessage = `Failed to get all users from table: ${this.TABLE_USER}.\n Error: ${error.message}`;
      this.logger.error(errorMessage);
      throw new UserException(
        errorMessage,
        HttpStatus.INTERNAL_SERVER_ERROR,
        error.stack,
      );
    }

    const entities = (data as UserEntity[]) || [];
    const beneficiaryDto = this.mapper.entityToListDto(entities);

    this.logger.log(`Get all users: \n ${JSON.stringify(beneficiaryDto)}`);
    return beneficiaryDto;
  }
}
