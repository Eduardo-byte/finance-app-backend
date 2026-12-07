import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export const JOINT_CONTRIBUTION_MODES = [
  'equal_50_50',
  'percentage',
  'fixed_amount',
] as const;

export class InvitePartnerDto {
  @IsEmail({}, { message: 'Please enter a valid partner email address.' })
  email!: string;
}

export class InviteActionDto {
  @IsString()
  @IsNotEmpty({ message: 'inviteId is required.' })
  inviteId!: string;
}

export class JointTopUpQueryDto {
  @IsOptional()
  @IsIn(JOINT_CONTRIBUTION_MODES, {
    message: 'Invalid mode. Expected equal_50_50, percentage, or fixed_amount.',
  })
  mode?: string;

  @IsOptional()
  @IsString()
  myPercentage?: string;

  @IsOptional()
  @IsString()
  myFixedAmount?: string;

  @IsOptional()
  @IsString()
  partnerFixedAmount?: string;

  @IsOptional()
  @IsString()
  month?: string;

  @IsOptional()
  @IsString()
  year?: string;

  @IsOptional()
  @IsString()
  includeExistingBalance?: string;
}
