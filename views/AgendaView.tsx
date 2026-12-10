import React, { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Clock, History, Trash2, Edit2, Save, X } from 'lucide-react';
import { Student, AttendanceLog, AttendanceStatus } from '../types';
import { formatDateBR, getMonthName, countTrainingDaysInMonth } from '../utils/dateUtils';
import { getDefaultFixedQuota } from '../utils/vacationBank';
import { generateUUID } from '../utils/uuid';
import { ConfirmModal } from '../components/ConfirmModal';

interface AgendaViewProps {
  students: Student[];
  attendance: AttendanceLog[];
  onAddAttendance: (log: AttendanceLog) => void;
  onUpdateAttendance: (log: AttendanceLog) => void;
  onDeleteAttendance: (id: string) => void;
  onOpenEditStudent?: (student: Student) => void;
}

const AgendaView: React.FC<AgendaViewProps> = ({ students, attendance, onAddAttendance, onUpdateAttendance, onDeleteAttendance, onOpenEditStudent }) => {
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const saved = sessionStorage.getItem('pt_agenda_selected_date');
    if (saved) {
      const d = new Date(saved);
      if (!isNaN(d.getTime())) {
        return d;
      }
    }
    return new Date();
  });
  const [viewMode, setViewMode] = useState<'daily' | 'history'>('daily');
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus | null>(null);
  const [editingDailyLogStudentId, setEditingDailyLogStudentId] = useState<string | null>(null);
  const [showExtraTrainingModal, setShowExtraTrainingModal] = useState(false);
  const [selectedExtraStudentId, setSelectedExtraStudentId] = useState('');
  const [selectedExtraTime, setSelectedExtraTime] = useState('');
  const [selectedExtraType, setSelectedExtraType] = useState<AttendanceStatus.RP | AttendanceStatus.ANT>(AttendanceStatus.RP);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [selectedStudentFilter, setSelectedStudentFilter] = useState('');
  
  // History Filters
  const [historyMonth, setHistoryMonth] = useState(new Date().getMonth());
  const [historyYear, setHistoryYear] = useState(new Date().getFullYear());

  const sortedStudents = useMemo(() => {
    return students.filter(s => !s.isPaused).sort((a, b) => a.name.localeCompare(b.name));
  }, [students]);

  const activeStudentIds = useMemo(() => {
    return new Set(students.filter(s => !s.isPaused).map(s => s.id));
  }, [students]);

  // ... (existing handlers for daily view)
  const handlePrevDay = () => {
    const newDate = new Date(selectedDate);
    newDate.setDate(selectedDate.getDate() - 1);
    setSelectedDate(newDate);
    sessionStorage.setItem('pt_agenda_selected_date', newDate.toISOString());
  };

  const handleNextDay = () => {
    const newDate = new Date(selectedDate);
    newDate.setDate(selectedDate.getDate() + 1);
    setSelectedDate(newDate);
    sessionStorage.setItem('pt_agenda_selected_date', newDate.toISOString());
  };

  const dateStr = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`;
  const dayOfWeek = selectedDate.getDay();

  // Filter students scheduled for today OR who have an attendance record for today
  const visibleStudents = useMemo(() => {
    const list = students.filter(s => {
      if (s.isPaused) return false;
      const isScheduled = s.trainingDays.includes(dayOfWeek);
      const hasRecord = attendance.some(a => a.studentId === s.id && a.date === dateStr);
      return isScheduled || hasRecord;
    });

    return list.sort((a, b) => {
      const timeA = a.scheduleTime || '23:59';
      const timeB = b.scheduleTime || '23:59';
      return timeA.localeCompare(timeB);
    });
  }, [students, attendance, dayOfWeek, dateStr]);

  const getStudentStatus = (studentId: string) => {
    return attendance.find(a => a.studentId === studentId && a.date === dateStr)?.status;
  };

  const handleCheckIn = (studentId: string, status: AttendanceStatus) => {
    if (getStudentStatus(studentId)) return;
    onAddAttendance({
      id: generateUUID(),
      studentId,
      date: dateStr,
      status
    });
  };

  const handleUpdateDailyStatus = (studentId: string, newStatus: AttendanceStatus) => {
    const log = attendance.find(a => a.studentId === studentId && a.date === dateStr);
    if (log) {
      onUpdateAttendance({ ...log, status: newStatus });
    }
    setEditingDailyLogStudentId(null);
  };

  // --- History Logic ---
  const historyLogs = useMemo(() => {
    return attendance.filter(log => {
        if (!activeStudentIds.has(log.studentId)) return false;
        const [yr, mo] = log.date.split('-').map(Number);
        return (mo - 1) === historyMonth && yr === historyYear;
    }).sort((a, b) => {
        const [yrA, moA, dyA] = a.date.split('-').map(Number);
        const [yrB, moB, dyB] = b.date.split('-').map(Number);
        const timeA = new Date(yrA, moA - 1, dyA).getTime();
        const timeB = new Date(yrB, moB - 1, dyB).getTime();
        return timeB - timeA;
    });
  }, [attendance, activeStudentIds, historyMonth, historyYear]);

  // Group logs by student
  const groupedHistory = useMemo(() => {
    const groups: { [key: string]: AttendanceLog[] } = {};
    historyLogs.forEach(log => {
        if (!groups[log.studentId]) {
            groups[log.studentId] = [];
        }
        groups[log.studentId].push(log);
    });
    
    // Sort entries by student name
    return Object.entries(groups).sort(([idA], [idB]) => {
      const nameA = students.find(s => s.id === idA)?.name || '';
      const nameB = students.find(s => s.id === idB)?.name || '';
      return nameA.localeCompare(nameB);
    });
  }, [historyLogs, students]);

  const filteredHistory = useMemo(() => {
    if (!selectedStudentFilter) return groupedHistory;
    return groupedHistory.filter(([studentId]) => studentId === selectedStudentFilter);
  }, [groupedHistory, selectedStudentFilter]);

  const saveEdit = (log: AttendanceLog) => {
    if (editStatus) {
      onUpdateAttendance({ ...log, status: editStatus });
    }
    setEditingLogId(null);
    setEditStatus(null);
  };

  const handleAddExtraTraining = () => {
    if (!selectedExtraStudentId) return;
    
    // Check if student already has a log for today
    const existingLog = attendance.find(a => a.studentId === selectedExtraStudentId && a.date === dateStr);
    if (existingLog) {
        alert('Este aluno já possui um registro de presença para hoje.');
        return;
    }

    onAddAttendance({
      id: generateUUID(),
      studentId: selectedExtraStudentId,
      date: dateStr,
      status: selectedExtraType,
      time: selectedExtraTime || undefined
    });
    
    setShowExtraTrainingModal(false);
    setSelectedExtraStudentId('');
    setSelectedExtraTime('');
    alert(selectedExtraType === AttendanceStatus.ANT ? 'Anteposição adicionada ao Caixa de Férias!' : 'Treino extra de reposição adicionado!');
  };

  return (
    <div className="space-y-4">
      {/* Header Toggle */}
      <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
        <button 
          type="button"
          onClick={() => setViewMode('daily')}
          className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${viewMode === 'daily' ? 'bg-white shadow-sm text-emerald-700' : 'text-slate-500 hover:text-slate-700'}`}
        >
          Agenda Diária
        </button>
        <button 
          type="button"
          onClick={() => setViewMode('history')}
          className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${viewMode === 'history' ? 'bg-white shadow-sm text-emerald-700' : 'text-slate-500 hover:text-slate-700'}`}
        >
          Histórico
        </button>
      </div>

      {viewMode === 'daily' ? (
        <>
          <header className="flex items-center justify-between bg-emerald-600 text-white px-4 py-3.5 rounded-2xl relative">
            <button type="button" onClick={handlePrevDay} className="p-2 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer" aria-label="Dia anterior">
              <ChevronLeft size={22} />
            </button>
            <div className="text-center relative group cursor-pointer">
              <h2 className="text-base sm:text-lg font-bold capitalize">{selectedDate.toLocaleDateString('pt-BR', { weekday: 'long' })}</h2>
              <p className="text-xs sm:text-sm opacity-90 tabular-nums">{formatDateBR(dateStr)}</p>
              
              {/* Invisible Date Picker Overlay */}
              <input 
                type="date" 
                value={dateStr}
                onChange={(e) => {
                    if(e.target.value) {
                        const [y, m, d] = e.target.value.split('-').map(Number);
                        const newDate = new Date(y, m - 1, d);
                        setSelectedDate(newDate);
                        sessionStorage.setItem('pt_agenda_selected_date', newDate.toISOString());
                    }
                }}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
            </div>
            <button type="button" onClick={handleNextDay} className="p-2 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer" aria-label="Próximo dia">
              <ChevronRight size={22} />
            </button>
          </header>

          <button 
            type="button"
            onClick={() => setShowExtraTrainingModal(true)}
            className="w-full py-2.5 px-4 bg-white text-slate-700 font-semibold text-sm rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <RefreshCw size={16} className="text-emerald-600 shrink-0" />
            <span>Incluir treino extra (Reposição / Anteposição)</span>
          </button>

          {/* Modal */}
          {showExtraTrainingModal && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
               <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4">
                  <div className="flex justify-between items-center border-b pb-2">
                    <h3 className="text-lg font-bold text-gray-800">Incluir Treino Extra</h3>
                    <button onClick={() => setShowExtraTrainingModal(false)} className="text-gray-400 hover:text-gray-600">
                        <X size={20} />
                    </button>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-500 mb-1.5">Tipo de Aula Extra</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedExtraType(AttendanceStatus.RP)}
                        className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                          selectedExtraType === AttendanceStatus.RP
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        Reposição (RP)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedExtraType(AttendanceStatus.ANT)}
                        className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                          selectedExtraType === AttendanceStatus.ANT
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        Anteposição (ANT)
                      </button>
                    </div>
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-500 mb-1">Aluno</label>
                    <select 
                        value={selectedExtraStudentId}
                        onChange={(e) => setSelectedExtraStudentId(e.target.value)}
                        className="w-full p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
                    >
                        <option value="">Selecione...</option>
                        {sortedStudents.map(s => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-500 mb-1">Horário (Opcional)</label>
                    <input 
                        type="time"
                        value={selectedExtraTime}
                        onChange={(e) => setSelectedExtraTime(e.target.value)}
                        className="w-full p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button 
                        onClick={() => setShowExtraTrainingModal(false)}
                        className="flex-1 py-3 text-gray-500 font-bold hover:bg-gray-50 rounded-xl transition-colors"
                    >
                        Cancelar
                    </button>
                    <button 
                        onClick={handleAddExtraTraining}
                        disabled={!selectedExtraStudentId}
                        className={`flex-1 py-3 rounded-xl font-bold text-white transition-colors ${!selectedExtraStudentId ? 'bg-gray-300 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700 shadow-lg shadow-emerald-200'}`}
                    >
                        Confirmar
                    </button>
                  </div>
               </div>
            </div>
          )}

          <div className="space-y-3">
            {visibleStudents.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 text-center text-slate-400 py-10 text-sm">
                <p>Nenhum aluno agendado para hoje.</p>
              </div>
            ) : (
              visibleStudents.map((student) => {
                const status = getStudentStatus(student.id);
                
                // Calculate monthly stats for the current selected month
                const studentMonthLogs = attendance.filter(a => {
                    const [yr, mo] = a.date.split('-').map(Number);
                    return a.studentId === student.id && (mo - 1) === selectedDate.getMonth() && yr === selectedDate.getFullYear();
                });

                const presentes = studentMonthLogs.filter(l => l.status === 'PST').length;
                const faltasJust = studentMonthLogs.filter(l => l.status === 'FJ').length;
                const faltasInjust = studentMonthLogs.filter(l => l.status === 'FI').length;
                const reposicoes = studentMonthLogs.filter(l => l.status === 'RP').length;
                const anteposicoes = studentMonthLogs.filter(l => l.status === 'ANT').length;
                const isFixedStudent = student.billingModel === 'fixed_monthly';
                const fixedQuota = isFixedStudent ? getDefaultFixedQuota(student) : 0;
                const monthSurplus = isFixedStudent && fixedQuota > 0 ? Math.max(0, presentes - fixedQuota) : 0;

                const totalPlannedThisMonth = countTrainingDaysInMonth(
                  selectedDate.getFullYear(),
                  selectedDate.getMonth(),
                  student.trainingDays
                );
                const totalMarkedThisMonth = studentMonthLogs.length;
                const remainingClasses = Math.max(0, totalPlannedThisMonth - totalMarkedThisMonth);

                const barSegments: string[] = [
                  ...Array(presentes).fill('bg-emerald-500'),
                  ...Array(reposicoes).fill('bg-blue-500'),
                  ...Array(anteposicoes).fill('bg-amber-600'),
                  ...Array(faltasJust).fill('bg-yellow-400'),
                  ...Array(faltasInjust).fill('bg-rose-500'),
                ];
                const totalBarSlots = Math.max(totalPlannedThisMonth, barSegments.length);

                return (
                  <div key={student.id} className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3.5">
                    {/* Header Row: Time + Name + Edit | Status or Remaining */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {student.scheduleTime && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md tabular-nums shrink-0">
                              <Clock size={12} />
                              {student.scheduleTime}
                            </span>
                          )}
                          <h3 className="font-bold text-slate-900 text-base leading-snug truncate">
                            {student.name}
                          </h3>
                          {onOpenEditStudent && (
                            <button
                              type="button"
                              onClick={() => onOpenEditStudent(student)}
                              className="p-1 text-slate-400 hover:text-emerald-600 hover:bg-slate-100 rounded-md transition-colors shrink-0 cursor-pointer"
                              title="Editar Cadastro do Aluno"
                            >
                              <Edit2 size={14} />
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                          <span>
                            Saldo:{' '}
                            <strong className={student.balance < 0 ? 'text-rose-600' : 'text-emerald-700'}>
                              {student.balance} aulas
                            </strong>
                          </span>
                          {isFixedStudent && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-slate-600">
                                Fixo {presentes}/{fixedQuota}
                                {monthSurplus > 0 && <strong className="text-emerald-700"> (+{monthSurplus} p/ férias)</strong>}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {status ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${
                            status === 'PST' ? 'bg-emerald-50 text-emerald-700' :
                            status === 'FJ' ? 'bg-yellow-50 text-yellow-700' :
                            status === 'FI' ? 'bg-rose-50 text-rose-700' :
                            status === 'ANT' ? 'bg-amber-50 text-amber-800' :
                            'bg-blue-50 text-blue-700'
                          }`}>
                            {status === 'PST' ? 'Presente' : status === 'FJ' ? 'Justificou' : status === 'FI' ? 'Falta Injust.' : status === 'ANT' ? 'Anteposição' : 'Reposição'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingDailyLogStudentId(student.id)}
                            className="p-1.5 bg-slate-50 border border-slate-200 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer shrink-0"
                            title="Corrigir Marcação"
                          >
                            <Edit2 size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="leading-none">
                            <span className={`text-base font-bold ${remainingClasses === 0 ? 'text-slate-400' : 'text-slate-900'}`}>
                              {remainingClasses}
                            </span>
                            <span className="text-xs font-medium text-slate-400">
                              /{totalPlannedThisMonth}
                            </span>
                          </div>
                          <span className="block text-[11px] text-slate-500 mt-0.5">restantes</span>
                        </div>
                      )}
                    </div>

                    {/* Segmented Monthly Progress Bars + Inline Legend */}
                    <div className="bg-slate-50/80 rounded-xl p-3 border border-slate-100 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                        <span className="font-medium text-slate-600">Frequência no mês</span>
                        <span>
                          <strong className="text-slate-800">{totalMarkedThisMonth}</strong> de {totalPlannedThisMonth} aulas
                        </span>
                      </div>

                      {totalBarSlots > 0 ? (
                        <div className="flex items-center gap-1 w-full" aria-label="Progresso de aulas no mês">
                          {Array.from({ length: totalBarSlots }).map((_, idx) => (
                            <div
                              key={idx}
                              className={`h-2.5 flex-1 rounded-full transition-colors duration-200 ${
                                barSegments[idx] || 'bg-slate-200/80'
                              }`}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="h-2.5 w-full bg-slate-200/70 rounded-full" />
                      )}

                      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-2 h-2 rounded-sm bg-emerald-500 shrink-0" />
                          Pres. <strong className="text-slate-900">{presentes}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-2 h-2 rounded-sm bg-yellow-400 shrink-0" />
                          F. Just. <strong className="text-slate-900">{faltasJust}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-2 h-2 rounded-sm bg-rose-500 shrink-0" />
                          F. Injust. <strong className="text-slate-900">{faltasInjust}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-2 h-2 rounded-sm bg-blue-500 shrink-0" />
                          Rep. <strong className="text-slate-900">{reposicoes}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-2 h-2 rounded-sm bg-amber-600 shrink-0" />
                          Antep. <strong className="text-slate-900">{anteposicoes}</strong>
                        </span>
                      </div>
                    </div>

                    {editingDailyLogStudentId === student.id && (
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-500">Alterar marcação para:</span>
                          <button
                            type="button"
                            onClick={() => setEditingDailyLogStudentId(null)}
                            className="text-xs font-medium text-slate-500 hover:text-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            <X size={12} /> Cancelar
                          </button>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          <button 
                            type="button"
                            onClick={() => handleUpdateDailyStatus(student.id, AttendanceStatus.PST)}
                            className={`flex items-center justify-center py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              status === 'PST' 
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                                : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                            }`}
                          >
                            PST
                          </button>
                          <button 
                            type="button"
                            onClick={() => handleUpdateDailyStatus(student.id, AttendanceStatus.FJ)}
                            className={`flex items-center justify-center py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              status === 'FJ' 
                                ? 'bg-yellow-500 text-white border-yellow-500 shadow-sm' 
                                : 'bg-white text-yellow-700 border-yellow-200 hover:bg-yellow-50'
                            }`}
                          >
                            FJ
                          </button>
                          <button 
                            type="button"
                            onClick={() => handleUpdateDailyStatus(student.id, AttendanceStatus.FI)}
                            className={`flex items-center justify-center py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              status === 'FI' 
                                ? 'bg-rose-600 text-white border-rose-600 shadow-sm' 
                                : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                            }`}
                          >
                            FI
                          </button>
                          <button 
                            type="button"
                            onClick={() => handleUpdateDailyStatus(student.id, AttendanceStatus.RP)}
                            className={`flex items-center justify-center py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              status === 'RP' 
                                ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                                : 'bg-white text-blue-700 border-blue-200 hover:bg-blue-50'
                            }`}
                          >
                            RP
                          </button>
                          <button 
                            type="button"
                            onClick={() => handleUpdateDailyStatus(student.id, AttendanceStatus.ANT)}
                            className={`flex items-center justify-center py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              status === 'ANT' 
                                ? 'bg-amber-600 text-white border-amber-600 shadow-sm' 
                                : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                            }`}
                          >
                            ANT
                          </button>
                        </div>
                      </div>
                    )}

                    {!status && (
                      <div className="grid grid-cols-5 gap-1.5">
                        <button 
                          type="button"
                          onClick={() => handleCheckIn(student.id, AttendanceStatus.PST)}
                          className="flex items-center justify-center py-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 font-semibold text-xs sm:text-sm cursor-pointer transition-colors"
                        >
                          PST
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleCheckIn(student.id, AttendanceStatus.FJ)}
                          className="flex items-center justify-center py-2 rounded-lg bg-yellow-50 text-yellow-700 border border-yellow-200 hover:bg-yellow-100 font-semibold text-xs sm:text-sm cursor-pointer transition-colors"
                        >
                          FJ
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleCheckIn(student.id, AttendanceStatus.FI)}
                          className="flex items-center justify-center py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-semibold text-xs sm:text-sm cursor-pointer transition-colors"
                        >
                          FI
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleCheckIn(student.id, AttendanceStatus.RP)}
                          className="flex items-center justify-center py-2 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 font-semibold text-xs sm:text-sm cursor-pointer transition-colors"
                        >
                          RP
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleCheckIn(student.id, AttendanceStatus.ANT)}
                          title="Anteposição (Caixa de Férias)"
                          className="flex items-center justify-center py-2 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 font-semibold text-xs sm:text-sm cursor-pointer transition-colors"
                        >
                          ANT
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : (
        <div className="space-y-4">
           <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
             <h3 className="font-bold text-slate-900 flex items-center gap-2 text-base">
               <History size={18} className="text-emerald-600" /> Histórico de Aulas
             </h3>
             
             <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                 {/* Month Selector */}
                 <select
                    value={historyMonth}
                    onChange={(e) => setHistoryMonth(parseInt(e.target.value))}
                    className="px-3 py-2 bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-slate-700 text-xs font-medium"
                 >
                    {Array.from({ length: 12 }).map((_, i) => (
                        <option key={i} value={i}>{getMonthName(i)}</option>
                    ))}
                 </select>

                 {/* Year Selector */}
                 <select
                    value={historyYear}
                    onChange={(e) => setHistoryYear(parseInt(e.target.value))}
                    className="px-3 py-2 bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-slate-700 text-xs font-medium tabular-nums"
                 >
                    {Array.from({ length: 5 }).map((_, i) => {
                        const y = new Date().getFullYear() - 2 + i;
                        return <option key={y} value={y}>{y}</option>
                    })}
                 </select>

                 <select
                    value={selectedStudentFilter}
                    onChange={(e) => setSelectedStudentFilter(e.target.value)}
                    className="flex-1 sm:w-56 px-3 py-2 bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-slate-700 text-xs font-medium"
                 >
                    <option value="">Todos os Alunos</option>
                    {sortedStudents.map(student => (
                        <option key={student.id} value={student.id}>{student.name}</option>
                    ))}
                 </select>
             </div>
           </div>
           
           {/* Grouped History View */}
           {filteredHistory.length === 0 ? (
             <div className="bg-white rounded-2xl border border-slate-200 text-center text-slate-400 py-10 text-sm">
               Nenhum registro encontrado para este período.
             </div>
           ) : (
             filteredHistory.map(([studentId, logs]) => {
                const student = students.find(s => s.id === studentId);
                if (!student) return null;

                const hPresentes = logs.filter(l => l.status === 'PST').length;
                const hFaltasJust = logs.filter(l => l.status === 'FJ').length;
                const hFaltasInjust = logs.filter(l => l.status === 'FI').length;
                const hReposicoes = logs.filter(l => l.status === 'RP').length;
                const hAnteposicoes = logs.filter(l => l.status === 'ANT').length;

                const hSegments: string[] = [
                  ...Array(hPresentes).fill('bg-emerald-500'),
                  ...Array(hReposicoes).fill('bg-blue-500'),
                  ...Array(hAnteposicoes).fill('bg-amber-600'),
                  ...Array(hFaltasJust).fill('bg-yellow-400'),
                  ...Array(hFaltasInjust).fill('bg-rose-500'),
                ];

                return (
                    <div key={studentId} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="bg-slate-50/70 p-4 border-b border-slate-100 space-y-2.5">
                            <div className="flex justify-between items-center gap-2">
                                <h4 className="font-bold text-slate-900 text-sm truncate">{student.name}</h4>
                                <span className="text-xs text-slate-500 font-medium tabular-nums shrink-0">{logs.length} registros</span>
                            </div>

                            {hSegments.length > 0 && (
                              <div className="flex items-center gap-1 w-full">
                                {hSegments.map((colorClass, idx) => (
                                  <div key={idx} className={`h-2 flex-1 rounded-full ${colorClass}`} />
                                ))}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <span className="w-2 h-2 rounded-sm bg-emerald-500 shrink-0" />
                                Pres. <strong className="text-slate-900">{hPresentes}</strong>
                              </span>
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <span className="w-2 h-2 rounded-sm bg-yellow-400 shrink-0" />
                                F. Just. <strong className="text-slate-900">{hFaltasJust}</strong>
                              </span>
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <span className="w-2 h-2 rounded-sm bg-rose-500 shrink-0" />
                                F. Injust. <strong className="text-slate-900">{hFaltasInjust}</strong>
                              </span>
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <span className="w-2 h-2 rounded-sm bg-blue-500 shrink-0" />
                                Rep. <strong className="text-slate-900">{hReposicoes}</strong>
                              </span>
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <span className="w-2 h-2 rounded-sm bg-amber-600 shrink-0" />
                                Antep. <strong className="text-slate-900">{hAnteposicoes}</strong>
                              </span>
                            </div>
                        </div>
                        <div className="divide-y divide-slate-100">
                            {logs.map(log => {
                                const isEditing = editingLogId === log.id;
                                return (
                                    <div key={log.id} className="p-3 flex flex-col gap-2">
                                        <div className="flex justify-between items-center">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm text-gray-600 font-medium">{formatDateBR(log.date)}</span>
                                                {log.time && (
                                                    <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded flex items-center gap-1">
                                                        <Clock size={10} /> {log.time}
                                                    </span>
                                                )}
                                            </div>
                                            
                                            {isEditing ? (
                                                <div className="flex gap-2">
                                                    <button type="button" onClick={() => saveEdit(log)} className="text-emerald-600 hover:bg-emerald-50 p-1 rounded"><Save size={16}/></button>
                                                    <button type="button" onClick={() => setEditingLogId(null)} className="text-gray-400 hover:bg-gray-100 p-1 rounded"><X size={16}/></button>
                                                </div>
                                            ) : (
                                                <div className="flex gap-2">
                                                    <button type="button" onClick={() => { setEditingLogId(log.id); setEditStatus(log.status); }} className="text-gray-400 hover:text-blue-500 hover:bg-blue-50 p-1 rounded"><Edit2 size={14}/></button>
                                                    <button type="button" onClick={() => setDeleteId(log.id)} className="text-gray-400 hover:text-red-500 hover:bg-red-50 p-1 rounded"><Trash2 size={14}/></button>
                                                </div>
                                            )}
                                        </div>

                                        {isEditing ? (
                                            <div className="flex gap-2 mt-1">
                                                {(['PST', 'FJ', 'FI', 'RP', 'ANT'] as AttendanceStatus[]).map(s => (
                                                    <button
                                                        key={s}
                                                        type="button"
                                                        onClick={() => setEditStatus(s)}
                                                        className={`flex-1 py-1 text-xs font-bold rounded ${editStatus === s ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-500'}`}
                                                    >
                                                        {s}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : (
                                            <span className={`self-start px-2 py-0.5 rounded text-xs font-bold ${
                                                log.status === 'PST' ? 'bg-green-100 text-green-700' :
                                                log.status === 'FJ' ? 'bg-yellow-100 text-yellow-700' :
                                                log.status === 'FI' ? 'bg-red-100 text-red-700' :
                                                log.status === 'ANT' ? 'bg-amber-100 text-amber-800' :
                                                'bg-blue-100 text-blue-700'
                                            }`}>
                                                {log.status === 'PST' ? 'Presente' : log.status === 'FJ' ? 'Falta Just.' : log.status === 'FI' ? 'Falta Injust.' : log.status === 'ANT' ? 'Anteposição' : 'Reposição'}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                );
             })
           )}
        </div>
      )}

      <ConfirmModal 
        isOpen={!!deleteId}
        title="Excluir Registro"
        message="Tem certeza que deseja excluir este registro de presença? O saldo do aluno será recalculado."
        onConfirm={() => {
            if (deleteId) onDeleteAttendance(deleteId);
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
};

export default AgendaView;