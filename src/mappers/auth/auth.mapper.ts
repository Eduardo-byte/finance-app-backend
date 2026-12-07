import { Injectable } from '@nestjs/common';
import { AuthUpdatePasswordResponseDto } from 'src/models/auth.dto';

@Injectable()
export class AuthMapper {
  toAuthResponse<T>(data: T): T {
    return data;
  }

  toUpdatePasswordResponse(data: unknown): AuthUpdatePasswordResponseDto {
    return {
      success: true,
      data,
    };
  }
}
