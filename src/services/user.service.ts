import { Injectable } from '@nestjs/common';
import { UserDto } from 'src/models/user.dto';
import { UserRepository } from 'src/repositories/user.repository';

@Injectable()
export class UserService {
  constructor(private readonly userRepository: UserRepository) { }

  async getAll(): Promise<UserDto[]>{
    return this.userRepository.getAll()
  }
  
  getHello(): string {
    return 'Hello World!';
  }
}
