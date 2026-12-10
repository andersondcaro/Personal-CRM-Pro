import { WeekDay } from '../types';

export const getDaysInMonth = (year: number, month: number): Date[] => {
  const date = new Date(year, month, 1);
  const days: Date[] = [];
  while (date.getMonth() === month) {
    days.push(new Date(date));
    date.setDate(date.getDate() + 1);
  }
  return days;
};

export const countTrainingDaysInMonth = (
  year: number,
  month: number,
  trainingDays: number[]
): number => {
  const days = getDaysInMonth(year, month);
  return days.filter((day) => trainingDays.includes(day.getDay())).length;
};

export const getTrainingDatesInMonth = (
  year: number,
  month: number,
  trainingDays: number[]
): Date[] => {
  const days = getDaysInMonth(year, month);
  return days.filter((day) => trainingDays.includes(day.getDay()));
};

export const formatDateBR = (dateStr: string): string => {
  const [year, month, day] = dateStr.split('-');
  return `${day}/${month}/${year}`;
};

export const formatCurrency = (value: number): string => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
};

export const getMonthName = (monthIndex: number): string => {
  const months = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  return months[monthIndex];
};
