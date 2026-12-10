export enum WeekDay {
  Dom = 0,
  Seg = 1,
  Ter = 2,
  Qua = 3,
  Qui = 4,
  Sex = 5,
  Sab = 6,
}

export type BillingModel = 'per_class' | 'fixed_monthly';

export interface PriceAdjustment {
  id: string;
  effectiveFrom: string; // YYYY-MM (inclusive, e.g. '2026-03')
  sessionValue: number;
  note?: string;
}

export interface Student {
  id: string;
  name: string;
  sessionValue: number;
  trainingDays: number[]; // Array of WeekDay enums
  scheduleTime: string; // HH:mm format
  balance: number; // Saldo acumulado
  paymentDay: number; // Dia do Pagamento (1-31)
  phone?: string;
  birthDate?: string; // YYYY-MM-DD
  isPaused?: boolean;
  billingModel?: BillingModel;
  fixedMonthlyClasses?: number;
  fixedMonthlyValue?: number;
  priceHistory?: PriceAdjustment[];
}

export enum AttendanceStatus {
  PST = 'PST', // Presente
  FJ = 'FJ',   // Falta Justificada
  FI = 'FI',   // Falta Injustificada
  RP = 'RP',   // Reposição
  ANT = 'ANT', // Anteposição (Caixa de Férias)
}

export interface AttendanceLog {
  id: string;
  studentId: string;
  date: string; // ISO Date string YYYY-MM-DD
  status: AttendanceStatus;
  time?: string; // HH:mm format for extra trainings
}

export interface BillingDetails {
  targetMonth: number;
  targetYear: number;
  projectedClasses: number;
  discountSessions: string;
  balanceSessionsUsed: number;
  applyFjCredit: boolean;
  previousMonthFjDates: string[];
  manuallyAbatedDates: string[];
  observation: string;
  finalSessionsToPay: number;
  finalTotal: number;
  historyData: { month: string; freq: string; pct: string }[];
  billingModel?: BillingModel;
  fixedMonthlyClasses?: number;
  fixedMonthlyValue?: number;
  unitSessionValue?: number;
  isVacationMonth?: boolean;
  vacationBankSessionsUsed?: number;
  vacationPeriodLabel?: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  date: string;
  type: 'expense' | 'income';
  status: 'pending' | 'paid'; // Pendente (Prévia) ou Realizado
  studentId?: string; // Optional link to student
  isRecurring?: boolean; // Se é uma despesa/entrada recorrente (mensal)
  billingDetails?: BillingDetails; // Details to reconstruct the PDF
}

export interface PhysicalAssessment {
  id: string;
  studentId: string;
  date: string; // YYYY-MM-DD
  age: number;
  injuries: string;
  mainGoal: string;

  // Perimetry (cm)
  weight: number;
  height: number;
  chest: number;
  waist: number;
  abdomen: number;
  hips: number;
  rightArmRelaxed: number;
  leftArmRelaxed: number;
  rightThigh: number;
  leftThigh: number;
  rightCalf: number;
  leftCalf: number;

  // Skinfolds (mm)
  triceps: number;
  subscapular: number;
  midaxillary: number;
  suprailiac: number;
  abdominalSkinfold: number;
  thighSkinfold: number;
  calfSkinfold: number;

  // Calculated Results
  protocol: 'Jackson_Pollock_7' | 'Jackson_Pollock_3' | 'Guedes';
  bodyFatPercentage: number;
  fatMass: number;
  leanMass: number;
  bmi: number;

  // Posturogram Photos
  sheetPhotoUrl?: string; // Anthropometric sheet photo
  frontPhotoUrl?: string;
  backPhotoUrl?: string;
  rightSidePhotoUrl?: string;
  leftSidePhotoUrl?: string;

  // Notes
  posturalGoals: string;
  personalNotes90Days: string;
  createdAt: string;
}

export interface VacationPeriodConfig {
  julyStart: string; // YYYY-MM-DD (10 days in July)
  julyEnd: string;   // YYYY-MM-DD
  yearEndStart: string; // YYYY-MM-DD (20 days between Dec and Jan)
  yearEndEnd: string;   // YYYY-MM-DD
}

export interface PersonalTrainer {
  id: string;
  name: string;
  email: string;
  phone: string;
  cref?: string; // Professional ID
  logo?: string; // URL for the logo
  geminiApiKey?: string; // API key for Gemini AI
  aiProvider?: "gemini" | "openai" | "grok" | "groq";
  aiBaseUrl?: string;
  aiModel?: string;
  aiPersonality?: string;             // Personalidade Única da IA para todas as funções do sistema
  aiComparativePersonality?: string; // Personality/instructions for Comparative Feedback (Gestor)
  aiPersonalPersonality?: string;    // Personality/instructions for Personal Trainer Notes
  vacationConfig?: VacationPeriodConfig;
}

export const INITIAL_TRAINER: PersonalTrainer = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Seu Nome',
  email: 'seu@email.com',
  phone: '(00) 00000-0000',
  cref: '',
  logo: '',
  geminiApiKey: '',
  aiProvider: "gemini",
  aiBaseUrl: "",
  aiModel: "",
  aiPersonality: "Atue como um Personal Trainer de elite, consultor de saúde e gestor de alta performance. Seja extremamente profissional, motivador, claro e focado em resultados de saúde, recomposição corporal e excelência no atendimento ao aluno.",
  aiComparativePersonality: "Atue como um gestor esportivo sênior e coordenador técnico de uma equipe de alto rendimento. Diga qual tipo de feedback estruturado de longo prazo deve ser seguido de forma corporativa e focada.",
  aiPersonalPersonality: "Atue como um Personal Trainer de elite focado em alta performance, encorajando o aluno de forma direta e motivadora, apontando 2 a 3 metas de aderência e recomposição corporal."
};

// Initial Mock Data
export const INITIAL_STUDENTS: Student[] = [
  { id: '1', name: 'MARCELO', sessionValue: 175, trainingDays: [2, 4], scheduleTime: '07:00', balance: 0, paymentDay: 5, phone: '' },
  { id: '2', name: 'CIDA', sessionValue: 100, trainingDays: [1, 3, 5], scheduleTime: '18:30', balance: 0, paymentDay: 10, phone: '' },
  { id: '3', name: 'PEDRO', sessionValue: 120, trainingDays: [1, 2, 3, 4, 5], scheduleTime: '08:00', balance: 0, paymentDay: 1, phone: '' },
];