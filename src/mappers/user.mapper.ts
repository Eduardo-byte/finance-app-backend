import { Injectable } from '@nestjs/common';
import { UserDto } from 'src/models/user.dto';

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
}
