import React, { useMemo, useState } from 'react';
import { Calendar, CalendarPlus, CheckCircle2, Clock, Edit2, Palmtree, Save, X } from 'lucide-react';
import { AttendanceLog, AttendanceStatus, Expense, PersonalTrainer, Student, VacationPeriodConfig } from '../types';
import {
  calculateStudentVacationBank,
  countDaysInclusive,
  getDefaultVacationConfig,
  getVacationSessionsForMonth,
} from '../utils/vacationBank';
import { formatCurrency, formatDateBR } from '../utils/dateUtils';
import { generateUUID } from '../utils/uuid';

interface VacationBankPanelProps {
  students: Student[];
  attendance: AttendanceLog[];
  expenses: Expense[];
  trainer: PersonalTrainer;
  onUpdateTrainer?: (trainer: PersonalTrainer) => void;
  onAddAttendance: (log: AttendanceLog) => void;
  initialYear?: number;
}

export const VacationBankPanel: React.FC<VacationBankPanelProps> = ({
  students,
  attendance,
  expenses,
  trainer,
  onUpdateTrainer,
  onAddAttendance,
  initialYear,
}) => {
  const defaultYear = initialYear || new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [statusFilter, setStatusFilter] = useState<'all' | 'achieved' | 'pending'>('all');
  const [isEditingDates, setIsEditingDates] = useState(false);

  const activeVacationConfig: VacationPeriodConfig = useMemo(() => {
    if (trainer.vacationConfig?.julyStart && trainer.vacationConfig?.yearEndStart) {
      return trainer.vacationConfig;
    }
    return getDefaultVacationConfig(selectedYear);
  }, [trainer.vacationConfig, selectedYear]);

  const [draftConfig, setDraftConfig] = useState<VacationPeriodConfig>(activeVacationConfig);

  // Quick Anteposição modal state
  const [antStudent, setAntStudent] = useState<Student | null>(null);
  const [antDate, setAntDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [antTime, setAntTime] = useState('');

  const fixedStudents = useMemo(
    () =>
      students
        .filter((s) => !s.isPaused && s.billingModel === 'fixed_monthly')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  const clientRows = useMemo(() => {
    return fixedStudents.map((student) => {
      const bank = calculateStudentVacationBank(student, attendance, expenses, selectedYear);
      const julyBreak = getVacationSessionsForMonth(student, activeVacationConfig, 6, selectedYear);
      const decBreak = getVacationSessionsForMonth(student, activeVacationConfig, 11, selectedYear);
      const janYear = Number(activeVacationConfig.yearEndEnd.split('-')[0]) || selectedYear + 1;
      const janBreak = getVacationSessionsForMonth(student, activeVacationConfig, 0, janYear);

      return {
        student,
        bank,
        julyPlannedSessions: julyBreak.sessions,
        yearEndPlannedSessions: decBreak.sessions + janBreak.sessions,
      };
    });
  }, [fixedStudents, attendance, expenses, selectedYear, activeVacationConfig]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'achieved') {
      return clientRows.filter((r) => r.bank.remainingToTarget === 0);
    }
    if (statusFilter === 'pending') {
      return clientRows.filter((r) => r.bank.remainingToTarget > 0);
    }
    return clientRows;
  }, [clientRows, statusFilter]);

  const summaryStats = useMemo(() => {
    const totalFixed = clientRows.length;
    const achievedCount = clientRows.filter((r) => r.bank.remainingToTarget === 0).length;
    const pendingCount = clientRows.filter((r) => r.bank.remainingToTarget > 0).length;
    const totalMissingAntepositions = clientRows.reduce((acc, r) => acc + r.bank.remainingToTarget, 0);
    return { totalFixed, achievedCount, pendingCount, totalMissingAntepositions };
  }, [clientRows]);

  const julyDaysCount = countDaysInclusive(activeVacationConfig.julyStart, activeVacationConfig.julyEnd);
  const yearEndDaysCount = countDaysInclusive(activeVacationConfig.yearEndStart, activeVacationConfig.yearEndEnd);
  const totalVacationDays = julyDaysCount + yearEndDaysCount;

  const handleOpenEditDates = () => {
    setDraftConfig(activeVacationConfig);
    setIsEditingDates(true);
  };

  const handleSaveDates = (e: React.FormEvent) => {
    e.preventDefault();
    if (onUpdateTrainer) {
      onUpdateTrainer({
        ...trainer,
        vacationConfig: draftConfig,
      });
    }
    setIsEditingDates(false);
  };

  const handleConfirmAnteposition = (e: React.FormEvent) => {
    e.preventDefault();
    if (!antStudent || !antDate) return;
    const exists = attendance.find((a) => a.studentId === antStudent.id && a.date === antDate);
    if (exists) {
      alert('Este aluno já possui uma marcação registrada nesta data.');
      return;
    }
    onAddAttendance({
      id: generateUUID(),
      studentId: antStudent.id,
      date: antDate,
      status: AttendanceStatus.ANT,
      time: antTime || undefined,
    });
    setAntStudent(null);
    setAntTime('');
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Palmtree size={18} className="text-emerald-600 shrink-0" />
            <h3 className="text-base font-bold text-slate-900">Caixa de Férias</h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            10 dias em Julho e 20 dias no recesso Dez/Jan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {[defaultYear - 1, defaultYear, defaultYear + 1, defaultYear + 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('achieved')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'achieved' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Completos
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('pending')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'pending' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pendentes
            </button>
          </div>
        </div>
      </div>

      {/* Vacation Periods Config Strip */}
      <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100">
        {!isEditingDates ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
              <Calendar size={14} className="text-emerald-600 shrink-0" />
              <span>
                <strong className="text-slate-800">Julho:</strong> {formatDateBR(activeVacationConfig.julyStart)} – {formatDateBR(activeVacationConfig.julyEnd)}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                <strong className="text-slate-800">Dez/Jan:</strong> {formatDateBR(activeVacationConfig.yearEndStart)} – {formatDateBR(activeVacationConfig.yearEndEnd)}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-semibold text-emerald-700">{totalVacationDays} dias</span>
            </div>

            {onUpdateTrainer && (
              <button
                type="button"
                onClick={handleOpenEditDates}
                className="self-start sm:self-auto px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit2 size={12} /> Ajustar datas
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={handleSaveDates} className="space-y-3 py-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                <p className="text-xs font-semibold text-slate-800">Férias de Julho ({julyDaysCount} dias)</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">Início</label>
                    <input
                      type="date"
                      value={draftConfig.julyStart}
                      onChange={(e) => setDraftConfig({ ...draftConfig, julyStart: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">Fim</label>
                    <input
                      type="date"
                      value={draftConfig.julyEnd}
                      onChange={(e) => setDraftConfig({ ...draftConfig, julyEnd: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                <p className="text-xs font-semibold text-slate-800">Recesso Dez/Jan ({yearEndDaysCount} dias)</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">Início</label>
                    <input
                      type="date"
                      value={draftConfig.yearEndStart}
                      onChange={(e) => setDraftConfig({ ...draftConfig, yearEndStart: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-1">Fim</label>
                    <input
                      type="date"
                      value={draftConfig.yearEndEnd}
                      onChange={(e) => setDraftConfig({ ...draftConfig, yearEndEnd: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      required
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingDates(false)}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-medium hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Save size={13} /> Salvar
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Compact 3-Metric Strip */}
      {fixedStudents.length > 0 && (
        <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 tabular-nums">
          <div className="px-4 py-3">
            <p className="text-[11px] text-slate-500">Clientes fixos</p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">{summaryStats.totalFixed}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[11px] text-slate-500">Meta atingida</p>
            <p className="text-lg font-bold text-emerald-600 mt-0.5">{summaryStats.achievedCount}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-[11px] text-slate-500">Pendentes</p>
            <p className="text-lg font-bold text-amber-600 mt-0.5">{summaryStats.pendingCount}</p>
          </div>
        </div>
      )}

      {/* Clean Client List */}
      {fixedStudents.length === 0 ? (
        <div className="p-6 text-center space-y-1.5">
          <p className="text-sm font-semibold text-slate-700">Nenhum cliente no plano Fixo Mensal</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Ative o modelo Fixo Mensal no cadastro do aluno na aba Alunos para acompanhar o Caixa de Férias.
          </p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">
          Nenhum cliente encontrado para este filtro.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filteredRows.map(({ student, bank }) => {
            const isReady = bank.remainingToTarget === 0;
            return (
              <div
                key={student.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-semibold text-slate-900 text-sm">{student.name}</h4>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    {isReady ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 size={13} /> Meta atingida
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 tabular-nums">
                        <Clock size={13} /> Faltam {bank.remainingToTarget} {bank.remainingToTarget === 1 ? 'aula' : 'aulas'}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 tabular-nums">
                    {bank.quota} aulas/mês · {formatCurrency(bank.fixedMonthlyValue)}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="w-32 sm:w-40 space-y-1 tabular-nums">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-slate-500">Caixa</span>
                      <span className={isReady ? 'text-emerald-700 font-semibold' : 'text-slate-800 font-semibold'}>
                        {bank.balance} / {bank.target}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isReady ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${bank.progressPct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAntStudent(student)}
                    className="px-3 py-1.5 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-medium hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CalendarPlus size={13} className="text-amber-600" /> Antepor
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Anteposição Modal */}
      {antStudent && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-xl border border-gray-100 overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-amber-50/70">
              <div>
                <h4 className="font-bold text-gray-900 text-sm">Registrar Anteposição</h4>
                <p className="text-xs text-gray-600">{antStudent.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setAntStudent(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmAnteposition} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Data da Aula Anteposta</label>
                <input
                  type="date"
                  value={antDate}
                  onChange={(e) => setAntDate(e.target.value)}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Horário (Opcional)</label>
                <input
                  type="time"
                  value={antTime}
                  onChange={(e) => setAntTime(e.target.value)}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm"
                />
              </div>

              <p className="text-xs text-gray-500">
                Esta aula somará +1 no Caixa de Férias anual de {antStudent.name} sem alterar o saldo de reposições comuns.
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAntStudent(null)}
                  className="px-4 py-2 border border-gray-200 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700"
                >
                  Confirmar Anteposição
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
