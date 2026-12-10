import {
  AttendanceLog,
  Expense,
  PersonalTrainer,
  PhysicalAssessment,
  Student,
} from '../types';

export interface AuthUser {
  id: number;
  username: string;
  role: string;
}

export interface BootstrapData {
  trainer: PersonalTrainer;
  students: Student[];
  attendance: AttendanceLog[];
  expenses: Expense[];
  assessments: PhysicalAssessment[];
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && unauthorizedHandler && !url.startsWith('/api/auth/')) {
    unauthorizedHandler();
  }

  let data: any = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = text ? { message: text } : null;
  }

  if (!response.ok) {
    throw new Error(data?.error || data?.message || `Erro HTTP ${response.status}`);
  }

  return data as T;
}

export const api = {
  getMe: () => request<{ authenticated: boolean; user?: AuthUser }>('/api/auth/me'),

  login: (username: string, password: string) =>
    request<{ authenticated: boolean; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  changePassword: (payload: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  }) =>
    request<{ ok: boolean; username: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bootstrap: () => request<BootstrapData>('/api/bootstrap'),

  updateTrainer: (trainer: PersonalTrainer) =>
    request<PersonalTrainer>('/api/trainer', {
      method: 'PUT',
      body: JSON.stringify(trainer),
    }),

  createStudent: (student: Student) =>
    request<Student>('/api/students', {
      method: 'POST',
      body: JSON.stringify(student),
    }),

  updateStudent: (student: Student) =>
    request<Student>(`/api/students/${encodeURIComponent(student.id)}`, {
      method: 'PUT',
      body: JSON.stringify(student),
    }),

  deleteStudent: (id: string) =>
    request<{ ok: boolean }>(`/api/students/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createAttendance: (log: AttendanceLog) =>
    request<{ log: AttendanceLog; student?: Student }>('/api/attendance', {
      method: 'POST',
      body: JSON.stringify(log),
    }),

  updateAttendance: (log: AttendanceLog) =>
    request<{ log: AttendanceLog; student?: Student }>(
      `/api/attendance/${encodeURIComponent(log.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(log),
      }
    ),

  deleteAttendance: (id: string) =>
    request<{ deleted: boolean; student?: Student }>(
      `/api/attendance/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),

  createExpense: (tx: Expense) =>
    request<Expense>('/api/expenses', {
      method: 'POST',
      body: JSON.stringify(tx),
    }),

  updateExpense: (id: string, updates: Partial<Expense>) =>
    request<{ expense: Expense; student?: Student }>(
      `/api/expenses/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(updates),
      }
    ),

  deleteExpense: (id: string) =>
    request<{ ok: boolean }>(`/api/expenses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createAssessment: (assessment: PhysicalAssessment) =>
    request<PhysicalAssessment>('/api/assessments', {
      method: 'POST',
      body: JSON.stringify(assessment),
    }),

  updateAssessment: (assessment: PhysicalAssessment) =>
    request<PhysicalAssessment>(
      `/api/assessments/${encodeURIComponent(assessment.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(assessment),
      }
    ),

  deleteAssessment: (id: string) =>
    request<{ ok: boolean }>(`/api/assessments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};
