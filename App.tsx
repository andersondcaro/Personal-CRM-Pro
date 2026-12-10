import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Navbar from './components/Navbar';
import LoginScreen from './components/LoginScreen';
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
  PhysicalAssessment,
} from './types';
import { api, AuthUser, setUnauthorizedHandler } from './utils/apiClient';

type View = 'dashboard' | 'schedule' | 'billing' | 'finance' | 'students' | 'profile';

const App: React.FC = () => {
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [currentView, setCurrentView] = useState<View>('dashboard');
  const [editStudentFromAgendaId, setEditStudentFromAgendaId] = useState<string | null>(null);

  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<AttendanceLog[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [assessments, setAssessments] = useState<PhysicalAssessment[]>([]);
  const [trainer, setTrainer] = useState<PersonalTrainer>(INITIAL_TRAINER);

  const loadBootstrap = useCallback(async () => {
    setDataLoading(true);
    setLoadError(null);
    try {
      const data = await api.bootstrap();
      setTrainer({ ...INITIAL_TRAINER, ...data.trainer });
      setStudents(data.students);
      setAttendance(data.attendance);
      setExpenses(data.expenses);
      setAssessments(data.assessments);
    } catch (err: any) {
      setLoadError(err?.message || 'Erro ao carregar dados do servidor.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.getMe();
        if (!active) return;
        if (res.authenticated && res.user) {
          setAuthUser(res.user);
          await loadBootstrap();
        }
      } catch {
        // 401 -> not authenticated, stay on login screen
      } finally {
        if (active) setAuthChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadBootstrap]);

  const handleLoginSuccess = async (user: AuthUser) => {
    setAuthUser(user);
    await loadBootstrap();
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore network error on logout
    }
    setAuthUser(null);
    setStudents([]);
    setAttendance([]);
    setExpenses([]);
    setAssessments([]);
    setTrainer(INITIAL_TRAINER);
    setCurrentView('dashboard');
  };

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

  const replaceUpdatedStudent = (updatedStudent?: Student) => {
    if (!updatedStudent) return;
    setStudents(prev => prev.map(s => (s.id === updatedStudent.id ? updatedStudent : s)));
  };

  // 1. Attendance Actions (persisted atomically in SQLite)
  const addAttendance = async (log: AttendanceLog) => {
    const res = await api.createAttendance(log);
    setAttendance(prev => [...prev, res.log]);
    replaceUpdatedStudent(res.student);
  };

  const updateAttendance = async (log: AttendanceLog) => {
    const res = await api.updateAttendance(log);
    setAttendance(prev => prev.map(a => (a.id === res.log.id ? res.log : a)));
    replaceUpdatedStudent(res.student);
  };

  const deleteAttendance = async (id: string) => {
    const res = await api.deleteAttendance(id);
    setAttendance(prev => prev.filter(a => a.id !== id));
    replaceUpdatedStudent(res.student);
  };

  // 2. Transaction Actions
  const addTransaction = async (transaction: Expense) => {
    const created = await api.createExpense(transaction);
    setExpenses(prev => [created, ...prev]);
  };

  const updateTransaction = async (id: string, updates: Partial<Expense>) => {
    const res = await api.updateExpense(id, updates);
    setExpenses(prev => prev.map(t => (t.id === id ? res.expense : t)));
    replaceUpdatedStudent(res.student);
  };

  const deleteTransaction = async (id: string) => {
    await api.deleteExpense(id);
    setExpenses(prev => prev.filter(t => t.id !== id));
  };

  // 3. Student Actions
  const addStudent = async (student: Student) => {
    const created = await api.createStudent(student);
    setStudents(prev => [...prev, created]);
  };

  const updateStudent = async (student: Student) => {
    const updated = await api.updateStudent(student);
    setStudents(prev => prev.map(s => (s.id === updated.id ? updated : s)));
  };

  const deleteStudent = async (id: string) => {
    await api.deleteStudent(id);
    setStudents(prev => prev.filter(s => s.id !== id));
  };

  // 4. Trainer Actions
  const updateTrainer = async (updatedTrainer: PersonalTrainer) => {
    const saved = await api.updateTrainer(updatedTrainer);
    setTrainer({ ...INITIAL_TRAINER, ...saved });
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
    const created = await api.createAssessment(guaranteedAssessment);
    setAssessments(prev => [created, ...prev]);
  };

  const updateAssessment = async (assessment: PhysicalAssessment) => {
    const guaranteedAssessment = normalizeAssessment(assessment);
    const updated = await api.updateAssessment(guaranteedAssessment);
    setAssessments(prev =>
      prev.map(a => (a.id === updated.id ? updated : a))
    );
  };

  const deleteAssessment = async (id: string) => {
    await api.deleteAssessment(id);
    setAssessments(prev => prev.filter(a => a.id !== id));
  };

  // Preserve unused assessment handlers reference cleanly if needed later
  void addAssessment;
  void updateAssessment;
  void deleteAssessment;

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-emerald-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-slate-300 text-sm font-medium">Conectando ao servidor...</p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  if (dataLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-slate-600 text-sm font-medium">Carregando banco de dados...</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-red-100 shadow-sm p-6 max-w-sm w-full text-center space-y-4">
          <p className="text-red-600 font-semibold text-sm">{loadError}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={loadBootstrap}
              className="flex-1 py-2.5 bg-emerald-600 text-white rounded-xl font-bold text-sm"
            >
              Tentar Novamente
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="py-2.5 px-4 bg-slate-100 text-slate-700 rounded-xl font-bold text-sm"
            >
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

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
            <ProfileView
              trainer={trainer}
              onUpdateTrainer={updateTrainer}
              authUsername={authUser.username}
              onUsernameUpdated={(username) =>
                setAuthUser(prev => (prev ? { ...prev, username } : prev))
              }
              onLogout={handleLogout}
            />
          )}
        </div>
      </main>

      <Navbar current={currentView} onChange={setCurrentView} />
    </div>
  );
};

export default App;
