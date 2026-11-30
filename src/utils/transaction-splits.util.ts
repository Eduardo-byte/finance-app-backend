import { BadRequestException } from '@nestjs/common';

export type AllocationMode = 'mine' | 'equal_split' | 'partner' | 'custom';

export interface AllocationInput {
  user_id: string;
  amount_minor?: number;
  amount?: number;
}

export interface AllocationMinorRow {
  user_id: string;
  amount_minor: number;
}

const VALID_ALLOCATION_MODES = new Set<AllocationMode>([
  'mine',
  'equal_split',
  'partner',
  'custom',
]);

export function toPositiveMinorUnits(rawAmount: unknown): number {
  const numericAmount = Number(rawAmount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new BadRequestException(
      'Transaction amount must be a positive number.',
    );
  }
  const minor = Math.round(numericAmount * 100);
  if (minor <= 0) {
    throw new BadRequestException('Transaction amount must be at least £0.01.');
  }
  return minor;
}

export function resolvePaidById(params: {
  hasExplicitPaidById: boolean;
  explicitPaidById?: string | null;
  accountIsJoint: boolean;
  accountOwnerId?: string | null;
  currentUserId: string;
  partnerId: string | null;
}): string | null {
  const {
    hasExplicitPaidById,
    explicitPaidById,
    accountIsJoint,
    accountOwnerId,
    currentUserId,
    partnerId,
  } = params;

  if (hasExplicitPaidById) {
    if (explicitPaidById === null || explicitPaidById === '') {
      return null;
    }
    const isAllowed =
      explicitPaidById === currentUserId ||
      (partnerId !== null && explicitPaidById === partnerId);
    if (!isAllowed) {
      throw new BadRequestException(
        'paid_by_id must belong to a member of your household or be null for joint accounts.',
      );
    }
    return explicitPaidById;
  }

  // Rule F3: Joint account defaults to shared pool (null); personal account defaults to owner
  if (accountIsJoint) {
    return null;
  }

  return accountOwnerId || currentUserId;
}

export function computeTransactionAllocations(params: {
  amountMinor: number;
  type: string;
  scope?: string | null;
  isHidden?: boolean;
  allocationMode?: string;
  customAllocations?: AllocationInput[];
  accountIsJoint: boolean;
  paidById: string | null;
  currentUserId: string;
  partnerId: string | null;
}): AllocationMinorRow[] {
  const {
    amountMinor,
    type,
    scope,
    isHidden,
    allocationMode,
    customAllocations,
    accountIsJoint,
    paidById,
    currentUserId,
    partnerId,
  } = params;

  // Only expenses and refunds carry split allocations
  if (type !== 'expense' && type !== 'refund') {
    return [];
  }

  const isPrivate = scope === 'private' || isHidden === true;

  let resolvedMode: AllocationMode;
  if (allocationMode !== undefined) {
    if (!VALID_ALLOCATION_MODES.has(allocationMode as AllocationMode)) {
      throw new BadRequestException(
        `Invalid allocation_mode "${allocationMode}". Expected one of: mine, equal_split, partner, custom.`,
      );
    }
    resolvedMode = allocationMode as AllocationMode;
  } else if (Array.isArray(customAllocations) && customAllocations.length > 0) {
    resolvedMode = 'custom';
  } else if (isPrivate) {
    resolvedMode = 'mine';
  } else if (accountIsJoint && partnerId) {
    resolvedMode = 'equal_split';
  } else {
    resolvedMode = 'mine';
  }

  if (
    isPrivate &&
    (resolvedMode === 'equal_split' || resolvedMode === 'partner')
  ) {
    throw new BadRequestException(
      'Private transactions cannot be split with a partner.',
    );
  }

  if (resolvedMode === 'mine') {
    return [{ user_id: currentUserId, amount_minor: amountMinor }];
  }

  if (resolvedMode === 'equal_split') {
    if (!partnerId) {
      throw new BadRequestException(
        'You need a linked partner to split a transaction 50/50.',
      );
    }
    // Rule F2: Deterministic odd-penny remainder goes to the payer (or creator on joint pool)
    const baseHalf = Math.floor(amountMinor / 2);
    const remainder = amountMinor - baseHalf * 2;
    const oddPennyOwnerId = paidById === partnerId ? partnerId : currentUserId;
    const otherMemberId =
      oddPennyOwnerId === currentUserId ? partnerId : currentUserId;

    const rows: AllocationMinorRow[] = [
      { user_id: oddPennyOwnerId, amount_minor: baseHalf + remainder },
      { user_id: otherMemberId, amount_minor: baseHalf },
    ];
    return rows.filter((row) => row.amount_minor > 0);
  }

  if (resolvedMode === 'partner') {
    if (!partnerId) {
      throw new BadRequestException(
        'You need a linked partner to allocate a transaction to your partner.',
      );
    }
    return [{ user_id: partnerId, amount_minor: amountMinor }];
  }

  // resolvedMode === 'custom'
  if (!Array.isArray(customAllocations) || customAllocations.length === 0) {
    throw new BadRequestException(
      'Custom split mode requires a non-empty allocations array.',
    );
  }

  const allowedUserIds = new Set<string>([currentUserId]);
  if (partnerId) {
    allowedUserIds.add(partnerId);
  }

  const seenUserIds = new Set<string>();
  const normalized: AllocationMinorRow[] = [];
  let sumMinor = 0;

  for (const item of customAllocations) {
    if (
      !item ||
      typeof item.user_id !== 'string' ||
      !allowedUserIds.has(item.user_id)
    ) {
      throw new BadRequestException(
        'All custom allocation user_id values must belong to your household.',
      );
    }
    if (seenUserIds.has(item.user_id)) {
      throw new BadRequestException(
        'Duplicate user_id found in custom allocations.',
      );
    }
    seenUserIds.add(item.user_id);

    const rawMinor =
      item.amount_minor !== undefined
        ? Number(item.amount_minor)
        : Math.round(Number(item.amount) * 100);

    if (
      !Number.isFinite(rawMinor) ||
      !Number.isInteger(rawMinor) ||
      rawMinor < 0
    ) {
      throw new BadRequestException(
        'Each custom allocation amount must be a non-negative integer minor-unit value.',
      );
    }

    if (isPrivate && item.user_id !== currentUserId && rawMinor > 0) {
      throw new BadRequestException(
        'Private transactions cannot be split with a partner.',
      );
    }

    sumMinor += rawMinor;
    if (rawMinor > 0) {
      normalized.push({ user_id: item.user_id, amount_minor: rawMinor });
    }
  }

  if (sumMinor !== amountMinor) {
    throw new BadRequestException(
      `Custom split allocations total (${sumMinor}p) must equal transaction amount (${amountMinor}p).`,
    );
  }

  return normalized;
}

export function scaleExistingAllocations(params: {
  existingAllocations: AllocationMinorRow[];
  newAmountMinor: number;
  oddPennyOwnerId: string;
  fallbackUserId: string;
}): AllocationMinorRow[] {
  const {
    existingAllocations,
    newAmountMinor,
    oddPennyOwnerId,
    fallbackUserId,
  } = params;

  if (existingAllocations.length === 0) {
    return [{ user_id: fallbackUserId, amount_minor: newAmountMinor }];
  }

  if (existingAllocations.length === 1) {
    return [
      { user_id: existingAllocations[0].user_id, amount_minor: newAmountMinor },
    ];
  }

  const oldTotal = existingAllocations.reduce(
    (sum, row) => sum + Number(row.amount_minor || 0),
    0,
  );
  if (oldTotal <= 0) {
    return [{ user_id: fallbackUserId, amount_minor: newAmountMinor }];
  }

  const scaled = existingAllocations.map((row) => ({
    user_id: row.user_id,
    amount_minor: Math.floor(
      (Number(row.amount_minor) * newAmountMinor) / oldTotal,
    ),
  }));

  const currentSum = scaled.reduce((sum, row) => sum + row.amount_minor, 0);
  const remainder = newAmountMinor - currentSum;

  if (remainder > 0) {
    const targetIdx = scaled.findIndex(
      (row) => row.user_id === oddPennyOwnerId,
    );
    scaled[targetIdx >= 0 ? targetIdx : 0].amount_minor += remainder;
  }

  return scaled.filter((row) => row.amount_minor > 0);
}
