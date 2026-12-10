import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AttendanceLog,
  Expense,
  INITIAL_STUDENTS,
  INITIAL_TRAINER,
  PersonalTrainer,
  PhysicalAssessment,
  Student,
} from '../types.ts';

const defaultDbPath = path.resolve(process.cwd(), 'data', 'crm.sqlite');
export const DB_PATH = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : defaultDbPath;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'trainer',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS trainer_profile (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      cref TEXT,
      logo TEXT,
      gemini_api_key TEXT,
      ai_provider TEXT,
      ai_base_url TEXT,
      ai_model TEXT,
      ai_personality TEXT,
      ai_comparative_personality TEXT,
      ai_personal_personality TEXT,
      vacation_config_json TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      session_value REAL NOT NULL,
      training_days_json TEXT NOT NULL,
      schedule_time TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 0,
      payment_day INTEGER NOT NULL,
      phone TEXT,
      birth_date TEXT,
      is_paused INTEGER NOT NULL DEFAULT 0,
      billing_model TEXT,
      fixed_monthly_classes INTEGER,
      fixed_monthly_value REAL,
      price_history_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance_logs (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      time TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_student_date ON attendance_logs(student_id, date);

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      student_id TEXT,
      is_recurring INTEGER NOT NULL DEFAULT 0,
      billing_details_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);

    CREATE TABLE IF NOT EXISTS physical_assessments (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      date TEXT NOT NULL,
      age INTEGER NOT NULL,
      injuries TEXT NOT NULL,
      main_goal TEXT NOT NULL,
      weight REAL NOT NULL,
      height REAL NOT NULL,
      chest REAL NOT NULL,
      waist REAL NOT NULL,
      abdomen REAL NOT NULL,
      hips REAL NOT NULL,
      right_arm_relaxed REAL NOT NULL,
      left_arm_relaxed REAL NOT NULL,
      right_thigh REAL NOT NULL,
      left_thigh REAL NOT NULL,
      right_calf REAL NOT NULL,
      left_calf REAL NOT NULL,
      triceps REAL NOT NULL,
      subscapular REAL NOT NULL,
      midaxillary REAL NOT NULL,
      suprailiac REAL NOT NULL,
      abdominal_skinfold REAL NOT NULL,
      thigh_skinfold REAL NOT NULL,
      calf_skinfold REAL NOT NULL,
      protocol TEXT NOT NULL,
      body_fat_percentage REAL NOT NULL,
      fat_mass REAL NOT NULL,
      lean_mass REAL NOT NULL,
      bmi REAL NOT NULL,
      sheet_photo_url TEXT,
      front_photo_url TEXT,
      back_photo_url TEXT,
      right_side_photo_url TEXT,
      left_side_photo_url TEXT,
      postural_goals TEXT NOT NULL,
      personal_notes_90_days TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_assessments_student_date ON physical_assessments(student_id, date);
  `);

  const now = new Date().toISOString();

  const trainerCount = db.prepare('SELECT COUNT(*) AS count FROM trainer_profile').get() as { count: number };
  if (trainerCount.count === 0) {
    upsertTrainer(INITIAL_TRAINER);
  }

  const seededRow = db.prepare("SELECT value FROM app_meta WHERE key = 'seeded_initial_students'").get() as
    | { value: string }
    | undefined;
  if (!seededRow) {
    const studentCount = db.prepare('SELECT COUNT(*) AS count FROM students').get() as { count: number };
    if (studentCount.count === 0) {
      for (const student of INITIAL_STUDENTS) {
        insertStudent(student);
      }
    }
    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_initial_students', ?)").run(now);
  }
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

function parseJsonOrUndefined<T>(raw: string | null | undefined): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function mapTrainerRow(row: Record<string, any>): PersonalTrainer {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    cref: row.cref ?? '',
    logo: row.logo ?? '',
    geminiApiKey: row.gemini_api_key ?? '',
    aiProvider: (row.ai_provider || 'gemini') as PersonalTrainer['aiProvider'],
    aiBaseUrl: row.ai_base_url ?? '',
    aiModel: row.ai_model ?? '',
    aiPersonality: row.ai_personality ?? '',
    aiComparativePersonality: row.ai_comparative_personality ?? '',
    aiPersonalPersonality: row.ai_personal_personality ?? '',
    vacationConfig: parseJsonOrUndefined(row.vacation_config_json),
  };
}

function mapStudentRow(row: Record<string, any>): Student {
  return {
    id: row.id,
    name: row.name,
    sessionValue: Number(row.session_value),
    trainingDays: parseJsonOrUndefined<number[]>(row.training_days_json) ?? [],
    scheduleTime: row.schedule_time,
    balance: Number(row.balance),
    paymentDay: Number(row.payment_day),
    phone: row.phone ?? '',
    birthDate: row.birth_date ?? undefined,
    isPaused: Boolean(row.is_paused),
    billingModel: (row.billing_model || undefined) as Student['billingModel'],
    fixedMonthlyClasses: row.fixed_monthly_classes !== null ? Number(row.fixed_monthly_classes) : undefined,
    fixedMonthlyValue: row.fixed_monthly_value !== null ? Number(row.fixed_monthly_value) : undefined,
    priceHistory: parseJsonOrUndefined(row.price_history_json),
  };
}

function mapAttendanceRow(row: Record<string, any>): AttendanceLog {
  return {
    id: row.id,
    studentId: row.student_id,
    date: row.date,
    status: row.status as AttendanceLog['status'],
    time: row.time ?? undefined,
  };
}

function mapExpenseRow(row: Record<string, any>): Expense {
  return {
    id: row.id,
    description: row.description,
    amount: Number(row.amount),
    date: row.date,
    type: row.type as Expense['type'],
    status: row.status as Expense['status'],
    studentId: row.student_id ?? undefined,
    isRecurring: Boolean(row.is_recurring),
    billingDetails: parseJsonOrUndefined(row.billing_details_json),
  };
}

function mapAssessmentRow(row: Record<string, any>): PhysicalAssessment {
  return {
    id: row.id,
    studentId: row.student_id,
    date: row.date,
    age: Number(row.age),
    injuries: row.injuries,
    mainGoal: row.main_goal,
    weight: Number(row.weight),
    height: Number(row.height),
    chest: Number(row.chest),
    waist: Number(row.waist),
    abdomen: Number(row.abdomen),
    hips: Number(row.hips),
    rightArmRelaxed: Number(row.right_arm_relaxed),
    leftArmRelaxed: Number(row.left_arm_relaxed),
    rightThigh: Number(row.right_thigh),
    leftThigh: Number(row.left_thigh),
    rightCalf: Number(row.right_calf),
    leftCalf: Number(row.left_calf),
    triceps: Number(row.triceps),
    subscapular: Number(row.subscapular),
    midaxillary: Number(row.midaxillary),
    suprailiac: Number(row.suprailiac),
    abdominalSkinfold: Number(row.abdominal_skinfold),
    thighSkinfold: Number(row.thigh_skinfold),
    calfSkinfold: Number(row.calf_skinfold),
    protocol: row.protocol as PhysicalAssessment['protocol'],
    bodyFatPercentage: Number(row.body_fat_percentage),
    fatMass: Number(row.fat_mass),
    leanMass: Number(row.lean_mass),
    bmi: Number(row.bmi),
    sheetPhotoUrl: row.sheet_photo_url ?? undefined,
    frontPhotoUrl: row.front_photo_url ?? undefined,
    backPhotoUrl: row.back_photo_url ?? undefined,
    rightSidePhotoUrl: row.right_side_photo_url ?? undefined,
    leftSidePhotoUrl: row.left_side_photo_url ?? undefined,
    posturalGoals: row.postural_goals,
    personalNotes90Days: row.personal_notes_90_days,
    createdAt: row.created_at,
  };
}

export function getTrainer(): PersonalTrainer {
  const row = db.prepare('SELECT * FROM trainer_profile LIMIT 1').get() as Record<string, any> | undefined;
  return row ? mapTrainerRow(row) : INITIAL_TRAINER;
}

export function upsertTrainer(trainer: PersonalTrainer): PersonalTrainer {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO trainer_profile (
      id, name, email, phone, cref, logo, gemini_api_key, ai_provider, ai_base_url,
      ai_model, ai_personality, ai_comparative_personality, ai_personal_personality,
      vacation_config_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      email = excluded.email,
      phone = excluded.phone,
      cref = excluded.cref,
      logo = excluded.logo,
      gemini_api_key = excluded.gemini_api_key,
      ai_provider = excluded.ai_provider,
      ai_base_url = excluded.ai_base_url,
      ai_model = excluded.ai_model,
      ai_personality = excluded.ai_personality,
      ai_comparative_personality = excluded.ai_comparative_personality,
      ai_personal_personality = excluded.ai_personal_personality,
      vacation_config_json = excluded.vacation_config_json,
      updated_at = excluded.updated_at
  `).run(
    trainer.id || INITIAL_TRAINER.id,
    trainer.name ?? '',
    trainer.email ?? '',
    trainer.phone ?? '',
    trainer.cref ?? '',
    trainer.logo ?? '',
    trainer.geminiApiKey ?? '',
    trainer.aiProvider ?? 'gemini',
    trainer.aiBaseUrl ?? '',
    trainer.aiModel ?? '',
    trainer.aiPersonality ?? '',
    trainer.aiComparativePersonality ?? '',
    trainer.aiPersonalPersonality ?? '',
    trainer.vacationConfig ? JSON.stringify(trainer.vacationConfig) : null,
    now
  );
  return getTrainer();
}

export function getAllStudents(): Student[] {
  const rows = db.prepare('SELECT * FROM students ORDER BY rowid ASC').all() as Record<string, any>[];
  return rows.map(mapStudentRow);
}

export function getStudentById(id: string): Student | undefined {
  const row = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as Record<string, any> | undefined;
  return row ? mapStudentRow(row) : undefined;
}

export function insertStudent(student: Student): Student {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO students (
      id, name, session_value, training_days_json, schedule_time, balance, payment_day,
      phone, birth_date, is_paused, billing_model, fixed_monthly_classes,
      fixed_monthly_value, price_history_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    student.id,
    student.name,
    Number(student.sessionValue) || 0,
    JSON.stringify(student.trainingDays ?? []),
    student.scheduleTime ?? '08:00',
    Number(student.balance) || 0,
    Number(student.paymentDay) || 1,
    student.phone ?? '',
    student.birthDate ?? null,
    student.isPaused ? 1 : 0,
    student.billingModel ?? null,
    student.fixedMonthlyClasses ?? null,
    student.fixedMonthlyValue ?? null,
    student.priceHistory ? JSON.stringify(student.priceHistory) : null,
    now,
    now
  );
  return getStudentById(student.id)!;
}

export function updateStudentRecord(student: Student): Student {
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE students SET
      name = ?, session_value = ?, training_days_json = ?, schedule_time = ?,
      balance = ?, payment_day = ?, phone = ?, birth_date = ?, is_paused = ?,
      billing_model = ?, fixed_monthly_classes = ?, fixed_monthly_value = ?,
      price_history_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    student.name,
    Number(student.sessionValue) || 0,
    JSON.stringify(student.trainingDays ?? []),
    student.scheduleTime ?? '08:00',
    Number(student.balance) || 0,
    Number(student.paymentDay) || 1,
    student.phone ?? '',
    student.birthDate ?? null,
    student.isPaused ? 1 : 0,
    student.billingModel ?? null,
    student.fixedMonthlyClasses ?? null,
    student.fixedMonthlyValue ?? null,
    student.priceHistory ? JSON.stringify(student.priceHistory) : null,
    now,
    student.id
  );
  return getStudentById(student.id) ?? student;
}

export function adjustStudentBalance(studentId: string, delta: number): Student | undefined {
  if (delta === 0) return getStudentById(studentId);
  const now = new Date().toISOString();
  db.prepare('UPDATE students SET balance = balance + ?, updated_at = ? WHERE id = ?').run(delta, now, studentId);
  return getStudentById(studentId);
}

export function deleteStudentRecord(id: string): void {
  db.prepare('DELETE FROM students WHERE id = ?').run(id);
}

export function getAllAttendance(): AttendanceLog[] {
  const rows = db.prepare('SELECT * FROM attendance_logs ORDER BY rowid ASC').all() as Record<string, any>[];
  return rows.map(mapAttendanceRow);
}

export function getAttendanceById(id: string): AttendanceLog | undefined {
  const row = db.prepare('SELECT * FROM attendance_logs WHERE id = ?').get(id) as Record<string, any> | undefined;
  return row ? mapAttendanceRow(row) : undefined;
}

export function insertAttendanceRecord(log: AttendanceLog): { log: AttendanceLog; student?: Student } {
  return withTransaction(() => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO attendance_logs (id, student_id, date, status, time, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(log.id, log.studentId, log.date, log.status, log.time ?? null, now, now);

    const delta = log.status === 'PST' || log.status === 'RP' ? -1 : 0;
    const student = adjustStudentBalance(log.studentId, delta);
    return { log: getAttendanceById(log.id)!, student };
  });
}

export function updateAttendanceRecord(log: AttendanceLog): { log?: AttendanceLog; student?: Student } {
  return withTransaction(() => {
    const existing = getAttendanceById(log.id);
    if (!existing) return {};

    const revertDelta = existing.status === 'PST' || existing.status === 'RP' ? 1 : 0;
    const newDelta = log.status === 'PST' || log.status === 'RP' ? -1 : 0;
    const netDelta = revertDelta + newDelta;

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE attendance_logs SET student_id = ?, date = ?, status = ?, time = ?, updated_at = ?
      WHERE id = ?
    `).run(log.studentId, log.date, log.status, log.time ?? null, now, log.id);

    const student = adjustStudentBalance(log.studentId, netDelta);
    return { log: getAttendanceById(log.id), student };
  });
}

export function deleteAttendanceRecord(id: string): { deleted: boolean; student?: Student } {
  return withTransaction(() => {
    const existing = getAttendanceById(id);
    if (!existing) return { deleted: false };

    const revertDelta = existing.status === 'PST' || existing.status === 'RP' ? 1 : 0;
    db.prepare('DELETE FROM attendance_logs WHERE id = ?').run(id);
    const student = adjustStudentBalance(existing.studentId, revertDelta);
    return { deleted: true, student };
  });
}

export function getAllExpenses(): Expense[] {
  const rows = db.prepare('SELECT * FROM expenses ORDER BY rowid DESC').all() as Record<string, any>[];
  return rows.map(mapExpenseRow);
}

export function getExpenseById(id: string): Expense | undefined {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id) as Record<string, any> | undefined;
  return row ? mapExpenseRow(row) : undefined;
}

export function insertExpenseRecord(tx: Expense): Expense {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO expenses (
      id, description, amount, date, type, status, student_id, is_recurring,
      billing_details_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tx.id,
    tx.description,
    Number(tx.amount) || 0,
    tx.date,
    tx.type,
    tx.status,
    tx.studentId ?? null,
    tx.isRecurring ? 1 : 0,
    tx.billingDetails ? JSON.stringify(tx.billingDetails) : null,
    now,
    now
  );
  return getExpenseById(tx.id)!;
}

export function updateExpenseRecord(id: string, updates: Partial<Expense>): { expense?: Expense; student?: Student } {
  return withTransaction(() => {
    const existing = getExpenseById(id);
    if (!existing) return {};

    const merged: Expense = { ...existing, ...updates, id };
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE expenses SET
        description = ?, amount = ?, date = ?, type = ?, status = ?,
        student_id = ?, is_recurring = ?, billing_details_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      merged.description,
      Number(merged.amount) || 0,
      merged.date,
      merged.type,
      merged.status,
      merged.studentId ?? null,
      merged.isRecurring ? 1 : 0,
      merged.billingDetails ? JSON.stringify(merged.billingDetails) : null,
      now,
      id
    );

    let student: Student | undefined;
    if (
      existing.status === 'pending' &&
      updates.status === 'paid' &&
      existing.studentId &&
      existing.billingDetails &&
      existing.billingDetails.finalSessionsToPay > 0
    ) {
      student = adjustStudentBalance(existing.studentId, existing.billingDetails.finalSessionsToPay);
    }

    return { expense: getExpenseById(id), student };
  });
}

export function deleteExpenseRecord(id: string): void {
  db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
}

export function getAllAssessments(): PhysicalAssessment[] {
  const rows = db.prepare('SELECT * FROM physical_assessments ORDER BY created_at DESC, rowid DESC').all() as Record<
    string,
    any
  >[];
  return rows.map(mapAssessmentRow);
}

export function getAssessmentById(id: string): PhysicalAssessment | undefined {
  const row = db.prepare('SELECT * FROM physical_assessments WHERE id = ?').get(id) as Record<string, any> | undefined;
  return row ? mapAssessmentRow(row) : undefined;
}

export function insertAssessmentRecord(a: PhysicalAssessment): PhysicalAssessment {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO physical_assessments (
      id, student_id, date, age, injuries, main_goal, weight, height, chest, waist, abdomen, hips,
      right_arm_relaxed, left_arm_relaxed, right_thigh, left_thigh, right_calf, left_calf,
      triceps, subscapular, midaxillary, suprailiac, abdominal_skinfold, thigh_skinfold, calf_skinfold,
      protocol, body_fat_percentage, fat_mass, lean_mass, bmi,
      sheet_photo_url, front_photo_url, back_photo_url, right_side_photo_url, left_side_photo_url,
      postural_goals, personal_notes_90_days, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    a.id,
    a.studentId,
    a.date,
    Number(a.age) || 30,
    a.injuries ?? '',
    a.mainGoal ?? '',
    Number(a.weight) || 70,
    Number(a.height) || 170,
    Number(a.chest) || 0,
    Number(a.waist) || 0,
    Number(a.abdomen) || 0,
    Number(a.hips) || 0,
    Number(a.rightArmRelaxed) || 0,
    Number(a.leftArmRelaxed) || 0,
    Number(a.rightThigh) || 0,
    Number(a.leftThigh) || 0,
    Number(a.rightCalf) || 0,
    Number(a.leftCalf) || 0,
    Number(a.triceps) || 0,
    Number(a.subscapular) || 0,
    Number(a.midaxillary) || 0,
    Number(a.suprailiac) || 0,
    Number(a.abdominalSkinfold) || 0,
    Number(a.thighSkinfold) || 0,
    Number(a.calfSkinfold) || 0,
    a.protocol,
    Number(a.bodyFatPercentage) || 0,
    Number(a.fatMass) || 0,
    Number(a.leanMass) || 0,
    Number(a.bmi) || 0,
    a.sheetPhotoUrl ?? null,
    a.frontPhotoUrl ?? null,
    a.backPhotoUrl ?? null,
    a.rightSidePhotoUrl ?? null,
    a.leftSidePhotoUrl ?? null,
    a.posturalGoals ?? '',
    a.personalNotes90Days ?? '',
    a.createdAt || now,
    now
  );
  return getAssessmentById(a.id)!;
}

export function updateAssessmentRecord(a: PhysicalAssessment): PhysicalAssessment {
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE physical_assessments SET
      student_id = ?, date = ?, age = ?, injuries = ?, main_goal = ?,
      weight = ?, height = ?, chest = ?, waist = ?, abdomen = ?, hips = ?,
      right_arm_relaxed = ?, left_arm_relaxed = ?, right_thigh = ?, left_thigh = ?, right_calf = ?, left_calf = ?,
      triceps = ?, subscapular = ?, midaxillary = ?, suprailiac = ?, abdominal_skinfold = ?, thigh_skinfold = ?, calf_skinfold = ?,
      protocol = ?, body_fat_percentage = ?, fat_mass = ?, lean_mass = ?, bmi = ?,
      sheet_photo_url = ?, front_photo_url = ?, back_photo_url = ?, right_side_photo_url = ?, left_side_photo_url = ?,
      postural_goals = ?, personal_notes_90_days = ?, updated_at = ?
    WHERE id = ?
  `).run(
    a.studentId,
    a.date,
    Number(a.age) || 30,
    a.injuries ?? '',
    a.mainGoal ?? '',
    Number(a.weight) || 70,
    Number(a.height) || 170,
    Number(a.chest) || 0,
    Number(a.waist) || 0,
    Number(a.abdomen) || 0,
    Number(a.hips) || 0,
    Number(a.rightArmRelaxed) || 0,
    Number(a.leftArmRelaxed) || 0,
    Number(a.rightThigh) || 0,
    Number(a.leftThigh) || 0,
    Number(a.rightCalf) || 0,
    Number(a.leftCalf) || 0,
    Number(a.triceps) || 0,
    Number(a.subscapular) || 0,
    Number(a.midaxillary) || 0,
    Number(a.suprailiac) || 0,
    Number(a.abdominalSkinfold) || 0,
    Number(a.thighSkinfold) || 0,
    Number(a.calfSkinfold) || 0,
    a.protocol,
    Number(a.bodyFatPercentage) || 0,
    Number(a.fatMass) || 0,
    Number(a.leanMass) || 0,
    Number(a.bmi) || 0,
    a.sheetPhotoUrl ?? null,
    a.frontPhotoUrl ?? null,
    a.backPhotoUrl ?? null,
    a.rightSidePhotoUrl ?? null,
    a.leftSidePhotoUrl ?? null,
    a.posturalGoals ?? '',
    a.personalNotes90Days ?? '',
    now,
    a.id
  );
  return getAssessmentById(a.id) ?? a;
}

export function deleteAssessmentRecord(id: string): void {
  db.prepare('DELETE FROM physical_assessments WHERE id = ?').run(id);
}
