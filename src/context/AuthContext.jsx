import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const AuthContext = createContext({});

export const useAuth = () => useContext(AuthContext);

export const STAFF_INVITE_FLAG_KEY = 'staff_invite_flow';

export function isStaffRoutePath() {
  if (typeof window === 'undefined') return false;
  const path = (window.location.pathname || '').toLowerCase();
  const params = new URLSearchParams(window.location.search || '');
  return path === '/staff' || path.startsWith('/staff/') || params.get('staff') === '1';
}

export function hasAuthCallbackParams() {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  return (
    hash.includes('access_token=') ||
    hash.includes('type=magiclink') ||
    hash.includes('type=recovery') ||
    search.includes('code=')
  );
}

export function isStaffInviteFlowActive() {
  if (typeof window === 'undefined') return false;
  if (isStaffRoutePath()) return true;
  try {
    if (sessionStorage.getItem(STAFF_INVITE_FLAG_KEY) === 'true') return true;
    if (localStorage.getItem(STAFF_INVITE_FLAG_KEY) === 'true') return true;
  } catch (_) {}
  return false;
}

export function setStaffInviteFlowFlag(active) {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      sessionStorage.setItem(STAFF_INVITE_FLAG_KEY, 'true');
      localStorage.setItem(STAFF_INVITE_FLAG_KEY, 'true');
      localStorage.setItem('acl_therapist_device', 'true');
      localStorage.removeItem('acl_client_only');
    } else {
      sessionStorage.removeItem(STAFF_INVITE_FLAG_KEY);
      localStorage.removeItem(STAFF_INVITE_FLAG_KEY);
    }
  } catch (_) {}
}

export const AuthProvider = ({ children }) => {
  const checkDeviceAccess = () => {
    if (typeof window === 'undefined') return { isClientOnly: false, isTherapistDevice: true };
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash || '';
    const staffFlow = isStaffInviteFlowActive();

    const isPortalParam =
      !staffFlow &&
      (params.get('portal') === 'client' ||
        hash.includes('access_token=') ||
        hash.includes('type=magiclink') ||
        hash.includes('type=recovery'));

    try {
      if (staffFlow || params.get('admin') === '1') {
        localStorage.setItem('acl_therapist_device', 'true');
        localStorage.removeItem('acl_client_only');
        return { isClientOnly: false, isTherapistDevice: true, isStaffFlow: staffFlow };
      }

      const isTherapistDevice = localStorage.getItem('acl_therapist_device') === 'true';

      if (isPortalParam) {
        if (params.get('patientId')) {
          localStorage.setItem('acl_client_patient_id', params.get('patientId'));
        }
        if (params.get('sig')) {
          localStorage.setItem('acl_client_sig', params.get('sig'));
        }
        if (!isTherapistDevice) {
          localStorage.setItem('acl_client_only', 'true');
          return { isClientOnly: true, isTherapistDevice: false };
        }
        return { isClientOnly: false, isTherapistDevice: true, viewingClientPortal: true };
      }

      if (localStorage.getItem('acl_client_only') === 'true' && !isTherapistDevice) {
        return { isClientOnly: true, isTherapistDevice: false };
      }

      return { isClientOnly: false, isTherapistDevice };
    } catch (_) {
      return { isClientOnly: isPortalParam, isTherapistDevice: !isPortalParam };
    }
  };

  const initialAccess = checkDeviceAccess();
  const [onStaffRoute, setOnStaffRoute] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isStaffRoutePath() && !hasAuthCallbackParams();
  });

  // Stato reale basato esclusivamente sulla sessione persistente Supabase Auth + verifica su `public.staff_users`
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(() => (initialAccess.isClientOnly ? 'patient' : null));
  const [session, setSession] = useState(null);
  const [initializing, setInitializing] = useState(() => Boolean(isSupabaseConfigured && supabase));
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [recentAuditLogs] = useState([]);

  /**
   * Promuove l'utente autenticato nella tabella `public.staff_users` quando proviene dal flusso `/staff`.
   */
  const promoteUserToStaff = async (authUser) => {
    const normalizedEmail = (authUser?.email || '').trim().toLowerCase();
    if (!normalizedEmail || !isSupabaseConfigured || !supabase) {
      return { success: false, rlsBlocked: false };
    }

    try {
      localStorage.setItem('acl_therapist_device', 'true');
      localStorage.removeItem('acl_client_only');
    } catch (_) {}

    let upsertError = null;
    try {
      const fullPayload = {
        email: normalizedEmail,
        user_id: authUser?.id || null,
        role: 'staff'
      };
      const { error } = await supabase
        .from('staff_users')
        .upsert(fullPayload, { onConflict: 'email' });
      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (
          msg.includes('user_id') ||
          msg.includes('role') ||
          error.code === '42703' ||
          error.code === 'PGRST204'
        ) {
          const { error: minErr } = await supabase
            .from('staff_users')
            .upsert({ email: normalizedEmail }, { onConflict: 'email' });
          upsertError = minErr || null;
        } else {
          upsertError = error;
        }
      }
    } catch (err) {
      upsertError = err;
    }

    if (upsertError) {
      console.warn('Info upsert staff_users:', upsertError);
    }

    try {
      await supabase.auth.updateUser({
        data: { role: 'staff', staff_invite_flow: true }
      });
    } catch (_) {}

    return { success: !upsertError, rlsBlocked: Boolean(upsertError), error: upsertError };
  };

  const exitStaffRouteToDashboard = () => {
    setOnStaffRoute(false);
    if (typeof window !== 'undefined' && isStaffRoutePath()) {
      try {
        window.history.replaceState({}, '', '/');
      } catch (_) {}
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setInitializing(false);
      return;
    }

    let mounted = true;

    const handleSession = async (activeSession) => {
      if (!mounted) return;
      const access = checkDeviceAccess();

      // MAI interrogare public.staff_users se l'utente non è autenticato con access_token valido
      if (!activeSession?.user || !activeSession?.access_token) {
        setSession(null);
        setUser(null);
        setAuthError('');
        setRole(access.isClientOnly ? 'patient' : null);
        setInitializing(false);
        return;
      }

      const normalizedEmail = (activeSession.user.email || '').trim().toLowerCase();
      const invitedViaStaff =
        isStaffInviteFlowActive() ||
        Boolean(activeSession.user.user_metadata?.staff_invite_flow) ||
        String(activeSession.user.user_metadata?.role || '').toLowerCase() === 'staff';

      if (invitedViaStaff && normalizedEmail) {
        await promoteUserToStaff(activeSession.user);
      }

      // Solo ad autenticazione completata: verifica appartenenza reale in public.staff_users
      let isStaffVerified = false;
      let staffQueryErrorMsg = '';
      if (normalizedEmail) {
        const { data: staffRow, error: staffErr } = await supabase
          .from('staff_users')
          .select('email, role')
          .ilike('email', normalizedEmail)
          .maybeSingle();

        if (staffErr) {
          staffQueryErrorMsg = staffErr.message || 'Errore verifica permessi staff_users';
        } else if (staffRow?.email) {
          isStaffVerified = true;
        }
      }

      if (!mounted) return;

      if (isStaffVerified) {
        setStaffInviteFlowFlag(false);
        try {
          localStorage.setItem('acl_therapist_device', 'true');
          localStorage.removeItem('acl_client_only');
        } catch (_) {}
        setSession(activeSession);
        setUser(activeSession.user);
        setRole('ADMIN');
        setAuthError('');
        if (isStaffRoutePath() || invitedViaStaff) {
          exitStaffRouteToDashboard();
        }
        setInitializing(false);
        return;
      }

      if (access.isClientOnly && !isStaffRoutePath()) {
        setSession(activeSession);
        setUser(activeSession.user);
        setRole('patient');
        setAuthError('');
        setInitializing(false);
        return;
      }

      setSession(activeSession);
      setUser(null);
      setRole(null);
      setAuthError(
        staffQueryErrorMsg ||
          `L'account ${normalizedEmail || ''} non risulta autorizzato in public.staff_users.`
      );
      setInitializing(false);
    };

    supabase.auth
      .getSession()
      .then(({ data: { session: activeSession } }) => handleSession(activeSession))
      .catch(() => {
        if (mounted) setInitializing(false);
      });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, activeSession) => {
      handleSession(activeSession);
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  /**
   * Invia il Magic Link dedicato Staff dalla rotta /staff salvando `staff_invite_flow = true`
   */
  const sendStaffMagicLink = async (email) => {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase non configurato nelle variabili ambiente.' };
    }
    if (!email || !email.trim()) {
      return { success: false, error: 'Inserisci un indirizzo email valido.' };
    }
    setLoading(true);
    setAuthError('');
    try {
      setStaffInviteFlowFlag(true);
      const redirectUrl = `${window.location.origin}/staff`;
      const { data, error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: redirectUrl,
          data: {
            role: 'staff',
            staff_invite_flow: true
          }
        }
      });
      setLoading(false);
      if (error) {
        setAuthError(error.message || 'Errore Supabase Auth');
        return { success: false, error: error.message };
      }
      return { success: true, data, redirectUrl };
    } catch (err) {
      setLoading(false);
      const msg = err?.message || 'Errore invio Link Staff';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  /**
   * Accesso Staff con Email + Password verificato su Supabase Auth (senza pre-query anon su staff_users)
   */
  const loginStaffWithPassword = async (email, password) => {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase non configurato nelle variabili ambiente.' };
    }
    if (!email?.trim() || !password) {
      return { success: false, error: 'Inserisci email e password.' };
    }
    setLoading(true);
    setAuthError('');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      if (error) {
        setLoading(false);
        setAuthError(error.message || 'Credenziali non valide.');
        return { success: false, error: error.message };
      }
      if (data?.user && isStaffRoutePath()) {
        await promoteUserToStaff(data.user);
      }
      setLoading(false);
      return { success: true };
    } catch (err) {
      setLoading(false);
      const msg = err?.message || 'Errore durante il login Staff.';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  /**
   * Promuove un utente autenticato in `public.staff_users` quando arriva da `/staff`
   */
  const promoteCurrentSessionToStaff = async () => {
    if (!session?.user || !supabase) {
      return { success: false, error: 'Nessuna sessione attiva da promuovere.' };
    }
    setLoading(true);
    setStaffInviteFlowFlag(true);
    try {
      const promo = await promoteUserToStaff(session.user);
      if (!promo.success) {
        setLoading(false);
        return { success: false, error: promo.error?.message || 'Impossibile abilitare lo Staff.' };
      }
      setStaffInviteFlowFlag(false);
      setUser(session.user);
      setRole('ADMIN');
      setAuthError('');
      exitStaffRouteToDashboard();
      setLoading(false);
      return { success: true };
    } catch (err) {
      setLoading(false);
      return { success: false, error: err.message || 'Errore promozione a Staff.' };
    }
  };

  /**
   * Invia il Magic Link (OTP via Email) al paziente tramite Supabase Auth
   */
  const sendMagicLink = async (email, patientId = null) => {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: 'Supabase non configurato.' };
    }
    if (!email) return { success: false, error: 'Inserisci un indirizzo email valido.' };
    setLoading(true);
    try {
      const redirectUrl = `${window.location.origin}/?portal=client${patientId ? `&patientId=${patientId}` : ''}`;
      const { data, error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: redirectUrl,
          data: {
            role: 'patient',
            patient_id: patientId
          }
        }
      });
      setLoading(false);
      if (error) {
        return { success: false, error: error.message };
      }
      return { success: true, data, redirectUrl };
    } catch (err) {
      setLoading(false);
      return { success: false, error: err.message || 'Errore invio Magic Link' };
    }
  };

  const logout = async () => {
    setStaffInviteFlowFlag(false);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
    setUser(null);
    setAuthError('');
    setRole(checkDeviceAccess().isClientOnly ? 'patient' : null);
  };

  const switchRoleForDemo = (newRole) => {
    if (checkDeviceAccess().isClientOnly || role === 'patient' || !user) return;
    setRole(newRole);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        session,
        initializing,
        loading,
        authError,
        onStaffRoute,
        setOnStaffRoute,
        logout,
        sendMagicLink,
        sendStaffMagicLink,
        loginStaffWithPassword,
        promoteCurrentSessionToStaff,
        switchRoleForDemo,
        isSupabaseConfigured,
        recentAuditLogs
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
