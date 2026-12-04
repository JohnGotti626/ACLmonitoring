import React, { useState } from 'react';
import { Menu, Link2, Check, UserCheck, Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LogoN from './LogoN';

export default function Header({
  onToggleMobileSidebar,
  currentView,
  onSwitchToClientView,
  valdConnected = false,
  onOpenValdModal
}) {
  const { role, user } = useAuth();
  const isPortal = currentView === 'client-portal' || role === 'patient';
  const [copiedStaffLink, setCopiedStaffLink] = useState(false);

  const handleCopyStaffLink = async () => {
    const staffUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/staff` : '/staff';
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(staffUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = staffUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedStaffLink(true);
      setTimeout(() => setCopiedStaffLink(false), 2500);
    } catch (err) {
      console.warn('Copia Link Staff non riuscita:', err);
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-[#f4f3ef] border-b border-stone-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 print:hidden shadow-xs">
      <div className="flex items-center gap-3.5">
        {!isPortal && (
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            className="lg:hidden p-2 rounded-xl text-slate-700 hover:text-slate-900 hover:bg-stone-200/70 transition-colors cursor-pointer"
            aria-label="Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <div className="flex items-center gap-3.5">
          <LogoN className="w-10 h-10 rounded-2xl shadow-sm shrink-0 border border-stone-200/80" />
          <div className="flex flex-col justify-center">
            <span className="font-black text-base sm:text-xl tracking-tight text-slate-900 leading-tight">
              ACL <span className="text-blue-600">RETURN TO SPORT</span>
            </span>
            <p className="text-[11px] text-slate-700 font-bold tracking-wider uppercase mt-0.5">
              Monitoring - Testing - Repeat
            </p>
          </div>
        </div>
      </div>

      {!isPortal && (
        <div className="flex items-center gap-2 shrink-0">
          {user?.email && user.email !== 'lead.therapist@medical-acl.it' && (
            <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-xl bg-white border border-stone-200 text-[11px] font-bold text-slate-700 font-mono">
              {user.email}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenValdModal}
            title="Configura integrazione diretta VALD Hub (ForceDecks & DynaMo)"
            className={`px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border transition-all cursor-pointer shadow-2xs ${
              valdConnected
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                : 'bg-white hover:bg-stone-100 text-slate-800 border-stone-300'
            }`}
          >
            <Activity
              className={`w-3.5 h-3.5 shrink-0 ${
                valdConnected ? 'text-emerald-600' : 'text-slate-500'
              }`}
            />
            <span>VALD Hub</span>
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                valdConnected
                  ? 'bg-emerald-600 text-white'
                  : 'bg-stone-200 text-slate-700'
              }`}
            >
              {valdConnected ? 'Connesso ✓' : 'Non collegato'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCopyStaffLink}
            title="Copia URL dedicato (/staff) da condividere con i colleghi"
            className={`px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border transition-all cursor-pointer shadow-2xs ${
              copiedStaffLink
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-white hover:bg-blue-50 text-blue-700 border-blue-200'
            }`}
          >
            {copiedStaffLink ? (
              <>
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Link Staff Copiato ✓</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Copia Link Staff</span>
              </>
            )}
          </button>

          {typeof onSwitchToClientView === 'function' && (
            <button
              type="button"
              onClick={onSwitchToClientView}
              title="Passa temporaneamente alla Vista Cliente / Paziente"
              className="hidden sm:inline-flex px-3 py-2 rounded-xl bg-white hover:bg-stone-100 text-slate-700 border border-stone-200 text-xs font-bold items-center gap-1.5 transition-all cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Passa a Vista Cliente</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
}
