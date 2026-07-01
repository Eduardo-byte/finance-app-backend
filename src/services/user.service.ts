import { Injectable } from '@nestjs/common';
import { UserDto } from 'src/models/user.dto';
import { UserRepository } from 'src/repositories/user.repository';

@Injectable()
export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  async getAll(): Promise<UserDto[]> {
    return this.userRepository.getAll();
  }

  async getProfile(userId: string): Promise<Record<string, unknown>> {
    return this.userRepository.getProfile(userId);
  }

  async updateProfile(
    userId: string,
    body: { payday_day?: number; minimum_safe_buffer?: number },
  ): Promise<Record<string, unknown>> {
    return this.userRepository.updateProfile(userId, body);
  }

  getHello(): string {
    return 'Hello World!';
  }
}
