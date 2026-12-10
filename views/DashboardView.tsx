import React, { useMemo, useState } from 'react';
import { Student, AttendanceLog, Expense, AttendanceStatus, PhysicalAssessment, PersonalTrainer } from '../types';
import { formatCurrency, getMonthName, countTrainingDaysInMonth } from '../utils/dateUtils';
import { getStudentFixedMonthlyValue } from '../utils/vacationBank';
import { getStudentSessionValueForMonth } from '../utils/pricing';
import { TrendingUp, TrendingDown, Users, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { VacationBankPanel } from '../components/VacationBankPanel';
import AgendaView from './AgendaView';

interface DashboardViewProps {
  students: Student[];
  attendance: AttendanceLog[];
  expenses: Expense[];
  assessments: PhysicalAssessment[];
  onAddAttendance: (log: AttendanceLog) => void;
  onUpdateAttendance: (log: AttendanceLog) => void;
  onDeleteAttendance: (id: string) => void;
  onUpdateStudent: (s: Student) => void;
  onAddTransaction: (transaction: Expense) => void;
  trainer: PersonalTrainer;
  onUpdateTrainer?: (trainer: PersonalTrainer) => void;
  onOpenEditStudent?: (student: Student) => void;
}

const DashboardView: React.FC<DashboardViewProps> = ({
  students,
  attendance,
  expenses,
  onAddAttendance,
  onUpdateAttendance,
  onDeleteAttendance,
  trainer,
  onUpdateTrainer,
  onOpenEditStudent,
}) => {
  const [selectedDate, setSelectedDate] = useState(new Date());
  
  const currentYear = selectedDate.getFullYear();
  const currentMonth = selectedDate.getMonth();

  const handlePrevMonth = () => {
    setSelectedDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const handleNextMonth = () => {
    setSelectedDate(new Date(currentYear, currentMonth + 1, 1));
  };

  // --- 2. Traffic Light Scale (Attendance) ---
  const studentAttendanceRisk = useMemo(() => {
    return students
      .filter(student => !student.isPaused)
      .map(student => {
        // Filter logs for the selected month/year
        const studentLogs = attendance.filter(a => {
            const [yr, mo] = a.date.split('-').map(Number);
            return a.studentId === student.id && 
                   (mo - 1) === currentMonth && 
                   yr === currentYear;
        });
        
        // Count absences (FJ) in this month
        const absences = studentLogs.filter(a => a.status === AttendanceStatus.FJ).length;

        let statusColor = 'green';
        let statusText = 'Regular';

        // Logic:
        // Green: 0 absences
        // Yellow: 1-3 absences
        // Red: > 3 absences
        if (absences === 0) {
            statusColor = 'green';
            statusText = 'Regular';
        } else if (absences <= 3) {
            statusColor = 'yellow';
            statusText = 'Atenção';
        } else {
            statusColor = 'red';
            statusText = 'Crítico';
        }

        // Calculate monthly attendance %
        const planned = countTrainingDaysInMonth(currentYear, currentMonth, student.trainingDays);
        const attended = studentLogs.filter(a => a.status === AttendanceStatus.PST).length;
        
        const percentage = planned > 0 ? Math.round((attended / planned) * 100) : 0;

        return { 
            ...student, 
            statusColor, 
            statusText,
            percentage,
            attended,
            planned,
            absences
        };
    }).sort((a, b) => {
        // Sort by risk: Red -> Yellow -> Green
        const riskOrder: Record<string, number> = { 'red': 0, 'yellow': 1, 'green': 2 };
        return riskOrder[a.statusColor] - riskOrder[b.statusColor];
    });
  }, [students, attendance, currentMonth, currentYear]);

  // --- 3. Financial Overview ---
  const financialStats = useMemo(() => {
    const currentAbsoluteMonth = currentYear * 12 + currentMonth;
    
    // Current month
    const thisMonthExpenses = expenses.filter(e => {
        const [yr, mo] = e.date.split('-').map(Number);
        const absMonth = yr * 12 + (mo - 1);
        return absMonth === currentAbsoluteMonth;
    });

    const income = thisMonthExpenses.filter(e => e.type === 'income').reduce((acc, e) => acc + e.amount, 0);
    const expense = thisMonthExpenses.filter(e => e.type === 'expense').reduce((acc, e) => acc + e.amount, 0);
    
    // YTD / Accumulated up to the selected month of currentYear (from January to selected month)
    const accumulatedExpenses = expenses.filter(e => {
        const [yr, mo] = e.date.split('-').map(Number);
        return yr === currentYear && (mo - 1) <= currentMonth;
    });

    const incomeAccumulatedTotal = accumulatedExpenses.filter(e => e.type === 'income').reduce((acc, e) => acc + e.amount, 0);
    const expenseAccumulatedTotal = accumulatedExpenses.filter(e => e.type === 'expense').reduce((acc, e) => acc + e.amount, 0);

    const elapsedMonths = currentMonth + 1; // January (0) to currentMonth is currentMonth + 1
    const incomeTotalAvg = incomeAccumulatedTotal / elapsedMonths;
    const expenseTotalAvg = expenseAccumulatedTotal / elapsedMonths;

    // Projected Annual based on total average up to given month
    const projectedAnnualIncome = incomeTotalAvg * 12;
    const projectedAnnualExpense = expenseTotalAvg * 12;

    // --- 3-Month Projection based on client payments in previous months ---
    // Group past income payments by year-month up to current selected month
    const pastIncomeByMonth = new Map<string, number>();
    expenses.filter(e => e.type === 'income').forEach(e => {
      const [yr, mo] = e.date.split('-').map(Number);
      const abs = yr * 12 + (mo - 1);
      if (abs <= currentAbsoluteMonth) {
        const key = `${yr}-${mo - 1}`;
        pastIncomeByMonth.set(key, (pastIncomeByMonth.get(key) || 0) + e.amount);
      }
    });

    const sortedIncomeMonthKeys = Array.from(pastIncomeByMonth.keys()).sort((a, b) => {
      const [yA, mA] = a.split('-').map(Number);
      const [yB, mB] = b.split('-').map(Number);
      return (yB * 12 + mB) - (yA * 12 + mA);
    });

    const recentIncomeMonthKeys = sortedIncomeMonthKeys.slice(0, 3);
    let avgMonthlyIncomeFromPrev = 0;
    if (recentIncomeMonthKeys.length > 0) {
      const sumRecent = recentIncomeMonthKeys.reduce((acc, k) => acc + (pastIncomeByMonth.get(k) || 0), 0);
      avgMonthlyIncomeFromPrev = sumRecent / recentIncomeMonthKeys.length;
    } else {
      // Fallback: active students monthly planned value based on billing model
      avgMonthlyIncomeFromPrev = students.filter(s => !s.isPaused).reduce((acc, s) => {
        if (s.billingModel === 'fixed_monthly') {
          return acc + getStudentFixedMonthlyValue(s, currentMonth, currentYear);
        }
        const daysCount = countTrainingDaysInMonth(currentYear, currentMonth, s.trainingDays);
        return acc + (getStudentSessionValueForMonth(s, currentMonth, currentYear) * daysCount);
      }, 0);
    }
    const projected3MonthsIncome = avgMonthlyIncomeFromPrev * 3;

    // Group past expenses by year-month
    const pastExpenseByMonth = new Map<string, number>();
    expenses.filter(e => e.type === 'expense').forEach(e => {
      const [yr, mo] = e.date.split('-').map(Number);
      const abs = yr * 12 + (mo - 1);
      if (abs <= currentAbsoluteMonth) {
        const key = `${yr}-${mo - 1}`;
        pastExpenseByMonth.set(key, (pastExpenseByMonth.get(key) || 0) + e.amount);
      }
    });

    const sortedExpenseMonthKeys = Array.from(pastExpenseByMonth.keys()).sort((a, b) => {
      const [yA, mA] = a.split('-').map(Number);
      const [yB, mB] = b.split('-').map(Number);
      return (yB * 12 + mB) - (yA * 12 + mA);
    });

    const recentExpenseMonthKeys = sortedExpenseMonthKeys.slice(0, 3);
    let avgMonthlyExpenseFromPrev = 0;
    if (recentExpenseMonthKeys.length > 0) {
      const sumRecent = recentExpenseMonthKeys.reduce((acc, k) => acc + (pastExpenseByMonth.get(k) || 0), 0);
      avgMonthlyExpenseFromPrev = sumRecent / recentExpenseMonthKeys.length;
    }
    const projected3MonthsExpense = avgMonthlyExpenseFromPrev * 3;

    // --- Calculation of full year revenue/expense (past actuals + future estimates/actuals) ---
    let futureIncomeEstimate = 0;
    for (let m = currentMonth + 1; m < 12; m++) {
      const monthRecordedIncome = expenses
        .filter(e => {
          const [yr, mo] = e.date.split('-').map(Number);
          return e.type === 'income' && yr === currentYear && (mo - 1) === m;
        })
        .reduce((acc, e) => acc + e.amount, 0);
      
      futureIncomeEstimate += monthRecordedIncome > 0 ? monthRecordedIncome : avgMonthlyIncomeFromPrev;
    }
    const annualTotalRevenue = incomeAccumulatedTotal + futureIncomeEstimate;

    let futureExpenseEstimate = 0;
    for (let m = currentMonth + 1; m < 12; m++) {
      const monthRecordedExpense = expenses
        .filter(e => {
          const [yr, mo] = e.date.split('-').map(Number);
          return e.type === 'expense' && yr === currentYear && (mo - 1) === m;
        })
        .reduce((acc, e) => acc + e.amount, 0);
      
      futureExpenseEstimate += monthRecordedExpense > 0 ? monthRecordedExpense : avgMonthlyExpenseFromPrev;
    }
    const annualTotalExpense = expenseAccumulatedTotal + futureExpenseEstimate;

    return { 
        income, expense, 
        incomeAccumulatedTotal, expenseAccumulatedTotal,
        incomeTotalAvg, expenseTotalAvg,
        projectedAnnualIncome, projectedAnnualExpense,
        avgMonthlyIncomeFromPrev, avgMonthlyExpenseFromPrev,
        projected3MonthsIncome, projected3MonthsExpense,
        annualTotalRevenue, annualTotalExpense
    };
  }, [expenses, students, currentMonth, currentYear]);

  // --- 7. Birthdays ---
  const birthdaysThisMonth = useMemo(() => {
    return students
      .filter(s => !s.isPaused)
      .filter(s => {
        if (!s.birthDate) return false;
        const [, m] = s.birthDate.split('-');
        return parseInt(m, 10) === currentMonth + 1;
      })
      .map(s => {
        const [y, m, d] = s.birthDate!.split('-');
        return {
          ...s,
          day: parseInt(d, 10),
          ageTurning: currentYear - parseInt(y, 10)
        };
      })
      .sort((a, b) => a.day - b.day);
  }, [students, currentMonth, currentYear]);



  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6">
      {/* 1. Agenda Diária & Histórico (na frente do dashboard) */}
      <AgendaView
        students={students}
        attendance={attendance}
        onAddAttendance={onAddAttendance}
        onUpdateAttendance={onUpdateAttendance}
        onDeleteAttendance={onDeleteAttendance}
        onOpenEditStudent={onOpenEditStudent}
      />

      <header className="flex items-center justify-between bg-white px-4 py-3.5 rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={handlePrevMonth}
          className="p-2 hover:bg-slate-100 rounded-xl text-slate-600 transition-colors cursor-pointer"
          aria-label="Mês anterior"
        >
          <ChevronLeft size={20} />
        </button>
        <div className="text-center">
          <h2 className="text-lg font-bold text-slate-900">Visão Geral</h2>
          <p className="text-xs font-semibold text-emerald-700 capitalize">
            {getMonthName(currentMonth)} {currentYear}
          </p>
        </div>
        <button
          type="button"
          onClick={handleNextMonth}
          className="p-2 hover:bg-slate-100 rounded-xl text-slate-600 transition-colors cursor-pointer"
          aria-label="Próximo mês"
        >
          <ChevronRight size={20} />
        </button>
      </header>

      {/* 1. Financial Overview */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 tabular-nums">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2 text-emerald-700">
              <TrendingUp size={18} className="shrink-0" />
              <span className="font-semibold text-sm text-slate-900">Receitas</span>
            </div>
            <span className="text-xs text-slate-400">Em {currentYear}</span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0">
              <span className="text-xs text-slate-500 block">No mês atual</span>
              <span className="text-xl sm:text-2xl font-bold text-slate-900 block mt-0.5">
                {formatCurrency(financialStats.income)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-xs text-slate-500 block">Acumulado no ano</span>
              <span className="text-xl sm:text-2xl font-bold text-emerald-700 block mt-0.5">
                {formatCurrency(financialStats.incomeAccumulatedTotal)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mt-4 pt-3.5 border-t border-slate-100 text-xs">
            <div className="min-w-0">
              <span className="text-slate-500 block">Projeção anual</span>
              <span className="font-semibold text-slate-800 block mt-0.5">
                {formatCurrency(financialStats.annualTotalRevenue)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-slate-500 block">Est. próx. 3 meses</span>
              <span className="font-semibold text-emerald-700 block mt-0.5">
                {formatCurrency(financialStats.projected3MonthsIncome)}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 tabular-nums">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2 text-rose-600">
              <TrendingDown size={18} className="shrink-0" />
              <span className="font-semibold text-sm text-slate-900">Despesas</span>
            </div>
            <span className="text-xs text-slate-400">Em {currentYear}</span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0">
              <span className="text-xs text-slate-500 block">No mês atual</span>
              <span className="text-xl sm:text-2xl font-bold text-slate-900 block mt-0.5">
                {formatCurrency(financialStats.expense)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-xs text-slate-500 block">Acumulado no ano</span>
              <span className="text-xl sm:text-2xl font-bold text-rose-700 block mt-0.5">
                {formatCurrency(financialStats.expenseAccumulatedTotal)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mt-4 pt-3.5 border-t border-slate-100 text-xs">
            <div className="min-w-0">
              <span className="text-slate-500 block">Previsão anual</span>
              <span className="font-semibold text-slate-800 block mt-0.5">
                {formatCurrency(financialStats.annualTotalExpense)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-slate-500 block">Est. próx. 3 meses</span>
              <span className="font-semibold text-rose-700 block mt-0.5">
                {formatCurrency(financialStats.projected3MonthsExpense)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Painel Anual Caixa de Férias */}
      <VacationBankPanel
        students={students}
        attendance={attendance}
        expenses={expenses}
        trainer={trainer}
        onUpdateTrainer={onUpdateTrainer}
        onAddAttendance={onAddAttendance}
        initialYear={currentYear}
      />

      {/* 3. Frequência dos Alunos */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
            <Users size={18} className="text-emerald-600" /> Frequência dos alunos
          </h3>
          <span className="text-xs text-slate-500 capitalize">{getMonthName(currentMonth)}</span>
        </div>

        {studentAttendanceRisk.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Nenhum aluno ativo cadastrado.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {studentAttendanceRisk.map(student => (
              <div key={student.id} className="px-5 py-3.5 flex items-center justify-between gap-4 tabular-nums">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-sm text-slate-900 truncate">{student.name}</p>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span
                      className={`text-xs font-semibold ${
                        student.statusColor === 'green'
                          ? 'text-emerald-700'
                          : student.statusColor === 'yellow'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {student.statusText}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {student.attended}/{student.planned} aulas · {student.absences} {student.absences === 1 ? 'falta justificada' : 'faltas justificadas'}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="w-20 sm:w-28 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        student.statusColor === 'green'
                          ? 'bg-emerald-500'
                          : student.statusColor === 'yellow'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.min(100, student.percentage)}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-slate-700 w-9 text-right">{student.percentage}%</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Birthdays */}
      {birthdaysThisMonth.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 mb-3">
            <Star size={18} className="text-amber-500" /> Aniversariantes de {getMonthName(currentMonth)}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 tabular-nums">
            {birthdaysThisMonth.map((student: any) => (
              <div key={student.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-800 font-bold text-sm shrink-0">
                  {student.day}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">{student.name}</div>
                  <div className="text-xs text-slate-500">Completa {student.ageTurning} anos</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default DashboardView;
