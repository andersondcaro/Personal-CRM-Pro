import React, { useState, useEffect } from 'react';
import { Student, AttendanceLog, AttendanceStatus, BillingModel, PriceAdjustment } from '../types';
import { Plus, Edit2, X, Check, TrendingUp, Users, CheckCircle2, XCircle, RefreshCw, Trash2, CalendarPlus } from 'lucide-react';
import { formatCurrency, countTrainingDaysInMonth, getMonthName } from '../utils/dateUtils';
import { getDefaultFixedQuota, getStudentFixedMonthlyValue } from '../utils/vacationBank';
import {
  formatYearMonthBR,
  getStudentSessionValueBeforeMonth,
  sortPriceHistory,
  toYearMonthKey,
  upsertPriceAdjustment,
} from '../utils/pricing';
import { generateUUID } from '../utils/uuid';
import { ConfirmModal } from '../components/ConfirmModal';

interface StudentsViewProps {
  students: Student[];
  attendance: AttendanceLog[];
  onUpdateStudent: (s: Student) => void;
  onAddStudent: (s: Student) => void;
  onDeleteStudent: (id: string) => void;
  onAddAttendance: (log: AttendanceLog) => void;
  initialEditStudentId?: string | null;
  onClearInitialEdit?: () => void;
}

const StudentsView: React.FC<StudentsViewProps> = ({ students, attendance, onUpdateStudent, onAddStudent, onDeleteStudent, onAddAttendance, initialEditStudentId, onClearInitialEdit }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  
  // Manual Attendance Modal State
  const [checkInStudentId, setCheckInStudentId] = useState<string | null>(null);
  const [checkInDate, setCheckInDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  
  // Form State
  const [formName, setFormName] = useState('');
  const [formValue, setFormValue] = useState('');
  const [formTime, setFormTime] = useState('');
  const [formPaymentDay, setFormPaymentDay] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formBirthDate, setFormBirthDate] = useState('');
  const [formDays, setFormDays] = useState<number[]>([]);
  const [formIsPaused, setFormIsPaused] = useState(false);
  const [formBillingModel, setFormBillingModel] = useState<BillingModel>('per_class');
  const [formFixedClasses, setFormFixedClasses] = useState('8');
  const [formFixedValue, setFormFixedValue] = useState('');
  const [formPriceHistory, setFormPriceHistory] = useState<PriceAdjustment[]>([]);

  const nowDate = new Date();
  const defaultAdjustYear = nowDate.getMonth() >= 9 ? nowDate.getFullYear() + 1 : nowDate.getFullYear();

  // Inline scheduled adjustment inputs inside student form
  const [adjMonth, setAdjMonth] = useState<number>(2); // Março
  const [adjYear, setAdjYear] = useState<number>(defaultAdjustYear);
  const [adjSessionValue, setAdjSessionValue] = useState<string>('');

  // Batch price adjustment modal state
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkIncreasePerSession, setBulkIncreasePerSession] = useState('10');
  const [bulkMonth, setBulkMonth] = useState<number>(2); // Março
  const [bulkYear, setBulkYear] = useState<number>(defaultAdjustYear);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
  
  const dayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'];
  const currentMonth = nowDate.getMonth();
  const currentYear = nowDate.getFullYear();

  // --- Dashboard Logic ---

  const getStudentMonthStats = (student: Student) => {
    // 1. Total Planned for this Month
    const planned = countTrainingDaysInMonth(currentYear, currentMonth, student.trainingDays);
    
    // 2. Total Attended (PST) in this Month
    const attended = attendance.filter(a => {
        const [yr, mo] = a.date.split('-').map(Number);
        return a.studentId === student.id && 
               (mo - 1) === currentMonth && 
               yr === currentYear &&
               a.status === 'PST';
    }).length;

    // 3. Percentage
    const percentage = planned > 0 ? Math.round((attended / planned) * 100) : 0;

    return { planned, attended, percentage };
  };

  const totalActiveStudents = students.filter(s => !s.isPaused).length;
  const totalClassesGivenThisMonth = students
    .filter(s => !s.isPaused)
    .reduce((acc, s) => acc + getStudentMonthStats(s).attended, 0);

  // --- Form Handlers ---

  const calcFixedTotal = (unitValStr: string, classesStr: string) => {
    const unit = parseFloat(unitValStr) || 0;
    const quota = parseInt(classesStr, 10) || 0;
    if (unit <= 0 || quota <= 0) return '';
    return (Math.round(unit * quota * 100) / 100).toString();
  };

  const openAddForm = () => {
    setEditId(null);
    setFormName('');
    setFormValue('');
    setFormTime('08:00');
    setFormPaymentDay('5');
    setFormPhone('');
    setFormBirthDate('');
    setFormDays([1, 3]); // Default Mon/Wed
    setFormIsPaused(false);
    setFormBillingModel('per_class');
    setFormFixedClasses('8');
    setFormFixedValue('');
    setFormPriceHistory([]);
    setAdjMonth(2);
    setAdjYear(defaultAdjustYear);
    setAdjSessionValue('');
    setIsEditing(true);
    setTimeout(() => {
      document.getElementById('student-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  const openEditForm = (student: Student) => {
    setEditId(student.id);
    setFormName(student.name || '');
    const unitStr = student.sessionValue?.toString() || '0';
    setFormValue(unitStr);
    setFormTime(student.scheduleTime || '00:00');
    setFormPaymentDay(student.paymentDay?.toString() || '5');
    setFormPhone(student.phone || '');
    setFormBirthDate(student.birthDate || '');
    setFormDays([...(student.trainingDays || [])]);
    setFormIsPaused(student.isPaused || false);
    const defaultQuota = getDefaultFixedQuota(student);
    const defaultFixedVal = getStudentFixedMonthlyValue(student);
    setFormBillingModel(student.billingModel || 'per_class');
    setFormFixedClasses(defaultQuota.toString());
    setFormFixedValue(defaultFixedVal > 0 ? defaultFixedVal.toString() : '');
    setFormPriceHistory(sortPriceHistory(student.priceHistory));
    setAdjMonth(2);
    setAdjYear(defaultAdjustYear);
    setAdjSessionValue(student.sessionValue ? (student.sessionValue + 10).toString() : '');
    setIsEditing(true);
    setTimeout(() => {
      document.getElementById('student-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  useEffect(() => {
    if (initialEditStudentId) {
      const target = students.find(s => s.id === initialEditStudentId);
      if (target) {
        openEditForm(target);
      }
      onClearInitialEdit?.();
    }
  }, [initialEditStudentId]);

  const handleSelectBillingModel = (model: BillingModel) => {
    setFormBillingModel(model);
    if (model === 'fixed_monthly') {
      const parsedCurrent = parseInt(formFixedClasses, 10);
      const suggestedQuota =
        formDays.length > 0
          ? formDays.length * 4
          : (parsedCurrent > 0 ? parsedCurrent : 8);
      const quotaStr = suggestedQuota.toString();
      setFormFixedClasses(quotaStr);
      const computed = calcFixedTotal(formValue, quotaStr);
      if (computed) {
        setFormFixedValue(computed);
      }
    }
  };

  const toggleDay = (dayIndex: number) => {
    setFormDays(prev => {
      const nextDays = prev.includes(dayIndex)
        ? prev.filter(d => d !== dayIndex)
        : [...prev, dayIndex].sort();
      if (nextDays.length > 0) {
        const nextQuotaStr = (nextDays.length * 4).toString();
        setFormFixedClasses(nextQuotaStr);
        const computed = calcFixedTotal(formValue, nextQuotaStr);
        if (computed) {
          setFormFixedValue(computed);
        }
      }
      return nextDays;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName || !formValue) return;
    
    const value = parseFloat(formValue) || 0;
    const pDay = parseInt(formPaymentDay) || 5;
    const fixedQuota = Math.max(1, parseInt(formFixedClasses, 10) || (formDays.length > 0 ? formDays.length * 4 : 8));
    const fixedVal =
      value > 0
        ? Math.round(fixedQuota * value * 100) / 100
        : (parseFloat(formFixedValue) > 0 ? Math.round(parseFloat(formFixedValue) * 100) / 100 : 0);

    const sortedHistory = sortPriceHistory(formPriceHistory);

    if (editId) {
      // Update existing
      const original = students.find(s => s.id === editId);
      if (original) {
        onUpdateStudent({
          ...original,
          name: formName.toUpperCase(),
          sessionValue: value,
          scheduleTime: formTime,
          paymentDay: pDay,
          phone: formPhone,
          birthDate: formBirthDate,
          trainingDays: formDays,
          isPaused: formIsPaused,
          billingModel: formBillingModel,
          fixedMonthlyClasses: formBillingModel === 'fixed_monthly' ? fixedQuota : original.fixedMonthlyClasses,
          fixedMonthlyValue: formBillingModel === 'fixed_monthly' ? fixedVal : original.fixedMonthlyValue,
          priceHistory: sortedHistory,
        });
      }
    } else {
      // Create new
      const newStudent: Student = {
        id: generateUUID(),
        name: formName.toUpperCase(),
        sessionValue: value,
        scheduleTime: formTime,
        paymentDay: pDay,
        phone: formPhone,
        birthDate: formBirthDate,
        trainingDays: formDays,
        balance: 0,
        isPaused: formIsPaused,
        billingModel: formBillingModel,
        fixedMonthlyClasses: formBillingModel === 'fixed_monthly' ? fixedQuota : undefined,
        fixedMonthlyValue: formBillingModel === 'fixed_monthly' ? fixedVal : undefined,
        priceHistory: sortedHistory,
      };
      onAddStudent(newStudent);
    }
    
    setIsEditing(false);
  };

  const handleAddInlinePriceAdjustment = () => {
    const nextUnit = parseFloat(adjSessionValue);
    if (isNaN(nextUnit) || nextUnit <= 0) return;
    const effectiveFrom = toYearMonthKey(adjYear, adjMonth);
    setFormPriceHistory((prev) =>
      upsertPriceAdjustment(prev, {
        id: generateUUID(),
        effectiveFrom,
        sessionValue: Math.round(nextUnit * 100) / 100,
      })
    );
  };

  const handleRemoveInlinePriceAdjustment = (id: string) => {
    setFormPriceHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const openBulkAdjustmentModal = () => {
    const activeIds = students.filter((s) => !s.isPaused).map((s) => s.id);
    setBulkSelectedIds(activeIds);
    setBulkIncreasePerSession('10');
    setBulkMonth(2);
    setBulkYear(defaultAdjustYear);
    setIsBulkModalOpen(true);
  };

  const handleApplyBulkAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const increase = parseFloat(bulkIncreasePerSession) || 0;
    if (increase === 0 || bulkSelectedIds.length === 0) return;

    const effectiveFrom = toYearMonthKey(bulkYear, bulkMonth);
    students
      .filter((s) => bulkSelectedIds.includes(s.id))
      .forEach((student) => {
        const prevUnit = getStudentSessionValueBeforeMonth(student, bulkMonth, bulkYear);
        const nextUnit = Math.max(0, Math.round((prevUnit + increase) * 100) / 100);
        const updatedHistory = upsertPriceAdjustment(student.priceHistory, {
          id: generateUUID(),
          effectiveFrom,
          sessionValue: nextUnit,
        });
        onUpdateStudent({
          ...student,
          priceHistory: updatedHistory,
        });
      });

    setIsBulkModalOpen(false);
  };

  // --- Manual Check-in Handler ---
  const handleManualCheckIn = (status: AttendanceStatus) => {
    if (checkInStudentId) {
        onAddAttendance({
            id: generateUUID(),
            studentId: checkInStudentId,
            date: checkInDate,
            status: status
        });
        setCheckInStudentId(null); // Close modal
    }
  };

  return (
    <div className="p-4 space-y-6">
      
      {/* Header / Stats */}
      <div className="flex flex-col gap-4">
        <header className="flex justify-between items-center gap-2">
            <h2 className="text-2xl font-bold text-gray-800">Dashboard Alunos</h2>
            {!isEditing && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openBulkAdjustmentModal}
                  className="bg-white border border-slate-200 text-slate-700 px-3 py-2 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <TrendingUp size={15} className="text-emerald-600" />
                  Reajuste
                </button>
                <button 
                  type="button"
                  onClick={() => {
                      openAddForm();
                  }}
                  className="bg-gray-900 text-white p-2 rounded-lg hover:bg-gray-800 transition-colors cursor-pointer"
                  aria-label="Adicionar aluno"
                >
                  <Plus size={24} />
                </button>
              </div>
            )}
        </header>

        {/* Mini Dashboard Stats */}
        <div className="grid grid-cols-2 gap-3">
             <div className="bg-white p-3 rounded-xl border border-gray-100 shadow-sm flex items-center gap-3">
                 <div className="bg-blue-50 p-2 rounded-lg text-blue-600"><Users size={20}/></div>
                 <div>
                     <p className="text-2xl font-bold text-gray-800 leading-none">{totalActiveStudents}</p>
                     <p className="text-[10px] text-gray-400 uppercase font-bold">Ativos</p>
                 </div>
             </div>
             <div className="bg-white p-3 rounded-xl border border-gray-100 shadow-sm flex items-center gap-3">
                 <div className="bg-emerald-50 p-2 rounded-lg text-emerald-600"><TrendingUp size={20}/></div>
                 <div>
                     <p className="text-2xl font-bold text-gray-800 leading-none">{totalClassesGivenThisMonth}</p>
                     <p className="text-[10px] text-gray-400 uppercase font-bold">Aulas ({getMonthName(currentMonth).slice(0,3)})</p>
                 </div>
             </div>
        </div>
      </div>

      {/* Manual Check-in Modal */}
      {checkInStudentId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
           <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl">
               <div className="bg-gray-50 p-4 border-b border-gray-100 flex justify-between items-center">
                  <h3 className="font-bold text-gray-800">Registrar Aula</h3>
                  <button onClick={() => setCheckInStudentId(null)} className="text-gray-400 hover:text-gray-600"><X size={20}/></button>
               </div>
               <div className="p-6 space-y-4">
                  <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Data da Aula</label>
                      <input 
                        type="date" 
                        value={checkInDate}
                        onChange={(e) => setCheckInDate(e.target.value)}
                        className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-emerald-500"
                      />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button onClick={() => handleManualCheckIn(AttendanceStatus.PST)} className="flex flex-col items-center justify-center gap-1 p-3 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors border border-emerald-100">
                        <CheckCircle2 size={22} />
                        <span className="text-xs font-bold">Presente</span>
                    </button>
                    <button onClick={() => handleManualCheckIn(AttendanceStatus.FJ)} className="flex flex-col items-center justify-center gap-1 p-3 rounded-xl bg-yellow-50 text-yellow-700 hover:bg-yellow-100 transition-colors border border-yellow-100">
                        <XCircle size={22} />
                        <span className="text-xs font-bold">Falta Just.</span>
                    </button>
                    <button onClick={() => handleManualCheckIn(AttendanceStatus.RP)} className="flex flex-col items-center justify-center gap-1 p-3 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors border border-blue-100">
                        <RefreshCw size={22} />
                        <span className="text-xs font-bold">Reposição</span>
                    </button>
                    <button onClick={() => handleManualCheckIn(AttendanceStatus.ANT)} className="flex flex-col items-center justify-center gap-1 p-3 rounded-xl bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors border border-amber-200">
                        <CalendarPlus size={22} />
                        <span className="text-xs font-bold">Anteposição</span>
                    </button>
                  </div>
                  <p className="text-xs text-center text-gray-400 pt-2">Isso atualizará o relatório do mês atual.</p>
               </div>
           </div>
        </div>
      )}

      {/* Edit/Create Form */}
      {isEditing && (
        <form id="student-form" onSubmit={handleSubmit} className="bg-white p-4 rounded-xl shadow-lg border border-emerald-100 space-y-4 animate-in fade-in slide-in-from-top-4">
           {/* ... (Existing Form Code) ... */}
           <div className="flex justify-between items-center mb-2">
             <h3 className="font-bold text-lg text-emerald-800">{editId ? 'Editar Aluno' : 'Novo Aluno'}</h3>
             <button type="button" onClick={() => setIsEditing(false)} className="text-gray-400 hover:text-gray-600">
               <X size={20} />
             </button>
           </div>

           <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
             <div>
               <label className="text-xs font-bold text-gray-500 uppercase">Nome</label>
               <input 
                 className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                 placeholder="Ex: JOÃO"
                 value={formName}
                 onChange={e => setFormName(e.target.value)}
               />
             </div>
             <div>
               <label className="text-xs font-bold text-gray-500 uppercase">Telefone</label>
               <input 
                 className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                 placeholder="(00) 00000-0000"
                 value={formPhone}
                 onChange={e => setFormPhone(e.target.value)}
               />
             </div>
             <div>
               <label className="text-xs font-bold text-gray-500 uppercase">Data de Nascimento</label>
               <input 
                 type="date"
                 className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                 value={formBirthDate}
                 onChange={e => setFormBirthDate(e.target.value)}
               />
             </div>
           </div>

           <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
             <div className="col-span-1">
               <label className="text-xs font-bold text-gray-500 uppercase">Valor da Aula (R$)</label>
               <input 
                 className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                 type="number"
                 step="0.01"
                 placeholder="Ex: 100"
                 value={formValue}
                 onChange={e => {
                   const nextVal = e.target.value;
                   setFormValue(nextVal);
                   const computed = calcFixedTotal(nextVal, formFixedClasses);
                   setFormFixedValue(computed);
                 }}
               />
             </div>
             <div className="col-span-1">
               <label className="text-xs font-bold text-gray-500 uppercase">Dia Pagto</label>
               <input 
                 className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                 type="number"
                 min="1" max="31"
                 placeholder="Dia"
                 value={formPaymentDay}
                 onChange={e => setFormPaymentDay(e.target.value)}
               />
             </div>
             <div className="col-span-1">
               <label className="text-xs font-bold text-gray-500 uppercase">Horário</label>
               <input 
                 className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                 type="time"
                 value={formTime}
                 onChange={e => setFormTime(e.target.value)}
               />
             </div>
           </div>

           <div>
             <label className="text-xs font-bold text-gray-500 uppercase mb-2 block">Dias de Treino</label>
             <div className="flex flex-wrap gap-2">
               {dayLabels.map((label, index) => {
                 const isSelected = formDays.includes(index);
                 return (
                   <button
                     key={index}
                     type="button"
                     onClick={() => toggleDay(index)}
                     className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                       isSelected 
                         ? 'bg-emerald-600 text-white shadow-md scale-105' 
                         : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                     }`}
                   >
                     {label.substring(0, 1)}
                   </button>
                 );
               })}
             </div>
           </div>

            <div className="flex flex-col gap-3 bg-gray-50 border border-gray-200 p-3.5 rounded-lg">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-gray-600 uppercase">Modelo de Cobrança</label>
                <span className="text-[11px] text-gray-500">Define o cálculo da fatura e Caixa de Férias</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectBillingModel('per_class')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border whitespace-nowrap ${
                    formBillingModel === 'per_class'
                      ? 'bg-gray-900 text-white border-gray-900 shadow-sm'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  Por Aula
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectBillingModel('fixed_monthly')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border whitespace-nowrap ${
                    formBillingModel === 'fixed_monthly'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  Fixo Mensal
                </button>
              </div>

              {formBillingModel === 'fixed_monthly' && (
                <div className="pt-2 border-t border-gray-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-gray-500 uppercase">Dias Fixos no Mês (aulas/mês)</label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={formFixedClasses}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormFixedClasses(val);
                          const computed = calcFixedTotal(formValue, val);
                          setFormFixedValue(computed);
                        }}
                        className="w-full mt-1 p-2.5 bg-white border border-gray-200 rounded-lg text-sm font-semibold tabular-nums focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="Ex: 8"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-gray-500 uppercase">Valor Mensal Fixo (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        readOnly={(parseFloat(formValue) || 0) > 0}
                        value={
                          (parseFloat(formValue) || 0) > 0
                            ? calcFixedTotal(formValue, formFixedClasses)
                            : formFixedValue
                        }
                        onChange={(e) => setFormFixedValue(e.target.value)}
                        className={`w-full mt-1 p-2.5 border border-gray-200 rounded-lg text-sm font-semibold tabular-nums focus:ring-2 focus:ring-emerald-500 outline-none ${
                          (parseFloat(formValue) || 0) > 0 ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200' : 'bg-white'
                        }`}
                        placeholder="Ex: 1200"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-emerald-700 font-medium tabular-nums">
                    Cálculo: {formatCurrency(parseFloat(formValue) || 0)}/aula × {parseInt(formFixedClasses, 10) || 0} dias fixos ={' '}
                    <strong>
                      {formatCurrency((parseFloat(formValue) || 0) * (parseInt(formFixedClasses, 10) || 0))}
                    </strong>
                    . Meta do Caixa de Férias (30 dias): <strong>{parseInt(formFixedClasses, 10) || 8} aulas/ano</strong>.
                  </p>
                </div>
              )}
            </div>

            {/* Scheduled Price Adjustments (keeps Jan/Feb intact) */}
            <div className="flex flex-col gap-3 bg-slate-50 border border-slate-200 p-3.5 rounded-lg">
              <div>
                <label className="text-xs font-bold text-slate-700 uppercase">
                  Reajuste por Vigência (não altera meses anteriores)
                </label>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Programe o novo valor a partir de um mês (ex.: Março) para manter Janeiro e Fevereiro com o valor anterior ({formatCurrency(parseFloat(formValue) || 0)}/aula).
                </p>
              </div>

              {formPriceHistory.length > 0 && (
                <div className="divide-y divide-slate-200 bg-white rounded-lg border border-slate-200">
                  {formPriceHistory.map((item) => {
                    const quota = Math.max(1, parseInt(formFixedClasses, 10) || (formDays.length > 0 ? formDays.length * 4 : 8));
                    const monthlyTotal = Math.round(item.sessionValue * quota * 100) / 100;
                    return (
                      <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">
                            A partir de {formatYearMonthBR(item.effectiveFrom)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 mx-1.5">·</span>
                          <span className="font-semibold text-emerald-700">
                            {formatCurrency(item.sessionValue)}/sessão
                          </span>
                          {formBillingModel === 'fixed_monthly' && (
                            <span className="text-slate-500"> ({formatCurrency(monthlyTotal)}/mês)</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveInlinePriceAdjustment(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                          title="Remover vigência"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-4">
                  <label className="text-[11px] font-semibold text-slate-500 block mb-1">A partir do mês</label>
                  <select
                    value={adjMonth}
                    onChange={(e) => setAdjMonth(parseInt(e.target.value, 10))}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium"
                  >
                    {Array.from({ length: 12 }).map((_, i) => (
                      <option key={i} value={i}>{getMonthName(i)}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-500 block mb-1">Ano</label>
                  <select
                    value={adjYear}
                    onChange={(e) => setAdjYear(parseInt(e.target.value, 10))}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium tabular-nums"
                  >
                    {Array.from({ length: 8 }).map((_, i) => {
                      const yr = currentYear - 1 + i;
                      return <option key={yr} value={yr}>{yr}</option>;
                    })}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="text-[11px] font-semibold text-slate-500 block mb-1">Novo valor/aula (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={adjSessionValue}
                    onChange={(e) => setAdjSessionValue(e.target.value)}
                    placeholder="Ex: 110"
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold tabular-nums"
                  />
                </div>

                <div className="sm:col-span-3 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const base = parseFloat(formValue) || 0;
                      setAdjSessionValue((base + 10).toString());
                    }}
                    className="px-2.5 py-2.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                    title="Somar +R$ 10 por sessão"
                  >
                    +R$ 10
                  </button>
                  <button
                    type="button"
                    onClick={handleAddInlinePriceAdjustment}
                    className="flex-1 px-3 py-2.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap cursor-pointer"
                  >
                    Definir
                  </button>
                </div>
              </div>

              {(parseFloat(adjSessionValue) || 0) > 0 && (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  Em {getMonthName(adjMonth)}/{adjYear}: {parseInt(formFixedClasses, 10) || 8} aulas ×{' '}
                  {formatCurrency(parseFloat(adjSessionValue) || 0)} ={' '}
                  <strong className="text-emerald-700">
                    {formatCurrency((parseFloat(adjSessionValue) || 0) * (parseInt(formFixedClasses, 10) || 8))}/mês
                  </strong>
                  {(parseFloat(formValue) || 0) > 0 && (
                    <>
                      {' '}(diferença de{' '}
                      <strong>
                        {formatCurrency(((parseFloat(adjSessionValue) || 0) - (parseFloat(formValue) || 0)) * (parseInt(formFixedClasses, 10) || 8))}
                      </strong>
                      /mês)
                    </>
                  )}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1 bg-gray-50 border border-gray-200 p-3 rounded-lg mb-4">
              <label className="text-xs font-bold text-gray-500 uppercase">Status do Cliente</label>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setFormIsPaused(false)}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all border ${
                    !formIsPaused
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  Cliente Ativo
                </button>
                <button
                  type="button"
                  onClick={() => setFormIsPaused(true)}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all border ${
                    formIsPaused
                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  Cliente Inativo
                </button>
              </div>
              <span className="text-[10px] text-gray-400 font-medium mt-1">
                Clientes inativos não aparecem nas marcações de aulas nem nos lançamentos financeiros.
              </span>
            </div>

           <button type="submit" className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2">
             <Check size={20} /> Salvar
           </button>
        </form>
      )}

      {/* Students Dashboard List */}
      <div className="grid gap-4">
        {students
          .slice()
          .sort((a, b) => {
            if (Boolean(a.isPaused) !== Boolean(b.isPaused)) {
              return a.isPaused ? 1 : -1;
            }
            return a.name.localeCompare(b.name);
          })
          .map(student => {
          const stats = getStudentMonthStats(student);
          
          return (
            <div key={student.id} className={`bg-white rounded-xl shadow-sm border ${student.isPaused ? 'border-rose-200 bg-rose-50/10 opacity-80' : 'border-gray-100'} overflow-hidden group transition-all`}>
              {/* Card Header */}
              <div className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full ${student.isPaused ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-emerald-100 text-emerald-700 border-emerald-200'} flex items-center justify-center font-bold border`}>
                    {student.name.charAt(0)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-gray-800">{student.name}</h3>
                      {student.isPaused ? (
                        <span className="text-[9px] font-bold bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded border border-rose-200 uppercase tracking-wide">
                          Inativo
                        </span>
                      ) : (
                        <span className="text-[9px] font-bold bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200 uppercase tracking-wide">
                          Ativo
                        </span>
                      )}
                      {student.birthDate && (
                        <span className="text-[10px] font-semibold bg-purple-50 text-purple-600 px-1.5 py-0.5 rounded">
                          {new Date().getFullYear() - new Date(student.birthDate).getFullYear() - (
                            new Date().getMonth() < new Date(student.birthDate).getMonth() || 
                            (new Date().getMonth() === new Date(student.birthDate).getMonth() && new Date().getDate() < new Date(student.birthDate).getDate()) ? 1 : 0
                          )} anos
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500 mt-1 flex-wrap tabular-nums">
                      {student.paymentDay && (
                         <span>Venc. dia {student.paymentDay}</span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className={`${student.balance < 0 ? 'text-red-500' : 'text-emerald-600'} font-bold`}>
                        {student.balance} créditos
                      </span>
                      <span aria-hidden="true">·</span>
                      {student.billingModel === 'fixed_monthly' ? (
                        <span className="font-semibold text-emerald-700">
                          Fixo {getDefaultFixedQuota(student)} aulas/mês ({formatCurrency(Math.round(getDefaultFixedQuota(student) * student.sessionValue * 100) / 100)})
                        </span>
                      ) : (
                        <span>Por aula ({formatCurrency(student.sessionValue)})</span>
                      )}
                      {student.priceHistory && student.priceHistory.length > 0 && (() => {
                        const latest = sortPriceHistory(student.priceHistory)[student.priceHistory.length - 1];
                        const quota = getDefaultFixedQuota(student);
                        return (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-600 font-medium">
                              {formatYearMonthBR(latest.effectiveFrom)}+: {formatCurrency(latest.sessionValue)}/aula
                              {student.billingModel === 'fixed_monthly' ? ` (${formatCurrency(Math.round(latest.sessionValue * quota * 100) / 100)}/mês)` : ''}
                            </span>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button 
                      type="button"
                      onClick={() => {
                          openEditForm(student);
                      }}
                      className="p-2 text-gray-400 hover:text-blue-500 rounded-lg transition-colors"
                    >
                      <Edit2 size={16} />
                  </button>
                  <button 
                      type="button"
                      onClick={() => setDeleteId(student.id)}
                      className="p-2 text-red-300 hover:text-red-600 rounded-lg transition-colors"
                    >
                      <Trash2 size={16} />
                  </button>
                </div>
              </div>

              {/* Monthly Progress / Preliminary Report */}
              <div className="px-4 pb-4">
                 <div className="flex justify-between items-end mb-1">
                    <span className="text-xs font-bold text-gray-400 uppercase">Progresso ({getMonthName(currentMonth)})</span>
                    <span className="text-xs font-bold text-emerald-700">{stats.attended}/{stats.planned} Aulas</span>
                 </div>
                 <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div 
                        className="h-full bg-emerald-500 rounded-full transition-all duration-500" 
                        style={{ width: `${Math.min(stats.percentage, 100)}%` }} 
                    />
                 </div>
              </div>

              {/* Action Footer */}
              <div className="bg-gray-50 px-4 py-3 border-t border-gray-100 flex justify-between items-center">
                 <div className="flex gap-1">
                    {[...student.trainingDays].sort().map(d => (
                        <span key={d} className="text-[10px] text-gray-500 font-bold bg-white border border-gray-200 px-1.5 py-0.5 rounded">
                        {dayLabels[d]}
                        </span>
                    ))}
                 </div>
                 {student.isPaused ? (
                   <button
                     type="button"
                     onClick={() => onUpdateStudent({ ...student, isPaused: false })}
                     className="text-xs font-bold bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-1.5 rounded-lg shadow-sm hover:bg-emerald-100 transition-colors flex items-center gap-1"
                   >
                     <RefreshCw size={12} /> Reativar Cliente
                   </button>
                 ) : (
                   <button 
                      onClick={() => {
                          setCheckInStudentId(student.id);
                          setCheckInDate((() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })());
                      }}
                      className="text-xs font-bold bg-white border border-gray-300 text-gray-700 px-3 py-1.5 rounded-lg shadow-sm hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors flex items-center gap-1"
                   >
                      <CheckCircle2 size={12} /> Registrar Aula
                   </button>
                 )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Batch Price Adjustment Modal */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Reajuste de Valores por Vigência</h3>
                <p className="text-xs text-slate-500">
                  Aumente o valor por sessão a partir de um mês sem alterar meses anteriores.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleApplyBulkAdjustment} className="flex flex-col overflow-hidden">
              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">Aumento/sessão (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={bulkIncreasePerSession}
                      onChange={(e) => setBulkIncreasePerSession(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold tabular-nums"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">A partir de</label>
                    <select
                      value={bulkMonth}
                      onChange={(e) => setBulkMonth(parseInt(e.target.value, 10))}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium"
                    >
                      {Array.from({ length: 12 }).map((_, i) => (
                        <option key={i} value={i}>{getMonthName(i)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1">Ano</label>
                    <select
                      value={bulkYear}
                      onChange={(e) => setBulkYear(parseInt(e.target.value, 10))}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium tabular-nums"
                    >
                      {Array.from({ length: 8 }).map((_, i) => {
                        const yr = currentYear - 1 + i;
                        return <option key={yr} value={yr}>{yr}</option>;
                      })}
                    </select>
                  </div>
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  Os meses anteriores a <strong className="capitalize">{getMonthName(bulkMonth)}/{bulkYear}</strong> (como Janeiro e Fevereiro) continuarão com o valor antigo.
                </p>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Clientes selecionados ({bulkSelectedIds.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        const activeIds = students.filter((s) => !s.isPaused).map((s) => s.id);
                        setBulkSelectedIds(bulkSelectedIds.length === activeIds.length ? [] : activeIds);
                      }}
                      className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                    >
                      {bulkSelectedIds.length === students.filter((s) => !s.isPaused).length ? 'Desmarcar todos' : 'Selecionar todos'}
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-60 overflow-y-auto">
                    {students
                      .filter((s) => !s.isPaused)
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((student) => {
                        const checked = bulkSelectedIds.includes(student.id);
                        const inc = parseFloat(bulkIncreasePerSession) || 0;
                        const prevUnit = getStudentSessionValueBeforeMonth(student, bulkMonth, bulkYear);
                        const nextUnit = Math.max(0, Math.round((prevUnit + inc) * 100) / 100);
                        const quota = getDefaultFixedQuota(student);
                        const prevMonthly = Math.round(prevUnit * quota * 100) / 100;
                        const nextMonthly = Math.round(nextUnit * quota * 100) / 100;

                        return (
                          <label
                            key={student.id}
                            className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-slate-50 cursor-pointer tabular-nums"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setBulkSelectedIds((prev) =>
                                    prev.includes(student.id)
                                      ? prev.filter((id) => id !== student.id)
                                      : [...prev, student.id]
                                  );
                                }}
                                className="w-4 h-4 text-emerald-600 rounded border-slate-300"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 truncate">{student.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {quota} aulas/mês · {formatCurrency(prevUnit)} → <strong className="text-emerald-700">{formatCurrency(nextUnit)}</strong>/aula
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0 text-xs">
                              <span className="font-semibold text-slate-800 block">
                                {formatCurrency(prevMonthly)} → {formatCurrency(nextMonthly)}
                              </span>
                              <span className="text-[11px] text-emerald-700 font-medium">
                                +{formatCurrency(nextMonthly - prevMonthly)}/mês
                              </span>
                            </div>
                          </label>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={bulkSelectedIds.length === 0 || (parseFloat(bulkIncreasePerSession) || 0) === 0}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  Aplicar Reajuste
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal 
        isOpen={!!deleteId}
        title="Excluir Aluno"
        message="Tem certeza que deseja excluir este aluno? Todo o histórico será mantido, mas ele não aparecerá na lista ativa."
        onConfirm={() => {
            if (deleteId) onDeleteStudent(deleteId);
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
};

export default StudentsView;