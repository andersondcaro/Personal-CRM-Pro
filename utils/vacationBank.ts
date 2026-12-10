import { AttendanceLog, AttendanceStatus, Expense, Student, VacationPeriodConfig } from '../types';
import { countTrainingDaysInMonth, getMonthName } from './dateUtils';
import { getStudentSessionValueForMonth } from './pricing';

export interface MonthlyVacationBreakdown {
  month: number;
  monthName: string;
  plannedCount: number;
  presentCount: number;
  surplusCount: number;
  antepositionCount: number;
}

export interface StudentVacationBankSummary {
  studentId: string;
  isFixedMonthly: boolean;
  quota: number;
  fixedMonthlyValue: number;
  target: number; // Meta anual = 1 mês fixo por cliente (cobrindo 10 dias em Julho + 20 dias Dez/Jan)
  carryoverFromPreviousYears: number;
  surplusFromMonths: number;
  antepositions: number;
  grossAccumulated: number;
  usedInVacation: number;
  balance: number;
  remainingToTarget: number;
  progressPct: number;
  status: 'achieved' | 'pending' | 'used';
  monthlyBreakdown: MonthlyVacationBreakdown[];
}

export const getDefaultVacationConfig = (year: number): VacationPeriodConfig => ({
  julyStart: `${year}-07-13`,
  julyEnd: `${year}-07-22`, // 10 dias nas férias escolares de julho
  yearEndStart: `${year}-12-21`,
  yearEndEnd: `${year + 1}-01-09`, // 20 dias no recesso entre dezembro e janeiro
});

export const countDaysInclusive = (startStr: string, endStr: string): number => {
  if (!startStr || !endStr) return 0;
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  if (end < start) return 0;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
};

export const countStudentSessionsInVacationRange = (
  trainingDays: number[],
  startStr: string,
  endStr: string,
  filterMonth?: number,
  filterYear?: number
): number => {
  if (!startStr || !endStr || !trainingDays || trainingDays.length === 0) return 0;
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;

  const cursor = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  if (end < cursor) return 0;

  let count = 0;
  while (cursor <= end) {
    const matchesDay = trainingDays.includes(cursor.getDay());
    const matchesMonth = filterMonth === undefined || cursor.getMonth() === filterMonth;
    const matchesYear = filterYear === undefined || cursor.getFullYear() === filterYear;
    if (matchesDay && matchesMonth && matchesYear) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
};

export const getVacationSessionsForMonth = (
  student: Pick<Student, 'trainingDays'>,
  config: VacationPeriodConfig,
  month: number,
  year: number
): { sessions: number; periodLabel: string } => {
  const julySessions = countStudentSessionsInVacationRange(
    student.trainingDays || [],
    config.julyStart,
    config.julyEnd,
    month,
    year
  );
  const yearEndSessions = countStudentSessionsInVacationRange(
    student.trainingDays || [],
    config.yearEndStart,
    config.yearEndEnd,
    month,
    year
  );

  // Also check previous year's Dec-Jan recess spilling into January of `year`
  let prevYearEndSessions = 0;
  if (month === 0) {
    const prevCfg = getDefaultVacationConfig(year - 1);
    const matchesConfiguredPrev =
      Number(config.yearEndEnd.split('-')[0]) === year &&
      Number(config.yearEndEnd.split('-')[1]) === 1;
    if (!matchesConfiguredPrev) {
      prevYearEndSessions = countStudentSessionsInVacationRange(
        student.trainingDays || [],
        prevCfg.yearEndStart,
        prevCfg.yearEndEnd,
        month,
        year
      );
    }
  }

  const totalSessions = julySessions + yearEndSessions + prevYearEndSessions;
  const labels: string[] = [];
  if (julySessions > 0) labels.push('Férias de Julho (10 dias)');
  if (yearEndSessions > 0 || prevYearEndSessions > 0) labels.push('Recesso Dez/Jan (20 dias)');

  return {
    sessions: totalSessions,
    periodLabel: labels.join(' + '),
  };
};

export const getDefaultFixedQuota = (
  student: Pick<Student, 'trainingDays' | 'fixedMonthlyClasses' | 'billingModel'>
): number => {
  if (student.billingModel === 'fixed_monthly' && student.fixedMonthlyClasses && student.fixedMonthlyClasses > 0) {
    return student.fixedMonthlyClasses;
  }
  const weeklyDays = student.trainingDays?.length || 0;
  if (weeklyDays > 0) {
    return weeklyDays * 4;
  }
  if (student.fixedMonthlyClasses && student.fixedMonthlyClasses > 0) {
    return student.fixedMonthlyClasses;
  }
  return 8;
};

export const getStudentFixedMonthlyValue = (
  student: Pick<Student, 'sessionValue' | 'priceHistory' | 'trainingDays' | 'fixedMonthlyClasses' | 'fixedMonthlyValue' | 'billingModel'>,
  month?: number,
  year?: number
): number => {
  const quota = getDefaultFixedQuota(student);
  const unitValue = getStudentSessionValueForMonth(student, month, year);
  if (unitValue > 0) {
    return Math.round(quota * unitValue * 100) / 100;
  }
  if (student.fixedMonthlyValue !== undefined && student.fixedMonthlyValue > 0) {
    return Math.round(student.fixedMonthlyValue * 100) / 100;
  }
  return 0;
};

export const calculateStudentVacationBank = (
  student: Student,
  attendance: AttendanceLog[],
  expenses: Expense[],
  year: number,
  excludeExpenseId?: string | null
): StudentVacationBankSummary => {
  const isFixedMonthly = student.billingModel === 'fixed_monthly';
  const quota = isFixedMonthly ? getDefaultFixedQuota(student) : 0;
  const refMonth = year === new Date().getFullYear() ? new Date().getMonth() : 11;
  const fixedMonthlyValue = isFixedMonthly ? getStudentFixedMonthlyValue(student, refMonth, year) : 0;
  const target = quota; // Meta = 1 mês fixo por cliente (10d Julho + 20d Dez/Jan)

  const presentByMonth = new Array<number>(12).fill(0);
  const antByMonth = new Array<number>(12).fill(0);
  const prevYearPresentMap = new Map<string, number>();
  let prevYearAntCount = 0;

  attendance.forEach((log) => {
    if (log.studentId !== student.id || !log.date) return;
    const [yr, mo] = log.date.split('-').map(Number);
    if (!yr || mo < 1 || mo > 12) return;

    if (yr === year) {
      const monthIdx = mo - 1;
      if (log.status === AttendanceStatus.PST) {
        presentByMonth[monthIdx] += 1;
      } else if (log.status === AttendanceStatus.ANT) {
        antByMonth[monthIdx] += 1;
      }
    } else if (yr < year) {
      if (log.status === AttendanceStatus.PST) {
        const key = `${yr}-${mo - 1}`;
        prevYearPresentMap.set(key, (prevYearPresentMap.get(key) || 0) + 1);
      } else if (log.status === AttendanceStatus.ANT) {
        prevYearAntCount += 1;
      }
    }
  });

  let prevYearSurplus = 0;
  if (isFixedMonthly && quota > 0) {
    prevYearPresentMap.forEach((presentCount) => {
      prevYearSurplus += Math.max(0, presentCount - quota);
    });
  }

  let prevYearUsed = 0;
  let usedInVacation = 0;
  expenses.forEach((exp) => {
    if (excludeExpenseId && exp.id === excludeExpenseId) return;
    if (exp.type !== 'income' || exp.studentId !== student.id) return;
    const details = exp.billingDetails;
    if (!details?.isVacationMonth) return;
    const expYear = details.targetYear ?? new Date(exp.date).getFullYear();
    const usedCount = Number(details.vacationBankSessionsUsed) || 0;
    if (expYear === year) {
      usedInVacation += usedCount;
    } else if (expYear < year) {
      prevYearUsed += usedCount;
    }
  });

  const carryoverFromPreviousYears = Math.max(0, prevYearSurplus + prevYearAntCount - prevYearUsed);

  const monthlyBreakdown: MonthlyVacationBreakdown[] = Array.from({ length: 12 }, (_, month) => {
    const presentCount = presentByMonth[month];
    const antepositionCount = antByMonth[month];
    const surplusCount = isFixedMonthly && quota > 0 ? Math.max(0, presentCount - quota) : 0;
    const plannedCount = countTrainingDaysInMonth(year, month, student.trainingDays || []);

    return {
      month,
      monthName: getMonthName(month),
      plannedCount,
      presentCount,
      surplusCount,
      antepositionCount,
    };
  });

  const surplusFromMonths = monthlyBreakdown.reduce((sum, item) => sum + item.surplusCount, 0);
  const antepositions = monthlyBreakdown.reduce((sum, item) => sum + item.antepositionCount, 0);
  const grossAccumulated = carryoverFromPreviousYears + surplusFromMonths + antepositions;

  const balance = Math.max(0, grossAccumulated - usedInVacation);
  const remainingToTarget = Math.max(0, target - balance);
  const progressPct = target > 0 ? Math.min(100, Math.round((balance / target) * 100)) : 0;

  let status: 'achieved' | 'pending' | 'used' = 'pending';
  if (usedInVacation > 0 && balance === 0 && grossAccumulated >= target) {
    status = 'used';
  } else if (target > 0 && balance >= target) {
    status = 'achieved';
  }

  return {
    studentId: student.id,
    isFixedMonthly,
    quota,
    fixedMonthlyValue,
    target,
    carryoverFromPreviousYears,
    surplusFromMonths,
    antepositions,
    grossAccumulated,
    usedInVacation,
    balance,
    remainingToTarget,
    progressPct,
    status,
    monthlyBreakdown,
  };
};
