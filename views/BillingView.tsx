import React, { useState, useMemo } from 'react';
import { Copy, Send, Calculator, FileText, Download, Eye, CheckCircle, Trash2, Edit2, Save, X, MessageCircle, Palmtree } from 'lucide-react';
import { Student, AttendanceLog, Expense, PersonalTrainer } from '../types';
import { countTrainingDaysInMonth, getMonthName, formatCurrency, formatDateBR, getTrainingDatesInMonth } from '../utils/dateUtils';
import { calculateStudentVacationBank, getDefaultFixedQuota, getDefaultVacationConfig, getStudentFixedMonthlyValue, getVacationSessionsForMonth } from '../utils/vacationBank';
import { getStudentSessionValueForMonth } from '../utils/pricing';
import { generateBillingPDF } from '../utils/pdfGenerator';
import { generateUUID } from '../utils/uuid';
import { ConfirmModal } from '../components/ConfirmModal';

interface BillingViewProps {
  students: Student[];
  attendance: AttendanceLog[];
  expenses: Expense[];
  onAddTransaction: (t: Expense) => void;
  onUpdateTransaction: (id: string, updates: Partial<Expense>) => void;
  onDeleteTransaction: (id: string) => void;
  onUpdateStudent: (student: Student) => void;
  trainer: PersonalTrainer;
}

const BillingView: React.FC<BillingViewProps> = ({ students, attendance, expenses, onAddTransaction, onUpdateTransaction, onDeleteTransaction, onUpdateStudent, trainer }) => {
  const today = new Date();
  const [targetMonth, setTargetMonth] = useState(today.getMonth());
  const [targetYear, setTargetYear] = useState(today.getFullYear());
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    students.filter(s => !s.isPaused)[0]?.id || ''
  );
  
  // Discount is now number of sessions
  const [discountSessions, setDiscountSessions] = useState<string>(''); 
  const [balanceSessionsUsed, setBalanceSessionsUsed] = useState<number>(0);
  const [applyFjCredit, setApplyFjCredit] = useState<boolean>(true);
  const [manuallyAbatedDates, setManuallyAbatedDates] = useState<string[]>([]);
  const [observation, setObservation] = useState<string>('');
  const [isVacationMonth, setIsVacationMonth] = useState<boolean>(false);
  const [vacationBankSessionsUsed, setVacationBankSessionsUsed] = useState<number>(0);

  // Edit State for History
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editDescription, setEditDescription] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editStatus, setEditStatus] = useState<'pending' | 'paid'>('pending');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingTransactionId, setEditingTransactionId] = useState<string | null>(null);

  const inactiveStudentIds = useMemo(
    () => new Set(students.filter(s => s.isPaused).map(s => s.id)),
    [students]
  );

  // --- Billing History Logic ---
  const billingHistory = useMemo(() => {
    return expenses.filter(e => {
      if (e.type !== 'income') return false;
      if (e.studentId && inactiveStudentIds.has(e.studentId)) return false;
      
      if (e.billingDetails) {
          return e.billingDetails.targetMonth === targetMonth &&
                 e.billingDetails.targetYear === targetYear;
      }

      const d = new Date(e.date);
      return d.getMonth() === targetMonth && 
             d.getFullYear() === targetYear;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [expenses, inactiveStudentIds, targetMonth, targetYear]);

  // --- Available Students Logic ---
  const availableStudents = useMemo(() => {
    const billedStudentIds = new Set(billingHistory.map(tx => tx.studentId).filter(Boolean));
    
    // If editing a transaction, allow the current student to be selected
    if (editingTransactionId) {
        const tx = expenses.find(e => e.id === editingTransactionId);
        if (tx && tx.studentId) {
            billedStudentIds.delete(tx.studentId);
        }
    }

    return students.filter(s => !s.isPaused && !billedStudentIds.has(s.id));
  }, [students, billingHistory, editingTransactionId, expenses]);

  // Auto-select first available student if current is not available
  React.useEffect(() => {
    if (availableStudents.length > 0) {
      if (!availableStudents.find(s => s.id === selectedStudentId)) {
        // Only auto-select if NOT editing (to prevent overriding the edited student)
        if (!editingTransactionId) {
            setSelectedStudentId(availableStudents[0].id);
        }
      }
    } else {
      if (!editingTransactionId) {
          setSelectedStudentId('');
      }
    }
  }, [availableStudents, selectedStudentId, editingTransactionId]);

  const student = students.find(s => s.id === selectedStudentId);
  const projectedDatesList = useMemo(() => {
     return student ? getTrainingDatesInMonth(targetYear, targetMonth, student.trainingDays) : [];
  }, [student, targetYear, targetMonth]);
  
  const projectedClasses = projectedDatesList.length;

  const isFixedMonthly = student?.billingModel === 'fixed_monthly';
  const fixedQuota = isFixedMonthly && student ? getDefaultFixedQuota(student) : 0;
  const monthSessionValue = student ? getStudentSessionValueForMonth(student, targetMonth, targetYear) : 0;
  const fixedMonthlyValue = isFixedMonthly && student ? getStudentFixedMonthlyValue(student, targetMonth, targetYear) : 0;
  const effectiveUnitValue =
    isFixedMonthly
      ? (monthSessionValue > 0
          ? monthSessionValue
          : (fixedQuota > 0 && fixedMonthlyValue > 0 ? fixedMonthlyValue / fixedQuota : 0))
      : monthSessionValue;

  const activeVacationConfig = useMemo(() => {
    if (trainer.vacationConfig?.julyStart && trainer.vacationConfig?.yearEndStart) {
      return trainer.vacationConfig;
    }
    return getDefaultVacationConfig(targetYear);
  }, [trainer.vacationConfig, targetYear]);

  const vacationBank = useMemo(() => {
    if (!student || !isFixedMonthly) return null;
    return calculateStudentVacationBank(student, attendance, expenses, targetYear, editingTransactionId);
  }, [student, isFixedMonthly, attendance, expenses, targetYear, editingTransactionId]);

  const detectedVacationForMonth = useMemo(() => {
    if (!student || !isFixedMonthly) return { sessions: 0, periodLabel: '' };
    return getVacationSessionsForMonth(student, activeVacationConfig, targetMonth, targetYear);
  }, [student, isFixedMonthly, activeVacationConfig, targetMonth, targetYear]);

  // Auto-sync vacation toggle when switching student / month / year (except when loading edit mode)
  React.useEffect(() => {
    if (editingTransactionId) return;
    if (isFixedMonthly && detectedVacationForMonth.sessions > 0) {
      setIsVacationMonth(true);
      const maxAvail = vacationBank?.balance || 0;
      setVacationBankSessionsUsed(Math.min(maxAvail, detectedVacationForMonth.sessions));
    } else {
      setIsVacationMonth(false);
      setVacationBankSessionsUsed(0);
    }
  }, [selectedStudentId, targetMonth, targetYear, isFixedMonthly, detectedVacationForMonth.sessions, vacationBank?.balance, editingTransactionId]);

  // Calculate FJ (Falta Justificada) from the previous month
  const previousMonthFjDates = useMemo(() => {
    if (!student) return [];
    
    // Determine the previous month based on targetMonth/targetYear
    let prevMonth = targetMonth - 1;
    let prevYear = targetYear;
    if (prevMonth < 0) {
      prevMonth = 11;
      prevYear -= 1;
    }

    return attendance.filter(log => {
      const logDate = new Date(log.date);
      return log.studentId === student.id && 
             log.status === 'FJ' && 
             logDate.getMonth() === prevMonth && 
             logDate.getFullYear() === prevYear;
    }).map(log => log.date);
  }, [attendance, student, targetMonth, targetYear]);
  
  const sessionsToDeduct = parseInt(discountSessions) || 0;
  const fjDeduction = applyFjCredit ? previousMonthFjDates.length : 0;
  const totalDeducted = Math.max(0, sessionsToDeduct + fjDeduction + balanceSessionsUsed);

  const baseBillableClasses = isFixedMonthly ? fixedQuota : projectedClasses;
  const finalSessionsToPay = Math.max(0, baseBillableClasses - totalDeducted);
  const finalTotal =
    isFixedMonthly && totalDeducted === 0
      ? fixedMonthlyValue
      : Math.round(finalSessionsToPay * effectiveUnitValue * 100) / 100;

  // Auto-select random dates if manuallyAbatedDates doesn't match totalDeducted
  React.useEffect(() => {
      // We only want to clear the selection if the totalDeducted changes to a smaller number than what's selected
      // or if the projectedDatesList changes (e.g., month/year/student changes)
      if (manuallyAbatedDates.length > totalDeducted) {
          setManuallyAbatedDates(prev => prev.slice(0, totalDeducted));
      }
  }, [totalDeducted, manuallyAbatedDates.length]);
  
  // Clear manually abated dates when student, month, or year changes
  React.useEffect(() => {
      // Only clear if NOT in edit mode (or if changing student/month/year while editing, which is fine)
      // Actually, if we load edit mode, we set these values. If user changes them, we might want to reset.
      // But let's keep it simple: if editing, we load values. If user changes student, reset.
      if (!editingTransactionId) {
          setManuallyAbatedDates([]);
      }
  }, [selectedStudentId, targetMonth, targetYear]);

  const toggleAbatedDate = (dateStr: string) => {
      setManuallyAbatedDates(prev => {
          if (prev.includes(dateStr)) {
              return prev.filter(d => d !== dateStr);
          } else {
              if (prev.length < totalDeducted) {
                  return [...prev, dateStr];
              }
              return prev; // Don't allow selecting more than totalDeducted
          }
      });
  };

  // --- Logic: History (Last 3 Months) ---
  const historyData = useMemo(() => {
    if (!student) return [];
    
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    
    // Group logs by Month
    const monthlyStats: Record<string, { present: number, total: number }> = {};
    
    attendance.forEach(log => {
        const logDate = new Date(log.date);
        if (log.studentId === student.id && logDate >= threeMonthsAgo) {
            const key = `${getMonthName(logDate.getMonth())}/${logDate.getFullYear()}`;
            if (!monthlyStats[key]) monthlyStats[key] = { present: 0, total: 0 };
            
            monthlyStats[key].total += 1;
            if (log.status === 'PST') monthlyStats[key].present += 1;
        }
    });

    return Object.keys(monthlyStats).map(key => {
        const stats = monthlyStats[key];
        const pct = Math.round((stats.present / stats.total) * 100);
        return { month: key, freq: `${stats.present}/${stats.total} aulas`, pct: `${pct}%` };
    });
  }, [attendance, student]);

  // --- Logic: Billing ---
  const generatePDF = async () => {
    if (!student) return;

    await generateBillingPDF({
        student,
        trainer,
        targetMonth,
        targetYear,
        projectedClasses,
        discountSessions,
        balanceSessionsUsed,
        applyFjCredit,
        previousMonthFjDates,
        manuallyAbatedDates,
        observation,
        finalSessionsToPay,
        finalTotal,
        historyData,
        billingModel: student.billingModel || 'per_class',
        fixedMonthlyClasses: isFixedMonthly ? fixedQuota : undefined,
        fixedMonthlyValue: isFixedMonthly ? fixedMonthlyValue : undefined,
        unitSessionValue: effectiveUnitValue,
        isVacationMonth: isFixedMonthly ? isVacationMonth : false,
        vacationBankSessionsUsed: isFixedMonthly && isVacationMonth ? vacationBankSessionsUsed : 0,
        vacationPeriodLabel: detectedVacationForMonth.periodLabel || 'Recesso programado',
    });
  };

  const handleLaunchToFinance = () => {
    if(!student) return;
    
    // Launch to Finance as Pending
    const paymentDay = student.paymentDay || 1;
    const expenseDate = new Date(targetYear, targetMonth, paymentDay, 12, 0, 0).toISOString();

    const transactionData = {
      description: `${isFixedMonthly ? 'Mensalidade Fixa' : 'Renovação'} ${getMonthName(targetMonth)} - ${student.name}`,
      amount: finalTotal,
      date: expenseDate,
      type: 'income' as const,
      status: 'pending' as const,
      studentId: student.id,
      billingDetails: {
        targetMonth,
        targetYear,
        projectedClasses: Number(projectedClasses),
        discountSessions: discountSessions || '0',
        balanceSessionsUsed: Number(balanceSessionsUsed),
        applyFjCredit: Boolean(applyFjCredit),
        previousMonthFjDates: previousMonthFjDates || [],
        manuallyAbatedDates: manuallyAbatedDates || [],
        observation: observation || '',
        finalSessionsToPay: Number(finalSessionsToPay),
        finalTotal: Number(finalTotal),
        historyData: historyData || [],
        billingModel: student.billingModel || 'per_class',
        fixedMonthlyClasses: isFixedMonthly ? fixedQuota : undefined,
        fixedMonthlyValue: isFixedMonthly ? fixedMonthlyValue : undefined,
        unitSessionValue: Number(effectiveUnitValue),
        isVacationMonth: isFixedMonthly ? isVacationMonth : false,
        vacationBankSessionsUsed: isFixedMonthly && isVacationMonth ? Number(vacationBankSessionsUsed) || 0 : 0,
        vacationPeriodLabel: detectedVacationForMonth.periodLabel || 'Recesso programado',
      }
    };

    if (editingTransactionId) {
        onUpdateTransaction(editingTransactionId, transactionData);
        alert("Cobrança atualizada com sucesso!");
        setEditingTransactionId(null);
        setSelectedStudentId('');
        setDiscountSessions('');
        setBalanceSessionsUsed(0);
        setApplyFjCredit(true);
        setManuallyAbatedDates([]);
        setObservation('');
        setIsVacationMonth(false);
        setVacationBankSessionsUsed(0);
    } else {
        onAddTransaction({
            id: generateUUID(),
            ...transactionData
        });

        // Update student balance if balance was used
        if (balanceSessionsUsed > 0) {
            onUpdateStudent({
                ...student,
                balance: student.balance - balanceSessionsUsed
            });
        }

        alert("Receita Prévia lançada no Financeiro!");
    }
  };

  const handleCancelEdit = () => {
      setEditingTransactionId(null);
      setSelectedStudentId('');
      setDiscountSessions('');
      setApplyFjCredit(true);
      setManuallyAbatedDates([]);
      setObservation('');
      setIsVacationMonth(false);
      setVacationBankSessionsUsed(0);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExpense) return;

    const val = parseFloat(editAmount);
    if (!isNaN(val)) {
        onUpdateTransaction(editingExpense.id, { 
            description: editDescription,
            amount: val,
            date: new Date(editDate + 'T12:00:00').toISOString(),
            status: editStatus
        });
    }
    setIsEditModalOpen(false);
    setEditingExpense(null);
  };

  const openEditModal = (expense: Expense) => {
    // Check if this is a billing record (has billingDetails) OR has a studentId linked
    if (expense.studentId) {
        const studentExists = students.find(s => s.id === expense.studentId);
        
        if (studentExists) {
            // Load into main view
            const details = expense.billingDetails || {} as any;
            
            setEditingTransactionId(expense.id);
            
            // If details exist, use them. Otherwise, infer from transaction date.
            const d = new Date(expense.date);
            // Use UTC methods or handle timezone carefully if date string is simplified
            // But expense.date is usually ISO string.
            // If details.targetMonth is 0 (January), it is falsy, so check for undefined/null
            setTargetMonth(details.targetMonth !== undefined ? details.targetMonth : d.getMonth());
            setTargetYear(details.targetYear !== undefined ? details.targetYear : d.getFullYear());
            setSelectedStudentId(expense.studentId);
            
            setDiscountSessions(details.discountSessions || '');
            setBalanceSessionsUsed(details.balanceSessionsUsed || 0);
            setApplyFjCredit(details.applyFjCredit !== undefined ? details.applyFjCredit : true);
            setManuallyAbatedDates(details.manuallyAbatedDates || []);
            setObservation(details.observation || '');
            setIsVacationMonth(Boolean(details.isVacationMonth));
            setVacationBankSessionsUsed(Number(details.vacationBankSessionsUsed) || 0);
            
            // Scroll to top with a slight delay to ensure render
            setTimeout(() => {
                document.getElementById('billing-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 100);
            return;
        }
    }

    // Fallback to simple edit modal for manual entries without student link
    setEditingExpense(expense);
    setEditDescription(expense.description);
    setEditAmount(expense.amount.toString());
    setEditDate(expense.date.split('T')[0]);
    setEditStatus(expense.status);
    setIsEditModalOpen(true);
  };

  const handleMarkAsPaid = (expense: Expense) => {
      onUpdateTransaction(expense.id, { status: 'paid' });
  };

  const handleDownloadPDF = async (expense: Expense) => {
    if (!expense.studentId) return;
    
    const student = students.find(s => s.id === expense.studentId);
    if (!student) return;

    if (expense.billingDetails) {
        await generateBillingPDF({
            student,
            trainer,
            ...expense.billingDetails
        });
    } else {
        const d = new Date(expense.date);
        const targetMonth = d.getMonth();
        const targetYear = d.getFullYear();
        const isFixed = student.billingModel === 'fixed_monthly';
        const fixedClasses = isFixed ? getDefaultFixedQuota(student) : 0;
        const monthUnitVal = getStudentSessionValueForMonth(student, targetMonth, targetYear);
        const projectedClasses = isFixed
            ? fixedClasses
            : (monthUnitVal > 0 ? Math.ceil(expense.amount / monthUnitVal) : 0);
        
        await generateBillingPDF({
            student,
            trainer,
            targetMonth,
            targetYear,
            projectedClasses,
            discountSessions: '0',
            balanceSessionsUsed: 0,
            applyFjCredit: false,
            previousMonthFjDates: [],
            manuallyAbatedDates: [],
            observation: '',
            finalSessionsToPay: projectedClasses,
            finalTotal: expense.amount,
            historyData: [],
            billingModel: isFixed ? 'fixed_monthly' : 'per_class',
            fixedMonthlyClasses: isFixed ? fixedClasses : undefined,
            fixedMonthlyValue: isFixed ? getStudentFixedMonthlyValue(student, targetMonth, targetYear) : undefined,
            unitSessionValue: monthUnitVal,
        });
    }
  };

  const handleSendWhatsApp = (expense: Expense) => {
    if (!expense.studentId) return;
    const student = students.find(s => s.id === expense.studentId);
    if (!student || !student.phone) {
        alert("Telefone do aluno não cadastrado.");
        return;
    }

    const d = new Date(expense.date);
    const monthName = getMonthName(d.getMonth());
    const year = d.getFullYear();
    
    const text = `Olá ${student.name.split(' ')[0]}, tudo bem?\n\nSegue o resumo da sua renovação de treinos para *${monthName}/${year}*.\n\n*Valor:* ${formatCurrency(expense.amount)}\n\nQualquer dúvida, estou à disposição!`;
    const encodedText = encodeURIComponent(text);
    const phone = student.phone.replace(/\D/g, '');
    
    window.open(`https://wa.me/55${phone}?text=${encodedText}`, '_blank');
  };

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
        <Calculator className="text-emerald-600" />
        Renovação & Fatura
      </h2>

      {/* Config Panel */}
      <div id="billing-form" className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-500 mb-1">Mês</label>
            <select 
              value={targetMonth}
              onChange={(e) => setTargetMonth(parseInt(e.target.value))}
              className="w-full p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
            >
              {Array.from({ length: 12 }).map((_, i) => (
                <option key={i} value={i}>{getMonthName(i)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-500 mb-1">Ano</label>
            <select 
              value={targetYear}
              onChange={(e) => setTargetYear(parseInt(e.target.value))}
              className="w-full p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
            >
              {Array.from({ length: 2040 - 2023 }).map((_, i) => {
                const year = 2024 + i;
                return <option key={year} value={year}>{year}</option>;
              })}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-500 mb-1">Aluno(a)</label>
          <select 
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="w-full p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
            disabled={availableStudents.length === 0}
          >
            {availableStudents.length === 0 && (
              <option value="">Todos os alunos já foram faturados</option>
            )}
            {availableStudents.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      {student && (
        <>
          {/* Internal Calculation */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-2 h-full bg-emerald-500"></div>
            <h3 className="text-lg font-bold text-gray-800 mb-4 flex justify-between">
                <span>Cálculo Interno</span>
                <span className="text-xs font-normal text-gray-400 bg-gray-100 px-2 py-1 rounded">Controle</span>
            </h3>
            
            <div className="space-y-3 text-sm tabular-nums">
              {isFixedMonthly ? (
                <>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-gray-700 font-semibold">Plano Mensal Fixo</span>
                    <span className="font-bold text-emerald-700 text-right">
                      {fixedQuota} dias fixos × {formatCurrency(effectiveUnitValue)} = {formatCurrency(fixedMonthlyValue)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs text-gray-500">
                    <span>Previsto na agenda ({getMonthName(targetMonth)})</span>
                    <span>
                      {projectedClasses} aulas
                      {projectedClasses > fixedQuota && (
                        <strong className="text-emerald-700"> (+{projectedClasses - fixedQuota} excedentes p/ férias)</strong>
                      )}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between items-center gap-2">
                  <span className="text-gray-600">Planejado ({getMonthName(targetMonth)})</span>
                  <span className="font-bold">
                    {projectedClasses} aulas × {formatCurrency(effectiveUnitValue)}
                  </span>
                </div>
              )}

              {student.priceHistory && student.priceHistory.length > 0 && (
                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                  <span>Valor vigente em {getMonthName(targetMonth)}/{targetYear}</span>
                  <strong className="text-emerald-700">{formatCurrency(effectiveUnitValue)}/sessão</strong>
                </div>
              )}

              {isFixedMonthly && vacationBank && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-900 font-bold text-xs flex items-center gap-1.5">
                      <Palmtree size={14} className="text-emerald-600" /> Caixa de Férias ({targetYear})
                    </span>
                    <span className="text-xs font-bold text-emerald-700">
                      {vacationBank.balance} / {vacationBank.target} aulas disponíveis
                    </span>
                  </div>
                  <p className="text-xs text-gray-600">
                    Excedentes: +{vacationBank.surplusFromMonths} · Anteposições: +{vacationBank.antepositions}
                    {vacationBank.usedInVacation > 0 ? ` · Já usadas: -${vacationBank.usedInVacation}` : ''}
                    {vacationBank.remainingToTarget > 0
                      ? ` · Faltam ${vacationBank.remainingToTarget} anteposição(ões) para meta anual.`
                      : ' · Meta anual de 30 dias atingida.'}
                  </p>

                  <label className="flex items-center gap-2 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={isVacationMonth}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsVacationMonth(checked);
                        if (checked) {
                          const suggested = detectedVacationForMonth.sessions > 0
                            ? detectedVacationForMonth.sessions
                            : vacationBank.quota;
                          setVacationBankSessionsUsed(Math.min(vacationBank.balance, suggested));
                        } else {
                          setVacationBankSessionsUsed(0);
                        }
                      }}
                      className="w-4 h-4 text-emerald-600 rounded border-emerald-300 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-semibold text-gray-800">
                      Aplicar Férias neste mês {detectedVacationForMonth.periodLabel ? `(${detectedVacationForMonth.periodLabel})` : '(mantém valor fixo)'}
                    </span>
                  </label>

                  {isVacationMonth && (
                    <div className="flex items-center justify-between gap-3 pt-1 border-t border-emerald-200/70">
                      <span className="text-xs text-gray-700">Sessões abatidas do Caixa de Férias:</span>
                      <input
                        type="number"
                        min={0}
                        max={vacationBank.balance}
                        value={vacationBankSessionsUsed}
                        onChange={(e) => setVacationBankSessionsUsed(Math.min(vacationBank.balance, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                        className="w-20 px-2 py-1 bg-white border border-emerald-300 rounded text-right text-xs font-bold text-emerald-800"
                      />
                    </div>
                  )}
                </div>
              )}
              
              <div className="flex justify-between items-center py-2 border-t border-dashed">
                 <span className="text-gray-600">(-) Desconto Manual (Aulas)</span>
                 <div className="relative w-24">
                    <input 
                        type="number" 
                        value={discountSessions}
                        onChange={e => setDiscountSessions(e.target.value)}
                        className="w-full px-2 py-1 bg-gray-50 border border-gray-200 rounded focus:ring-1 focus:ring-emerald-500 text-right font-medium"
                        placeholder="0"
                    />
                 </div>
              </div>

              {student.balance > 0 && (
                <div className="flex justify-between items-center py-2 border-t border-dashed">
                  <div className="flex flex-col">
                    <span className="text-gray-600">(-) Usar Saldo Acumulado</span>
                    <span className="text-xs text-emerald-600 font-bold">Disponível: {student.balance} aulas</span>
                  </div>
                  <div className="relative w-24">
                    <input 
                        type="number" 
                        max={student.balance}
                        min={0}
                        value={balanceSessionsUsed}
                        onChange={e => setBalanceSessionsUsed(Math.min(student.balance, Math.max(0, parseInt(e.target.value) || 0)))}
                        className="w-full px-2 py-1 bg-emerald-50 border border-emerald-200 rounded focus:ring-1 focus:ring-emerald-500 text-right font-bold text-emerald-700"
                        placeholder="0"
                    />
                  </div>
                </div>
              )}

              {previousMonthFjDates.length > 0 && (
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 mt-2">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-blue-800 font-bold text-xs uppercase flex items-center gap-1">
                      <CheckCircle size={12} /> Crédito por Falta Justificada
                    </span>
                    <span className="text-blue-600 font-bold">{previousMonthFjDates.length} aulas</span>
                  </div>
                  <p className="text-xs text-blue-600 mb-2">
                    Referente a {getMonthName(targetMonth - 1 < 0 ? 11 : targetMonth - 1)}/{targetMonth - 1 < 0 ? targetYear - 1 : targetYear}
                  </p>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={applyFjCredit}
                      onChange={(e) => setApplyFjCredit(e.target.checked)}
                      className="w-4 h-4 text-blue-600 rounded border-blue-300 focus:ring-blue-500"
                    />
                    <span className="text-sm text-blue-800 font-medium">Abater na fatura de {getMonthName(targetMonth)}</span>
                  </label>
                </div>
              )}

              <div className="flex justify-between items-center bg-gray-50 p-3 rounded-lg mt-2">
                 <span>Aulas a Cobrar</span>
                 <span className="font-bold text-lg">{finalSessionsToPay}</span>
              </div>

              {totalDeducted > 0 && (
                  <div className="mt-4 border-t border-dashed pt-4">
                      <div className="flex justify-between items-center mb-2">
                          <label className="block text-sm font-medium text-gray-700">Escolha os dias para abater</label>
                          <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded">
                              {manuallyAbatedDates.length} / {totalDeducted} selecionados
                          </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                          {projectedDatesList.map((d, i) => {
                              const dateStr = d.toISOString();
                              const isSelected = manuallyAbatedDates.includes(dateStr);
                              const isDisabled = !isSelected && manuallyAbatedDates.length >= totalDeducted;
                              
                              return (
                                  <button
                                      key={i}
                                      onClick={() => toggleAbatedDate(dateStr)}
                                      disabled={isDisabled}
                                      className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold transition-colors
                                          ${isSelected 
                                              ? 'bg-red-100 text-red-600 border-2 border-red-500 line-through decoration-red-500' 
                                              : isDisabled
                                                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                                  : 'bg-white text-gray-700 border border-gray-300 hover:border-emerald-500 hover:text-emerald-600'
                                          }
                                      `}
                                  >
                                      {d.getDate().toString().padStart(2, '0')}
                                  </button>
                              );
                          })}
                      </div>
                      {manuallyAbatedDates.length < totalDeducted && (
                          <p className="text-xs text-amber-600 mt-2">
                              Selecione mais {totalDeducted - manuallyAbatedDates.length} dia(s) para abater.
                          </p>
                      )}
                  </div>
              )}

              <div className="mt-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">Observações (Opcional)</label>
                <textarea 
                  value={observation}
                  onChange={(e) => setObservation(e.target.value)}
                  placeholder="Informações extras que aparecerão no relatório..."
                  className="w-full p-3 bg-gray-50 rounded-lg border border-gray-200 focus:ring-emerald-500 focus:border-emerald-500 min-h-[80px] text-sm"
                />
              </div>
            </div>
          </div>

          {/* Real Preview */}
          <div className="bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
             {/* Preview Header */}
             <div className="bg-gray-100 p-3 border-b border-gray-200 flex items-center justify-between">
                <div className="flex items-center gap-2 text-gray-500">
                   <Eye size={16} />
                   <span className="text-xs font-bold uppercase tracking-wider">Pré-visualização do Relatório</span>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={generatePDF}
                    className="bg-white border border-gray-300 text-gray-700 text-xs px-3 py-2 rounded-lg hover:bg-gray-50 font-bold flex items-center gap-1"
                  >
                    <Download size={14} /> Baixar PDF
                  </button>
                  {editingTransactionId && (
                      <button 
                        onClick={handleCancelEdit}
                        className="bg-red-50 border border-red-200 text-red-600 text-xs px-3 py-2 rounded-lg hover:bg-red-100 font-bold flex items-center gap-1"
                      >
                        <X size={14} /> Cancelar
                      </button>
                  )}
                  <button 
                    onClick={handleLaunchToFinance}
                    className="bg-emerald-600 text-white text-xs px-3 py-2 rounded-lg hover:bg-emerald-700 font-bold flex items-center gap-1 shadow-lg shadow-emerald-200"
                  >
                    {editingTransactionId ? (
                        <>
                            <Save size={14} /> Atualizar Fatura
                        </>
                    ) : (
                        <>
                            <CheckCircle size={14} /> Lançar no Financeiro
                        </>
                    )}
                  </button>
                </div>
             </div>

             {/* HTML Preview of the Report */}
             <div className="p-4 sm:p-8 bg-white text-gray-800 font-sans text-sm border-b border-gray-100 overflow-x-hidden">
                {/* Header */}
                <div className="bg-emerald-500 -mx-4 sm:-mx-8 -mt-4 sm:-mt-8 px-4 sm:px-8 py-6 mb-6 text-white flex flex-col sm:flex-row justify-between items-start gap-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold">Relatório Mensal de Treino</h1>
                    <p className="opacity-90 text-sm">Acompanhamento Financeiro</p>
                  </div>
                  <div className="text-left sm:text-right flex flex-col items-start sm:items-end w-full sm:w-auto">
                    {trainer.logo && (
                        <img src={trainer.logo} alt="Logo" className="h-10 mb-2 object-contain bg-white rounded p-1" onError={(e) => e.currentTarget.style.display = 'none'} />
                    )}
                    <p className="font-bold text-lg">{trainer.name}</p>
                    {trainer.cref && <p className="text-xs opacity-75">CREF: {trainer.cref}</p>}
                  </div>
                </div>

                {/* Client Info */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 border-b pb-4 gap-4">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-gray-900">{student.name}</h2>
                    <p className="text-gray-500 text-xs uppercase">Aluno(a)</p>
                  </div>
                  <div className="text-left sm:text-right">
                    <h2 className="text-lg sm:text-xl font-bold text-emerald-600">{getMonthName(targetMonth)} {targetYear}</h2>
                    <p className="text-gray-500 text-xs uppercase">Período de Referência</p>
                  </div>
                </div>

                {/* Projected Days */}
                <div className="mb-6">
                  <p className="text-xs font-bold text-gray-500 uppercase mb-1">Dias de Treino:</p>
                  <p className="text-gray-700 leading-relaxed">
                    {projectedDatesList.map((d, i) => {
                        const isAbated = manuallyAbatedDates.includes(d.toISOString());
                        return (
                            <React.Fragment key={i}>
                                <span className={isAbated ? "text-red-500 line-through decoration-red-500 font-bold" : ""}>
                                    {d.getDate().toString().padStart(2, '0')}
                                </span>
                                {i < projectedDatesList.length - 1 && <span className="mr-2 text-gray-700">, </span>}
                            </React.Fragment>
                        );
                    })}
                  </p>
                </div>

                {/* Billing Table */}
                <div className="overflow-x-auto mb-8">
                  <table className="w-full min-w-[500px]">
                    <thead>
                      <tr className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                        <th className="p-3 rounded-l-lg">Descrição</th>
                        <th className="p-3">Quantidade</th>
                        <th className="p-3">Valor Unitário</th>
                        <th className="p-3 rounded-r-lg text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-gray-100 tabular-nums">
                        <td className="p-3 font-bold">
                          {isFixedMonthly ? 'Plano Mensal Fixo' : 'Aulas Previstas'}
                        </td>
                        <td className="p-3">{baseBillableClasses} {baseBillableClasses === 1 ? 'sessão' : 'sessões'}</td>
                        <td className="p-3">{formatCurrency(effectiveUnitValue)}</td>
                        <td className="p-3 text-right font-bold text-gray-600">
                          {formatCurrency(isFixedMonthly ? fixedMonthlyValue : projectedClasses * effectiveUnitValue)}
                        </td>
                      </tr>

                      {isFixedMonthly && isVacationMonth && vacationBankSessionsUsed > 0 && (
                        <tr className="border-b border-gray-100 text-emerald-800 bg-emerald-50/40 tabular-nums">
                          <td className="p-3 font-semibold">
                            Caixa de Férias ({detectedVacationForMonth.periodLabel || 'Recesso programado'})
                          </td>
                          <td className="p-3">-{vacationBankSessionsUsed} do caixa anual</td>
                          <td className="p-3 text-xs text-gray-500">Já compensadas</td>
                          <td className="p-3 text-right font-semibold">Incluso no fixo</td>
                        </tr>
                      )}
                      
                      {/* Detailed Abatement Rows */}
                      {manuallyAbatedDates.length > 0 && (
                        <tr className="border-b border-gray-100 text-red-600 bg-red-50/30 tabular-nums">
                          <td className="p-3 font-bold italic">
                            Abatimento: {manuallyAbatedDates.length} {manuallyAbatedDates.length === 1 ? 'sessão' : 'sessões'} (Dias: {manuallyAbatedDates.map(dateStr => new Date(dateStr).getDate().toString().padStart(2, '0')).join(', ')})
                          </td>
                          <td className="p-3">-{manuallyAbatedDates.length} {manuallyAbatedDates.length === 1 ? 'sessão' : 'sessões'}</td>
                          <td className="p-3">{formatCurrency(effectiveUnitValue)}</td>
                          <td className="p-3 text-right font-bold">-{formatCurrency(manuallyAbatedDates.length * effectiveUnitValue)}</td>
                        </tr>
                      )}

                      {/* Fallback if dates not selected but totalDeducted > 0 */}
                      {manuallyAbatedDates.length < totalDeducted && (
                        <tr className="border-b border-gray-100 text-amber-600 bg-amber-50/30 tabular-nums">
                          <td className="p-3 font-bold italic">
                            Outros Abatimentos (Não vinculados a datas)
                          </td>
                          <td className="p-3">-{totalDeducted - manuallyAbatedDates.length} sessões</td>
                          <td className="p-3">{formatCurrency(effectiveUnitValue)}</td>
                          <td className="p-3 text-right font-bold">-{formatCurrency((totalDeducted - manuallyAbatedDates.length) * effectiveUnitValue)}</td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={3} className="p-3 text-right font-bold text-gray-800">TOTAL A PAGAR</td>
                        <td className="p-3 text-right font-bold text-white bg-emerald-500 rounded-lg whitespace-nowrap">{formatCurrency(finalTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Observation Preview */}
                {observation.trim() && (
                  <div className="mb-8 bg-gray-50 border border-gray-200 rounded-lg p-4">
                    <h3 className="text-xs font-bold text-gray-800 uppercase mb-2">Observações:</h3>
                    <p className="text-gray-600 text-sm whitespace-pre-wrap">{observation}</p>
                  </div>
                )}

                {/* History */}
                <div>
                  <h3 className="font-bold text-gray-800 mb-3 border-b pb-2">Histórico de Frequência (Últimos 3 Meses)</h3>
                  {historyData.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm min-w-[400px]">
                        <thead>
                          <tr className="text-left text-gray-500 text-xs uppercase">
                            <th className="pb-2">Mês</th>
                            <th className="pb-2 text-center">Frequência</th>
                            <th className="pb-2 text-right">Aproveitamento</th>
                          </tr>
                        </thead>
                        <tbody>
                          {historyData.map((h, i) => (
                            <tr key={i} className="border-b border-gray-50 last:border-0">
                              <td className="py-2 font-medium">{h.month}</td>
                              <td className="py-2 text-center">{h.freq}</td>
                              <td className="py-2 text-right font-bold text-emerald-600">{h.pct}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-gray-400 text-sm italic">Nenhum registro encontrado.</p>
                  )}

                  {/* Remaining Balance Info */}
                  <div className="mt-6 bg-blue-50 border-l-4 border-blue-400 rounded-r-lg p-4">
                     <h4 className="text-sm font-bold text-blue-800 mb-1">Saldo de Aulas Acumuladas</h4>
                     <p className="text-xs text-blue-700">
                       {(student.balance - balanceSessionsUsed) > 0 ? (
                         <>Neste ciclo, restam <strong>{(student.balance - balanceSessionsUsed)} {((student.balance - balanceSessionsUsed) === 1) ? 'aula' : 'aulas'}</strong> em haver (oriundas de meses anteriores). Esse saldo ficará disponível para reposições ou abatimentos futuros.</>
                       ) : (
                         <>Neste ciclo, não há aulas acumuladas em haver. O saldo atual de reposições é zero.</>
                       )}
                     </p>
                  </div>
                </div>
             </div>
          </div>

        </>
      )}

      {/* Billing History Section */}
      <div className="space-y-4 pt-6 border-t border-gray-200">
         <h3 className="font-bold text-gray-700 flex items-center gap-2">
             <FileText size={20} /> Histórico de Cobranças ({getMonthName(targetMonth)}/{targetYear})
         </h3>
         
         {billingHistory.length === 0 ? (
             <p className="text-center text-gray-400 py-6 bg-gray-50 rounded-xl border border-dashed border-gray-200">Nenhuma cobrança gerada neste mês.</p>
         ) : (
             <div className="space-y-3">
                 {billingHistory.map(tx => (
                     <div key={tx.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col gap-2">
                         <div className="flex justify-between items-start">
                             <div>
                                 <p className="font-bold text-gray-800">{tx.description}</p>
                                 <p className="text-xs text-gray-500">{formatDateBR(tx.date.split('T')[0])}</p>
                             </div>
                             
                             <div className="flex gap-2">
                                 {tx.status === 'pending' && (
                                     <button onClick={() => handleMarkAsPaid(tx)} className="text-gray-400 hover:text-emerald-500" title="Marcar como Pago">
                                         <CheckCircle size={16}/>
                                     </button>
                                 )}
                                 {tx.studentId && (
                                     <>
                                         <button onClick={() => handleSendWhatsApp(tx)} className="text-gray-400 hover:text-green-500" title="Enviar WhatsApp">
                                             <MessageCircle size={16}/>
                                         </button>
                                         <button onClick={() => handleDownloadPDF(tx)} className="text-gray-400 hover:text-emerald-500" title="Baixar PDF do Faturamento">
                                             <Download size={16}/>
                                         </button>
                                     </>
                                 )}
                                 <button onClick={() => openEditModal(tx)} className="text-gray-400 hover:text-blue-500"><Edit2 size={16}/></button>
                                 <button onClick={() => setDeleteId(tx.id)} className="text-gray-400 hover:text-red-500"><Trash2 size={16}/></button>
                             </div>
                         </div>

                         <div className="flex justify-between items-center mt-2">
                             <span className={`px-2 py-0.5 rounded text-xs font-bold ${tx.status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                 {tx.status === 'paid' ? 'Pago' : 'Pendente'}
                             </span>
                             
                             <span className="font-bold text-gray-800">{formatCurrency(tx.amount)}</span>
                         </div>
                     </div>
                 ))}
             </div>
         )}
      </div>

      {/* Edit Modal */}
      {isEditModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
                <div className="flex justify-between items-center border-b pb-2">
                    <h3 className="text-lg font-bold text-gray-800">Editar Cobrança</h3>
                    <button onClick={() => setIsEditModalOpen(false)} className="text-gray-400 hover:text-gray-600"><X size={20}/></button>
                </div>

                <form onSubmit={handleSaveEdit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Descrição</label>
                        <input 
                            value={editDescription}
                            onChange={e => setEditDescription(e.target.value)}
                            className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                            required
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Valor (R$)</label>
                            <input 
                                type="number"
                                step="0.01"
                                value={editAmount}
                                onChange={e => setEditAmount(e.target.value)}
                                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                                required
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Data</label>
                            <input 
                                type="date"
                                value={editDate}
                                onChange={e => setEditDate(e.target.value)}
                                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                                required
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Status</label>
                        <div className="flex gap-2">
                            <button 
                                type="button"
                                onClick={() => setEditStatus('paid')}
                                className={`flex-1 py-2 rounded-lg font-bold text-sm transition-colors ${editStatus === 'paid' ? 'bg-emerald-100 text-emerald-700 border-2 border-emerald-500' : 'bg-gray-50 text-gray-500 border-2 border-transparent hover:bg-gray-100'}`}
                            >
                                Pago
                            </button>
                            <button 
                                type="button"
                                onClick={() => setEditStatus('pending')}
                                className={`flex-1 py-2 rounded-lg font-bold text-sm transition-colors ${editStatus === 'pending' ? 'bg-amber-100 text-amber-700 border-2 border-amber-500' : 'bg-gray-50 text-gray-500 border-2 border-transparent hover:bg-gray-100'}`}
                            >
                                Pendente
                            </button>
                        </div>
                    </div>

                    <button 
                        type="submit"
                        className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl hover:bg-emerald-700 transition-colors mt-4"
                    >
                        Salvar Alterações
                    </button>
                </form>
            </div>
        </div>
      )}

      <ConfirmModal 
        isOpen={!!deleteId}
        title="Excluir Cobrança"
        message="Tem certeza que deseja excluir esta cobrança? Esta ação não pode ser desfeita."
        onConfirm={() => {
            if (deleteId) onDeleteTransaction(deleteId);
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
};

export default BillingView;