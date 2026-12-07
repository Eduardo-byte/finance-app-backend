import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class ChatMessageDto {
  @IsString()
  @IsNotEmpty()
  role!: string;

  @IsString()
  content!: string;
}

export class AiChatRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'message is required.' })
  message!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChatMessageDto)
  history?: ChatMessageDto[];

  @IsOptional()
  @IsString()
  provider?: string;

  @IsOptional()
  @IsString()
  model?: string;
}

export class ConfirmActionDraftDto {
  @IsOptional()
  @IsString()
  type?: string;

  // Account draft fields
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  account_type?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  balance?: number;

  @IsOptional()
  @IsBoolean()
  is_joint?: boolean;

  // Transaction draft fields
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsString()
  categoryName?: string;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  scope?: string;

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  payerId?: string;

  // Draft UI metadata (accepted safely from TransactionDraftCard / AccountDraftCard)
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  confidence?: number;

  @IsOptional()
  @IsBoolean()
  needsConfirmation?: boolean;
}
