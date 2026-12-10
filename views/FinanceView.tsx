import React, { useState, useMemo } from 'react';
import { Expense, Student, PersonalTrainer } from '../types';
import { Plus, Edit2, Trash2, X, Check, TrendingUp, TrendingDown, Calendar, DollarSign, Repeat, ChevronLeft, ChevronRight, Download, MessageCircle, Zap, Camera, Loader2 } from 'lucide-react';
import { formatCurrency, getMonthName } from '../utils/dateUtils';
import { getDefaultFixedQuota, getStudentFixedMonthlyValue } from '../utils/vacationBank';
import { getStudentSessionValueForMonth } from '../utils/pricing';
import { generateUUID } from '../utils/uuid';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { ConfirmModal } from '../components/ConfirmModal';
import { generateBillingPDF } from '../utils/pdfGenerator';
import { analyzeReceiptImage } from '../utils/aiReceiptParser';

interface FinanceViewProps {
  expenses: Expense[];
  onAddTransaction: (expense: Expense) => void;
  onUpdateTransaction: (id: string, updates: Partial<Expense>) => void;
  onDeleteTransaction: (id: string) => void;
  students: Student[];
  trainer: PersonalTrainer;
}

const FinanceView: React.FC<FinanceViewProps> = ({ expenses, onAddTransaction, onUpdateTransaction, onDeleteTransaction, students, trainer }) => {
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Form State
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [isRecurring, setIsRecurring] = useState(false);
  const [status, setStatus] = useState<'pending' | 'paid'>('paid');

  const currentMonth = selectedDate.getMonth();
  const currentYear = selectedDate.getFullYear();

  // --- Helpers ---

  const getExpensesForMonth = (month: number, year: number) => {
    return expenses.filter(e => {
      const eDate = new Date(e.date);
      const eMonth = eDate.getMonth();
      const eYear = eDate.getFullYear();

      if (e.isRecurring) {
        // Recurring: Show if start date is before or in this month
        // Simple check: eDate <= end of this month
        const endOfMonth = new Date(year, month + 1, 0);
        return eDate <= endOfMonth;
      } else {
        // Normal: Exact match
        return eMonth === month && eYear === year;
      }
    }).map(e => {
        // If recurring, project the date to the current view month
        if (e.isRecurring) {
            const day = new Date(e.date).getDate();
            // Handle edge case: if day > days in month (e.g. 31st in Feb), use last day of month
            const daysInMonth = new Date(year, month + 1, 0).getDate();
            const projectedDay = Math.min(day, daysInMonth);
            const projectedDate = new Date(year, month, projectedDay);
            return { ...e, date: projectedDate.toISOString().split('T')[0] };
        }
        return e;
    }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  };

  const currentMonthExpenses = useMemo(() => getExpensesForMonth(currentMonth, currentYear), [expenses, currentMonth, currentYear]);

  const totalIncome = currentMonthExpenses.filter(e => e.type === 'income').reduce((acc, e) => acc + e.amount, 0);
  const totalExpense = currentMonthExpenses.filter(e => e.type === 'expense').reduce((acc, e) => acc + e.amount, 0);
  const balance = totalIncome - totalExpense;

  // --- Chart Data (5 Months) ---
  const chartData = useMemo(() => {
    const data = [];
    for (let i = -2; i <= 2; i++) {
        const d = new Date(currentYear, currentMonth + i, 1);
        const m = d.getMonth();
        const y = d.getFullYear();
        const monthExpenses = getExpensesForMonth(m, y);
        
        const inc = monthExpenses.filter(e => e.type === 'income').reduce((acc, e) => acc + e.amount, 0);
        const exp = monthExpenses.filter(e => e.type === 'expense').reduce((acc, e) => acc + e.amount, 0);
        
        data.push({
            name: `${getMonthName(m).slice(0, 3)}/${y.toString().slice(2)}`,
            Entradas: inc,
            Saídas: exp,
            Saldo: inc - exp
        });
    }
    return data;
  }, [expenses, currentMonth, currentYear]);

  // --- Handlers ---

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

  const handleMarkAsPaid = (expense: Expense) => {
      onUpdateTransaction(expense.id, { status: 'paid' });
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

  const handlePrevMonth = () => {
    setSelectedDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const handleNextMonth = () => {
    setSelectedDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const handleQuickPresetClick = (descriptionPreset: string) => {
    setEditingExpense(null);
    setDescription(descriptionPreset);
    setAmount('');
    setDate(new Date().toISOString().split('T')[0]);
    setType('expense');
    setIsRecurring(false);
    setStatus('paid');
    setIsModalOpen(true);
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!trainer.geminiApiKey) {
        alert("Chave de API não configurada. Por favor, configure sua chave de API do Gemini no Perfil para usar o escaneamento de recibos por IA.");
        return;
    }

    setIsScanning(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
        const base64String = reader.result as string;
        try {
            const extracted = await analyzeReceiptImage(trainer, base64String);
            
            setEditingExpense(null);
            setDescription(extracted.description || "Despesa Recibo");
            setAmount(extracted.amount ? extracted.amount.toString() : '');
            setDate(extracted.date || new Date().toISOString().split('T')[0]);
            setType('expense');
            setIsRecurring(false);
            setStatus('paid');
            setIsModalOpen(true);
        } catch (err: any) {
            console.error(err);
            alert("Erro ao analisar o recibo: " + (err.message || err));
        } finally {
            setIsScanning(false);
            e.target.value = '';
        }
    };
    reader.readAsDataURL(file);
  };

  const openAddModal = () => {
    setEditingExpense(null);
    setDescription('');
    setAmount('');
    setDate(new Date().toISOString().split('T')[0]);
    setType('expense');
    setIsRecurring(false);
    setStatus('paid');
    setIsModalOpen(true);
  };

  const openEditModal = (expense: Expense) => {
    setEditingExpense(expense);
    setDescription(expense.description);
    setAmount(expense.amount.toString());
    // Use original date for editing
    setDate(expense.date); 
    setType(expense.type);
    setIsRecurring(expense.isRecurring || false);
    setStatus(expense.status);
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description || !amount || !date) return;

    const expenseData: Expense = {
        id: editingExpense ? editingExpense.id : generateUUID(),
        description,
        amount: parseFloat(amount),
        date,
        type,
        status,
        isRecurring
    };

    if (editingExpense) {
        onUpdateTransaction(editingExpense.id, expenseData);
    } else {
        onAddTransaction(expenseData);
    }
    setIsModalOpen(false);
  };

  return (
    <div className="p-4 space-y-6">
      {/* Header */}
      <header className="flex items-center justify-between bg-white p-4 rounded-2xl shadow-sm border border-gray-100">
        <button onClick={handlePrevMonth} className="p-2 hover:bg-gray-100 rounded-full text-gray-600">
            <ChevronLeft size={24} />
        </button>
        <div className="text-center">
            <h2 className="text-xl font-bold text-gray-800 capitalize">{getMonthName(currentMonth)} {currentYear}</h2>
            <p className={`text-sm font-bold ${balance >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                Saldo: {formatCurrency(balance)}
            </p>
        </div>
        <button onClick={handleNextMonth} className="p-2 hover:bg-gray-100 rounded-full text-gray-600">
            <ChevronRight size={24} />
        </button>
      </header>

      {/* Chart Dashboard */}
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100">
        <h3 className="text-sm font-bold text-gray-500 uppercase mb-4">Visão Geral (5 Meses)</h3>
        <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 10, fill: '#9ca3af'}} />
                <YAxis axisLine={false} tickLine={false} tick={{fontSize: 10, fill: '#9ca3af'}} tickFormatter={(val) => `R$${val}`} />
                <Tooltip 
                    cursor={{fill: '#f9fafb'}}
                    contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}}
                />
                <Legend iconType="circle" wrapperStyle={{fontSize: '12px', paddingTop: '10px'}} />
                <Bar dataKey="Entradas" fill="#10b981" radius={[4, 4, 0, 0]} barSize={20} />
                <Bar dataKey="Saídas" fill="#ef4444" radius={[4, 4, 0, 0]} barSize={20} />
            </BarChart>
        </ResponsiveContainer>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-100 flex flex-col">
            <div className="flex items-center gap-2 text-emerald-700 mb-1">
                <TrendingUp size={16} />
                <span className="text-xs font-bold uppercase">Entradas</span>
            </div>
            <span className="text-xl font-bold text-emerald-800">{formatCurrency(totalIncome)}</span>
        </div>
        <div className="bg-red-50 p-4 rounded-xl border border-red-100 flex flex-col">
            <div className="flex items-center gap-2 text-red-700 mb-1">
                <TrendingDown size={16} />
                <span className="text-xs font-bold uppercase">Saídas</span>
            </div>
            <span className="text-xl font-bold text-red-800">{formatCurrency(totalExpense)}</span>
        </div>
      </div>

      {/* Expenses List */}
      <div className="space-y-3">
        <div className="flex justify-between items-center">
            <h3 className="font-bold text-gray-700 flex items-center gap-2">
                <DollarSign size={20} /> Lançamentos
            </h3>
            <button 
                onClick={openAddModal}
                className="bg-gray-900 text-white px-3 py-1.5 rounded-lg text-sm font-bold flex items-center gap-1 hover:bg-gray-800 transition-colors"
            >
                <Plus size={16} /> Novo
            </button>
        </div>

        {currentMonthExpenses.length === 0 ? (
            <div className="text-center py-10 text-gray-400 bg-gray-50 rounded-xl border border-gray-100 border-dashed">
                <p>Nenhum lançamento neste mês.</p>
            </div>
        ) : (
            currentMonthExpenses.map(expense => (
                <div key={expense.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex justify-between items-center group">
                    <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center ${expense.type === 'income' ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-600'}`}>
                            {expense.type === 'income' ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                        </div>
                        <div>
                            <p className="font-bold text-gray-800">{expense.description}</p>
                            <div className="flex items-center gap-2 text-xs text-gray-500">
                                <span className="flex items-center gap-1">
                                    <Calendar size={10} /> {new Date(expense.date).toLocaleDateString('pt-BR')}
                                </span>
                                {expense.isRecurring && (
                                    <span className="flex items-center gap-1 bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded font-bold">
                                        <Repeat size={10} /> Mensal
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="text-right">
                        <p className={`font-bold ${expense.type === 'income' ? 'text-emerald-600' : 'text-red-600'}`}>
                            {expense.type === 'income' ? '+' : '-'}{formatCurrency(expense.amount)}
                        </p>
                        <div className="flex justify-end gap-2 mt-2">
                            {expense.status === 'pending' && (
                                <button onClick={() => handleMarkAsPaid(expense)} className="text-gray-400 hover:text-emerald-500" title="Marcar como Pago">
                                    <Check size={18} />
                                </button>
                            )}
                            {expense.studentId && (
                                <>
                                    <button onClick={() => handleSendWhatsApp(expense)} className="text-gray-400 hover:text-green-500" title="Enviar WhatsApp">
                                        <MessageCircle size={18} />
                                    </button>
                                    <button onClick={() => handleDownloadPDF(expense)} className="text-gray-400 hover:text-emerald-500" title="Baixar PDF do Faturamento">
                                        <Download size={18} />
                                    </button>
                                </>
                            )}
                            <button onClick={() => openEditModal(expense)} className="text-gray-400 hover:text-blue-500"><Edit2 size={18} /></button>
                            <button onClick={() => setDeleteId(expense.id)} className="text-gray-400 hover:text-red-500"><Trash2 size={18} /></button>
                        </div>
                    </div>
                </div>
            ))
        )}
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
                <div className="flex justify-between items-center border-b pb-2">
                    <h3 className="text-lg font-bold text-gray-800">{editingExpense ? 'Editar Lançamento' : 'Novo Lançamento'}</h3>
                    <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600"><X size={20}/></button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Descrição</label>
                        <input 
                            value={description}
                            onChange={e => setDescription(e.target.value)}
                            className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                            placeholder="Ex: Aluguel, Mensalidade..."
                            required
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Valor (R$)</label>
                            <input 
                                type="number"
                                step="0.01"
                                value={amount}
                                onChange={e => setAmount(e.target.value)}
                                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                                placeholder="0.00"
                                required
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Data</label>
                            <input 
                                type="date"
                                value={date}
                                onChange={e => setDate(e.target.value)}
                                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                                required
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Tipo</label>
                            <div className="flex bg-gray-100 p-1 rounded-lg">
                                <button
                                    type="button"
                                    onClick={() => setType('income')}
                                    className={`flex-1 py-2 rounded-md text-xs font-bold transition-all ${type === 'income' ? 'bg-white text-emerald-600 shadow-sm' : 'text-gray-500'}`}
                                >
                                    Entrada
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setType('expense')}
                                    className={`flex-1 py-2 rounded-md text-xs font-bold transition-all ${type === 'expense' ? 'bg-white text-red-600 shadow-sm' : 'text-gray-500'}`}
                                >
                                    Saída
                                </button>
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Status</label>
                            <select 
                                value={status}
                                onChange={(e) => setStatus(e.target.value as 'paid' | 'pending')}
                                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                            >
                                <option value="paid">Realizado</option>
                                <option value="pending">Pendente</option>
                            </select>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg border border-blue-100 cursor-pointer" onClick={() => setIsRecurring(!isRecurring)}>
                        <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${isRecurring ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-300'}`}>
                            {isRecurring && <Check size={14} />}
                        </div>
                        <div>
                            <p className="text-sm font-bold text-blue-800">Repetir Mensalmente</p>
                            <p className="text-xs text-blue-600">O lançamento aparecerá em todos os meses futuros.</p>
                        </div>
                    </div>

                    <button type="submit" className="w-full bg-gray-900 text-white py-3 rounded-xl font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-2">
                        <Check size={20} /> Salvar Lançamento
                    </button>
                </form>
            </div>
        </div>
      )}

      <ConfirmModal 
        isOpen={!!deleteId}
        title="Excluir Lançamento"
        message="Tem certeza que deseja excluir este lançamento? Esta ação não pode ser desfeita."
        onConfirm={() => {
            if (deleteId) onDeleteTransaction(deleteId);
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
};

export default FinanceView;
