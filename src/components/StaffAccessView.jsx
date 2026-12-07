import React, { useState } from 'react';
import {
  ShieldCheck,
  Mail,
  Lock,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  UserCheck
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LogoN from './LogoN';

export default function StaffAccessView() {
  const {
    session,
    loading,
    authError,
    sendStaffMagicLink,
    loginStaffWithPassword,
    promoteCurrentSessionToStaff
  } = useAuth();

  const [authMode, setAuthMode] = useState('magic'); // 'magic' | 'password'
  const [email, setEmail] = useState(session?.user?.email || '');
  const [password, setPassword] = useState('');
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const displayedError = errorMsg || authError || '';

  const handleMagicLinkSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim()) {
      setErrorMsg('Inserisci la tua email per ricevere il Link di Accesso Staff.');
      return;
    }
    const res = await sendStaffMagicLink(email.trim());
    if (!res.success) {
      setErrorMsg(res.error || "Errore durante l'invio del link di accesso.");
      return;
    }
    setMagicLinkSent(true);
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const res = await loginStaffWithPassword(email.trim(), password);
    if (!res.success) {
      setErrorMsg(res.error || 'Credenziali non valide o accesso non riuscito.');
    }
  };

  const handlePromoteActiveSession = async () => {
    setErrorMsg('');
    const res = await promoteCurrentSessionToStaff();
    if (!res.success) {
      setErrorMsg(res.error || 'Impossibile completare la promozione a Operatore.');
    }
  };

  return (
    <div className="min-h-screen bg-[#faf9f6] text-slate-900 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-3xl shadow-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3.5 pb-4 border-b border-stone-200">
          <LogoN className="w-12 h-12 rounded-2xl shadow-sm shrink-0 border border-stone-200/80" />
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-extrabold uppercase tracking-wider mb-1">
              <ShieldCheck className="w-3 h-3" />
              <span>Portale Riservato Staff</span>
            </div>
            <h1 className="text-lg font-black text-slate-900 leading-tight">
              Accesso Team Riabilitativo
            </h1>
            <p className="text-xs text-slate-600 font-medium">
              ACL Return to Sport — Dashboard Operativa Completa
            </p>
          </div>
        </div>

        {session?.user?.email && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <UserCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-950">
                <p className="font-extrabold">Sessione attiva rilevata</p>
                <p className="text-emerald-800 mt-0.5">
                  Account connesso: <strong className="font-mono">{session.user.email}</strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handlePromoteActiveSession}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <span>Entra nella Dashboard Operativa con questo account</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 border border-stone-200 text-xs font-extrabold">
          <button
            type="button"
            onClick={() => {
              setAuthMode('magic');
              setErrorMsg('');
            }}
            className={`py-2 rounded-lg transition-all cursor-pointer ${
              authMode === 'magic'
                ? 'bg-white text-blue-700 shadow-2xs border border-stone-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Magic Link Email
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('password');
              setErrorMsg('');
              setMagicLinkSent(false);
            }}
            className={`py-2 rounded-lg transition-all cursor-pointer ${
              authMode === 'password'
                ? 'bg-white text-blue-700 shadow-2xs border border-stone-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Email & Password
          </button>
        </div>

        {magicLinkSent && authMode === 'magic' ? (
          <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 space-y-2 text-xs text-blue-950">
            <div className="flex items-center gap-2 font-extrabold text-blue-800">
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Link di accesso Staff inviato!</span>
            </div>
            <p className="leading-relaxed text-blue-900">
              Abbiamo inviato il link di accesso operatore a{' '}
              <strong className="font-mono">{email}</strong>. Aprilo su questo dispositivo per
              entrare automaticamente nella Dashboard Operatore completa.
            </p>
            <button
              type="button"
              onClick={() => setMagicLinkSent(false)}
              className="text-blue-700 hover:underline font-bold cursor-pointer pt-1"
            >
              Usa un&apos;altra email
            </button>
          </div>
        ) : authMode === 'magic' ? (
          <form onSubmit={handleMagicLinkSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Email Operatore / Collega
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@clinica.it"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {displayedError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="break-words">{displayedError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{loading ? 'Invio in corso...' : 'Invia Link di Accesso Staff'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Email Operatore</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@clinica.it"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {displayedError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="break-words">{displayedError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
            >
              <span>{loading ? 'Accesso...' : 'Accedi alla Dashboard Operativa'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {displayedError && magicLinkSent && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="break-words">{displayedError}</span>
          </div>
        )}

        <div className="pt-3 border-t border-stone-200 text-center">
          <p className="text-[11px] text-slate-500 leading-snug">
            Accesso riservato agli operatori autorizzati in{' '}
            <span className="font-mono font-bold">public.staff_users</span> tramite{' '}
            <span className="font-mono font-bold">/staff</span> (sessione persistente su questo
            dispositivo).
          </p>
        </div>
      </div>
    </div>
  );
}
