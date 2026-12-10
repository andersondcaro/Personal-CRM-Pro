import { PriceAdjustment, Student } from '../types';
import { getMonthName } from './dateUtils';

export const toYearMonthKey = (year: number, monthIndex0: number): string => {
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
};

export const parseYearMonthKey = (key: string): { year: number; month: number } | null => {
  if (!key || !key.includes('-')) return null;
  const [yrStr, moStr] = key.split('-');
  const year = parseInt(yrStr, 10);
  const month = parseInt(moStr, 10) - 1;
  if (isNaN(year) || isNaN(month) || month < 0 || month > 11) return null;
  return { year, month };
};

export const yearMonthToOrdinal = (year: number, monthIndex0: number): number => {
  return year * 12 + monthIndex0;
};

export const formatYearMonthBR = (effectiveFrom: string): string => {
  const parsed = parseYearMonthKey(effectiveFrom);
  if (!parsed) return effectiveFrom;
  const monthShort = getMonthName(parsed.month).slice(0, 3);
  const capitalized = monthShort.charAt(0).toUpperCase() + monthShort.slice(1);
  return `${capitalized}/${parsed.year}`;
};

export const sortPriceHistory = (history?: PriceAdjustment[]): PriceAdjustment[] => {
  if (!history || history.length === 0) return [];
  return [...history]
    .filter((item) => Boolean(item && item.effectiveFrom && parseYearMonthKey(item.effectiveFrom)))
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
};

/**
 * Resolves the student's per-session value for a given (month, year).
 * Months prior to any effectiveFrom keep the previous/base sessionValue.
 */
export const getStudentSessionValueForMonth = (
  student: Pick<Student, 'sessionValue' | 'priceHistory'>,
  month?: number,
  year?: number
): number => {
  const baseValue = Number(student.sessionValue) || 0;
  const sorted = sortPriceHistory(student.priceHistory);
  if (sorted.length === 0) return baseValue;

  const now = new Date();
  const targetMonth = month !== undefined ? month : now.getMonth();
  const targetYear = year !== undefined ? year : now.getFullYear();
  const targetOrdinal = yearMonthToOrdinal(targetYear, targetMonth);

  let resolved = baseValue;
  for (const adj of sorted) {
    const parsed = parseYearMonthKey(adj.effectiveFrom);
    if (!parsed) continue;
    if (yearMonthToOrdinal(parsed.year, parsed.month) <= targetOrdinal) {
      resolved = Number(adj.sessionValue) || 0;
    }
  }
  return resolved;
};

/**
 * Resolves the unit value that applies right BEFORE a given (month, year),
 * useful when computing a +R$ 10 increase starting at that month.
 */
export const getStudentSessionValueBeforeMonth = (
  student: Pick<Student, 'sessionValue' | 'priceHistory'>,
  month: number,
  year: number
): number => {
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevYear = month === 0 ? year - 1 : year;
  return getStudentSessionValueForMonth(student, prevMonth, prevYear);
};

export const upsertPriceAdjustment = (
  existing: PriceAdjustment[] | undefined,
  newAdjustment: PriceAdjustment
): PriceAdjustment[] => {
  const filtered = sortPriceHistory(existing).filter(
    (item) => item.effectiveFrom !== newAdjustment.effectiveFrom
  );
  return sortPriceHistory([...filtered, newAdjustment]);
};
