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
      // Se proviene dal flusso /staff o ?admin=1, bypassa qualsiasi blocco client-only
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
        // Se NON è il dispositivo del Terapista, blocca permanentemente il dispositivo come Cliente
        if (!isTherapistDevice) {
          localStorage.setItem('acl_client_only', 'true');
          return { isClientOnly: true, isTherapistDevice: false };
        }
        // Se è il dispositivo del Terapista che sta visualizzando ?portal=client, mostra la vista cliente temporanea
        return { isClientOnly: false, isTherapistDevice: true, viewingClientPortal: true };
      }

      // Se l'utente apre l'URL principale (senza ?portal=client):
      // Se era un cliente (acl_client_only = true e non dispositivo Terapista), resta bloccato come cliente
      if (localStorage.getItem('acl_client_only') === 'true' && !isTherapistDevice) {
        return { isClientOnly: true, isTherapistDevice: false };
      }

      // Altrimenti è il Terapista che accede all'URL principale: memorizza automaticamente il dispositivo!
      localStorage.setItem('acl_therapist_device', 'true');
      return { isClientOnly: false, isTherapistDevice: true };
    } catch (_) {
      return { isClientOnly: isPortalParam, isTherapistDevice: !isPortalParam };
    }
  };

  const initialAccess = checkDeviceAccess();
  const [onStaffRoute, setOnStaffRoute] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isStaffRoutePath() && !hasAuthCallbackParams();
  });

  // Default logged in as ADMIN Lead Therapist automaticamente senza password per il dispositivo Terapista
  const [user, setUser] = useState(() =>
    initialAccess.isClientOnly
      ? null
      : {
          id: 'admin-lead-01',
          email: 'lead.therapist@medical-acl.it',
          user_metadata: { nome: 'Dott. Mario', cognome: 'Rossi', role: 'ADMIN' }
        }
  );
  const [role, setRole] = useState(() => (initialAccess.isClientOnly ? 'patient' : 'ADMIN')); // 'ADMIN' | 'STAFF' | 'patient'
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [recentAuditLogs, setRecentAuditLogs] = useState([
    {
      id: Date.now(),
      timestamp: new Date().toLocaleString('it-IT'),
      email: 'lead.therapist@medical-acl.it',
      role: 'ADMIN',
      event: 'DIRECT_ADMIN_ACCESS'
    }
  ]);

  const AUTHORIZED_STAFF_EMAILS = [
    'ceresoli.andrea@gmail.com',
    'andreagotti96@outlook.it',
    'benemapelli@gmail.com',
    'nicolanasatti@gmail.com',
    'nasattialice@gmail.com'
  ];

  const getCachedPromotedEmails = () => {
    try {
      const raw = localStorage.getItem('acl_staff_promoted_emails');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map((e) => String(e).toLowerCase()) : [];
    } catch (_) {
      return [];
    }
  };

  const cachePromotedEmail = (email) => {
    if (!email) return;
    try {
      const norm = email.trim().toLowerCase();
      const prev = getCachedPromotedEmails();
      if (!prev.includes(norm)) {
        localStorage.setItem('acl_staff_promoted_emails', JSON.stringify([...prev, norm]));
      }
    } catch (_) {}
  };

  /**
   * Promuove automaticamente l'utente autenticato nella tabella `public.staff_users`
   * impostando `user_id`, `email` e `role = 'staff'`, con fallback sullo schema base `{ email }`.
   */
  const promoteUserToStaff = async (authUser) => {
    const normalizedEmail = (authUser?.email || '').trim().toLowerCase();
    if (!normalizedEmail) return { success: false, rlsBlocked: false };

    cachePromotedEmail(normalizedEmail);
    try {
      localStorage.setItem('acl_therapist_device', 'true');
      localStorage.removeItem('acl_client_only');
    } catch (_) {}

    if (!isSupabaseConfigured) {
      return { success: true, rlsBlocked: false };
    }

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
        // Fallback compatibile nel caso lo schema `staff_users` abbia solo la colonna `email`
        const msg = String(error.message || '').toLowerCase();
        if (msg.includes('user_id') || msg.includes('role') || error.code === '42703' || error.code === 'PGRST204') {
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
      console.warn('Info upsert staff_users (verifica RLS INSERT/UPDATE su staff_users):', upsertError);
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

  // Ascolta il rientro da Magic Link / OAuth (sia /staff sia ?portal=client) con priorità assoluta al ruolo Staff.
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const handleSession = async (activeSession) => {
      if (!activeSession?.user) return;
      const normalizedEmail = (activeSession.user.email || '').trim().toLowerCase();
      const invitedViaStaff =
        isStaffInviteFlowActive() ||
        Boolean(activeSession.user.user_metadata?.staff_invite_flow) ||
        String(activeSession.user.user_metadata?.role || '').toLowerCase() === 'staff';

      // 1. Flusso /staff: promuove automaticamente l'account in staff_users e bypassa Grafica Cliente
      if (invitedViaStaff) {
        await promoteUserToStaff(activeSession.user);
        setStaffInviteFlowFlag(false);
        setSession(activeSession);
        setUser(activeSession.user);
        setRole('ADMIN');
        exitStaffRouteToDashboard();
        return;
      }

      // 2. Priorità assoluta Staff su Cliente: controlla email autorizzate / staff_users / profili_utenti
      if (normalizedEmail) {
        let isAuthorizedStaff =
          AUTHORIZED_STAFF_EMAILS.includes(normalizedEmail) ||
          getCachedPromotedEmails().includes(normalizedEmail);

        if (!isAuthorizedStaff) {
          const { data: staffRow } = await supabase
            .from('staff_users')
            .select('email')
            .ilike('email', normalizedEmail)
            .maybeSingle();
          if (staffRow?.email) isAuthorizedStaff = true;
        }

        if (!isAuthorizedStaff) {
          const { data: staffProfile } = await supabase
            .from('profili_utenti')
            .select('ruolo')
            .ilike('email', normalizedEmail)
            .maybeSingle();
          if (staffProfile && ['ADMIN', 'STAFF'].includes((staffProfile.ruolo || '').toUpperCase())) {
            isAuthorizedStaff = true;
          }
        }

        if (isAuthorizedStaff) {
          try {
            localStorage.setItem('acl_therapist_device', 'true');
            localStorage.removeItem('acl_client_only');
          } catch (_) {}
          setSession(activeSession);
          setUser(activeSession.user);
          setRole('ADMIN');
          if (isStaffRoutePath() && hasAuthCallbackParams()) {
            exitStaffRouteToDashboard();
          }
          return;
        }
      }

      const access = checkDeviceAccess();
      if (access.isTherapistDevice && !access.viewingClientPortal && !isStaffRoutePath()) {
        // Il Terapista sta aprendo il gestionale sul proprio dispositivo: disconnette l'eventuale sessione Magic Link di test
        supabase.auth.signOut().catch(() => {});
        setSession(null);
        setRole('ADMIN');
        return;
      }

      setSession(activeSession);
      setUser(activeSession.user);
      if (!access.isTherapistDevice && !isStaffRoutePath()) {
        setRole('patient');
      }
    };

    supabase.auth.getSession().then(({ data: { session: activeSession } }) => {
      handleSession(activeSession);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, activeSession) => {
      handleSession(activeSession);
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  /**
   * Invia il Magic Link dedicato Staff dalla rotta /staff salvando `staff_invite_flow = true`
   */
  const sendStaffMagicLink = async (email) => {
    if (!email || !email.trim()) return { success: false, error: 'Inserisci un indirizzo email valido.' };
    setLoading(true);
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
        return { success: false, error: error.message };
      }
      return { success: true, data, redirectUrl };
    } catch (err) {
      setLoading(false);
      return { success: false, error: err.message || 'Errore invio Link Staff' };
    }
  };

  /**
   * Accesso Staff con Email + Password (promuove in staff_users ed entra nella Dashboard Operatore)
   */
  const loginStaffWithPassword = async (email, password) => {
    if (!email?.trim() || !password) {
      return { success: false, error: 'Inserisci email e password.' };
    }
    setLoading(true);
    setStaffInviteFlowFlag(true);
    try {
      if (!isSupabaseConfigured) {
        setStaffInviteFlowFlag(false);
        setUser({
          id: `staff-${Date.now()}`,
          email: email.trim().toLowerCase(),
          user_metadata: { role: 'staff', staff_invite_flow: true }
        });
        setRole('ADMIN');
        exitStaffRouteToDashboard();
        setLoading(false);
        return { success: true };
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      if (error) {
        setLoading(false);
        return { success: false, error: error.message };
      }
      if (data?.user) {
        await promoteUserToStaff(data.user);
        setSession(data.session || null);
        setUser(data.user);
        setRole('ADMIN');
      }
      setStaffInviteFlowFlag(false);
      exitStaffRouteToDashboard();
      setLoading(false);
      return { success: true };
    } catch (err) {
      setLoading(false);
      return { success: false, error: err.message || 'Errore durante il login Staff.' };
    }
  };

  /**
   * Promuove immediatamente un utente già autenticato (anche se era "Cliente/Paziente") a Staff dalla rotta /staff
   */
  const promoteCurrentSessionToStaff = async () => {
    if (!session?.user) {
      return { success: false, error: 'Nessuna sessione attiva da promuovere.' };
    }
    setLoading(true);
    setStaffInviteFlowFlag(true);
    try {
      await promoteUserToStaff(session.user);
      setStaffInviteFlowFlag(false);
      setUser(session.user);
      setRole('ADMIN');
      exitStaffRouteToDashboard();
      setLoading(false);
      return { success: true };
    } catch (err) {
      setLoading(false);
      return { success: false, error: err.message || 'Errore promozione a Staff.' };
    }
  };

  /**
   * Accesso immediato alla Dashboard Operatore sul dispositivo dello Staff
   */
  const enterStaffDirectAccess = async () => {
    setStaffInviteFlowFlag(false);
    try {
      localStorage.setItem('acl_therapist_device', 'true');
      localStorage.removeItem('acl_client_only');
    } catch (_) {}

    if (session?.user) {
      await promoteUserToStaff(session.user);
      setUser(session.user);
      setRole('ADMIN');
      exitStaffRouteToDashboard();
      return;
    }

    setUser({
      id: 'admin-lead-01',
      email: 'lead.therapist@medical-acl.it',
      user_metadata: { nome: 'Dott. Mario', cognome: 'Rossi', role: 'ADMIN' }
    });
    setRole('ADMIN');
    exitStaffRouteToDashboard();
  };

  /**
   * Invia il Magic Link (OTP via Email) al paziente tramite Supabase Auth
   */
  const sendMagicLink = async (email, patientId = null) => {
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

  const login = async (email, password, preferredRole = 'ADMIN') => {
    if (checkDeviceAccess().isClientOnly) {
      setRole('patient');
      return { success: false, error: 'Accesso gestionale disabilitato per il profilo cliente.' };
    }
    setUser({
      id: `usr-${Date.now()}`,
      email: email || 'lead.therapist@medical-acl.it',
      user_metadata: { nome: 'Dott. Mario', cognome: 'Rossi', role: preferredRole }
    });
    setRole(preferredRole || 'ADMIN');
    setLoading(false);
    return { success: true };
  };

  const logout = async () => {
    setStaffInviteFlowFlag(false);
    if (isSupabaseConfigured) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
    if (checkDeviceAccess().isClientOnly || role === 'patient') {
      setUser(null);
      setRole('patient');
      return;
    }
    setUser({
      id: 'admin-lead-01',
      email: 'lead.therapist@medical-acl.it',
      user_metadata: { nome: 'Dott. Mario', cognome: 'Rossi', role: 'ADMIN' }
    });
    setRole('ADMIN');
  };

  const switchRoleForDemo = (newRole) => {
    if (checkDeviceAccess().isClientOnly || role === 'patient') return;
    setRole(newRole);
  };

  return (
    <AuthContext.Provider value={{
      user,
      role,
      session,
      loading,
      onStaffRoute,
      setOnStaffRoute,
      login,
      logout,
      sendMagicLink,
      sendStaffMagicLink,
      loginStaffWithPassword,
      promoteCurrentSessionToStaff,
      enterStaffDirectAccess,
      switchRoleForDemo,
      isSupabaseConfigured,
      recentAuditLogs
    }}>
      {children}
    </AuthContext.Provider>
  );
};
