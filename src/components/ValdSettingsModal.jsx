import React, { useState, useEffect } from 'react';
import {
  X,
  Link2,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { saveAndTestValdConnection } from '../utils/valdSync';

export default function ValdSettingsModal({ isOpen, onClose, initialStatus, onConnected }) {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [tenantId, setTenantId] = useState(initialStatus?.tenantId || '');
  const [isTesting, setIsTesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState(
    initialStatus?.connected ? 'Connesso a VALD Hub ✓' : ''
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (initialStatus?.tenantId && !tenantId) {
      setTenantId(initialStatus.tenantId);
    }
    setSuccessMsg(initialStatus?.connected ? 'Connesso a VALD Hub ✓' : '');
  }, [isOpen, initialStatus?.connected, initialStatus?.tenantId]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setIsTesting(true);
    try {
      const cleanId = clientId.trim();
      const cleanSecret = clientSecret.trim();
      const cleanTenant = tenantId.trim();
      setClientId(cleanId);
      setTenantId(cleanTenant);
      const res = await saveAndTestValdConnection({
        clientId: cleanId,
        clientSecret: cleanSecret,
        tenantId: cleanTenant
      });
      setSuccessMsg(res.message || 'Connesso a VALD Hub ✓');
      setClientSecret('');
      if (typeof onConnected === 'function') {
        onConnected({
          connected: true,
          tenantId: res.tenantId || tenantId.trim(),
          clientIdHint: res.clientIdHint || ''
        });
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Errore verifica credenziali VALD Hub.');
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div
      onSubmit={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs print:hidden"
    >
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-3xl shadow-2xl overflow-hidden text-slate-900">
        <div className="px-6 py-4 bg-[#f4f3ef] border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600 text-white shadow-xs">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm text-slate-900">Connessione VALD Hub</h3>
              <p className="text-[11px] font-semibold text-slate-600">
                ForceDecks &amp; DynaMo API (Europe West)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-stone-200/70 transition-colors cursor-pointer"
            title="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {initialStatus?.connected && initialStatus?.clientIdHint && (
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Credenziali attive (<span className="font-mono">{initialStatus.clientIdHint}</span>)
                </span>
              </div>
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-lg bg-emerald-600 text-white">
                Attivo
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-extrabold text-slate-800">
              1. Client ID
            </label>
            <input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder={
                initialStatus?.clientIdHint
                  ? `Attuale: ${initialStatus.clientIdHint} (lascia vuoto per mantenere)`
                  : 'Inserisci VALD Client ID'
              }
              required={!initialStatus?.connected}
              className="w-full bg-[#faf9f6] border border-stone-300 rounded-xl px-3.5 py-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-extrabold text-slate-800">
              2. Client Secret
            </label>
            <div className="relative">
              <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={
                  initialStatus?.connected
                    ? '•••••••••••• (lascia vuoto per mantenere salvato)'
                    : 'Inserisci VALD Client Secret'
                }
                required={!initialStatus?.connected}
                className="w-full bg-[#faf9f6] border border-stone-300 rounded-xl pl-9 pr-3.5 py-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-extrabold text-slate-800">
              3. Tenant ID
            </label>
            <input
              type="text"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              placeholder="es. 9a8b7c6d-1234-5678-..."
              required
              className="w-full bg-[#faf9f6] border border-stone-300 rounded-xl px-3.5 py-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-slate-500 leading-snug">
            Il <span className="font-semibold">Client Secret</span> viene salvato solo lato server e
            non viene mai esposto al frontend.
          </p>

          {successMsg && (
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-extrabold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 font-bold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="pt-2 border-t border-stone-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-[#faf9f6] hover:bg-stone-100 text-slate-800 border border-stone-200 font-extrabold cursor-pointer"
            >
              Chiudi
            </button>
            <button
              type="submit"
              disabled={isTesting}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold flex items-center gap-2 shadow-md cursor-pointer"
            >
              {isTesting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifica in corso...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Salva e Testa Connessione</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
