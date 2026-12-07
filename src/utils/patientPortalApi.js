import { supabase } from '../lib/supabase';

const STORAGE_PATIENT_ID_KEY = 'acl_client_patient_id';
const STORAGE_PORTAL_SIG_KEY = 'acl_client_sig';

export function getStoredClientPortalAuth() {
  if (typeof window === 'undefined') {
    return { patientId: '', sig: '' };
  }
  const params = new URLSearchParams(window.location.search || '');
  const urlPatientId = String(params.get('patientId') || '').trim();
  const urlSig = String(params.get('sig') || '').trim();

  if (urlPatientId) {
    try {
      localStorage.setItem(STORAGE_PATIENT_ID_KEY, urlPatientId);
    } catch (_) {}
  }
  if (urlSig) {
    try {
      localStorage.setItem(STORAGE_PORTAL_SIG_KEY, urlSig);
    } catch (_) {}
  }

  let savedPatientId = '';
  let savedSig = '';
  try {
    savedPatientId = String(localStorage.getItem(STORAGE_PATIENT_ID_KEY) || '').trim();
    savedSig = String(localStorage.getItem(STORAGE_PORTAL_SIG_KEY) || '').trim();
  } catch (_) {}

  return {
    patientId: urlPatientId || savedPatientId,
    sig: urlSig || savedSig
  };
}

export function saveStoredClientPortalAuth(patientId, sig) {
  if (typeof window === 'undefined') return;
  try {
    if (patientId) localStorage.setItem(STORAGE_PATIENT_ID_KEY, String(patientId).trim());
    if (sig) localStorage.setItem(STORAGE_PORTAL_SIG_KEY, String(sig).trim());
  } catch (_) {}
}

async function getStaffBearerHeader() {
  if (!supabase?.auth?.getSession) return {};
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch (_) {
    return {};
  }
}

export async function generateSignedPatientPortalLink(patient) {
  if (!patient?.id) {
    throw new Error('ID paziente mancante per generare il link.');
  }
  const authHeader = await getStaffBearerHeader();
  if (!authHeader.Authorization) {
    throw new Error('Sessione Staff non attiva. Effettua il login Staff prima di generare il link.');
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const patientName = `${patient.nome || ''} ${patient.cognome || ''}`.trim();
  const resp = await fetch('/api/patient-portal', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader
    },
    body: JSON.stringify({
      action: 'generate-link',
      patientId: patient.id,
      patientName,
      origin
    })
  });

  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || json?.ok === false) {
    throw new Error(json?.error || `Errore generazione link firmato (${resp.status})`);
  }
  return json;
}

export async function loadSignedPatientPortalData(patientId, sig) {
  const pid = String(patientId || '').trim();
  const signature = String(sig || '').trim();
  if (!pid || !signature) {
    throw new Error('Credenziali portale paziente incomplete.');
  }
  const resp = await fetch(
    `/api/patient-portal?action=load&patientId=${encodeURIComponent(pid)}&sig=${encodeURIComponent(signature)}`,
    {
      method: 'GET',
      cache: 'no-store'
    }
  );
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || json?.ok === false) {
    throw new Error(json?.error || `Errore caricamento dati portale (${resp.status})`);
  }
  return json;
}

export async function insertSignedPatientLogs({ patientId, sig, workoutRows = [], cardioRows = [] }) {
  const resp = await fetch('/api/patient-portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patientId,
      sig,
      workoutRows,
      cardioRows
    })
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || json?.ok === false) {
    throw new Error(json?.error || `Errore salvataggio allenamento (${resp.status})`);
  }
  return json;
}

export async function updateSignedPatientLog({ patientId, sig, row, table = 'workout_logs' }) {
  const resp = await fetch('/api/patient-portal', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patientId,
      sig,
      table,
      row
    })
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || json?.ok === false) {
    throw new Error(json?.error || `Errore aggiornamento riga (${resp.status})`);
  }
  return json;
}

export async function deleteSignedPatientLog({ patientId, sig, logId, table = 'workout_logs' }) {
  const resp = await fetch('/api/patient-portal', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patientId,
      sig,
      table,
      logId
    })
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || json?.ok === false) {
    throw new Error(json?.error || `Errore eliminazione riga (${resp.status})`);
  }
  return json;
}
