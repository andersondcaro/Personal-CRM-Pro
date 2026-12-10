import React, { useState } from 'react';
import { PersonalTrainer } from '../types';
import { api } from '../utils/apiClient';
import { User, Mail, Phone, Award, Save, Image, Search, Upload, Sparkles, Plus, X, Shield, LogOut, KeyRound } from 'lucide-react';

interface ProfileViewProps {
  trainer: PersonalTrainer;
  onUpdateTrainer: (t: PersonalTrainer) => Promise<void>;
  authUsername?: string;
  onUsernameUpdated?: (username: string) => void;
  onLogout?: () => void;
}

const ProfileView: React.FC<ProfileViewProps> = ({
  trainer,
  onUpdateTrainer,
  authUsername,
  onUsernameUpdated,
  onLogout,
}) => {
  const [name, setName] = useState(trainer.name);
  const [email, setEmail] = useState(trainer.email);
  const [phone, setPhone] = useState(trainer.phone);
  const [cref, setCref] = useState(trainer.cref || '');
  const [logo, setLogo] = useState(trainer.logo || '');
  const [saving, setSaving] = useState(false);

  // Access / Security state
  const [loginUsername, setLoginUsername] = useState(authUsername || 'personal');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingAuth, setSavingAuth] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Logo Search & Assistant States
  const [showLogoAssistant, setShowLogoAssistant] = useState(false);
  const [logoAssistantTab, setLogoAssistantTab] = useState<'upload' | 'builder' | 'gallery'>('upload');
  
  // Custom logo builder state
  const [builderInitials, setBuilderInitials] = useState(trainer.name ? trainer.name.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase() : 'PT');
  const [builderBg, setBuilderBg] = useState('#059669'); // emerald-600 default
  const [builderText, setBuilderText] = useState('#ffffff');
  const [builderIcon, setBuilderIcon] = useState('dumbbell');
  
  // Gallery search state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const PRESET_IMAGES = [
    { url: 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=400&auto=format&fit=crop&q=80', tag: 'academia', label: 'Halteres Modernos' },
    { url: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=400&auto=format&fit=crop&q=80', tag: 'foco', label: 'Prancha / Treino' },
    { url: 'https://images.unsplash.com/photo-1518611012118-696072aa579a?w=400&auto=format&fit=crop&q=80', tag: 'foco', label: 'Alongamento' },
    { url: 'https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?w=400&auto=format&fit=crop&q=80', tag: 'corrida', label: 'Pista de Atletismo' },
    { url: 'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=400&auto=format&fit=crop&q=80', tag: 'corrida', label: 'Corrida ao Ar Livre' },
    { url: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=400&auto=format&fit=crop&q=80', tag: 'nutricao', label: 'Refeição Saudável' },
    { url: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?w=400&auto=format&fit=crop&q=80', tag: 'yoga', label: 'Yoga / Meditação' },
    { url: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=400&auto=format&fit=crop&q=80', tag: 'academia', label: 'Ambiente de Academia' },
    { url: 'https://images.unsplash.com/photo-1549576490-b0b4831ef60a?w=400&auto=format&fit=crop&q=80', tag: 'corrida', label: 'Tênis de Corrida' },
    { url: 'https://images.unsplash.com/photo-1599058917212-d750089bc07e?w=400&auto=format&fit=crop&q=80', tag: 'foco', label: 'Treino de Força' },
    { url: 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?w=400&auto=format&fit=crop&q=80', tag: 'foco', label: 'Atleta em Foco' },
    { url: 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=400&q=80', tag: 'academia', label: 'Anilhas de Aço' }
  ];

  const filteredPresets = PRESET_IMAGES.filter(img => {
    const matchesCategory = selectedCategory === 'all' || img.tag === selectedCategory;
    const matchesSearch = searchQuery === '' || img.label.toLowerCase().includes(searchQuery.toLowerCase()) || img.tag.includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setLogo(event.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateLogo = () => {
    let iconSvg = '';
    const strokeColor = builderText;
    if (builderIcon === 'dumbbell') {
      iconSvg = `<path d="M6 12h12" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round"/><path d="M4 8v8M20 8v8" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round"/><path d="M6 10h2v4H6zm10 0h2v4h-2z" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
    } else if (builderIcon === 'trophy') {
      iconSvg = `<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round"/><path d="M4 22h16M10 14.66V17c0 .55-.45 1-1 1H4v2h12v-2h-5v-2.34" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round"/><path d="M12 2a4 4 0 0 0-4 4v5c0 1.5 1.5 3 4 3s4-1.5 4-3V6a4 4 0 0 0-4-4z" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
    } else if (builderIcon === 'target') {
      iconSvg = `<circle cx="12" cy="12" r="10" stroke="${strokeColor}" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="6" stroke="${strokeColor}" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="2" stroke="${strokeColor}" stroke-width="2" fill="none"/>`;
    } else if (builderIcon === 'heart') {
      iconSvg = `<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" stroke="${strokeColor}" stroke-width="2" fill="none"/>`;
    } else if (builderIcon === 'sparkles') {
      iconSvg = `<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" stroke="${strokeColor}" stroke-width="2" fill="none"/>`;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200">
      <rect width="100" height="100" rx="20" fill="${builderBg}" />
      <g transform="translate(38, 20) scale(1.0)">
        ${iconSvg}
      </g>
      <text x="50" y="75" font-family="system-ui, sans-serif" font-size="18" font-weight="900" fill="${builderText}" text-anchor="middle" letter-spacing="1">
        ${builderInitials.toUpperCase()}
      </text>
    </svg>`;
    
    const base64Svg = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    setLogo(base64Svg);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateTrainer({
        ...trainer,
        name,
        email,
        phone,
        cref,
        logo,
      });
      alert('Perfil atualizado com sucesso!');
    } catch (error) {
      console.error('Erro ao salvar perfil:', error);
      alert('Erro ao salvar perfil. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthFeedback(null);
    setSavingAuth(true);
    try {
      const res = await api.changePassword({
        currentPassword,
        newUsername: loginUsername.trim(),
        newPassword: newPassword || undefined,
      });
      setCurrentPassword('');
      setNewPassword('');
      onUsernameUpdated?.(res.username);
      setAuthFeedback({ type: 'ok', text: 'Usuário/senha atualizados com sucesso!' });
    } catch (err: any) {
      setAuthFeedback({ type: 'err', text: err?.message || 'Erro ao atualizar acesso.' });
    } finally {
      setSavingAuth(false);
    }
  };

  return (
    <div className="p-4 space-y-6 max-w-2xl mx-auto">
      <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
        <User className="text-emerald-600" />
        Meu Perfil
      </h2>

      <form onSubmit={handleSubmit} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-500 mb-1">Nome Completo</label>
          <div className="relative">
            <User className="absolute left-3 top-3 text-gray-400" size={18} />
            <input 
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full pl-10 p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
              placeholder="Seu Nome"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-500 mb-1">Email</label>
          <div className="relative">
            <Mail className="absolute left-3 top-3 text-gray-400" size={18} />
            <input 
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full pl-10 p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
              placeholder="seu@email.com"
              type="email"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-500 mb-1">Telefone / WhatsApp</label>
          <div className="relative">
            <Phone className="absolute left-3 top-3 text-gray-400" size={18} />
            <input 
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="w-full pl-10 p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
              placeholder="(00) 00000-0000"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-500 mb-1">CREF (Opcional)</label>
          <div className="relative">
            <Award className="absolute left-3 top-3 text-gray-400" size={18} />
            <input 
              value={cref}
              onChange={e => setCref(e.target.value)}
              className="w-full pl-10 p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500"
              placeholder="000000-G/UF"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-sm font-medium text-gray-500">Logo do Personal (Opcional)</label>
            <button
              type="button"
              onClick={() => setShowLogoAssistant(!showLogoAssistant)}
              className="text-xs text-emerald-600 hover:text-emerald-700 font-bold flex items-center gap-1 transition-colors"
            >
              <Sparkles size={13} />
              {showLogoAssistant ? "Fechar Assistente" : "Buscar ou Criar Logo"}
            </button>
          </div>
          
          <div className="relative mb-2">
            <input 
              value={logo}
              onChange={e => setLogo(e.target.value)}
              className="w-full p-3 bg-gray-50 rounded-lg border-gray-200 focus:ring-emerald-500 focus:border-emerald-500 text-xs"
              placeholder="Cole uma URL ou use o assistente ao lado para gerar/buscar..."
            />
          </div>

          {/* Logo Assistant Drawer/Panel */}
          {showLogoAssistant && (
            <div className="border border-emerald-100 rounded-xl p-4 bg-emerald-50/20 mb-3 animate-fade-in space-y-4">
              <div className="flex border border-emerald-100 rounded-lg overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setLogoAssistantTab('upload')}
                  className={`flex-1 py-1.5 text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 ${
                    logoAssistantTab === 'upload' ? 'bg-emerald-600 text-white shadow-inner' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  <Upload size={12} />
                  Fazer Upload
                </button>
                <button
                  type="button"
                  onClick={() => setLogoAssistantTab('builder')}
                  className={`flex-1 py-1.5 text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 ${
                    logoAssistantTab === 'builder' ? 'bg-emerald-600 text-white shadow-inner' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  <Sparkles size={12} />
                  Gerador de Logo
                </button>
                <button
                  type="button"
                  onClick={() => setLogoAssistantTab('gallery')}
                  className={`flex-1 py-1.5 text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 ${
                    logoAssistantTab === 'gallery' ? 'bg-emerald-600 text-white shadow-inner' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  <Image size={12} />
                  Pesquisar Web
                </button>
              </div>

              {/* 1. Upload Tab */}
              {logoAssistantTab === 'upload' && (
                <div className="space-y-2">
                  <div className="border-2 border-dashed border-emerald-200 hover:border-emerald-400 bg-white rounded-xl p-4 text-center cursor-pointer transition-colors relative">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <Upload className="mx-auto text-emerald-500 mb-2" size={24} />
                    <p className="text-xs font-bold text-gray-700">Selecione uma imagem do seu aparelho</p>
                    <p className="text-[10px] text-gray-400 mt-1">Sua imagem será convertida para base64 e salva localmente.</p>
                  </div>
                </div>
              )}

              {/* 2. Builder Tab */}
              {logoAssistantTab === 'builder' && (
                <div className="space-y-3 bg-white p-3 rounded-xl border border-emerald-50/50">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase">Iniciais do Logo</label>
                      <input
                        value={builderInitials}
                        onChange={e => setBuilderInitials(e.target.value.slice(0, 3))}
                        className="w-full mt-1 p-2 bg-gray-50 rounded border border-gray-200 text-xs font-bold focus:ring-emerald-500"
                        placeholder="Ex: PT"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase">Ícone</label>
                      <select
                        value={builderIcon}
                        onChange={e => setBuilderIcon(e.target.value)}
                        className="w-full mt-1 p-2 bg-gray-50 rounded border border-gray-200 text-xs font-bold focus:ring-emerald-500"
                      >
                        <option value="dumbbell">Halter / Peso</option>
                        <option value="trophy">Troféu</option>
                        <option value="target">Alvo / Objetivo</option>
                        <option value="heart">Coração / Saúde</option>
                        <option value="sparkles">Estrela / Brilho</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Cores da Identidade</label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'Esmeralda', bg: '#059669', text: '#ffffff' },
                        { label: 'Indigo', bg: '#4f46e5', text: '#ffffff' },
                        { label: 'Slate Escuro', bg: '#1e293b', text: '#ffffff' },
                        { label: 'Preto Luxo', bg: '#111827', text: '#ffffff' },
                        { label: 'Ouro Real', bg: '#d97706', text: '#ffffff' },
                        { label: 'Rosa Ativo', bg: '#db2777', text: '#ffffff' },
                        { label: 'Vibrante Azul', bg: '#0284c7', text: '#ffffff' },
                      ].map((palette) => (
                        <button
                          key={palette.label}
                          type="button"
                          onClick={() => {
                            setBuilderBg(palette.bg);
                            setBuilderText(palette.text);
                          }}
                          className={`px-2 py-1 text-[10px] rounded font-bold border transition-all ${
                            builderBg === palette.bg ? 'border-emerald-600 scale-105 shadow-sm' : 'border-gray-200 opacity-80'
                          }`}
                          style={{ backgroundColor: palette.bg, color: palette.text }}
                        >
                          {palette.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateLogo}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Sparkles size={12} />
                    Gerar Logo Profissional
                  </button>
                </div>
              )}

              {/* 3. Gallery Tab */}
              {logoAssistantTab === 'gallery' && (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 text-gray-400" size={14} />
                    <input
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Pesquisar por halter, foco, corrida, etc..."
                      className="w-full pl-9 p-2 bg-white rounded-lg border border-gray-200 text-xs focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>

                  {/* Category Pill Filters */}
                  <div className="flex flex-wrap gap-1">
                    {[
                      { id: 'all', label: 'Tudo' },
                      { id: 'academia', label: 'Academia' },
                      { id: 'foco', label: 'Treino' },
                      { id: 'corrida', label: 'Corrida' },
                      { id: 'nutricao', label: 'Saúde' },
                    ].map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                          selectedCategory === cat.id ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {/* Grid layout */}
                  <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                    {filteredPresets.map((img, idx) => (
                      <div
                        key={idx}
                        onClick={() => setLogo(img.url)}
                        className="cursor-pointer group relative rounded-lg overflow-hidden border border-gray-200 hover:border-emerald-500 transition-all bg-white"
                      >
                        <img src={img.url} alt={img.label} className="w-full h-14 object-cover" />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Plus size={14} className="text-white" />
                        </div>
                        <div className="p-1 bg-white border-t border-gray-100">
                          <p className="text-[8px] font-bold text-gray-500 truncate">{img.label}</p>
                        </div>
                      </div>
                    ))}
                    {filteredPresets.length === 0 && (
                      <div className="col-span-3 text-center py-4 text-xs text-gray-400">
                        Nenhum logo encontrado para sua busca.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {logo && (
            <div className="mt-2 flex items-center justify-between border border-gray-100 rounded-xl p-3 bg-white shadow-sm">
              <div className="flex items-center gap-3">
                <img 
                  src={logo} 
                  alt="Logo Preview" 
                  className="h-12 w-12 object-contain bg-gray-50 border border-gray-200 rounded-lg p-1" 
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }} 
                />
                <div>
                  <p className="text-xs font-bold text-gray-700">Logo ativo</p>
                  <p className="text-[10px] text-gray-400">Pronto para relatórios e PDFs</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLogo('')}
                className="p-1 text-gray-400 hover:text-red-500 rounded hover:bg-red-50 transition-colors"
                title="Remover Logo"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        <button 
          type="submit" 
          disabled={saving}
          className={`w-full py-3 rounded-xl font-bold transition-colors flex items-center justify-center gap-2 shadow-lg ${saving ? 'bg-gray-400 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200'}`}
        >
          {saving ? 'Salvando...' : <><Save size={20} /> Salvar Alterações</>}
        </button>
      </form>

      <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-sm text-blue-700">
        <p>Essas informações serão utilizadas para personalizar os relatórios e faturas gerados para seus alunos.</p>
      </div>

      {/* Segurança e Acesso (Login) */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <Shield className="text-emerald-600" size={20} />
            Acesso e Segurança (Login)
          </h3>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut size={14} />
              Sair
            </button>
          )}
        </div>

        {authFeedback && (
          <div
            className={`text-xs font-medium px-3 py-2.5 rounded-lg border ${
              authFeedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {authFeedback.text}
          </div>
        )}

        <form onSubmit={handleChangeCredentials} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Usuário de Login</label>
            <input
              type="text"
              value={loginUsername}
              onChange={(e) => setLoginUsername(e.target.value)}
              className="w-full p-2.5 bg-gray-50 rounded-lg border border-gray-200 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Senha Atual</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Digite sua senha atual para confirmar"
              className="w-full p-2.5 bg-gray-50 rounded-lg border border-gray-200 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Nova Senha (opcional, deixe em branco para manter)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mínimo 4 caracteres"
              className="w-full p-2.5 bg-gray-50 rounded-lg border border-gray-200 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingAuth}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:bg-gray-400 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <KeyRound size={16} />
            {savingAuth ? 'Atualizando...' : 'Atualizar Acesso'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ProfileView;
