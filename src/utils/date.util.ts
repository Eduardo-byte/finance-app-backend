export interface UtcMonthBounds {
  startIso: string;
  endIso: string;
  startDate: string;
  endDate: string;
}

/**
 * Returns timezone-independent UTC start (inclusive) and end (exclusive)
 * boundaries for a 1-indexed calendar month (1 = January, 12 = December).
 */
export function getUtcMonthBounds(year: number, month: number): UtcMonthBounds {
  const startIso = new Date(Date.UTC(year, month - 1, 1)).toISOString();
  const endIso = new Date(Date.UTC(year, month, 1)).toISOString();

  return {
    startIso,
    endIso,
    startDate: startIso.split('T')[0],
    endDate: endIso.split('T')[0],
  };
}
