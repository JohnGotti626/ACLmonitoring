import {
  createTestObject,
  mergeTestIntoSession,
  saveCustomMetricsToSupabase,
  saveTestToSupabase,
  sortTestsByDate,
  resolveOperatedLimb
} from './testUtils';

const VALD_PROFILE_MAP_KEY = 'acl_vald_profile_map_v1';

function normalizeNameStr(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getCachedValdProfileId(patientId) {
  if (!patientId) return '';
  try {
    const raw = localStorage.getItem(VALD_PROFILE_MAP_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed?.[String(patientId)] || '';
  } catch (_) {
    return '';
  }
}

export function setCachedValdProfileId(patientId, valdProfileId) {
  if (!patientId) return;
  try {
    const raw = localStorage.getItem(VALD_PROFILE_MAP_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (valdProfileId) {
      parsed[String(patientId)] = String(valdProfileId);
    } else {
      delete parsed[String(patientId)];
    }
    localStorage.setItem(VALD_PROFILE_MAP_KEY, JSON.stringify(parsed));
  } catch (_) {}
}

export function resolvePatientValdProfileId(patient) {
  if (!patient) return '';
  return String(patient.vald_profile_id || getCachedValdProfileId(patient.id) || '').trim();
}

export async function checkValdConnectionStatus() {
  try {
    const resp = await fetch('/api/vald/test-connection', {
      method: 'GET',
      credentials: 'same-origin'
    });
    if (!resp.ok) return { connected: false };
    return await resp.json();
  } catch (_) {
    return { connected: false };
  }
}

export async function saveAndTestValdConnection({ clientId, clientSecret, tenantId }) {
  const resp = await fetch('/api/vald/test-connection', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret, tenantId })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || `Errore connessione VALD (HTTP ${resp.status})`);
  }
  return data;
}

export async function fetchValdProfiles() {
  const resp = await fetch('/api/vald/profiles', {
    method: 'GET',
    credentials: 'same-origin'
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || `Impossibile caricare i profili VALD (HTTP ${resp.status})`);
  }
  return Array.isArray(data.profiles) ? data.profiles : [];
}

export function matchValdProfileForPatient(patient, profiles = []) {
  if (!patient || !Array.isArray(profiles) || profiles.length === 0) return null;
  const first = normalizeNameStr(patient.nome);
  const last = normalizeNameStr(patient.cognome);
  if (!first && !last) return null;
  const fullA = `${first} ${last}`.trim();
  const fullB = `${last} ${first}`.trim();

  const exact = profiles.find((p) => {
    const pFirst = normalizeNameStr(p.givenName);
    const pLast = normalizeNameStr(p.familyName);
    const pFull = normalizeNameStr(p.fullName || `${p.givenName || ''} ${p.familyName || ''}`);
    if (first && last && pFirst === first && pLast === last) return true;
    if (first && last && pFirst === last && pLast === first) return true;
    return pFull === fullA || pFull === fullB;
  });
  return exact || null;
}

export function collectExistingValdTestIds(patient) {
  const set = new Set();
  const list = Array.isArray(patient?.tests) ? patient.tests : [];
  list.forEach((t) => {
    if (!t || typeof t !== 'object') return;
    if (t.vald_test_id) {
      String(t.vald_test_id)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((id) => set.add(id));
    }
    if (Array.isArray(t.vald_test_ids)) {
      t.vald_test_ids.forEach((id) => {
        if (id) set.add(String(id).trim());
      });
    }
  });
  if (patient?.id) {
    try {
      const raw = localStorage.getItem(`acl_vald_imported_ids_v1_${patient.id}`);
      const cached = raw ? JSON.parse(raw) : [];
      if (Array.isArray(cached)) cached.forEach((id) => set.add(String(id).trim()));
    } catch (_) {}
  }
  return Array.from(set);
}

function recordImportedValdTestIds(patientId, newIds = []) {
  if (!patientId || !Array.isArray(newIds) || newIds.length === 0) return;
  try {
    const key = `acl_vald_imported_ids_v1_${patientId}`;
    const raw = localStorage.getItem(key);
    const prev = raw ? JSON.parse(raw) : [];
    const merged = Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...newIds]));
    localStorage.setItem(key, JSON.stringify(merged));
  } catch (_) {}
}

export async function syncValdTestsForPatient({ patient, valdProfileId }) {
  const profileId = String(valdProfileId || resolvePatientValdProfileId(patient) || '').trim();
  if (!patient?.id || !profileId) {
    return { ok: false, importedCount: 0, error: 'Profilo VALD non abbinato per questo atleta.' };
  }

  const existingValdTestIds = collectExistingValdTestIds(patient);
  const bodyMass = Number(patient?.peso_kg ?? patient?.peso) || 75;
  const operatedLimb = resolveOperatedLimb(patient, 'DX');

  const resp = await fetch('/api/vald/sync', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      profileId,
      existingValdTestIds,
      patientBodyMassKg: bodyMass,
      operatedLimb
    })
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || `Errore sincronizzazione VALD (HTTP ${resp.status})`);
  }

  const records = Array.isArray(data.records) ? data.records : [];
  if (records.length === 0) {
    return {
      ok: true,
      importedCount: 0,
      updatedTests: null,
      warnings: data.warnings || []
    };
  }

  let workingTests = Array.isArray(patient.tests) ? [...patient.tests] : [];
  const newlyImportedIds = [];
  const touchedSessions = [];

  for (const rec of records) {
    if (!rec?.vald_test_id) continue;
    const isoDate = rec.data_valutazione || new Date().toISOString().slice(0, 10);
    const existingIdsCheck = new Set(
      workingTests.flatMap((t) => [
        ...(Array.isArray(t.vald_test_ids) ? t.vald_test_ids : []),
        ...(t.vald_test_id ? String(t.vald_test_id).split(',').map((s) => s.trim()) : [])
      ])
    );
    if (existingIdsCheck.has(rec.vald_test_id)) continue;

    newlyImportedIds.push(rec.vald_test_id);
    const sameDateIdx = workingTests.findIndex(
      (t) => String(t?.data_valutazione || '').slice(0, 10) === isoDate
    );

    if (sameDateIdx >= 0) {
      const merged = mergeTestIntoSession(
        workingTests[sameDateIdx],
        {
          ...rec,
          ginocchio_operato: operatedLimb
        },
        patient.id
      );
      workingTests[sameDateIdx] = merged;
      touchedSessions.push({ session: merged, customMetrics: rec.custom_metrics });
    } else {
      const created = createTestObject(
        {
          ...rec,
          session_name: `VALD Sync (${isoDate.split('-').reverse().join('/')})`,
          ginocchio_operato: operatedLimb,
          vald_test_ids: [rec.vald_test_id]
        },
        patient.id,
        workingTests.length + 1
      );
      workingTests.push(created);
      touchedSessions.push({ session: created, customMetrics: rec.custom_metrics });
    }
  }

  if (newlyImportedIds.length === 0) {
    return { ok: true, importedCount: 0, updatedTests: null, warnings: data.warnings || [] };
  }

  recordImportedValdTestIds(patient.id, newlyImportedIds);
  const sortedTests = sortTestsByDate(workingTests);

  // Salvataggio non bloccante su Supabase `evaluations` e `patient_custom_metrics`
  for (const { session, customMetrics } of touchedSessions) {
    saveTestToSupabase(session).catch(() => {});
    if (customMetrics && typeof customMetrics === 'object') {
      for (const [ttKey, cmList] of Object.entries(customMetrics)) {
        if (Array.isArray(cmList) && cmList.length > 0) {
          saveCustomMetricsToSupabase({
            patientId: patient.id,
            evaluationId: session.id,
            sessionKey: session.session_id || session.id,
            testTypeInput: ttKey,
            customMetricsList: cmList
          }).catch(() => {});
        }
      }
    }
  }

  return {
    ok: true,
    importedCount: newlyImportedIds.length,
    updatedTests: sortedTests,
    warnings: data.warnings || []
  };
}
