import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Navbar from './components/Navbar';
import ScheduleView from './views/ScheduleView';
import BillingView from './views/BillingView';
import FinanceView from './views/FinanceView';
import StudentsView from './views/StudentsView';
import ProfileView from './views/ProfileView';
import DashboardView from './views/DashboardView';
import {
  Student,
  AttendanceLog,
  Expense,
  PersonalTrainer,
  INITIAL_TRAINER,
  INITIAL_STUDENTS,
  PhysicalAssessment,
} from './types';

type View = 'dashboard' | 'schedule' | 'billing' | 'finance' | 'students' | 'profile';

const STORAGE_KEYS = {
  students: 'pt_crm_students',
  attendance: 'pt_crm_attendance',
  expenses: 'pt_crm_expenses',
  assessments: 'pt_crm_assessments',
  trainer: 'pt_crm_trainer',
};

const readStorage = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`Erro ao ler ${key} do armazenamento local:`, err);
    return fallback;
  }
};

const writeStorage = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`Erro ao salvar ${key} no armazenamento local:`, err);
  }
};

const loadInitialTrainer = (): PersonalTrainer => {
  const stored = readStorage<Partial<PersonalTrainer> | null>(STORAGE_KEYS.trainer, null);
  const localGeminiKey = localStorage.getItem('pt_gemini_api_key') || '';
  const localAiProvider = (localStorage.getItem('pt_ai_provider') || 'gemini') as PersonalTrainer['aiProvider'];
  const localAiBaseUrl = localStorage.getItem('pt_ai_base_url') || '';
  const localAiModel = localStorage.getItem('pt_ai_model') || '';
  const localLogo = localStorage.getItem('pt_logo_url') || '';
  const localAiPersonality =
    localStorage.getItem('pt_ai_personality') || INITIAL_TRAINER.aiPersonality || '';
  const localAiCompPers =
    localStorage.getItem('pt_ai_comparative_personality') ||
    INITIAL_TRAINER.aiComparativePersonality;
  const localAiPersPers =
    localStorage.getItem('pt_ai_personal_personality') ||
    INITIAL_TRAINER.aiPersonalPersonality;

  let localVacationConfig: PersonalTrainer['vacationConfig'] = undefined;
  try {
    const rawVac = localStorage.getItem('pt_vacation_config');
    if (rawVac) localVacationConfig = JSON.parse(rawVac);
  } catch {
    // ignore invalid JSON
  }

  return {
    ...INITIAL_TRAINER,
    ...(stored || {}),
    geminiApiKey: stored?.geminiApiKey ?? localGeminiKey,
    aiProvider: stored?.aiProvider ?? localAiProvider,
    aiBaseUrl: stored?.aiBaseUrl ?? localAiBaseUrl,
    aiModel: stored?.aiModel ?? localAiModel,
    logo: stored?.logo ?? localLogo,
    aiPersonality: stored?.aiPersonality ?? localAiPersonality,
    aiComparativePersonality: stored?.aiComparativePersonality ?? localAiCompPers,
    aiPersonalPersonality: stored?.aiPersonalPersonality ?? localAiPersPers,
    vacationConfig: stored?.vacationConfig ?? localVacationConfig,
  };
};

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<View>('dashboard');
  const [editStudentFromAgendaId, setEditStudentFromAgendaId] = useState<string | null>(null);

  const [students, setStudents] = useState<Student[]>(() =>
    readStorage<Student[]>(STORAGE_KEYS.students, INITIAL_STUDENTS)
  );
  const [attendance, setAttendance] = useState<AttendanceLog[]>(() =>
    readStorage<AttendanceLog[]>(STORAGE_KEYS.attendance, [])
  );
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    readStorage<Expense[]>(STORAGE_KEYS.expenses, [])
  );
  const [assessments, setAssessments] = useState<PhysicalAssessment[]>(() =>
    readStorage<PhysicalAssessment[]>(STORAGE_KEYS.assessments, [])
  );
  const [trainer, setTrainer] = useState<PersonalTrainer>(loadInitialTrainer);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.students, students);
  }, [students]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.attendance, attendance);
  }, [attendance]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.expenses, expenses);
  }, [expenses]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.assessments, assessments);
  }, [assessments]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.trainer, trainer);
  }, [trainer]);

  const activeStudents = useMemo(
    () => students.filter(s => !s.isPaused),
    [students]
  );

  const inactiveStudents = useMemo(
    () => students.filter(s => s.isPaused),
    [students]
  );

  const inactiveStudentIds = useMemo(
    () => new Set(inactiveStudents.map(s => s.id)),
    [inactiveStudents]
  );

  const isExpenseFromInactiveStudent = useCallback(
    (e: Expense) => {
      if (e.studentId && inactiveStudentIds.has(e.studentId)) return true;
      if (!e.studentId && e.type === 'income' && e.description) {
        const descUpper = e.description.trim().toUpperCase();
        return inactiveStudents.some(s =>
          descUpper.endsWith(` - ${s.name.trim().toUpperCase()}`)
        );
      }
      return false;
    },
    [inactiveStudentIds, inactiveStudents]
  );

  const activeAttendance = useMemo(
    () => attendance.filter(a => !inactiveStudentIds.has(a.studentId)),
    [attendance, inactiveStudentIds]
  );

  const activeExpenses = useMemo(
    () => expenses.filter(e => !isExpenseFromInactiveStudent(e)),
    [expenses, isExpenseFromInactiveStudent]
  );

  const updateLocalStudentBalance = (studentId: string, amount: number) => {
    setStudents(prev =>
      prev.map(s => (s.id === studentId ? { ...s, balance: s.balance + amount } : s))
    );
  };

  // 1. Attendance Actions
  const addAttendance = async (log: AttendanceLog) => {
    setAttendance(prev => [...prev, log]);

    let balanceChange = 0;
    if (log.status === 'PST' || log.status === 'RP') {
      balanceChange = -1;
    }

    if (balanceChange !== 0) {
      updateLocalStudentBalance(log.studentId, balanceChange);
    }
  };

  const updateAttendance = async (log: AttendanceLog) => {
    const oldLog = attendance.find(a => a.id === log.id);
    if (!oldLog) return;

    let revertChange = 0;
    if (oldLog.status === 'PST' || oldLog.status === 'RP') {
      revertChange = 1;
    }

    let newChange = 0;
    if (log.status === 'PST' || log.status === 'RP') {
      newChange = -1;
    }

    const netChange = revertChange + newChange;

    setAttendance(prev => prev.map(a => (a.id === log.id ? log : a)));
    if (netChange !== 0) {
      updateLocalStudentBalance(log.studentId, netChange);
    }
  };

  const deleteAttendance = async (id: string) => {
    const log = attendance.find(a => a.id === id);
    if (!log) return;

    let revertChange = 0;
    if (log.status === 'PST' || log.status === 'RP') {
      revertChange = 1;
    }

    setAttendance(prev => prev.filter(a => a.id !== id));
    if (revertChange !== 0) {
      updateLocalStudentBalance(log.studentId, revertChange);
    }
  };

  // 2. Transaction Actions
  const addTransaction = async (transaction: Expense) => {
    setExpenses(prev => [transaction, ...prev]);
  };

  const updateTransaction = async (id: string, updates: Partial<Expense>) => {
    const oldTx = expenses.find(e => e.id === id);
    setExpenses(prev => prev.map(t => (t.id === id ? { ...t, ...updates } : t)));

    if (
      oldTx &&
      oldTx.status === 'pending' &&
      updates.status === 'paid' &&
      oldTx.studentId &&
      oldTx.billingDetails
    ) {
      const sessionsPaid = oldTx.billingDetails.finalSessionsToPay;
      if (sessionsPaid > 0) {
        updateLocalStudentBalance(oldTx.studentId, sessionsPaid);
      }
    }
  };

  const deleteTransaction = async (id: string) => {
    setExpenses(prev => prev.filter(t => t.id !== id));
  };

  // 3. Student Actions
  const addStudent = async (student: Student) => {
    setStudents(prev => [...prev, student]);
  };

  const updateStudent = async (student: Student) => {
    setStudents(prev => prev.map(s => (s.id === student.id ? student : s)));
  };

  const deleteStudent = async (id: string) => {
    setStudents(prev => prev.filter(s => s.id !== id));
  };

  // 4. Trainer Actions
  const updateTrainer = async (updatedTrainer: PersonalTrainer) => {
    setTrainer(updatedTrainer);

    if (updatedTrainer.geminiApiKey) {
      localStorage.setItem('pt_gemini_api_key', updatedTrainer.geminiApiKey);
    } else {
      localStorage.removeItem('pt_gemini_api_key');
    }

    if (updatedTrainer.aiProvider) {
      localStorage.setItem('pt_ai_provider', updatedTrainer.aiProvider);
    } else {
      localStorage.removeItem('pt_ai_provider');
    }

    if (updatedTrainer.aiBaseUrl) {
      localStorage.setItem('pt_ai_base_url', updatedTrainer.aiBaseUrl);
    } else {
      localStorage.removeItem('pt_ai_base_url');
    }

    if (updatedTrainer.aiModel) {
      localStorage.setItem('pt_ai_model', updatedTrainer.aiModel);
    } else {
      localStorage.removeItem('pt_ai_model');
    }

    if (updatedTrainer.logo) {
      localStorage.setItem('pt_logo_url', updatedTrainer.logo);
    } else {
      localStorage.removeItem('pt_logo_url');
    }

    if (updatedTrainer.aiPersonality) {
      localStorage.setItem('pt_ai_personality', updatedTrainer.aiPersonality);
    } else {
      localStorage.removeItem('pt_ai_personality');
    }

    if (updatedTrainer.aiComparativePersonality) {
      localStorage.setItem(
        'pt_ai_comparative_personality',
        updatedTrainer.aiComparativePersonality
      );
    } else {
      localStorage.removeItem('pt_ai_comparative_personality');
    }

    if (updatedTrainer.aiPersonalPersonality) {
      localStorage.setItem(
        'pt_ai_personal_personality',
        updatedTrainer.aiPersonalPersonality
      );
    } else {
      localStorage.removeItem('pt_ai_personal_personality');
    }

    if (updatedTrainer.vacationConfig) {
      localStorage.setItem('pt_vacation_config', JSON.stringify(updatedTrainer.vacationConfig));
    }
  };

  // 5. Assessment Actions
  const calculateFallbackAge = (assessment: PhysicalAssessment): number => {
    const student = students.find(s => s.id === assessment.studentId);
    let age = Number(assessment.age);
    if (!age || isNaN(age)) {
      if (student && student.birthDate) {
        const birthDate = new Date(student.birthDate);
        const evalDate = assessment.date ? new Date(assessment.date) : new Date();
        if (!isNaN(birthDate.getTime()) && !isNaN(evalDate.getTime())) {
          age = evalDate.getFullYear() - birthDate.getFullYear();
          const m = evalDate.getMonth() - birthDate.getMonth();
          if (m < 0 || (m === 0 && evalDate.getDate() < birthDate.getDate())) {
            age--;
          }
        }
      }
    }
    if (!age || isNaN(age) || age <= 0) {
      return 30;
    }
    return age;
  };

  const normalizeAssessment = (assessment: PhysicalAssessment): PhysicalAssessment => ({
    ...assessment,
    age: calculateFallbackAge(assessment),
    weight: Number(assessment.weight) || 70.0,
    height: Number(assessment.height) || 170.0,
    bodyFatPercentage: Number(assessment.bodyFatPercentage) || 0.0,
    fatMass: Number(assessment.fatMass) || 0.0,
    leanMass: Number(assessment.leanMass) || 0.0,
    bmi: Number(assessment.bmi) || 0.0,
    date: assessment.date || new Date().toISOString().split('T')[0],
  });

  const addAssessment = async (assessment: PhysicalAssessment) => {
    const guaranteedAssessment = normalizeAssessment(assessment);
    setAssessments(prev => [guaranteedAssessment, ...prev]);
  };

  const updateAssessment = async (assessment: PhysicalAssessment) => {
    const guaranteedAssessment = normalizeAssessment(assessment);
    setAssessments(prev =>
      prev.map(a => (a.id === guaranteedAssessment.id ? guaranteedAssessment : a))
    );
  };

  const deleteAssessment = async (id: string) => {
    setAssessments(prev => prev.filter(a => a.id !== id));
  };

  return (
    <div className="flex flex-col h-screen bg-gray-50 text-gray-900 font-sans">
      <main className="flex-1 overflow-hidden relative">
        <div id="main-scroll-container" className="h-full overflow-y-auto pb-28 scroll-smooth">
          {currentView === 'dashboard' && (
            <DashboardView
              students={activeStudents}
              attendance={activeAttendance}
              expenses={activeExpenses}
              assessments={assessments}
              onAddAttendance={addAttendance}
              onUpdateAttendance={updateAttendance}
              onDeleteAttendance={deleteAttendance}
              onUpdateStudent={updateStudent}
              onAddTransaction={addTransaction}
              trainer={trainer}
              onUpdateTrainer={updateTrainer}
              onOpenEditStudent={(student) => {
                setEditStudentFromAgendaId(student.id);
                setCurrentView('students');
              }}
            />
          )}
          {currentView === 'schedule' && <ScheduleView students={activeStudents} />}
          {currentView === 'billing' && (
            <BillingView
              students={activeStudents}
              attendance={activeAttendance}
              expenses={activeExpenses}
              onAddTransaction={addTransaction}
              onUpdateTransaction={updateTransaction}
              onDeleteTransaction={deleteTransaction}
              onUpdateStudent={updateStudent}
              trainer={trainer}
            />
          )}
          {currentView === 'finance' && (
            <FinanceView
              expenses={activeExpenses}
              onAddTransaction={addTransaction}
              onUpdateTransaction={updateTransaction}
              onDeleteTransaction={deleteTransaction}
              students={activeStudents}
              trainer={trainer}
            />
          )}
          {currentView === 'students' && (
            <StudentsView
              students={students}
              attendance={attendance}
              onUpdateStudent={updateStudent}
              onAddStudent={addStudent}
              onDeleteStudent={deleteStudent}
              onAddAttendance={addAttendance}
              initialEditStudentId={editStudentFromAgendaId}
              onClearInitialEdit={() => setEditStudentFromAgendaId(null)}
            />
          )}
          {currentView === 'profile' && (
            <ProfileView trainer={trainer} onUpdateTrainer={updateTrainer} />
          )}
        </div>
      </main>

      <Navbar current={currentView} onChange={setCurrentView} />
    </div>
  );
};

export default App;