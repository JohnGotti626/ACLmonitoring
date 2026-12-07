import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  createTestObject,
  saveCustomMetricsToSupabase,
  saveTestToSupabase,
  sortTestsByDate,
  resolveOperatedLimb,
  normalizeTestTypeCode,
  calculateLimbLsi
} from './testUtils';

const VALD_PROFILE_MAP_KEY = 'acl_vald_profile_map_v1';
const VALD_CALC_MODE_KEY = 'acl_vald_calc_mode_v1';
const VALD_TEAM_DEFAULTS_KEY = 'acl_vald_team_defaults_v1';

export const VALD_DYNAMIC_PREFIX = 'VALD_DYN::';

export function isDynamicValdCategory(cat) {
  return typeof cat === 'string' && cat.startsWith(VALD_DYNAMIC_PREFIX);
}

export function getValdDynamicDisplayName(cat) {
  if (isDynamicValdCategory(cat)) {
    return cat.slice(VALD_DYNAMIC_PREFIX.length).trim() || 'Test VALD';
  }
  return VALD_CATEGORY_META[cat]?.label || String(cat || '');
}

export function getValdCategoryMeta(cat) {
  if (!cat) return null;
  if (VALD_CATEGORY_META[cat]) return VALD_CATEGORY_META[cat];
  if (isDynamicValdCategory(cat)) {
    const label = getValdDynamicDisplayName(cat);
    return { label, module: cat, customKey: cat, isDynamic: true };
  }
  return null;
}

export function collectDynamicValdCategories(testsList = []) {
  if (!Array.isArray(testsList) || testsList.length === 0) return [];
  const cats = new Map();
  testsList.forEach((sess) => {
    if (sess?.custom_metrics && typeof sess.custom_metrics === 'object') {
      Object.entries(sess.custom_metrics).forEach(([k, arr]) => {
        const norm = normalizeTestTypeCode(k);
        if (isDynamicValdCategory(norm) && Array.isArray(arr) && arr.length > 0) {
          cats.set(norm.toLowerCase(), norm);
        }
      });
    }
    if (sess?.vald_trial_groups && typeof sess.vald_trial_groups === 'object') {
      Object.entries(sess.vald_trial_groups).forEach(([k, grp]) => {
        const norm = normalizeTestTypeCode(k);
        if (isDynamicValdCategory(norm) && Array.isArray(grp?.trials) && grp.trials.length > 0) {
          if (!cats.has(norm.toLowerCase())) cats.set(norm.toLowerCase(), norm);
        }
      });
    }
  });
  return Array.from(cats.values()).sort((a, b) =>
    getValdDynamicDisplayName(a).localeCompare(getValdDynamicDisplayName(b), 'it')
  );
}

export const VALD_CATEGORY_META = {
  CMJ_BILATERALE: { label: 'CMJ Bipodalico', module: 'CMJ_BILATERAL', customKey: 'CMJ_BILATERALE' },
  SL_CMJ: { label: 'Single Leg CMJ', module: 'CMJ_SL', customKey: 'CMJ_MONOPODALICO' },
  DJ_BILATERALE: { label: 'Drop Jump Bipodalico', module: 'DJ_BILATERAL', customKey: 'RSI_DROP_JUMP' },
  SL_DJ: { label: 'SL Drop Jump', module: 'DJ_SL', customKey: 'SL_DROP_JUMP' },
  ISO_QUAD: { label: 'Iso Quad Strength Test 60°', module: 'ISO_EXT', customKey: 'ISO_PUSH_LEG_EXT' },
  ISO_CURL: { label: 'Hamstring Prone 90°', module: 'ISO_CURL', customKey: 'ISO_PUSH_LEG_CURL' }
};

export const VALD_CALC_MODES = [
  { id: 'best', label: 'Miglior Tentativo (Best)' },
  { id: 'top3_mean', label: 'Media dei Migliori 3 (Top 3 Mean)' },
  { id: 'manual', label: 'Selezione Manuale Tentativi' }
];

const CATEGORY_RAW_FIELDS = {
  CMJ_BILATERALE: [
    'jump_height_cm',
    'jumpHeight',
    'altezza_salto',
    'rsi_cmj',
    'rsiCmj',
    'rsi_mod',
    'peak_power_w',
    'peakPower',
    'potenza_picco',
    'contraction_time_ms',
    'contractionTime',
    'tempo_contrazione',
    'conc_impulse_sx',
    'concImpulseSX',
    'conc_impulse_dx',
    'concImpulseDX',
    'ecc_braking_rfd',
    'eccBrakingRfd',
    'ecc_braking_sx',
    'eccBrakingSX',
    'ecc_braking_dx',
    'eccBrakingDX'
  ],
  SL_CMJ: [
    'sl_cmj_height_sx',
    'slCmjHeightSX',
    'sl_cmj_height_dx',
    'slCmjHeightDX',
    'sl_cmj_peak_power_sx',
    'slCmjPeakPowerSX',
    'sl_cmj_peak_power_dx',
    'slCmjPeakPowerDX',
    'sl_cmj_ecc_impulse_sx',
    'slCmjEccImpulseSX',
    'sl_cmj_ecc_impulse_dx',
    'slCmjEccImpulseDX',
    'sl_cmj_ct_sx',
    'slCmjCtSX',
    'sl_cmj_ct_dx',
    'slCmjCtDX'
  ],
  DJ_BILATERALE: [
    'dj_rsi',
    'rsiDropJump',
    'djRSI',
    'dj_contact_time',
    'djContactTime',
    'dj_jump_height',
    'djJumpHeight'
  ],
  SL_DJ: [
    'sl_dj_rsi_sx',
    'slDjRsiSX',
    'sl_dj_rsi_dx',
    'slDjRsiDX',
    'sl_dj_ct_sx',
    'slDjCtSX',
    'sl_dj_ct_dx',
    'slDjCtDX',
    'sl_dj_height_sx',
    'slDjHeightSX',
    'sl_dj_height_dx',
    'slDjHeightDX',
    'sl_dj_braking_sx',
    'slDjBrakingSX',
    'sl_dj_braking_dx',
    'slDjBrakingDX'
  ],
  ISO_QUAD: ['iso_leg_ext_sx', 'quadSano', 'iso_leg_ext_dx', 'quadOp'],
  ISO_CURL: ['iso_leg_curl_sx', 'flexSano', 'iso_leg_curl_dx', 'flexOp']
};

const TEAM_CONFIG_TYPE = '__TEAM_CONFIG__';
const TEAM_CALC_MODE_KEY = 'vald_calc_mode';

export function getDefaultValdCalcMode() {
  try {
    const v = localStorage.getItem(VALD_CALC_MODE_KEY);
    if (v === 'best' || v === 'top3_mean' || v === 'manual') return v;
  } catch (_) {}
  return 'best';
}

export function setDefaultValdCalcMode(mode, syncCloud = true) {
  if (mode !== 'best' && mode !== 'top3_mean' && mode !== 'manual') return;
  try {
    localStorage.setItem(VALD_CALC_MODE_KEY, mode);
  } catch (_) {}

  if (!syncCloud || !isSupabaseConfigured || !supabase) return;

  // Persistenza condivisa su Supabase (vald_integrations.vald_calc_mode + fallback custom_metric_definitions)
  supabase
    .from('vald_integrations')
    .update({ vald_calc_mode: mode, updated_at: new Date().toISOString() })
    .eq('id', 'default')
    .then(() => {})
    .catch(() => {});

  supabase
    .from('custom_metric_definitions')
    .upsert(
      [
        {
          test_type: TEAM_CONFIG_TYPE,
          metric_name: TEAM_CALC_MODE_KEY,
          unit: mode,
          is_default_team: false
        }
      ],
      { onConflict: 'test_type,metric_name' }
    )
    .then(({ error }) => {
      if (error && (error.code === '42703' || error.code === 'PGRST204')) {
        supabase
          .from('custom_metric_definitions')
          .upsert(
            [{ test_type: TEAM_CONFIG_TYPE, metric_name: TEAM_CALC_MODE_KEY, unit: mode }],
            { onConflict: 'test_type,metric_name' }
          )
          .catch(() => {});
      }
    })
    .catch(() => {});
}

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

async function callValdBackend(action, { method = 'GET', body = null } = {}) {
  const apiUrl = `/api/vald/${action}`;
  let primaryResp = null;
  let primaryErr = null;

  try {
    primaryResp = await fetch(apiUrl, {
      method,
      credentials: 'same-origin',
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
    });
    const ct = (primaryResp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      const json = await primaryResp.json().catch(() => ({}));
      if (!primaryResp.ok || json?.ok === false) {
        const causeSuffix = json?.cause ? ` (${json.cause})` : '';
        throw new Error(
          `${json?.error || `Errore VALD (${primaryResp.status})`}${causeSuffix}`
        );
      }
      return json;
    }
    // Se l'host è statico senza /api (risposta HTML o 404), prova Edge Function Supabase `vald-proxy`
    if (primaryResp.status !== 404 && !ct.includes('text/html')) {
      const text = await primaryResp.text().catch(() => '');
      throw new Error(`Risposta non valida da ${apiUrl} (HTTP ${primaryResp.status}): ${text.slice(0, 140)}`);
    }
  } catch (err) {
    primaryErr = err;
    if (primaryResp && primaryResp.ok === false && primaryResp.status !== 404) {
      throw err;
    }
  }

  // Fallback automatico verso Supabase Edge Function `vald-proxy` se attiva
  const sbUrl = String(supabase?.supabaseUrl || '').replace(/\/+$/, '');
  const sbKey = String(supabase?.supabaseKey || '').trim();
  if (sbUrl && sbKey) {
    try {
      const edgeResp = await fetch(`${sbUrl}/functions/v1/vald-proxy?action=${encodeURIComponent(action)}`, {
        method,
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      const edgeJson = await edgeResp.json().catch(() => ({}));
      if (edgeResp.ok && edgeJson?.ok !== false) {
        return edgeJson;
      }
      if (edgeJson?.error) {
        throw new Error(edgeJson.error);
      }
    } catch (edgeErr) {
      if (primaryErr) {
        throw new Error(
          `${primaryErr.message || 'Backend /api/vald non raggiungibile'} — Edge fallback: ${edgeErr.message || edgeErr}`
        );
      }
      throw edgeErr;
    }
  }

  throw primaryErr || new Error(`Endpoint backend ${apiUrl} non disponibile in questo ambiente.`);
}

export async function checkValdConnectionStatus() {
  try {
    const data = await callValdBackend('test-connection', { method: 'GET' });
    return data || { connected: false };
  } catch (_) {
    return { connected: false };
  }
}

export async function saveAndTestValdConnection({ clientId, clientSecret, tenantId }) {
  const cleanPayload = {
    clientId: String(clientId || '').trim(),
    clientSecret: String(clientSecret || '').trim(),
    tenantId: String(tenantId || '').trim()
  };
  return await callValdBackend('test-connection', {
    method: 'POST',
    body: cleanPayload
  });
}

export async function fetchValdProfiles() {
  const data = await callValdBackend('profiles', { method: 'GET' });
  return Array.isArray(data?.profiles) ? data.profiles : [];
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
    if (t.vald_trial_groups && typeof t.vald_trial_groups === 'object') {
      Object.values(t.vald_trial_groups).forEach((grp) => {
        if (Array.isArray(grp?.trials)) {
          grp.trials.forEach((tr) => {
            if (tr?.valdTestId) set.add(String(tr.valdTestId).trim());
          });
        }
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

function normalizeForceDecksLimbToken(rawLimb) {
  const s = String(rawLimb || '').trim().toLowerCase();
  if (s.startsWith('l') || s === 'sx' || s.includes('left')) return 'SX';
  if (s.startsWith('r') || s === 'dx' || s.includes('right')) return 'DX';
  if (s.includes('asym')) return 'ASYM';
  return 'TRIAL';
}

export function classifyForceDecksTest(testObj, trial = null) {
  const rawType = [
    testObj?.testType,
    testObj?.testTypeName,
    testObj?.name,
    testObj?.abbreviation,
    testObj?.testAbbreviation,
    testObj?.type
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .trim();

  const explicitLimb = normalizeForceDecksLimbToken(
    trial?.limb ||
      trial?.side ||
      trial?.laterality ||
      testObj?.limb ||
      testObj?.side ||
      testObj?.laterality ||
      testObj?.testLimb
  );
  const hasExplicitSide = explicitLimb === 'SX' || explicitLimb === 'DX';

  const activeSides = new Set();
  if (Array.isArray(trial?.results)) {
    trial.results.forEach((r) => {
      const l = normalizeForceDecksLimbToken(r?.limb || r?.side || r?.laterality);
      if (l === 'SX' || l === 'DX') activeSides.add(l);
    });
  }
  const hasUnilateralMeta = hasExplicitSide || activeSides.size === 1;

  const hasSingleLegText =
    rawType.includes('single leg') ||
    rawType.includes('unilateral') ||
    rawType.includes('- sl') ||
    rawType.includes('sl-') ||
    /\bsl\b/.test(rawType) ||
    rawType.includes('sldj') ||
    rawType.includes('slcmj');

  const hasDropKeyword =
    rawType.includes('drop jump') ||
    rawType.includes('dropjump') ||
    rawType.includes('sldj') ||
    /\bdj\b/.test(rawType);
  const isExplicitSlDj =
    rawType.includes('sldj') ||
    rawType.includes('single leg drop') ||
    rawType.includes('drop jump single') ||
    rawType.includes('drop jump - sl') ||
    rawType.includes('unilateral drop');

  if (isExplicitSlDj || (hasDropKeyword && (hasSingleLegText || hasUnilateralMeta))) {
    return 'SL_DJ';
  }

  if (hasDropKeyword) {
    return 'DJ_BILATERALE';
  }

  const hasCmjKeyword = rawType.includes('cmj') || rawType.includes('countermovement');
  const isExplicitSlCmj =
    rawType.includes('slcmj') ||
    rawType.includes('single leg cmj') ||
    rawType.includes('cmj single') ||
    rawType.includes('cmj - sl') ||
    rawType.includes('unilateral cmj');

  if (isExplicitSlCmj || (hasCmjKeyword && (hasSingleLegText || hasUnilateralMeta))) {
    return 'SL_CMJ';
  }

  if (hasCmjKeyword) {
    return 'CMJ_BILATERALE';
  }

  if (
    rawType.includes('knee flexion') ||
    rawType.includes('leg curl') ||
    rawType.includes('hamstring') ||
    rawType.includes('flessor') ||
    rawType.includes('iso curl') ||
    rawType.includes('nordic') ||
    rawType.includes('90:20')
  ) {
    return 'ISO_CURL';
  }

  if (
    rawType.includes('knee extension') ||
    rawType.includes('leg ext') ||
    rawType.includes('quad') ||
    rawType.includes('estensor') ||
    rawType.includes('iso ext')
  ) {
    return 'ISO_QUAD';
  }

  const officialName = String(
    testObj?.testTypeName ||
      testObj?.name ||
      testObj?.testType ||
      testObj?.type ||
      testObj?.abbreviation ||
      ''
  ).trim();
  return officialName ? `${VALD_DYNAMIC_PREFIX}${officialName}` : null;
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

export function clearPatientValdCache(patientId) {
  if (!patientId) return;
  try {
    localStorage.removeItem(`acl_vald_imported_ids_v1_${patientId}`);
  } catch (_) {}
}

export function extractValdTestIdsFromSession(sess) {
  if (!sess || typeof sess !== 'object') return [];
  const ids = new Set();
  if (sess.vald_test_id) {
    String(sess.vald_test_id)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((id) => ids.add(id));
  }
  if (Array.isArray(sess.vald_test_ids)) {
    sess.vald_test_ids.forEach((id) => {
      if (id) ids.add(String(id).trim());
    });
  }
  if (sess.vald_trial_groups && typeof sess.vald_trial_groups === 'object') {
    Object.values(sess.vald_trial_groups).forEach((grp) => {
      if (Array.isArray(grp?.trials)) {
        grp.trials.forEach((tr) => {
          if (tr?.valdTestId) ids.add(String(tr.valdTestId).trim());
        });
      }
    });
  }
  return Array.from(ids);
}

export function removeValdTestIdsFromCache(patientId, sessionsOrIds = []) {
  if (!patientId) return;
  const arr = Array.isArray(sessionsOrIds) ? sessionsOrIds : [sessionsOrIds];
  const idsToRemove = new Set();
  arr.forEach((item) => {
    if (!item) return;
    const rawList = typeof item === 'string' ? [item] : extractValdTestIdsFromSession(item);
    rawList.forEach((id) => {
      const clean = String(id).trim();
      if (!clean) return;
      idsToRemove.add(clean);
      const bare = clean.replace(/^(forcedecks|dynamo):/i, '');
      idsToRemove.add(bare);
      idsToRemove.add(`forcedecks:${bare}`);
      idsToRemove.add(`dynamo:${bare}`);
    });
  });
  if (idsToRemove.size === 0) return;

  try {
    const key = `acl_vald_imported_ids_v1_${patientId}`;
    const raw = localStorage.getItem(key);
    const prev = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(prev)) return;
    const filtered = prev.filter((id) => !idsToRemove.has(String(id).trim()));
    localStorage.setItem(key, JSON.stringify(filtered));
  } catch (_) {}
}

function roundVal(n, dec = 1) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return Number(n.toFixed(dec));
}

function getFieldDecimals(fieldKey) {
  const k = fieldKey.toLowerCase();
  if (k.includes('rsi')) return 2;
  if (k.includes('_ct_') || k.includes('contraction') || k.includes('contact') || k.includes('rfd')) {
    return 0;
  }
  return 1;
}

function readAllTeamDefaultsMap() {
  try {
    const raw = localStorage.getItem(VALD_TEAM_DEFAULTS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

export function getTeamDefaultValdMetrics(testType = null) {
  const map = readAllTeamDefaultsMap();
  if (!testType) return map;
  const normKey = normalizeTestTypeCode(testType);
  return Array.isArray(map[normKey]) ? map[normKey] : [];
}

export function isTeamDefaultValdMetric(testType, metricName) {
  const target = String(metricName || '').trim().toLowerCase();
  if (!target) return false;
  return getTeamDefaultValdMetrics(testType).some((n) => String(n).trim().toLowerCase() === target);
}

export function toggleTeamDefaultValdMetric(testType, metricName, unit = '') {
  const normKey = normalizeTestTypeCode(testType);
  const cleanName = String(metricName || '').trim();
  if (!normKey || !cleanName) return { isDefault: false, list: [] };
  const map = readAllTeamDefaultsMap();
  const prev = Array.isArray(map[normKey]) ? [...map[normKey]] : [];
  const lower = cleanName.toLowerCase();
  const existsIdx = prev.findIndex((n) => String(n).trim().toLowerCase() === lower);
  let nextList;
  let isDefault;
  if (existsIdx >= 0) {
    nextList = prev.filter((_, idx) => idx !== existsIdx);
    isDefault = false;
  } else {
    nextList = [...prev, cleanName];
    isDefault = true;
  }
  map[normKey] = nextList;
  try {
    localStorage.setItem(VALD_TEAM_DEFAULTS_KEY, JSON.stringify(map));
  } catch (_) {}

  if (isSupabaseConfigured && supabase) {
    const cleanUnit = unit ? String(unit).trim() : null;
    supabase
      .from('custom_metric_definitions')
      .upsert(
        [
          {
            test_type: normKey,
            metric_name: cleanName,
            unit: cleanUnit,
            is_default_team: isDefault
          }
        ],
        { onConflict: 'test_type,metric_name' }
      )
      .then(({ error }) => {
        if (error && (error.code === '42703' || error.code === 'PGRST204') && isDefault) {
          supabase
            .from('custom_metric_definitions')
            .upsert(
              [{ test_type: normKey, metric_name: cleanName, unit: cleanUnit }],
              { onConflict: 'test_type,metric_name' }
            )
            .catch(() => {});
        }
      })
      .catch(() => {});
  }
  return { isDefault, list: nextList };
}

export async function fetchTeamSharedValdConfigFromCloud() {
  if (!isSupabaseConfigured || !supabase) {
    return {
      teamDefaultsMap: readAllTeamDefaultsMap(),
      calcMode: getDefaultValdCalcMode()
    };
  }

  let nextDefaultsMap = null;
  let cloudCalcMode = null;

  try {
    let rows = null;
    const { data, error } = await supabase
      .from('custom_metric_definitions')
      .select('test_type, metric_name, unit, is_default_team');

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const { data: fallbackRows } = await supabase
        .from('custom_metric_definitions')
        .select('test_type, metric_name, unit');
      rows = Array.isArray(fallbackRows) ? fallbackRows : null;
    } else if (!error && Array.isArray(data)) {
      rows = data;
    }

    if (Array.isArray(rows)) {
      const hasDefaultCol = rows.some((r) => typeof r.is_default_team === 'boolean');
      if (hasDefaultCol) {
        nextDefaultsMap = {};
      }
      rows.forEach((row) => {
        if (row.test_type === TEAM_CONFIG_TYPE && row.metric_name === TEAM_CALC_MODE_KEY) {
          const m = String(row.unit || '').trim();
          if (m === 'best' || m === 'top3_mean' || m === 'manual') {
            cloudCalcMode = m;
          }
          return;
        }
        if (row.is_default_team === true && row.test_type && row.metric_name) {
          const normKey = normalizeTestTypeCode(row.test_type);
          if (!nextDefaultsMap[normKey]) nextDefaultsMap[normKey] = [];
          const cleanName = String(row.metric_name).trim();
          if (
            !nextDefaultsMap[normKey].some(
              (n) => n.toLowerCase() === cleanName.toLowerCase()
            )
          ) {
            nextDefaultsMap[normKey].push(cleanName);
          }
        }
      });
    }
  } catch (_) {}

  try {
    const { data: valdRow, error: valdErr } = await supabase
      .from('vald_integrations')
      .select('vald_calc_mode')
      .eq('id', 'default')
      .maybeSingle();
    if (!valdErr && valdRow?.vald_calc_mode) {
      const m = String(valdRow.vald_calc_mode).trim();
      if (m === 'best' || m === 'top3_mean' || m === 'manual') {
        cloudCalcMode = m;
      }
    }
  } catch (_) {}

  if (nextDefaultsMap !== null) {
    try {
      localStorage.setItem(VALD_TEAM_DEFAULTS_KEY, JSON.stringify(nextDefaultsMap));
    } catch (_) {}
  }

  if (cloudCalcMode) {
    try {
      localStorage.setItem(VALD_CALC_MODE_KEY, cloudCalcMode);
    } catch (_) {}
  }

  return {
    teamDefaultsMap: nextDefaultsMap ?? readAllTeamDefaultsMap(),
    calcMode: cloudCalcMode || getDefaultValdCalcMode()
  };
}

export function subscribeToTeamSharedValdConfig(onUpdate) {
  if (!isSupabaseConfigured || !supabase || typeof onUpdate !== 'function') {
    return () => {};
  }
  const channel = supabase
    .channel(`vald-team-shared-cfg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'custom_metric_definitions' },
      () => {
        fetchTeamSharedValdConfigFromCloud().then(onUpdate).catch(() => {});
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'vald_integrations' },
      () => {
        fetchTeamSharedValdConfigFromCloud().then(onUpdate).catch(() => {});
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

function getCustomNumberDecimals(unit = '') {
  const u = String(unit || '').toLowerCase();
  if (u.includes('n/s') || u.includes('ms')) return 0;
  if (u === 's' || u.includes('m/s')) return 2;
  if (u.includes('n·s') || u.includes('deg') || u.includes('°') || u.includes('cm')) return 1;
  return 1;
}

function averageSelectedTrials(trialsList = []) {
  if (!Array.isArray(trialsList) || trialsList.length === 0) {
    return { metrics: {}, customMetricsMap: {} };
  }
  const sums = {};
  const counts = {};
  const customAcc = {};

  trialsList.forEach((tr) => {
    Object.entries(tr.metrics || {}).forEach(([k, val]) => {
      const n = Number(val);
      if (val !== null && val !== undefined && Number.isFinite(n)) {
        sums[k] = (sums[k] || 0) + n;
        counts[k] = (counts[k] || 0) + 1;
      }
    });
    (tr.customMetricsList || []).forEach((cm) => {
      if (!cm?.testType || !cm?.metric_name) return;
      const ck = `${cm.testType}::${String(cm.metric_name).trim().toLowerCase()}`;
      if (!customAcc[ck]) {
        customAcc[ck] = {
          testType: cm.testType,
          metric_name: cm.metric_name,
          vald_code: cm.vald_code || '',
          unit: cm.unit || '',
          is_bilateral_lr: Boolean(cm.is_bilateral_lr),
          is_hidden: cm.is_hidden === undefined ? false : Boolean(cm.is_hidden),
          is_vald: Boolean(cm.is_vald),
          valSum: 0,
          valCount: 0,
          sxSum: 0,
          sxCount: 0,
          dxSum: 0,
          dxCount: 0
        };
      }
      const bucket = customAcc[ck];
      if (!cm.is_hidden) bucket.is_hidden = false;
      if (cm.is_bilateral_lr) bucket.is_bilateral_lr = true;
      const scN = Number(cm.metric_value);
      if (cm.metric_value !== null && cm.metric_value !== undefined && Number.isFinite(scN)) {
        bucket.valSum += scN;
        bucket.valCount += 1;
      }
      const sxN = Number(cm.metric_value_sx);
      if (cm.metric_value_sx !== null && cm.metric_value_sx !== undefined && Number.isFinite(sxN)) {
        bucket.sxSum += sxN;
        bucket.sxCount += 1;
      }
      const dxN = Number(cm.metric_value_dx);
      if (cm.metric_value_dx !== null && cm.metric_value_dx !== undefined && Number.isFinite(dxN)) {
        bucket.dxSum += dxN;
        bucket.dxCount += 1;
      }
    });
  });

  const metrics = {};
  Object.keys(sums).forEach((k) => {
    metrics[k] = roundVal(sums[k] / counts[k], getFieldDecimals(k));
  });

  const customMetricsMap = {};
  Object.values(customAcc).forEach((b) => {
    if (b.sxCount === 0 && b.dxCount === 0 && b.valCount === 0) return;
    if (!customMetricsMap[b.testType]) customMetricsMap[b.testType] = [];
    const dec = getCustomNumberDecimals(b.unit);
    const hasBi = Boolean(b.is_bilateral_lr || b.sxCount > 0 || b.dxCount > 0);
    customMetricsMap[b.testType].push({
      metric_name: b.metric_name,
      vald_code: b.vald_code || '',
      unit: b.unit,
      is_bilateral_lr: hasBi,
      metric_value: !hasBi && b.valCount > 0 ? roundVal(b.valSum / b.valCount, dec) : null,
      metric_value_sx: b.sxCount > 0 ? roundVal(b.sxSum / b.sxCount, dec) : null,
      metric_value_dx: b.dxCount > 0 ? roundVal(b.dxSum / b.dxCount, dec) : null,
      is_hidden: b.is_hidden,
      is_visible: !b.is_hidden,
      is_vald: b.is_vald
    });
  });

  return { metrics, customMetricsMap };
}

function mergeCustomArrays(targetMap, incomingList = []) {
  incomingList.forEach((cm) => {
    if (!cm?.testType || !cm?.metric_name) return;
    if (!targetMap[cm.testType]) targetMap[cm.testType] = [];
    const lowerName = String(cm.metric_name).trim().toLowerCase();
    const existing = targetMap[cm.testType].find(
      (item) => String(item.metric_name || '').trim().toLowerCase() === lowerName
    );
    const hiddenFlag = Boolean(cm.is_hidden);
    if (existing) {
      if (cm.metric_value !== null && cm.metric_value !== undefined) {
        existing.metric_value = cm.metric_value;
      }
      if (cm.metric_value_sx !== null && cm.metric_value_sx !== undefined) {
        existing.metric_value_sx = cm.metric_value_sx;
      }
      if (cm.metric_value_dx !== null && cm.metric_value_dx !== undefined) {
        existing.metric_value_dx = cm.metric_value_dx;
      }
      if (cm.is_bilateral_lr || cm.metric_value_sx !== null || cm.metric_value_dx !== null) {
        existing.is_bilateral_lr = true;
      }
      if (!hiddenFlag) {
        existing.is_hidden = false;
        existing.is_visible = true;
      }
      if (cm.is_vald) existing.is_vald = true;
      if (cm.vald_code && !existing.vald_code) existing.vald_code = cm.vald_code;
    } else {
      targetMap[cm.testType].push({
        metric_name: cm.metric_name,
        vald_code: cm.vald_code || '',
        unit: cm.unit || '',
        is_bilateral_lr: Boolean(cm.is_bilateral_lr || cm.metric_value_sx !== null || cm.metric_value_dx !== null),
        metric_value: cm.metric_value ?? null,
        metric_value_sx: cm.metric_value_sx ?? null,
        metric_value_dx: cm.metric_value_dx ?? null,
        is_hidden: hiddenFlag,
        is_visible: !hiddenFlag,
        is_vald: Boolean(cm.is_vald)
      });
    }
  });
}

/**
 * Calcola le metriche aggregate a partire dai trials della giornata secondo la modalità scelta:
 * - 'best' (default): singolo miglior tentativo (tutte le metriche provengono da quel preciso trial)
 * - 'top3_mean': media dei migliori 3 tentativi selezionati
 * - 'manual': sui soli tentativi spuntati, applica manualStrategy ('best' | 'mean')
 */
export function computeAggregatedMetricsFromTrials(
  category,
  trials = [],
  mode = 'best',
  manualStrategy = 'best'
) {
  const safeTrials = Array.isArray(trials) ? trials : [];
  const enabled = safeTrials.filter((t) => t && t.selected !== false);
  if (enabled.length === 0) {
    return {
      metrics: {},
      customMetricsMap: {},
      bestTrialIds: [],
      usedTrialIds: [],
      countSelected: 0,
      countTotal: safeTrials.length
    };
  }

  const sortDesc = (list) =>
    [...list].sort((a, b) => (Number(b.keyMetricValue) || -1) - (Number(a.keyMetricValue) || -1));

  const isSplitCategory =
    ['SL_CMJ', 'SL_DJ', 'ISO_QUAD', 'ISO_CURL'].includes(category) ||
    enabled.some((t) => t.trialLimb === 'SX' || t.trialLimb === 'DX');
  const effectiveBestMode = mode === 'best' || (mode === 'manual' && manualStrategy === 'best');
  const effectiveTop3 = mode === 'top3_mean';

  if (isSplitCategory) {
    const sxList = sortDesc(enabled.filter((t) => t.trialLimb === 'SX'));
    const dxList = sortDesc(enabled.filter((t) => t.trialLimb === 'DX'));
    const trialBothList = sortDesc(enabled.filter((t) => t.trialLimb === 'TRIAL'));

    const pickCount = effectiveBestMode ? 1 : effectiveTop3 ? 3 : enabled.length;
    const chosenSX = sxList.slice(0, pickCount);
    const chosenDX = dxList.slice(0, pickCount);
    const chosenBoth = trialBothList.slice(0, pickCount);

    const combinedMetrics = {};
    const combinedCustom = {};

    const applySide = (chosen) => {
      if (chosen.length === 0) return;
      if (chosen.length === 1) {
        Object.assign(combinedMetrics, chosen[0].metrics || {});
        mergeCustomArrays(combinedCustom, chosen[0].customMetricsList || []);
      } else {
        const avg = averageSelectedTrials(chosen);
        Object.assign(combinedMetrics, avg.metrics);
        Object.entries(avg.customMetricsMap).forEach(([k, arr]) => {
          mergeCustomArrays(
            combinedCustom,
            (arr || []).map((item) => ({ ...item, testType: k }))
          );
        });
      }
    };

    applySide(chosenBoth);
    applySide(chosenSX);
    applySide(chosenDX);

    const bestIds = [
      sxList[0]?.trialId,
      dxList[0]?.trialId,
      trialBothList[0]?.trialId
    ].filter(Boolean);
    const usedIds = [...chosenSX, ...chosenDX, ...chosenBoth].map((t) => t.trialId).filter(Boolean);

    return {
      metrics: combinedMetrics,
      customMetricsMap: combinedCustom,
      bestTrialIds: bestIds,
      usedTrialIds: usedIds,
      countSelected: enabled.length,
      countTotal: safeTrials.length
    };
  }

  // Categorie bilaterali (CMJ_BILATERALE, DJ_BILATERALE)
  const ranked = sortDesc(enabled);
  const bestTrialIds = ranked[0]?.trialId ? [ranked[0].trialId] : [];
  const chosen = effectiveBestMode
    ? ranked.slice(0, 1)
    : effectiveTop3
    ? ranked.slice(0, 3)
    : ranked;

  if (chosen.length === 1) {
    const customMap = {};
    mergeCustomArrays(customMap, chosen[0].customMetricsList || []);
    return {
      metrics: { ...(chosen[0].metrics || {}) },
      customMetricsMap: customMap,
      bestTrialIds,
      usedTrialIds: [chosen[0].trialId],
      countSelected: enabled.length,
      countTotal: safeTrials.length
    };
  }

  const avg = averageSelectedTrials(chosen);
  return {
    metrics: avg.metrics,
    customMetricsMap: avg.customMetricsMap,
    bestTrialIds,
    usedTrialIds: chosen.map((t) => t.trialId),
    countSelected: enabled.length,
    countTotal: safeTrials.length
  };
}

export function collectAthleteValdVisibilityMap(testsList = [], testType = null) {
  const visMap = new Map();
  if (!Array.isArray(testsList) || !testType) return visMap;
  const targetType = normalizeTestTypeCode(testType);
  testsList.forEach((sess) => {
    const cmMap = sess?.custom_metrics;
    if (!cmMap || typeof cmMap !== 'object') return;
    Object.entries(cmMap).forEach(([k, arr]) => {
      if (normalizeTestTypeCode(k) !== targetType || !Array.isArray(arr)) return;
      arr.forEach((item) => {
        if (!item?.metric_name) return;
        const lower = String(item.metric_name).trim().toLowerCase();
        const isVis = !Boolean(item.is_hidden);
        if (isVis || !visMap.has(lower)) {
          visMap.set(lower, isVis);
        }
      });
    });
  });
  return visMap;
}

const TEST_TYPE_DISPLAY_LABELS = {
  CMJ_BILATERALE: 'CMJ Bipodalico',
  CMJ_MONOPODALICO: 'Single Leg CMJ',
  RSI_DROP_JUMP: 'Drop Jump Bipodalico',
  SL_DROP_JUMP: 'SL Drop Jump',
  ISO_PUSH_LEG_EXT: 'Iso Quad Strength Test 60°',
  ISO_PUSH_LEG_CURL: 'Hamstring Prone 90°'
};

export function collectValdMetricCatalogForTestType(testsList = [], testTypes = [], operatedLimb = 'DX') {
  const arrTypes = (Array.isArray(testTypes) ? testTypes : [testTypes])
    .map((t) => normalizeTestTypeCode(t))
    .filter(Boolean);
  if (arrTypes.length === 0 || !Array.isArray(testsList)) return [];
  const targetSet = new Set(arrTypes);
  const teamDefaultsByType = {};
  arrTypes.forEach((tt) => {
    teamDefaultsByType[tt] = new Set(
      getTeamDefaultValdMetrics(tt).map((n) => String(n).trim().toLowerCase())
    );
  });

  const sorted = sortTestsByDate(testsList);
  const catalogMap = new Map();

  sorted.forEach((sess) => {
    const cmMap = sess?.custom_metrics;
    if (!cmMap || typeof cmMap !== 'object') return;
    const sessOp = resolveOperatedLimb(sess, operatedLimb);
    const sessDate = sess.date || (sess.data_valutazione ? String(sess.data_valutazione).slice(0, 10) : '');

    Object.entries(cmMap).forEach(([rawKey, items]) => {
      const normType = normalizeTestTypeCode(rawKey);
      if (!targetSet.has(normType) || !Array.isArray(items)) return;

      items.forEach((item) => {
        if (!item?.metric_name) return;
        const cleanName = String(item.metric_name).trim();
        if (!cleanName) return;
        const lower = cleanName.toLowerCase();
        const mapKey = `${normType}::${lower}`;

        const sxVal = item.metric_value_sx !== null && item.metric_value_sx !== undefined ? Number(item.metric_value_sx) : null;
        const dxVal = item.metric_value_dx !== null && item.metric_value_dx !== undefined ? Number(item.metric_value_dx) : null;
        const scVal = item.metric_value !== null && item.metric_value !== undefined ? Number(item.metric_value) : null;
        const hasBi = Boolean(item.is_bilateral_lr || (sxVal !== null && Number.isFinite(sxVal)) || (dxVal !== null && Number.isFinite(dxVal)));
        const lsi = hasBi && sxVal !== null && dxVal !== null ? calculateLimbLsi(sxVal, dxVal, sessOp) : null;
        const isVis = !Boolean(item.is_hidden);

        const prev = catalogMap.get(mapKey);
        if (!prev) {
          catalogMap.set(mapKey, {
            id: mapKey,
            testType: normType,
            testLabel: TEST_TYPE_DISPLAY_LABELS[normType] || getValdDynamicDisplayName(normType),
            metricName: cleanName,
            unit: item.unit ? String(item.unit).trim() : '',
            valdCode: item.vald_code ? String(item.vald_code).trim() : '',
            isBilateralLR: hasBi,
            isVisible: isVis,
            isTeamDefault: Boolean(teamDefaultsByType[normType]?.has(lower)),
            isVald: Boolean(item.is_vald || item.vald_code || (sess.vald_trial_groups && Object.keys(sess.vald_trial_groups).length > 0)),
            sessionsCount: 1,
            latestValue: !hasBi && scVal !== null && Number.isFinite(scVal) ? scVal : null,
            latestSx: hasBi && sxVal !== null && Number.isFinite(sxVal) ? sxVal : null,
            latestDx: hasBi && dxVal !== null && Number.isFinite(dxVal) ? dxVal : null,
            latestLsi: lsi,
            latestDate: sessDate
          });
        } else {
          prev.sessionsCount += 1;
          if (isVis) prev.isVisible = true;
          if (hasBi) prev.isBilateralLR = true;
          if (item.unit && !prev.unit) prev.unit = String(item.unit).trim();
          if (item.vald_code && !prev.valdCode) prev.valdCode = String(item.vald_code).trim();
          if (hasBi && (sxVal !== null || dxVal !== null)) {
            if (sxVal !== null && Number.isFinite(sxVal)) prev.latestSx = sxVal;
            if (dxVal !== null && Number.isFinite(dxVal)) prev.latestDx = dxVal;
            if (lsi !== null) prev.latestLsi = lsi;
          } else if (!hasBi && scVal !== null && Number.isFinite(scVal)) {
            prev.latestValue = scVal;
          }
          if (sessDate) prev.latestDate = sessDate;
        }
      });
    });
  });

  return Array.from(catalogMap.values()).sort((a, b) => {
    if (a.isVisible !== b.isVisible) return a.isVisible ? -1 : 1;
    return a.metricName.localeCompare(b.metricName, 'it', { sensitivity: 'base' });
  });
}

export async function setAthleteValdMetricVisibility(
  patient,
  testsList,
  testType,
  metricName,
  makeVisible
) {
  if (!Array.isArray(testsList) || !testType || !metricName) return testsList || [];
  const normType = normalizeTestTypeCode(testType);
  const targetLower = String(metricName).trim().toLowerCase();
  const visibleFlag = Boolean(makeVisible);
  const touched = [];

  const updated = testsList.map((sess) => {
    let changed = false;
    let nextCustomMap = sess?.custom_metrics;

    if (nextCustomMap && typeof nextCustomMap === 'object') {
      const copyMap = { ...nextCustomMap };
      Object.entries(copyMap).forEach(([k, list]) => {
        if (normalizeTestTypeCode(k) !== normType || !Array.isArray(list)) return;
        const nextList = list.map((item) => {
          if (String(item?.metric_name || '').trim().toLowerCase() !== targetLower) return item;
          if (Boolean(item.is_hidden) !== !visibleFlag) {
            changed = true;
          }
          return {
            ...item,
            is_hidden: !visibleFlag,
            is_visible: visibleFlag
          };
        });
        copyMap[k] = nextList;
      });
      if (changed) nextCustomMap = copyMap;
    }

    let nextGroups = sess?.vald_trial_groups;
    if (nextGroups && typeof nextGroups === 'object') {
      let groupsChanged = false;
      const copyGroups = { ...nextGroups };
      Object.entries(copyGroups).forEach(([catKey, grp]) => {
        if (VALD_CATEGORY_META[catKey]?.customKey !== normType || !Array.isArray(grp?.trials)) return;
        const nextTrials = grp.trials.map((tr) => {
          if (!Array.isArray(tr?.customMetricsList)) return tr;
          let trChanged = false;
          const nextCmList = tr.customMetricsList.map((cm) => {
            if (String(cm?.metric_name || '').trim().toLowerCase() !== targetLower) return cm;
            if (Boolean(cm.is_hidden) !== !visibleFlag) trChanged = true;
            return { ...cm, is_hidden: !visibleFlag, is_visible: visibleFlag };
          });
          if (!trChanged) return tr;
          groupsChanged = true;
          return { ...tr, customMetricsList: nextCmList };
        });
        if (groupsChanged) {
          copyGroups[catKey] = { ...grp, trials: nextTrials };
        }
      });
      if (groupsChanged) {
        nextGroups = copyGroups;
        changed = true;
      }
    }

    if (!changed) return sess;

    const rebuilt = createTestObject(
      {
        ...sess,
        custom_metrics: nextCustomMap,
        vald_trial_groups: nextGroups
      },
      patient?.id || sess.patient_id,
      sess.num || 1
    );
    touched.push(rebuilt);
    return rebuilt;
  });

  const sorted = sortTestsByDate(updated);
  if (patient?.id && touched.length > 0) {
    for (const s of touched) {
      persistSingleValdSession(patient.id, s).catch(() => {});
    }
  }
  return sorted;
}

export function applyValdGroupToSession(
  sessionObj,
  groupObj,
  patientId,
  operatedLimb = 'DX',
  athleteVisibilityMap = null
) {
  if (!sessionObj || !groupObj || !groupObj.category) return sessionObj;
  const cat = groupObj.category;
  const mode = groupObj.aggregationMode || 'best';
  const manualStrategy = groupObj.manualStrategy || 'best';
  const trials = Array.isArray(groupObj.trials) ? groupObj.trials : [];

  const computed = computeAggregatedMetricsFromTrials(cat, trials, mode, manualStrategy);
  const customKey = VALD_CATEGORY_META[cat]?.customKey || (isDynamicValdCategory(cat) ? cat : null);

  const clearedRaw = { ...sessionObj };
  // Azzera solo i campi di questa specifica categoria prima di riscrivere il risultato ricalcolato
  (CATEGORY_RAW_FIELDS[cat] || []).forEach((fk) => {
    clearedRaw[fk] = null;
  });

  // Aggiorna custom_metrics per questa categoria mantenendo eventuali metriche non-VALD create a mano
  const nextCustomMap = { ...(sessionObj.custom_metrics || {}) };
  if (customKey) {
    const importedMetricNames = new Set();
    trials.forEach((tr) =>
      (tr.customMetricsList || []).forEach((cm) => {
        if (cm?.metric_name) importedMetricNames.add(cm.metric_name.trim().toLowerCase());
      })
    );
    const existingList = Array.isArray(nextCustomMap[customKey]) ? nextCustomMap[customKey] : [];
    const existingByName = new Map();
    existingList.forEach((item) => {
      if (item?.metric_name) {
        existingByName.set(String(item.metric_name).trim().toLowerCase(), item);
      }
    });
    const teamDefaultsSet = new Set(
      getTeamDefaultValdMetrics(customKey).map((n) => String(n).trim().toLowerCase())
    );

    const manualOnly = existingList.filter(
      (item) => !importedMetricNames.has(String(item?.metric_name || '').trim().toLowerCase())
    );
    const computedList = (
      Array.isArray(computed.customMetricsMap[customKey])
        ? computed.customMetricsMap[customKey]
        : []
    ).map((cm) => {
      const lower = String(cm.metric_name || '').trim().toLowerCase();
      const prev = existingByName.get(lower);
      let isVisible;
      if (athleteVisibilityMap instanceof Map && athleteVisibilityMap.has(lower)) {
        isVisible = Boolean(athleteVisibilityMap.get(lower));
      } else if (prev !== undefined && prev.is_hidden !== undefined) {
        isVisible = !Boolean(prev.is_hidden);
      } else if (teamDefaultsSet.has(lower)) {
        isVisible = true;
      } else {
        isVisible = !Boolean(cm.is_hidden);
      }
      return {
        ...cm,
        is_hidden: !isVisible,
        is_visible: isVisible
      };
    });
    nextCustomMap[customKey] = [...manualOnly, ...computedList];
  }

  const nextGroups = {
    ...(sessionObj.vald_trial_groups || {}),
    [cat]: {
      category: cat,
      aggregationMode: mode,
      manualStrategy,
      trials
    }
  };

  const valdIds = Array.from(
    new Set([
      ...(Array.isArray(sessionObj.vald_test_ids) ? sessionObj.vald_test_ids : []),
      ...trials.map((t) => t.valdTestId).filter(Boolean)
    ])
  );

  return createTestObject(
    {
      ...clearedRaw,
      ...computed.metrics,
      ginocchio_operato: resolveOperatedLimb(sessionObj, operatedLimb),
      custom_metrics: nextCustomMap,
      vald_trial_groups: nextGroups,
      vald_test_ids: valdIds,
      vald_test_id: valdIds.join(',') || sessionObj.vald_test_id || null
    },
    patientId || sessionObj.patient_id,
    sessionObj.num || 1
  );
}

export function getSessionValdTrialsSummary(sessionObj) {
  const groups =
    sessionObj?.vald_trial_groups && typeof sessionObj.vald_trial_groups === 'object'
      ? sessionObj.vald_trial_groups
      : {};
  const entries = Object.entries(groups)
    .filter(([, g]) => Array.isArray(g?.trials) && g.trials.length > 0)
    .map(([category, g]) => ({
      category,
      label: getValdDynamicDisplayName(category),
      group: g,
      totalCount: g.trials.length,
      selectedCount: g.trials.filter((t) => t.selected !== false).length
    }));
  const totalTrials = entries.reduce((acc, item) => acc + item.totalCount, 0);
  return { totalTrials, categories: entries, groupsMap: groups };
}

export async function persistSingleValdSession(patientId, session) {
  if (!patientId || !session) return;
  saveTestToSupabase(session).catch(() => {});
  if (session.custom_metrics && typeof session.custom_metrics === 'object') {
    for (const [ttKey, cmList] of Object.entries(session.custom_metrics)) {
      if (Array.isArray(cmList) && cmList.length > 0) {
        saveCustomMetricsToSupabase({
          patientId,
          evaluationId: session.id,
          sessionKey: session.session_id || session.id,
          testTypeInput: ttKey,
          customMetricsList: cmList
        }).catch(() => {});
      }
    }
  }
}

export async function recalculateAllPatientValdSessions(patient, testsList, newMode) {
  if (!patient?.id || !Array.isArray(testsList)) return testsList;
  setDefaultValdCalcMode(newMode);
  const opLimb = resolveOperatedLimb(patient, 'DX');
  const touched = [];

  const updated = testsList.map((sess) => {
    const groups = sess?.vald_trial_groups;
    if (!groups || typeof groups !== 'object' || Object.keys(groups).length === 0) {
      return sess;
    }
    let nextSess = sess;
    Object.values(groups).forEach((grp) => {
      if (!grp?.category || !Array.isArray(grp.trials) || grp.trials.length === 0) return;
      nextSess = applyValdGroupToSession(
        nextSess,
        { ...grp, aggregationMode: newMode },
        patient.id,
        opLimb
      );
    });
    touched.push(nextSess);
    return nextSess;
  });

  const sorted = sortTestsByDate(updated);
  for (const s of touched) {
    saveTestToSupabase(s).catch(() => {});
    if (s.custom_metrics && typeof s.custom_metrics === 'object') {
      for (const [ttKey, cmList] of Object.entries(s.custom_metrics)) {
        if (Array.isArray(cmList) && cmList.length > 0) {
          saveCustomMetricsToSupabase({
            patientId: patient.id,
            evaluationId: s.id,
            sessionKey: s.session_id || s.id,
            testTypeInput: ttKey,
            customMetricsList: cmList
          }).catch(() => {});
        }
      }
    }
  }
  return sorted;
}

function stripEmptyOrMigratedValdCategory(sess, catToStrip, incomingIdsSet, patientId, operatedLimb, athleteVisMap) {
  const existingGroup = sess?.vald_trial_groups?.[catToStrip];
  if (!existingGroup || !Array.isArray(existingGroup.trials)) return { changed: false, session: sess };

  const remainingTrials = existingGroup.trials.filter((tr) => {
    const tid = String(tr?.valdTestId || '').trim();
    const bare = tid.replace(/^(forcedecks|dynamo):/i, '');
    return !incomingIdsSet.has(tid) && !incomingIdsSet.has(bare);
  });

  if (remainingTrials.length === existingGroup.trials.length) {
    return { changed: false, session: sess };
  }

  if (remainingTrials.length > 0) {
    const refreshed = applyValdGroupToSession(
      sess,
      { ...existingGroup, trials: remainingTrials },
      patientId,
      operatedLimb,
      athleteVisMap
    );
    return { changed: true, session: refreshed };
  }

  const nextSess = { ...sess };
  (CATEGORY_RAW_FIELDS[catToStrip] || []).forEach((fk) => {
    nextSess[fk] = null;
  });

  const nextGroups = { ...(sess.vald_trial_groups || {}) };
  delete nextGroups[catToStrip];
  nextSess.vald_trial_groups = nextGroups;

  const customKey = VALD_CATEGORY_META[catToStrip]?.customKey || (isDynamicValdCategory(catToStrip) ? catToStrip : null);
  if (customKey && nextSess.custom_metrics?.[customKey]) {
    const nextCustom = { ...nextSess.custom_metrics };
    const nonValdOnly = nextCustom[customKey].filter((m) => !m?.is_vald);
    if (nonValdOnly.length > 0) {
      nextCustom[customKey] = nonValdOnly;
    } else {
      delete nextCustom[customKey];
    }
    nextSess.custom_metrics = nextCustom;
  }

  return {
    changed: true,
    session: createTestObject(nextSess, patientId || sess.patient_id, sess.num || 1)
  };
}

export async function syncValdTestsForPatient({
  patient,
  valdProfileId,
  calcMode,
  forceResync = false
}) {
  const profileId = String(valdProfileId || resolvePatientValdProfileId(patient) || '').trim();
  if (!patient?.id || !profileId) {
    return { ok: false, importedCount: 0, error: 'Profilo VALD non abbinato per questo atleta.' };
  }

  if (forceResync) {
    clearPatientValdCache(patient.id);
  }

  const activeCalcMode = calcMode || getDefaultValdCalcMode();
  const existingValdTestIds = forceResync ? [] : collectExistingValdTestIds(patient);
  const bodyMass = Number(patient?.peso_kg ?? patient?.peso) || 75;
  const operatedLimb = resolveOperatedLimb(patient, 'DX');

  const data = await callValdBackend('sync', {
    method: 'POST',
    body: {
      profileId,
      existingValdTestIds,
      forceResync: Boolean(forceResync),
      patientBodyMassKg: bodyMass,
      operatedLimb
    }
  });

  const records = Array.isArray(data.records) ? data.records : [];
  if (records.length === 0) {
    return {
      ok: true,
      importedCount: 0,
      importedTrialsCount: 0,
      updatedTests: null,
      warnings: data.warnings || []
    };
  }

  let workingTests = Array.isArray(patient.tests) ? [...patient.tests] : [];
  const newlyImportedIds = [];
  const touchedSessionsMap = new Map();
  let importedTrialsTotal = 0;

  for (const rec of records) {
    const category = rec.category;
    if (!category || (!VALD_CATEGORY_META[category] && !isDynamicValdCategory(category))) continue;

    const incomingIds = Array.isArray(rec.vald_test_ids)
      ? rec.vald_test_ids
      : rec.vald_test_id
      ? [rec.vald_test_id]
      : [];
    const incomingTrials = Array.isArray(rec.trials) ? rec.trials : [];
    const isoDate = rec.data_valutazione || new Date().toISOString().slice(0, 10);

    const incomingIdTokens = new Set();
    incomingIds.forEach((id) => {
      const clean = String(id).trim();
      if (!clean) return;
      incomingIdTokens.add(clean);
      incomingIdTokens.add(clean.replace(/^(forcedecks|dynamo):/i, ''));
    });

    if (forceResync) {
      // Rimuove eventuali vecchi tentativi classificati sotto categorie errate (es. SL_DJ importato come CMJ_BILATERALE)
      workingTests = workingTests.map((sess) => {
        const groups = sess?.vald_trial_groups;
        if (!groups || typeof groups !== 'object') return sess;
        let currentSess = sess;
        let mutated = false;
        Object.keys(groups).forEach((otherCat) => {
          if (otherCat === category) return;
          const customKeyOther =
            VALD_CATEGORY_META[otherCat]?.customKey || (isDynamicValdCategory(otherCat) ? otherCat : null);
          const otherVisMap = customKeyOther
            ? collectAthleteValdVisibilityMap(workingTests, customKeyOther)
            : null;
          const resStrip = stripEmptyOrMigratedValdCategory(
            currentSess,
            otherCat,
            incomingIdTokens,
            patient.id,
            operatedLimb,
            otherVisMap
          );
          if (resStrip.changed) {
            currentSess = resStrip.session;
            mutated = true;
          }
        });
        if (mutated) {
          touchedSessionsMap.set(String(currentSess.id), currentSess);
        }
        return currentSess;
      });
    }

    const existingIdsCheck = forceResync
      ? new Set()
      : new Set(
          workingTests.flatMap((t) => [
            ...(Array.isArray(t.vald_test_ids) ? t.vald_test_ids : []),
            ...(t.vald_test_id ? String(t.vald_test_id).split(',').map((s) => s.trim()) : [])
          ])
        );

    const freshTrials = forceResync
      ? incomingTrials
      : incomingTrials.filter((tr) => !existingIdsCheck.has(tr.valdTestId));
    const freshValdIds = forceResync
      ? incomingIds
      : incomingIds.filter((id) => !existingIdsCheck.has(id));
    if (freshTrials.length === 0 && freshValdIds.length === 0) continue;

    newlyImportedIds.push(...freshValdIds);
    importedTrialsTotal += freshTrials.length || 1;

    const sameDateIdx = workingTests.findIndex(
      (t) => String(t?.data_valutazione || '').slice(0, 10) === isoDate
    );

    if (sameDateIdx >= 0) {
      const targetSess = workingTests[sameDateIdx];
      const existingGroup = targetSess.vald_trial_groups?.[category];
      const mergedTrialsMap = new Map();
      (existingGroup?.trials || []).forEach((tr) => mergedTrialsMap.set(tr.trialId, tr));
      freshTrials.forEach((tr) => {
        const prevTrial = mergedTrialsMap.get(tr.trialId);
        mergedTrialsMap.set(tr.trialId, {
          ...tr,
          selected: prevTrial ? prevTrial.selected : tr.selected
        });
      });
      const mergedTrials = Array.from(mergedTrialsMap.values()).map((tr, i) => ({
        ...tr,
        trialNumber: i + 1
      }));

      const nextGroup = {
        category,
        aggregationMode: existingGroup?.aggregationMode || activeCalcMode,
        manualStrategy: existingGroup?.manualStrategy || 'best',
        trials: mergedTrials
      };

      const customKeyForCat =
        VALD_CATEGORY_META[category]?.customKey || (isDynamicValdCategory(category) ? category : null);
      const athleteVisMap = customKeyForCat
        ? collectAthleteValdVisibilityMap(workingTests, customKeyForCat)
        : null;

      const updatedSess = applyValdGroupToSession(
        targetSess,
        nextGroup,
        patient.id,
        operatedLimb,
        athleteVisMap
      );
      workingTests[sameDateIdx] = updatedSess;
      touchedSessionsMap.set(String(updatedSess.id), updatedSess);
    } else {
      const baseSess = createTestObject(
        {
          session_name: `VALD Sync (${isoDate.split('-').reverse().join('/')})`,
          data_valutazione: isoDate,
          test_module: rec.test_module || 'ALL',
          ginocchio_operato: operatedLimb,
          vald_test_ids: freshValdIds,
          vald_test_id: freshValdIds.join(',')
        },
        patient.id,
        workingTests.length + 1
      );
      const nextGroup = {
        category,
        aggregationMode: activeCalcMode,
        manualStrategy: 'best',
        trials: freshTrials.map((tr, i) => ({ ...tr, trialNumber: i + 1 }))
      };
      const customKeyForCat =
        VALD_CATEGORY_META[category]?.customKey || (isDynamicValdCategory(category) ? category : null);
      const athleteVisMap = customKeyForCat
        ? collectAthleteValdVisibilityMap(workingTests, customKeyForCat)
        : null;
      const updatedSess = applyValdGroupToSession(
        baseSess,
        nextGroup,
        patient.id,
        operatedLimb,
        athleteVisMap
      );
      workingTests.push(updatedSess);
      touchedSessionsMap.set(String(updatedSess.id), updatedSess);
    }
  }

  if (newlyImportedIds.length === 0) {
    return {
      ok: true,
      importedCount: 0,
      importedTrialsCount: 0,
      updatedTests: null,
      warnings: data.warnings || []
    };
  }

  recordImportedValdTestIds(patient.id, newlyImportedIds);
  const sortedTests = sortTestsByDate(workingTests);

  for (const session of touchedSessionsMap.values()) {
    saveTestToSupabase(session).catch(() => {});
    if (session.custom_metrics && typeof session.custom_metrics === 'object') {
      for (const [ttKey, cmList] of Object.entries(session.custom_metrics)) {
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
    importedCount: touchedSessionsMap.size,
    importedTrialsCount: importedTrialsTotal,
    updatedTests: sortedTests,
    warnings: data.warnings || []
  };
}
