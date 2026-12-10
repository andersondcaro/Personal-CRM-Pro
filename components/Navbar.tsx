import React from 'react';
import { Clock, DollarSign, Users, Calculator, User, LayoutDashboard } from 'lucide-react';

type View = 'dashboard' | 'schedule' | 'billing' | 'finance' | 'students' | 'profile';

interface NavbarProps {
  current: View;
  onChange: (view: View) => void;
}

const Navbar: React.FC<NavbarProps> = ({ current, onChange }) => {
  const navItems = [
    { id: 'dashboard', label: 'Dash', icon: LayoutDashboard },
    { id: 'schedule', label: 'Horários', icon: Clock },
    { id: 'billing', label: 'Cobrança', icon: Calculator },
    { id: 'finance', label: 'Finan', icon: DollarSign },
    { id: 'students', label: 'Alunos', icon: Users },
    { id: 'profile', label: 'Perfil', icon: User },
  ];

  return (
    <nav className="fixed bottom-0 w-full bg-white border-t border-slate-200 z-50 safe-area-pb">
      <div className="flex justify-around items-center h-16 max-w-5xl mx-auto px-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = current === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id as View)}
              className={`flex flex-col items-center justify-center flex-1 min-w-0 h-full transition-colors duration-150 cursor-pointer ${
                isActive ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <Icon size={21} strokeWidth={isActive ? 2.4 : 1.8} />
              <span className="text-[10px] mt-1 font-medium whitespace-nowrap truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default Navbar;
