import React, { useState, useMemo } from 'react';
import { Expense } from '../types';
import { formatCurrency, formatDateBR } from '../utils/dateUtils';
import { TrendingDown, Plus, Trash2, Calendar } from 'lucide-react';
import { generateUUID } from '../utils/uuid';
import { ConfirmModal } from '../components/ConfirmModal';

interface ExpensesViewProps {
  expenses: Expense[];
  onAddTransaction: (t: Expense) => void;
  onUpdateTransaction: (id: string, updates: Partial<Expense>) => void;
  onDeleteTransaction: (id: string) => void;
}

const ExpensesView: React.FC<ExpensesViewProps> = ({ expenses, onAddTransaction, onUpdateTransaction, onDeleteTransaction }) => {
  const [showForm, setShowForm] = useState(false);
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc || !amount) return;
    onAddTransaction({
      id: generateUUID(),
      description: desc,
      amount: parseFloat(amount),
      date: new Date(date).toISOString(),
      type: 'expense',
      status: 'paid'
    });
    setDesc('');
    setAmount('');
    setDate(new Date().toISOString().split('T')[0]);
    setShowForm(false);
  };

  const expenseList = useMemo(() => 
    expenses
      .filter(e => e.type === 'expense')
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()), 
  [expenses]);

  const totalExpense = useMemo(() => 
    expenseList.reduce((acc, curr) => acc + curr.amount, 0), 
  [expenseList]);

  return (
    <div className="p-4 space-y-6">
      <header className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-800">Despesas</h2>
        <button 
          onClick={() => setShowForm(!showForm)}
          className="bg-red-600 text-white p-2 rounded-lg hover:bg-red-700 transition-colors shadow-lg shadow-red-200"
        >
          <Plus size={24} />
        </button>
      </header>

      {/* Summary Card */}
      <div className="bg-gradient-to-r from-red-500 to-orange-600 p-6 rounded-2xl shadow-lg text-white">
        <div className="flex items-center gap-2 mb-1 opacity-90">
          <TrendingDown size={20} />
          <span className="text-sm font-bold uppercase">Total Despesas</span>
        </div>
        <p className="text-3xl font-bold">{formatCurrency(totalExpense)}</p>
      </div>

      {/* Add Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white p-4 rounded-xl shadow-lg border border-red-100 animate-in fade-in slide-in-from-top-4 space-y-3">
          <h3 className="font-bold text-red-800 mb-2">Nova Despesa</h3>
          
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase">Descrição</label>
            <input 
              placeholder="Ex: Aluguel, Equipamentos..." 
              value={desc}
              onChange={e => setDesc(e.target.value)}
              className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-red-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
                <label className="text-xs font-bold text-gray-500 uppercase">Valor (R$)</label>
                <input 
                type="number"
                placeholder="0,00" 
                value={amount}
                onChange={e => setAmount(e.target.value)}
                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-red-500 outline-none"
                />
            </div>
            <div>
                <label className="text-xs font-bold text-gray-500 uppercase">Data</label>
                <input 
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full p-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-red-500 outline-none"
                />
            </div>
          </div>

          <button type="submit" className="w-full bg-red-600 text-white py-3 rounded-xl font-bold hover:bg-red-700 transition-colors shadow-md">
            Salvar Despesa
          </button>
        </form>
      )}

      {/* Expense List */}
      <div className="space-y-3">
        <h3 className="font-bold text-gray-700 flex items-center gap-2">
            <Calendar size={18} /> Histórico
        </h3>
        
        {expenseList.length === 0 ? (
            <div className="text-center py-10 text-gray-400 bg-white rounded-xl border border-dashed border-gray-200">
                <p>Nenhuma despesa registrada.</p>
            </div>
        ) : (
            expenseList.map(exp => (
            <div key={exp.id} className="flex justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-gray-100 group">
                <div>
                <div className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-red-500" />
                    <span className="font-bold text-gray-800">{exp.description}</span>
                </div>
                <span className="text-xs text-gray-400 ml-5">{formatDateBR(exp.date.split('T')[0])}</span>
                </div>
                <div className="flex items-center gap-3">
                <span className="font-mono font-bold text-red-600">
                    -{formatCurrency(exp.amount)}
                </span>
                <button 
                    onClick={() => setDeleteId(exp.id)}
                    className="p-2 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                >
                    <Trash2 size={16} />
                </button>
                </div>
            </div>
            ))
        )}
      </div>

      <ConfirmModal 
        isOpen={!!deleteId}
        title="Excluir Despesa"
        message="Tem certeza que deseja excluir esta despesa? Esta ação não pode ser desfeita."
        onConfirm={() => {
            if (deleteId) onDeleteTransaction(deleteId);
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
};

export default ExpensesView;
