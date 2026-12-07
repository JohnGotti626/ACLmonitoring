import { supabase, isSupabaseConfigured } from '../lib/supabase';

/**
 * Mappa il modulo UI al codice canonico `test_type` usato nel DB per `custom_metric_definitions` e `patient_custom_metrics`.
 */
export const MODULE_TO_TEST_TYPE = {
  ISO_EXT: 'ISO_PUSH_LEG_EXT',
  ISO_CURL: 'ISO_PUSH_LEG_CURL',
  FORZA_DINAMICA: 'FORZA_ACCESSORIA',
  CMJ_BILATERAL: 'CMJ_BILATERALE',
  CMJ_SL: 'CMJ_MONOPODALICO',
  DJ_BILATERAL: 'RSI_DROP_JUMP',
  DJ_SL: 'SL_DROP_JUMP',
  CLINICAL_SCORES: 'SCORE_CLINICI',
  LSI: 'ISO_PUSH_LEG_EXT',
  FORZA: 'ISO_PUSH_LEG_EXT'
};

export function normalizeTestTypeCode(modOrType) {
  if (!modOrType) return 'CMJ_BILATERALE';
  const raw = String(modOrType).trim();
  if (/^vald_dyn::/i.test(raw)) {
    return `VALD_DYN::${raw.slice('vald_dyn::'.length).trim()}`;
  }
  return MODULE_TO_TEST_TYPE[raw] || raw.toUpperCase();
}

/**
 * Suggerimenti predefiniti per ogni `test_type` (uniti a quelli salvati su Supabase in `custom_metric_definitions`).
 */
export const DEFAULT_CUSTOM_METRIC_SUGGESTIONS = {
  ISO_PUSH_LEG_EXT: [
    { metric_name: 'Angolo Flessione Ginocchio', unit: 'gradi' },
    { metric_name: 'RFD 0-100ms Quadricipite SX', unit: 'N/s' },
    { metric_name: 'RFD 0-100ms Quadricipite DX', unit: 'N/s' },
    { metric_name: 'Torque di Picco Normalizzato', unit: 'N/m' },
    { metric_name: 'VAS Dolore Rotuleo durante spinta', unit: '/10' }
  ],
  ISO_PUSH_LEG_CURL: [
    { metric_name: 'Angolo Flessione Ischiocrurali', unit: 'gradi' },
    { metric_name: 'Picco Forza Ischiocrurali 30°', unit: 'N' },
    { metric_name: 'RFD 0-100ms Ischiocrurali', unit: 'N/s' }
  ],
  FORZA_ACCESSORIA: [
    { metric_name: 'ROM Dorsiflessione Caviglia (WBLT)', unit: 'cm' },
    { metric_name: '1RM Stimato Leg Press Monopodalica', unit: 'kg' },
    { metric_name: 'Velocità Media Concentrica VBT', unit: 'm/s' }
  ],
  CMJ_BILATERALE: [
    { metric_name: 'Eccentric Impulse', unit: 'N·s', is_bilateral_lr: true },
    { metric_name: 'Angolo Flessione Ginocchio Max', unit: 'gradi' },
    { metric_name: 'Tempo di Volo', unit: 'ms' },
    { metric_name: 'Velocità di Stacco (Takeoff Velocity)', unit: 'm/s' },
    { metric_name: 'Picco Forza Concentrica', unit: 'N' }
  ],
  CMJ_MONOPODALICO: [
    { metric_name: 'Valgismo Dinamico Ginocchio (FPPA 2D)', unit: 'gradi' },
    { metric_name: 'Tempo Stabilizzazione Atterraggio (TTS)', unit: 's' },
    { metric_name: 'Picco Forza Verticale Atterraggio', unit: 'BW' }
  ],
  RSI_DROP_JUMP: [
    { metric_name: 'Eccentric Impulse', unit: 'N·s', is_bilateral_lr: true },
    { metric_name: 'Angolo Flessione Ginocchio al Contatto', unit: 'gradi' },
    { metric_name: 'Picco Forza Verticale vGRF', unit: 'BW' },
    { metric_name: 'Stiffness Verticale Kvert', unit: 'kN/m' }
  ],
  SL_DROP_JUMP: [
    { metric_name: 'Controllo Frontale Pelvi-Ginocchio', unit: 'gradi' },
    { metric_name: 'Picco Forza Atterraggio Monopodalico', unit: 'BW' }
  ],
  SCORE_CLINICI: [
    { metric_name: 'Scala Tegner Activity Level', unit: 'pts' },
    { metric_name: 'Marx Activity Rating Scale', unit: 'pts' },
    { metric_name: 'Y-Balance Test Composite LSI', unit: '%' }
  ]
};

/**
 * Esegue query su `public.custom_metric_definitions` filtrando per `test_type`
 * e unisce i risultati con i suggerimenti clinici di base.
 */
export async function fetchCustomMetricDefinitions(testTypeInput) {
  const testType = normalizeTestTypeCode(testTypeInput);
  const baseList = DEFAULT_CUSTOM_METRIC_SUGGESTIONS[testType] || [];
  const mergedMap = new Map();

  baseList.forEach(item => {
    mergedMap.set(item.metric_name.toLowerCase(), {
      test_type: testType,
      metric_name: item.metric_name,
      unit: item.unit || ''
    });
  });

  if (!isSupabaseConfigured) {
    return Array.from(mergedMap.values());
  }

  try {
    const { data, error } = await supabase
      .from('custom_metric_definitions')
      .select('id, test_type, metric_name, unit')
      .eq('test_type', testType)
      .order('metric_name', { ascending: true });

    if (!error && Array.isArray(data)) {
      data.forEach(row => {
        if (row?.metric_name) {
          mergedMap.set(row.metric_name.trim().toLowerCase(), {
            id: row.id,
            test_type: row.test_type,
            metric_name: row.metric_name.trim(),
            unit: row.unit || ''
          });
        }
      });
    }
  } catch (err) {
    console.warn('Info fetchCustomMetricDefinitions:', err);
  }

  return Array.from(mergedMap.values());
}

/**
 * Recupera lo storico delle metriche personalizzate già utilizzate dal singolo paziente per un dato `test_type`
 * (sia dalla tabella `patient_custom_metrics` sia dallo storico `patient.tests`),
 * così da pre-popolare automaticamente i campi quando il paziente ripete il test a distanza di settimane.
 */
export async function fetchPatientPreviousCustomMetrics(patient, testTypeInput) {
  const testType = normalizeTestTypeCode(testTypeInput);
  const templateMap = new Map();
  const hiddenSet = new Set();

  // 1. Ricerca nello storico locale/JSONB `patient.tests`
  const tests = Array.isArray(patient?.tests) ? patient.tests : [];
  tests.forEach(t => {
    const byType = t?.custom_metrics?.[testType];
    if (Array.isArray(byType)) {
      byType.forEach(m => {
        if (!m?.metric_name) return;
        const key = m.metric_name.trim().toLowerCase();
        const isBi = Boolean(
          m.is_bilateral_lr ||
          m.metric_value_sx !== undefined ||
          m.metric_value_dx !== undefined
        );
        if (m.is_hidden) {
          hiddenSet.add(key);
        } else if (!hiddenSet.has(key)) {
          templateMap.set(key, {
            metric_name: m.metric_name.trim(),
            unit: m.unit || '',
            is_bilateral_lr: isBi || Boolean(templateMap.get(key)?.is_bilateral_lr)
          });
        }
      });
    }
  });

  // 2. Ricerca sulla tabella Supabase `public.patient_custom_metrics`
  const isUuid =
    typeof patient?.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(patient.id);

  if (isSupabaseConfigured && isUuid) {
    try {
      const { data, error } = await supabase
        .from('patient_custom_metrics')
        .select('metric_name, unit, is_hidden, created_at')
        .eq('patient_id', patient.id)
        .eq('test_type', testType)
        .order('created_at', { ascending: true });

      if (!error && Array.isArray(data)) {
        data.forEach(row => {
          if (!row?.metric_name) return;
          const rawName = row.metric_name.trim();
          const lrMatch = rawName.match(/^(.*?)\s*\[(SX|DX)\]$/i);
          const cleanName = lrMatch ? lrMatch[1].trim() : rawName;
          const key = cleanName.toLowerCase();
          if (row.is_hidden) {
            hiddenSet.add(key);
            templateMap.delete(key);
          } else if (!hiddenSet.has(key)) {
            templateMap.set(key, {
              metric_name: cleanName,
              unit: row.unit || templateMap.get(key)?.unit || '',
              is_bilateral_lr: Boolean(lrMatch) || Boolean(templateMap.get(key)?.is_bilateral_lr)
            });
          }
        });
      }
    } catch (err) {
      console.warn('Info fetchPatientPreviousCustomMetrics:', err);
    }
  }

  return Array.from(templateMap.values());
}

/**
 * Salva le metriche personalizzate:
 * 1. Inserisce eventuali nuove definizioni in `public.custom_metric_definitions` (ON CONFLICT DO NOTHING / upsert)
 * 2. Salva i valori misurati nella tabella `public.patient_custom_metrics`
 */
export async function saveCustomMetricsToSupabase({
  patientId,
  evaluationId,
  sessionKey,
  testTypeInput,
  customMetricsList
}) {
  if (!isSupabaseConfigured || !Array.isArray(customMetricsList) || customMetricsList.length === 0) {
    return;
  }

  const testType = normalizeTestTypeCode(testTypeInput);
  const validDefinitions = customMetricsList
    .filter(m => m && typeof m.metric_name === 'string' && m.metric_name.trim() !== '' && !m.is_hidden)
    .map(m => ({
      test_type: testType,
      metric_name: m.metric_name.trim(),
      unit: m.unit ? m.unit.trim() : null
    }));

  // 1. Upsert in `public.custom_metric_definitions` per i suggerimenti globali futuri
  if (validDefinitions.length > 0) {
    try {
      await supabase
        .from('custom_metric_definitions')
        .upsert(validDefinitions, { onConflict: 'test_type,metric_name' });
    } catch (err) {
      console.warn('Info salvataggio custom_metric_definitions:', err);
    }
  }

  // 2. Salvataggio valori misurati su `public.patient_custom_metrics`
  const isPatientUuid =
    typeof patientId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(patientId);
  const isEvalUuid =
    typeof evaluationId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(evaluationId);

  if (!isPatientUuid) return;

  const measuredRows = [];
  customMetricsList
    .filter(m => m && typeof m.metric_name === 'string' && m.metric_name.trim() !== '')
    .forEach(m => {
      const baseName = m.metric_name.trim();
      const unitStr = m.unit ? m.unit.trim() : null;
      const isBi = Boolean(
        m.is_bilateral_lr ||
        m.metric_value_sx !== undefined ||
        m.metric_value_dx !== undefined
      );
      if (isBi) {
        measuredRows.push({
          patient_id: patientId,
          evaluation_id: isEvalUuid ? evaluationId : null,
          session_key: sessionKey || String(evaluationId || ''),
          test_type: testType,
          metric_name: `${baseName} [SX]`,
          unit: unitStr,
          metric_value: toStrictNullOrNumber(m.metric_value_sx, true),
          is_hidden: Boolean(m.is_hidden)
        });
        measuredRows.push({
          patient_id: patientId,
          evaluation_id: isEvalUuid ? evaluationId : null,
          session_key: sessionKey || String(evaluationId || ''),
          test_type: testType,
          metric_name: `${baseName} [DX]`,
          unit: unitStr,
          metric_value: toStrictNullOrNumber(m.metric_value_dx, true),
          is_hidden: Boolean(m.is_hidden)
        });
      } else {
        measuredRows.push({
          patient_id: patientId,
          evaluation_id: isEvalUuid ? evaluationId : null,
          session_key: sessionKey || String(evaluationId || ''),
          test_type: testType,
          metric_name: baseName,
          unit: unitStr,
          metric_value: toStrictNullOrNumber(m.metric_value, true),
          is_hidden: Boolean(m.is_hidden)
        });
      }
    });

  const effectiveSessionKey = sessionKey || String(evaluationId || '');

  if (isEvalUuid || effectiveSessionKey) {
    try {
      let delQuery = supabase
        .from('patient_custom_metrics')
        .delete()
        .eq('patient_id', patientId)
        .eq('test_type', testType);
      delQuery = isEvalUuid
        ? delQuery.eq('evaluation_id', evaluationId)
        : delQuery.eq('session_key', effectiveSessionKey);
      await delQuery;
    } catch (err) {
      console.warn('Info pulizia patient_custom_metrics:', err);
    }
  }

  if (measuredRows.length > 0) {
    try {
      await supabase.from('patient_custom_metrics').insert(measuredRows);
    } catch (err) {
      console.warn('Info salvataggio patient_custom_metrics:', err);
    }
  }
}

/**
 * Carica tutte le righe salvate in `public.patient_custom_metrics` per un paziente
 * e le indicizza sia per `evaluation_id` sia per `session_key`.
 */
export async function fetchAllPatientCustomMetricsRows(patientId) {
  const empty = { byEvalId: {}, bySessionKey: {} };
  if (!isSupabaseConfigured || !patientId) return empty;
  const isPatientUuid =
    typeof patientId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(patientId);
  if (!isPatientUuid) return empty;

  try {
    const { data, error } = await supabase
      .from('patient_custom_metrics')
      .select('evaluation_id, session_key, test_type, metric_name, unit, metric_value, is_hidden, created_at')
      .eq('patient_id', patientId)
      .order('created_at', { ascending: true });

    if (error || !Array.isArray(data)) return empty;

    const addRowToBucket = (bucket, testType, row) => {
      if (!bucket[testType]) bucket[testType] = new Map();
      const map = bucket[testType];
      const rawName = String(row.metric_name || '').trim();
      if (!rawName) return;
      const lrMatch = rawName.match(/^(.*?)\s*\[(SX|DX)\]$/i);
      const cleanName = lrMatch ? lrMatch[1].trim() : rawName;
      const key = cleanName.toLowerCase();
      if (row.is_hidden) {
        map.delete(key);
        return;
      }
      const existing = map.get(key) || {
        metric_name: cleanName,
        unit: row.unit || '',
        is_bilateral_lr: Boolean(lrMatch),
        is_hidden: false
      };
      if (row.unit && !existing.unit) existing.unit = row.unit;
      const val = toStrictNullOrNumber(row.metric_value, true);
      if (lrMatch) {
        existing.is_bilateral_lr = true;
        if (lrMatch[2].toUpperCase() === 'SX') existing.metric_value_sx = val;
        else existing.metric_value_dx = val;
      } else {
        existing.metric_value = val;
      }
      map.set(key, existing);
    };

    const rawByEval = {};
    const rawBySession = {};
    data.forEach((row) => {
      const testType = normalizeTestTypeCode(row.test_type);
      if (row.evaluation_id) {
        const evalKey = String(row.evaluation_id);
        if (!rawByEval[evalKey]) rawByEval[evalKey] = {};
        addRowToBucket(rawByEval[evalKey], testType, row);
      }
      if (row.session_key) {
        const sessKey = String(row.session_key);
        if (!rawBySession[sessKey]) rawBySession[sessKey] = {};
        addRowToBucket(rawBySession[sessKey], testType, row);
      }
    });

    const finalize = (rawDict) => {
      const out = {};
      Object.entries(rawDict).forEach(([k, testMap]) => {
        out[k] = {};
        Object.entries(testMap).forEach(([tt, m]) => {
          const list = Array.from(m.values());
          if (list.length > 0) out[k][tt] = list;
        });
      });
      return out;
    };

    return {
      byEvalId: finalize(rawByEval),
      bySessionKey: finalize(rawBySession)
    };
  } catch (err) {
    console.warn('Info fetchAllPatientCustomMetricsRows:', err);
    return empty;
  }
}

/**
 * Nasconde/elimina una metrica personalizzata per un paziente su Supabase
 */
export async function hideCustomMetricInSupabase(patientId, testTypeInput, metricName) {
  if (!isSupabaseConfigured || !patientId || !metricName) return;
  const testType = normalizeTestTypeCode(testTypeInput);
  const isPatientUuid =
    typeof patientId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(patientId);
  if (!isPatientUuid) return;

  const clean = metricName.trim();
  try {
    await supabase
      .from('patient_custom_metrics')
      .update({ is_hidden: true })
      .eq('patient_id', patientId)
      .eq('test_type', testType)
      .in('metric_name', [clean, `${clean} [SX]`, `${clean} [DX]`]);
  } catch (err) {
    console.warn('Info hideCustomMetricInSupabase:', err);
  }
}

/**
 * Converte un valore in numero valido oppure rigorosamente `null`.
 * Campi vuoti ('', '-', undefined, null, NaN) o <= 0 (quando allowZero=false) restituiscono SEMPRE `null`, MAI 0.
 */
export function toStrictNullOrNumber(v, allowZero = false) {
  if (v === null || v === undefined || v === '' || v === '-' || v === 'N/D' || v === 'N/A') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace('%', '').replace(',', '.').trim());
  if (isNaN(n)) return null;
  if (!allowZero && n <= 0) return null;
  if (allowZero && n < 0) return null;
  return n;
}

/**
 * Determina l'arto operato ('SX' o 'DX') a partire dal record test o dall'anagrafica paziente.
 */
export function resolveOperatedLimb(testOrPatient, fallbackLimb = 'DX') {
  const raw =
    testOrPatient?.injured_side ||
    testOrPatient?.lato_lesione ||
    testOrPatient?.ginocchio_operato ||
    testOrPatient?.lato ||
    fallbackLimb ||
    'DX';
  return String(raw).trim().toUpperCase().startsWith('S') ? 'SX' : 'DX';
}

/**
 * Calcola l'LSI (%) usando rigorosamente l'arto operato del paziente:
 * LSI = (Operated_Value / Healthy_Value) * 100
 */
export function calculateLimbLsi(valSX, valDX, operatedLimb = 'DX') {
  const sx = toStrictNullOrNumber(valSX, false);
  const dx = toStrictNullOrNumber(valDX, false);
  if (sx === null || dx === null || sx <= 0 || dx <= 0) return null;
  const isOpSx = String(operatedLimb || 'DX').toUpperCase().startsWith('S');
  const opVal = isOpSx ? sx : dx;
  const healthyVal = isOpSx ? dx : sx;
  if (healthyVal <= 0) return null;
  return parseFloat(((opVal / healthyVal) * 100).toFixed(1));
}

/**
 * Calcola l'asimmetria percentuale assoluta tra arto sano e arto operato:
 * Asym = |(Healthy_Value - Operated_Value) / Healthy_Value| * 100
 */
export function calculateLimbAsymmetry(valSX, valDX, operatedLimb = 'DX') {
  const sx = toStrictNullOrNumber(valSX, false);
  const dx = toStrictNullOrNumber(valDX, false);
  if (sx === null || dx === null || sx <= 0 || dx <= 0) return null;
  const isOpSx = String(operatedLimb || 'DX').toUpperCase().startsWith('S');
  const opVal = isOpSx ? sx : dx;
  const healthyVal = isOpSx ? dx : sx;
  if (healthyVal <= 0) return null;
  return parseFloat((Math.abs((healthyVal - opVal) / healthyVal) * 100).toFixed(1));
}

/**
 * Calcola in modo sicuro l'H/Q Ratio in percentuale:
 * (Hamstring 30° Peak Force N / Quad 60° Peak Force N) * 100
 * Gestisce 0 o null in modo sicuro per prevenire errori NaN.
 */
export function calculateHqRatioPercent(hamN, quadN) {
  const h = toStrictNullOrNumber(hamN, false);
  const q = toStrictNullOrNumber(quadN, false);
  if (!q || q <= 0 || !h || h <= 0) return 0;
  return parseFloat(((h / q) * 100).toFixed(1));
}

/**
 * Cerca un valore numerico nelle metriche personalizzate (custom_metrics) della sessione
 * filtrando per parole chiave nel nome della metrica.
 */
function findCustomMetricByKeywords(test, keywords = [], allowZero = false) {
  const cmObj = test?.custom_metrics;
  if (!cmObj || typeof cmObj !== 'object') return null;
  for (const list of Object.values(cmObj)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || item.is_hidden || !item.metric_name) continue;
      const nameLower = String(item.metric_name).toLowerCase();
      if (keywords.some(kw => nameLower.includes(kw.toLowerCase()))) {
        const val = toStrictNullOrNumber(item.metric_value, allowZero);
        if (val !== null) return val;
      }
    }
  }
  return null;
}

/**
 * Estrae o calcola dinamicamente una metrica da una singola sessione di test.
 * Dà SEMPRE priorità al calcolo dinamico dai valori grezzi SX e DX (se presenti)
 * così che una modifica dei dati grezzi aggiorni istantaneamente LSI, H/Q Ratio, Forza Relativa e RSI.
 */
export function extractMetricFromSingleTest(
  test,
  keys,
  allowZero = false,
  operatedLimbOverride = null,
  bodyMassOverride = null
) {
  if (!test || typeof test !== 'object') return null;

  const keyList = Array.isArray(keys) ? keys : [keys];
  const keySet = new Set(keyList);
  const opLimb = resolveOperatedLimb(test, operatedLimbOverride);

  // 1. DERIVAZIONE DINAMICA PRIORITARIA DAI DATI GREZZI (SX / DX) SE PRESENTI
  if (keySet.has('lsiQuad') || keySet.has('lsi_quad_calculated')) {
    const sx = toStrictNullOrNumber(test.iso_leg_ext_sx ?? test.quadSano);
    const dx = toStrictNullOrNumber(test.iso_leg_ext_dx ?? test.quadOp);
    const dynamicLsi = calculateLimbLsi(sx, dx, opLimb);
    if (dynamicLsi !== null) return dynamicLsi;
  }

  if (keySet.has('lsiFlex') || keySet.has('lsi_curl_calculated')) {
    const sx = toStrictNullOrNumber(test.iso_leg_curl_sx ?? test.flexSano);
    const dx = toStrictNullOrNumber(test.iso_leg_curl_dx ?? test.flexOp);
    const dynamicLsi = calculateLimbLsi(sx, dx, opLimb);
    if (dynamicLsi !== null) return dynamicLsi;
  }

  if (keySet.has('quadOpNmKg') || keySet.has('quad_rel_op')) {
    const sx = toStrictNullOrNumber(test.iso_leg_ext_sx ?? test.quadSano);
    const dx = toStrictNullOrNumber(test.iso_leg_ext_dx ?? test.quadOp);
    const qOp = opLimb === 'SX' ? (sx ?? dx) : (dx ?? sx);
    if (qOp !== null && qOp > 0) {
      const weightKg =
        toStrictNullOrNumber(test.peso_kg ?? test.peso ?? bodyMassOverride, false) || 75;
      return parseFloat((qOp / weightKg).toFixed(2));
    }
  }

  if (keySet.has('hqRatio')) {
    const fSx = toStrictNullOrNumber(test.iso_leg_curl_sx ?? test.flexSano);
    const fDx = toStrictNullOrNumber(test.iso_leg_curl_dx ?? test.flexOp);
    const qSx = toStrictNullOrNumber(test.iso_leg_ext_sx ?? test.quadSano);
    const qDx = toStrictNullOrNumber(test.iso_leg_ext_dx ?? test.quadOp);
    const fOp = opLimb === 'SX' ? fSx : fDx;
    const qOp = opLimb === 'SX' ? qSx : qDx;
    if (fOp !== null && qOp !== null && qOp > 0) {
      return parseFloat((fOp / qOp).toFixed(2));
    }
    const fSano = opLimb === 'SX' ? fDx : fSx;
    const qSano = opLimb === 'SX' ? qDx : qSx;
    if (fSano !== null && qSano !== null && qSano > 0) {
      return parseFloat((fSano / qSano).toFixed(2));
    }
  }

  if (keySet.has('hqRatioPct') || keySet.has('hq_ratio_pct')) {
    const fSx = toStrictNullOrNumber(test.iso_leg_curl_sx ?? test.flexSano);
    const fDx = toStrictNullOrNumber(test.iso_leg_curl_dx ?? test.flexOp);
    const qSx = toStrictNullOrNumber(test.iso_leg_ext_sx ?? test.quadSano);
    const qDx = toStrictNullOrNumber(test.iso_leg_ext_dx ?? test.quadOp);
    const fOp = opLimb === 'SX' ? fSx : fDx;
    const qOp = opLimb === 'SX' ? qSx : qDx;
    const pctOp = calculateHqRatioPercent(fOp, qOp);
    if (pctOp > 0) return pctOp;

    const fSano = opLimb === 'SX' ? fDx : fSx;
    const qSano = opLimb === 'SX' ? qDx : qSx;
    const pctSano = calculateHqRatioPercent(fSano, qSano);
    if (pctSano > 0) return pctSano;

    const existingRatio = toStrictNullOrNumber(test.hqRatioPct ?? test.hq_ratio_pct ?? test.hqRatio);
    if (existingRatio !== null && existingRatio > 0) {
      return existingRatio <= 3 ? parseFloat((existingRatio * 100).toFixed(1)) : parseFloat(existingRatio.toFixed(1));
    }
  }

  if (keySet.has('squatLoadAsym') || keySet.has('squat_bilateral_load_asymmetry')) {
    const customSquat = findCustomMetricByKeywords(test, ['squat', 'carico bilaterale', 'load asym'], true);
    if (customSquat !== null) return parseFloat(customSquat.toFixed(1));

    const concSX = toStrictNullOrNumber(test.concImpulseSX ?? test.conc_impulse_sx);
    const concDX = toStrictNullOrNumber(test.concImpulseDX ?? test.conc_impulse_dx);
    const concAsym = calculateLimbAsymmetry(concSX, concDX, opLimb);
    if (concAsym !== null) return concAsym;

    const eccSX = toStrictNullOrNumber(test.eccBrakingSX ?? test.ecc_braking_sx);
    const eccDX = toStrictNullOrNumber(test.eccBrakingDX ?? test.ecc_braking_dx);
    const eccAsym = calculateLimbAsymmetry(eccSX, eccDX, opLimb);
    if (eccAsym !== null) return eccAsym;

    const directAsym = toStrictNullOrNumber(
      test.squatLoadAsym ??
        test.brakingAsym ??
        test.ecc_braking_asym_calculated ??
        test.concImpulseAsym ??
        test.conc_impulse_asym_calculated,
      true
    );
    if (directAsym !== null) return parseFloat(Math.abs(directAsym).toFixed(1));
  }

  if (keySet.has('cmjImpulseLsi') || keySet.has('lsi_cmj_braking')) {
    const sx = toStrictNullOrNumber(test.eccBrakingSX ?? test.ecc_braking_sx);
    const dx = toStrictNullOrNumber(test.eccBrakingDX ?? test.ecc_braking_dx);
    const dynamicLsi = calculateLimbLsi(sx, dx, opLimb);
    if (dynamicLsi !== null) return dynamicLsi;

    const asym = toStrictNullOrNumber(test.brakingAsym ?? test.ecc_braking_asym_calculated, true);
    if (asym !== null && Math.abs(asym) < 100) {
      return parseFloat((100 - Math.abs(asym)).toFixed(1));
    }
  }

  if (keySet.has('slCmjBrakingLsi') || keySet.has('lsi_sl_cmj_braking')) {
    const slSX = toStrictNullOrNumber(test.slCmjEccImpulseSX ?? test.sl_cmj_ecc_impulse_sx);
    const slDX = toStrictNullOrNumber(test.slCmjEccImpulseDX ?? test.sl_cmj_ecc_impulse_dx);
    const dynamicSlBraking = calculateLimbLsi(slSX, slDX, opLimb);
    if (dynamicSlBraking !== null) return dynamicSlBraking;

    const fallbackBraking = extractMetricFromSingleTest(test, ['cmjImpulseLsi', 'lsi_cmj_braking'], allowZero, opLimb);
    if (fallbackBraking !== null) return fallbackBraking;
  }

  if (keySet.has('slCmjHeightLsi') || keySet.has('lsi_sl_cmj_height_calculated')) {
    const sx = toStrictNullOrNumber(test.slCmjHeightSX ?? test.sl_cmj_height_sx);
    const dx = toStrictNullOrNumber(test.slCmjHeightDX ?? test.sl_cmj_height_dx);
    const dynamicLsi = calculateLimbLsi(sx, dx, opLimb);
    if (dynamicLsi !== null) return dynamicLsi;
  }

  if (keySet.has('rsiDropJump') || keySet.has('dj_rsi') || keySet.has('djRSI')) {
    const h = toStrictNullOrNumber(test.djJumpHeight ?? test.dj_jump_height);
    const ct = toStrictNullOrNumber(test.djContactTime ?? test.dj_contact_time);
    if (h !== null && ct !== null && ct > 0) {
      return parseFloat(((h / 100) / (ct / 1000)).toFixed(2));
    }
  }

  if (keySet.has('slDjRsiLsi') || keySet.has('lsi_sl_dj_rsi')) {
    const sx = toStrictNullOrNumber(test.slDjRsiSX ?? test.sl_dj_rsi_sx);
    const dx = toStrictNullOrNumber(test.slDjRsiDX ?? test.sl_dj_rsi_dx);
    const dynamicLsi = calculateLimbLsi(sx, dx, opLimb);
    if (dynamicLsi !== null) return dynamicLsi;
  }

  if (keySet.has('hopTestLsiAvg') || keySet.has('hop_lsi_avg')) {
    const singleHop = toStrictNullOrNumber(test.lsiSingleHop ?? test.lsi_single_hop);
    const tripleHop = toStrictNullOrNumber(test.lsiTripleHop ?? test.lsi_triple_hop);
    if (singleHop !== null && tripleHop !== null) {
      return parseFloat(((singleHop + tripleHop) / 2).toFixed(1));
    }
    if (singleHop !== null) return parseFloat(singleHop.toFixed(1));
    if (tripleHop !== null) return parseFloat(tripleHop.toFixed(1));
  }

  if (keySet.has('codAsym') || keySet.has('cod_deficit_asym')) {
    const directCod = toStrictNullOrNumber(test.codAsym ?? test.cod_asym ?? test.cod_deficit_asym, true);
    if (directCod !== null) return parseFloat(directCod.toFixed(1));

    const customCod = findCustomMetricByKeywords(test, ['cod', 'cambio di direzione', 'change of direction', 'agility', 't-test', '505'], true);
    if (customCod !== null) return parseFloat(customCod.toFixed(1));
  }

  if (keySet.has('rsiCmj') || keySet.has('rsi_cmj') || keySet.has('rsi_mod')) {
    const h = toStrictNullOrNumber(test.jumpHeight ?? test.jump_height_cm ?? test.altezza_salto);
    const ct = toStrictNullOrNumber(test.contractionTime ?? test.contraction_time_ms ?? test.tempo_contrazione);
    if (h !== null && ct !== null && ct > 0) {
      return parseFloat(((h / 100) / (ct / 1000)).toFixed(2));
    }
  }

  // 2. Fallback sulla chiave memorizzata direttamente se i valori grezzi SX/DX non sono presenti
  for (const key of keyList) {
    const num = toStrictNullOrNumber(test[key], allowZero);
    if (num !== null) return num;
  }

  return null;
}

/**
 * Cerca a ritroso nei test del paziente in ordine CRONOLOGICO TEMPORALE (dal più recente al più vecchio)
 * l'ultimo valore valido registrato (ignorando rigorosamente null, undefined e 0)
 * e restituisce anche i metadati della sessione.
 */
export function getLastValidMetricWithMeta(tests, metricKeys, options = {}) {
  if (!Array.isArray(tests) || tests.length === 0) return null;
  const keys = Array.isArray(metricKeys) ? metricKeys : [metricKeys];
  const allowZero = Boolean(options.allowZero);
  const operatedLimb = options.operatedLimb || null;
  const bodyMassKg = options.bodyMassKg ?? null;

  const flat = tests.flat(Infinity).filter(t => t && typeof t === 'object' && !Array.isArray(t));
  if (flat.length === 0) return null;

  const sortedDesc = [...flat].sort((a, b) => getTestTimestamp(b) - getTestTimestamp(a));

  for (let i = 0; i < sortedDesc.length; i++) {
    const test = sortedDesc[i];
    const val = extractMetricFromSingleTest(test, keys, allowZero, operatedLimb, bodyMassKg);
    if (val !== null) {
      const formattedDate =
        test.date ||
        (test.data_valutazione ? test.data_valutazione.split('-').reverse().join('/') : null);
      return {
        value: val,
        testDate: formattedDate,
        testLabel: test.session_name || test.label || (test.num ? `Sessione #${test.num}` : 'Sessione'),
        testNum: test.num || sortedDesc.length - i,
        isHistorical: i > 0
      };
    }
  }

  return null;
}

export function getLastValidMetricValue(tests, metricKeys, options = {}) {
  const meta = getLastValidMetricWithMeta(tests, metricKeys, options);
  return meta ? meta.value : null;
}

/**
 * Normalizza e pulisce una mappa di metriche personalizzate `{ [test_type]: [{ metric_name, unit, metric_value, is_hidden }] }`
 */
export function sanitizeCustomMetricsMap(customMetricsMap) {
  if (!customMetricsMap || typeof customMetricsMap !== 'object') return {};
  const cleaned = {};
  Object.entries(customMetricsMap).forEach(([testTypeKey, list]) => {
    if (!Array.isArray(list)) return;
    const normKey = normalizeTestTypeCode(testTypeKey);
    const items = [];
    const seen = new Set();
    list.forEach(item => {
      if (!item || typeof item.metric_name !== 'string') return;
      const name = item.metric_name.trim();
      if (!name) return;
      const lower = name.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      const sxVal = toStrictNullOrNumber(item.metric_value_sx, true);
      const dxVal = toStrictNullOrNumber(item.metric_value_dx, true);
      const isBi = Boolean(item.is_bilateral_lr || sxVal !== null || dxVal !== null);
      const isHiddenFlag = Boolean(item.is_hidden);
      items.push({
        metric_name: name,
        unit: item.unit ? String(item.unit).trim() : '',
        is_bilateral_lr: isBi,
        metric_value: toStrictNullOrNumber(item.metric_value, true),
        metric_value_sx: sxVal,
        metric_value_dx: dxVal,
        is_hidden: isHiddenFlag,
        is_visible: !isHiddenFlag,
        ...(item.is_vald ? { is_vald: true } : {}),
        ...(item.vald_code ? { vald_code: String(item.vald_code).trim() } : {})
      });
    });
    if (items.length > 0) {
      cleaned[normKey] = items;
    }
  });
  return cleaned;
}

/**
 * Unisce due mappe di metriche personalizzate preservando i valori non-null e lo stato `is_hidden`.
 */
export function mergeCustomMetricsMaps(oldMap, newMap) {
  const base = sanitizeCustomMetricsMap(oldMap);
  const incoming = sanitizeCustomMetricsMap(newMap);
  const result = { ...base };

  Object.entries(incoming).forEach(([testType, incList]) => {
    const existingList = Array.isArray(result[testType]) ? [...result[testType]] : [];
    const byName = new Map();
    existingList.forEach(item => {
      byName.set(item.metric_name.toLowerCase(), { ...item });
    });

    incList.forEach(incItem => {
      const key = incItem.metric_name.toLowerCase();
      const prev = byName.get(key);
      if (incItem.is_hidden) {
        byName.set(key, {
          ...prev,
          ...incItem,
          is_hidden: true,
          is_visible: false
        });
      } else {
        byName.set(key, {
          metric_name: incItem.metric_name,
          unit: incItem.unit || prev?.unit || '',
          is_bilateral_lr: Boolean(incItem.is_bilateral_lr || prev?.is_bilateral_lr),
          metric_value:
            incItem.metric_value !== null && incItem.metric_value !== undefined
              ? incItem.metric_value
              : (prev?.metric_value ?? null),
          metric_value_sx:
            incItem.metric_value_sx !== null && incItem.metric_value_sx !== undefined
              ? incItem.metric_value_sx
              : (prev?.metric_value_sx ?? null),
          metric_value_dx:
            incItem.metric_value_dx !== null && incItem.metric_value_dx !== undefined
              ? incItem.metric_value_dx
              : (prev?.metric_value_dx ?? null),
          is_hidden: false,
          is_visible: true,
          ...((incItem.is_vald || prev?.is_vald) ? { is_vald: true } : {}),
          ...((incItem.vald_code || prev?.vald_code)
            ? { vald_code: incItem.vald_code || prev?.vald_code }
            : {})
        });
      }
    });

    result[testType] = Array.from(byName.values());
  });

  return result;
}

/**
 * Crea un oggetto di valutazione pulito, assicurando che tutti i campi non compilati siano `null` (MAI 0 o valori fittizi).
 */
export const createTestObject = (newValData, patientId, testIndex = 1, bodyMassOverride = null) => {
  const newNum = testIndex;
  const parseVal = (v) => toStrictNullOrNumber(v, false);
  const parseValAllowZero = (v) => toStrictNullOrNumber(v, true);

  const opKnee = resolveOperatedLimb(newValData, 'DX');
  const resolvedWeightKg =
    parseVal(newValData?.peso_kg ?? newValData?.peso ?? bodyMassOverride) || 75;

  const isoExtSx = parseVal(newValData.iso_leg_ext_sx ?? newValData.quadSano);
  const isoExtDx = parseVal(newValData.iso_leg_ext_dx ?? newValData.quadOp);
  const isoCurlSx = parseVal(newValData.iso_leg_curl_sx ?? newValData.flexSano);
  const isoCurlDx = parseVal(newValData.iso_leg_curl_dx ?? newValData.flexOp);

  // Ricalcolo prioritario LSI Quadricipite e Ischiocrurali dai valori grezzi SX/DX: LSI = (Operated / Healthy) * 100
  const calcLsiQuad =
    calculateLimbLsi(isoExtSx, isoExtDx, opKnee) ??
    parseVal(newValData.lsi_quad_calculated ?? newValData.lsiQuad);

  const calcLsiFlex =
    calculateLimbLsi(isoCurlSx, isoCurlDx, opKnee) ??
    parseVal(newValData.lsi_curl_calculated ?? newValData.lsiFlex);

  const quadOpVal = opKnee === 'SX' ? (isoExtSx ?? isoExtDx) : (isoExtDx ?? isoExtSx);
  const flexOpVal = opKnee === 'SX' ? (isoCurlSx ?? isoCurlDx) : (isoCurlDx ?? isoCurlSx);

  const quadOpNmKgVal =
    quadOpVal !== null
      ? parseFloat((quadOpVal / resolvedWeightKg).toFixed(2))
      : parseVal(newValData.quadOpNmKg ?? newValData.quad_rel_op);

  const hqRatioPctVal =
    quadOpVal !== null && flexOpVal !== null && quadOpVal > 0 && flexOpVal > 0
      ? calculateHqRatioPercent(flexOpVal, quadOpVal)
      : parseVal(newValData.hqRatioPct ?? newValData.hq_ratio_pct);

  const hqRatioDecimalVal =
    quadOpVal !== null && flexOpVal !== null && quadOpVal > 0 && flexOpVal > 0
      ? parseFloat((flexOpVal / quadOpVal).toFixed(2))
      : parseVal(newValData.hqRatio);

  // Drop Jump Bilaterale Metrics
  const djJumpHeight = parseVal(newValData.dj_jump_height ?? newValData.djJumpHeight);
  const djContactTime = parseVal(newValData.dj_contact_time ?? newValData.djContactTime);

  const djRSI =
    djJumpHeight !== null && djContactTime !== null && djContactTime > 0
      ? parseFloat(((djJumpHeight / 100) / (djContactTime / 1000)).toFixed(2))
      : parseVal(newValData.dj_rsi ?? newValData.rsiDropJump ?? newValData.djRSI);

  const djTtpfMs = parseVal(newValData.dj_ttpf_ms ?? newValData.djTtpfMs);
  const djTakeoffAsymMs = parseValAllowZero(newValData.dj_takeoff_asym_ms ?? newValData.djTakeoffAsymMs);

  const djLandingPeakSX = parseVal(newValData.dj_landing_peak_sx ?? newValData.djLandingPeakSX);
  const djLandingPeakDX = parseVal(newValData.dj_landing_peak_dx ?? newValData.djLandingPeakDX);
  const djLandingPeakLsi =
    calculateLimbLsi(djLandingPeakSX, djLandingPeakDX, opKnee) ??
    parseVal(newValData.dj_landing_peak_lsi ?? newValData.djLandingPeakLsi);

  const djConcImpulseSX = parseVal(newValData.dj_conc_impulse_sx ?? newValData.djConcImpulseSX);
  const djConcImpulseDX = parseVal(newValData.dj_conc_impulse_dx ?? newValData.djConcImpulseDX);
  const djConcImpulseLsi =
    calculateLimbLsi(djConcImpulseSX, djConcImpulseDX, opKnee) ??
    parseVal(newValData.dj_conc_impulse_lsi ?? newValData.djConcImpulseLsi);

  const hasDjData =
    djJumpHeight !== null ||
    djContactTime !== null ||
    djRSI !== null ||
    djTtpfMs !== null ||
    djTakeoffAsymMs !== null ||
    djLandingPeakSX !== null ||
    djConcImpulseSX !== null;

  let djValidationStatus = null;
  let djFailReason = null;

  if (hasDjData) {
    const isRsiOk = djRSI !== null && djRSI >= 1.8;
    const isTakeoffOk = djTakeoffAsymMs === null || djTakeoffAsymMs < 10;
    const isLandingLsiOk = djLandingPeakLsi === null || djLandingPeakLsi >= 90;
    const isConcLsiOk = djConcImpulseLsi === null || djConcImpulseLsi >= 95;

    if (djContactTime !== null && djContactTime >= 250) {
      djValidationStatus = 'FAILED';
      djFailReason = 'FAILED - Tempo di Contatto > 250ms (Non Pliometrico)';
    } else if (djTtpfMs !== null && djTtpfMs < 60) {
      djValidationStatus = 'FAILED';
      djFailReason = 'FAILED - Atterraggio Rigido Stiff (TTPF < 60ms)';
    } else if (djTtpfMs !== null && (djTtpfMs < 80 || djTtpfMs > 120)) {
      djValidationStatus = 'FAILED';
      djFailReason = 'FAILED - TTPF Fuori Target (80-120ms)';
    } else if (!isTakeoffOk) {
      djValidationStatus = 'FAILED';
      djFailReason = 'FAILED - Asimmetria Temporale Stacco > 10ms';
    } else if (!isLandingLsiOk) {
      djValidationStatus = 'FAILED';
      djFailReason = 'FAILED - Asimmetria Picco Atterraggio < 90%';
    } else if (!isConcLsiOk) {
      djValidationStatus = 'FAILED';
      djFailReason = 'FAILED - Asimmetria Impulso Concentrico < 95%';
    } else if (!isRsiOk && djRSI !== null) {
      djValidationStatus = 'FAILED';
      djFailReason = 'FAILED - Indice Reattivo RSI < 1.8';
    } else {
      djValidationStatus = 'PASSED';
      djFailReason = 'PASSED - Tutti i Requisiti Clinici Soddisfatti';
    }
  }

  const jumpHeight = parseVal(newValData.jump_height_cm ?? newValData.jumpHeight ?? newValData.altezza_salto);
  const contractionTime = parseVal(newValData.contraction_time_ms ?? newValData.contractionTime ?? newValData.tempo_contrazione);
  const peakPower = parseVal(newValData.peak_power_w ?? newValData.peakPower ?? newValData.potenza_picco);
  const cmjDepth = parseVal(newValData.cmj_depth ?? newValData.cmjDepth ?? newValData.countermovement_depth);
  const eccBrakingRfd = parseVal(newValData.ecc_braking_rfd ?? newValData.eccBrakingRfd ?? newValData.eccentric_braking_rfd);
  const eccBrakingSX = parseVal(newValData.ecc_braking_sx ?? newValData.eccBrakingSX);
  const eccBrakingDX = parseVal(newValData.ecc_braking_dx ?? newValData.eccBrakingDX);
  const concImpulseSX = parseVal(newValData.conc_impulse_sx ?? newValData.concImpulseSX);
  const concImpulseDX = parseVal(newValData.conc_impulse_dx ?? newValData.concImpulseDX);

  const rsiCmj =
    jumpHeight !== null && contractionTime !== null && contractionTime > 0
      ? parseFloat(((jumpHeight / 100) / (contractionTime / 1000)).toFixed(2))
      : parseVal(newValData.rsi_cmj ?? newValData.rsiCmj ?? newValData.rsi_mod);

  const brakingAsymCalc =
    calculateLimbAsymmetry(eccBrakingSX, eccBrakingDX, opKnee) ??
    parseValAllowZero(newValData.ecc_braking_asym_calculated ?? newValData.brakingAsym);

  const concImpulseAsymCalc =
    calculateLimbAsymmetry(concImpulseSX, concImpulseDX, opKnee) ??
    parseValAllowZero(newValData.conc_impulse_asym_calculated ?? newValData.concImpulseAsym);

  let cmjImpulseLsi = calculateLimbLsi(eccBrakingSX, eccBrakingDX, opKnee);
  if (cmjImpulseLsi === null && brakingAsymCalc !== null) {
    cmjImpulseLsi = parseFloat((100 - Math.abs(brakingAsymCalc)).toFixed(1));
  }
  if (cmjImpulseLsi === null) {
    cmjImpulseLsi = parseVal(newValData.cmjImpulseLsi);
  }

  const slCmjHeightSX = parseVal(newValData.sl_cmj_height_sx ?? newValData.slCmjHeightSX);
  const slCmjHeightDX = parseVal(newValData.sl_cmj_height_dx ?? newValData.slCmjHeightDX);
  const slCmjHeightLsi =
    calculateLimbLsi(slCmjHeightSX, slCmjHeightDX, opKnee) ??
    parseVal(newValData.lsi_sl_cmj_height_calculated ?? newValData.slCmjHeightLsi);

  const slCmjEccImpulseSX = parseVal(newValData.sl_cmj_ecc_impulse_sx ?? newValData.slCmjEccImpulseSX);
  const slCmjEccImpulseDX = parseVal(newValData.sl_cmj_ecc_impulse_dx ?? newValData.slCmjEccImpulseDX);
  const slCmjBrakingLsi =
    calculateLimbLsi(slCmjEccImpulseSX, slCmjEccImpulseDX, opKnee) ??
    parseVal(newValData.lsi_sl_cmj_ecc_impulse_calculated ?? newValData.slCmjBrakingLsi);

  const slDjCtSX = parseVal(newValData.sl_dj_ct_sx ?? newValData.slDjCtSX);
  const slDjCtDX = parseVal(newValData.sl_dj_ct_dx ?? newValData.slDjCtDX);
  const slDjRsiSX = parseVal(newValData.sl_dj_rsi_sx ?? newValData.slDjRsiSX);
  const slDjRsiDX = parseVal(newValData.sl_dj_rsi_dx ?? newValData.slDjRsiDX);
  const slDjHeightSX = parseVal(newValData.sl_dj_height_sx ?? newValData.slDjHeightSX);
  const slDjHeightDX = parseVal(newValData.sl_dj_height_dx ?? newValData.slDjHeightDX);
  const slDjBrakingSX = parseVal(newValData.sl_dj_braking_sx ?? newValData.slDjBrakingSX);
  const slDjBrakingDX = parseVal(newValData.sl_dj_braking_dx ?? newValData.slDjBrakingDX);
  const slDjRsiLsi =
    calculateLimbLsi(slDjRsiSX, slDjRsiDX, opKnee) ??
    parseVal(newValData.lsi_sl_dj_rsi_calculated ?? newValData.slDjRsiLsi);

  const hasSlDjData =
    slDjCtSX !== null ||
    slDjCtDX !== null ||
    slDjRsiSX !== null ||
    slDjRsiDX !== null ||
    slDjHeightSX !== null ||
    slDjHeightDX !== null ||
    slDjBrakingSX !== null ||
    slDjBrakingDX !== null;

  const evalDateIso = newValData.data_valutazione || new Date().toISOString().split('T')[0];
  const evalDateFormatted = evalDateIso.includes('-')
    ? evalDateIso.split('-').reverse().join('/')
    : evalDateIso;

  const sessionName = newValData.session_name || newValData.label || `Test #${newNum}`;
  const testModule = newValData.test_module || 'ALL';
  const existingModuleDates = newValData.module_dates || {};
  const customMetricsClean = sanitizeCustomMetricsMap(newValData.custom_metrics);

  const rawValdIds = [];
  if (Array.isArray(newValData.vald_test_ids)) {
    newValData.vald_test_ids.forEach((vid) => {
      if (vid) rawValdIds.push(String(vid).trim());
    });
  }
  if (newValData.vald_test_id) {
    String(newValData.vald_test_id)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((vid) => rawValdIds.push(vid));
  }
  const uniqueValdIds = Array.from(new Set(rawValdIds));

  const newTest = {
    id: newValData.id || `test-${newNum}-${Date.now()}`,
    patient_id: patientId,
    patientId: patientId,
    num: newNum,
    label: sessionName,
    session_name: sessionName,
    session_id: newValData.session_id || newValData.id || `sess-${Date.now()}`,
    test_module: testModule,
    module_dates: {
      ...existingModuleDates,
      [testModule]: evalDateFormatted
    },
    vald_test_id: uniqueValdIds.length > 0 ? uniqueValdIds.join(',') : null,
    vald_test_ids: uniqueValdIds,
    ...(newValData.vald_trial_groups &&
    typeof newValData.vald_trial_groups === 'object' &&
    Object.keys(newValData.vald_trial_groups).length > 0
      ? { vald_trial_groups: newValData.vald_trial_groups }
      : {}),
    custom_metrics: customMetricsClean,
    date: evalDateFormatted,
    data_valutazione: evalDateIso,
    ginocchio_operato: opKnee,
    fase_riabilitativa: newValData.fase_riabilitativa || null,
    valutatore: newValData.valutatore || null,

    // Simmetria & LSI ricalcolati dinamicamente
    lsiQuad: calcLsiQuad,
    lsi_quad_calculated: calcLsiQuad,
    lsiQuadDelta: null,
    lsiFlex: calcLsiFlex,
    lsi_curl_calculated: calcLsiFlex,
    lsiFlexDelta: null,
    lsiSingleHop: parseVal(newValData.lsi_single_hop ?? newValData.lsiSingleHop),
    lsiTripleHop: parseVal(newValData.lsi_triple_hop ?? newValData.lsiTripleHop),

    // Forza & H/Q Ratio ricalcolati
    quadOpNmKg: quadOpNmKgVal,
    quad_rel_op: quadOpNmKgVal,
    hqRatio: hqRatioDecimalVal,
    hqRatioPct: hqRatioPctVal,
    hq_ratio_pct: hqRatioPctVal,
    quadSano: isoExtSx,
    quadOp: isoExtDx,
    iso_leg_ext_sx: isoExtSx,
    iso_leg_ext_dx: isoExtDx,
    flexSano: isoCurlSx,
    flexOp: isoCurlDx,
    iso_leg_curl_sx: isoCurlSx,
    iso_leg_curl_dx: isoCurlDx,
    calfRaiseSX: parseVal(newValData.calf_raise_sx ?? newValData.calfRaiseSX),
    calfRaiseDX: parseVal(newValData.calf_raise_dx ?? newValData.calfRaiseDX),
    soleoSX: parseVal(newValData.soleo_sx ?? newValData.soleoSX),
    soleoDX: parseVal(newValData.soleo_dx ?? newValData.soleoDX),
    bulgarianSX: parseVal(newValData.bulgarian_sx ?? newValData.bulgarianSX),
    bulgarianDX: parseVal(newValData.bulgarian_dx ?? newValData.bulgarianDX),
    imtpForce: parseVal(newValData.imtp_peak_force ?? newValData.imtpForce),
    ikdc: parseVal(newValData.ikdc_score ?? newValData.ikdc),
    ikdc_score: parseVal(newValData.ikdc_score ?? newValData.ikdc),
    aclrsi: parseVal(newValData.aclrsi ?? newValData.acl_rsi),

    // CMJ Bilaterale
    jumpHeight,
    jump_height_cm: jumpHeight,
    altezza_salto: jumpHeight,
    contractionTime,
    contraction_time_ms: contractionTime,
    peakPower,
    peak_power_w: peakPower,
    rsiCmj,
    rsi_cmj: rsiCmj,
    cmjDepth,
    cmj_depth: cmjDepth,
    eccBrakingRfd,
    ecc_braking_rfd: eccBrakingRfd,
    eccBrakingSX,
    ecc_braking_sx: eccBrakingSX,
    eccBrakingDX,
    ecc_braking_dx: eccBrakingDX,
    brakingAsym: brakingAsymCalc,
    ecc_braking_asym_calculated: brakingAsymCalc,
    cmjImpulseLsi,
    concImpulseSX,
    conc_impulse_sx: concImpulseSX,
    concImpulseDX,
    conc_impulse_dx: concImpulseDX,
    concImpulseAsym: concImpulseAsymCalc,
    conc_impulse_asym_calculated: concImpulseAsymCalc,

    // CMJ Monopodalico
    slCmjHeightSX,
    slCmjHeightDX,
    slCmjCtSX: parseVal(newValData.sl_cmj_ct_sx ?? newValData.slCmjCtSX),
    slCmjCtDX: parseVal(newValData.sl_cmj_ct_dx ?? newValData.slCmjCtDX),
    slCmjPeakPowerSX: parseVal(newValData.sl_cmj_peak_power_sx ?? newValData.slCmjPeakPowerSX),
    slCmjPeakPowerDX: parseVal(newValData.sl_cmj_peak_power_dx ?? newValData.slCmjPeakPowerDX),
    slCmjRsiSX: parseVal(newValData.sl_cmj_rsi_sx ?? newValData.slCmjRsiSX),
    slCmjRsiDX: parseVal(newValData.sl_cmj_rsi_dx ?? newValData.slCmjRsiDX),
    slCmjDepthSX: parseVal(newValData.sl_cmj_depth_sx ?? newValData.slCmjDepthSX),
    slCmjDepthDX: parseVal(newValData.sl_cmj_depth_dx ?? newValData.slCmjDepthDX),
    slCmjEccImpulseSX,
    slCmjEccImpulseDX,
    slCmjHeightLsi,
    lsi_sl_cmj_height_calculated: slCmjHeightLsi,
    slCmjBrakingLsi,
    lsi_sl_cmj_braking: slCmjBrakingLsi,
    slCmjDepthLsi:
      calculateLimbLsi(
        parseVal(newValData.sl_cmj_depth_sx ?? newValData.slCmjDepthSX),
        parseVal(newValData.sl_cmj_depth_dx ?? newValData.slCmjDepthDX),
        opKnee
      ) ?? parseVal(newValData.lsi_sl_cmj_depth_calculated ?? newValData.slCmjDepthLsi),

    // Drop Jump Bilaterale
    djBoxHeight: hasDjData ? (newValData.dj_box_height || newValData.djBoxHeight || '30 cm') : null,
    djJumpHeight,
    djContactTime,
    rsiDropJump: djRSI,
    dj_rsi: djRSI,
    djTtpfMs,
    djTakeoffAsymMs,
    djLandingPeakSX,
    djLandingPeakDX,
    djLandingPeakLsi,
    djConcImpulseSX,
    djConcImpulseDX,
    djConcImpulseLsi,
    djBrakingForce: parseVal(newValData.dj_braking_force ?? newValData.djBrakingForce),
    djBrakingImpulse: parseVal(newValData.dj_braking_impulse ?? newValData.djBrakingImpulse),
    djValidationStatus,
    djFailReason,

    // Drop Jump Monopodalico
    slDjBoxHeight: hasSlDjData ? (newValData.sl_dj_box_height || newValData.slDjBoxHeight || '30 cm') : null,
    slDjCtSX,
    slDjCtDX,
    slDjRsiSX,
    slDjRsiDX,
    slDjHeightSX,
    slDjHeightDX,
    slDjBrakingSX,
    slDjBrakingDX,
    slDjRsiLsi,
    lsi_sl_dj_rsi_calculated: slDjRsiLsi
  };

  return newTest;
};

/**
 * Unisce (merge) un nuovo inserimento o una modifica di singolo test dentro una Sessione di Valutazione esistente.
 * Ricalcola SEMPRE tutti i valori derivati (LSI, H/Q Ratio, Forza Relativa N/kg, RSI) dai valori grezzi SX/DX aggiornati.
 */
export function mergeTestIntoSession(existingSession, newPartialData, patientId) {
  const base = existingSession || {};
  const incoming = createTestObject(newPartialData, patientId || base.patient_id, base.num || 1);
  const isFullReplace = Boolean(newPartialData?.isFullSessionReplacement);

  const pickNonNull = (newVal, oldVal) => {
    if (isFullReplace) {
      return newVal !== undefined && newVal !== '' && newVal !== '-' ? newVal : null;
    }
    if (newVal !== null && newVal !== undefined && newVal !== '' && newVal !== '-') {
      return newVal;
    }
    return oldVal !== undefined && oldVal !== '' && oldVal !== '-' ? oldVal : null;
  };

  const mergedCustomMetrics = mergeCustomMetricsMaps(base.custom_metrics, incoming.custom_metrics);

  const mergedValdIds = Array.from(
    new Set([
      ...(Array.isArray(base.vald_test_ids) ? base.vald_test_ids : []),
      ...(base.vald_test_id ? String(base.vald_test_id).split(',').map((s) => s.trim()).filter(Boolean) : []),
      ...(Array.isArray(incoming.vald_test_ids) ? incoming.vald_test_ids : []),
      ...(incoming.vald_test_id ? String(incoming.vald_test_id).split(',').map((s) => s.trim()).filter(Boolean) : [])
    ])
  );

  // Costruisce i valori grezzi uniti AZZERANDO i vecchi campi derivati di `base`
  // così `createTestObject` ricalcola da zero LSI, H/Q Ratio, N/kg e RSI sui nuovi valori SX/DX.
  const mergedRaw = {
    id: base.id || incoming.id,
    patient_id: patientId || base.patient_id,
    patientId: patientId || base.patientId,
    num: base.num || incoming.num,
    session_id: base.session_id || incoming.session_id,
    session_name: newPartialData.session_name || base.session_name || base.label || incoming.label,
    label: newPartialData.session_name || base.session_name || base.label || incoming.label,
    data_valutazione: newPartialData.data_valutazione || base.data_valutazione || incoming.data_valutazione,
    ginocchio_operato: resolveOperatedLimb(newPartialData, resolveOperatedLimb(base, 'DX')),
    fase_riabilitativa: newPartialData.fase_riabilitativa || base.fase_riabilitativa,
    valutatore: newPartialData.valutatore || base.valutatore,
    vald_test_id: mergedValdIds.length > 0 ? mergedValdIds.join(',') : null,
    vald_test_ids: mergedValdIds,
    ...(base.vald_trial_groups || incoming.vald_trial_groups
      ? {
          vald_trial_groups: {
            ...(base.vald_trial_groups || {}),
            ...(incoming.vald_trial_groups || {})
          }
        }
      : {}),
    module_dates: {
      ...(base.module_dates || {}),
      ...(incoming.module_dates || {})
    },
    custom_metrics: mergedCustomMetrics,

    iso_leg_ext_sx: pickNonNull(incoming.quadSano, base.quadSano ?? base.iso_leg_ext_sx),
    iso_leg_ext_dx: pickNonNull(incoming.quadOp, base.quadOp ?? base.iso_leg_ext_dx),
    iso_leg_curl_sx: pickNonNull(incoming.flexSano, base.flexSano ?? base.iso_leg_curl_sx),
    iso_leg_curl_dx: pickNonNull(incoming.flexOp, base.flexOp ?? base.iso_leg_curl_dx),
    calf_raise_sx: pickNonNull(incoming.calfRaiseSX, base.calfRaiseSX ?? base.calf_raise_sx),
    calf_raise_dx: pickNonNull(incoming.calfRaiseDX, base.calfRaiseDX ?? base.calf_raise_dx),
    soleo_sx: pickNonNull(incoming.soleoSX, base.soleoSX ?? base.soleo_sx),
    soleo_dx: pickNonNull(incoming.soleoDX, base.soleoDX ?? base.soleo_dx),
    bulgarian_sx: pickNonNull(incoming.bulgarianSX, base.bulgarianSX ?? base.bulgarian_sx),
    bulgarian_dx: pickNonNull(incoming.bulgarianDX, base.bulgarianDX ?? base.bulgarian_dx),
    imtp_peak_force: pickNonNull(incoming.imtpForce, base.imtpForce ?? base.imtp_peak_force),
    ikdc_score: pickNonNull(incoming.ikdc, base.ikdc ?? base.ikdc_score),
    aclrsi: pickNonNull(incoming.aclrsi, base.aclrsi ?? base.acl_rsi),
    lsi_single_hop: pickNonNull(incoming.lsiSingleHop, base.lsiSingleHop ?? base.lsi_single_hop),
    lsi_triple_hop: pickNonNull(incoming.lsiTripleHop, base.lsiTripleHop ?? base.lsi_triple_hop),

    jump_height_cm: pickNonNull(incoming.jumpHeight, base.jumpHeight ?? base.jump_height_cm),
    contraction_time_ms: pickNonNull(incoming.contractionTime, base.contractionTime ?? base.contraction_time_ms),
    peak_power_w: pickNonNull(incoming.peakPower, base.peakPower ?? base.peak_power_w),
    cmj_depth: pickNonNull(incoming.cmjDepth, base.cmjDepth ?? base.cmj_depth),
    ecc_braking_rfd: pickNonNull(incoming.eccBrakingRfd, base.eccBrakingRfd ?? base.ecc_braking_rfd),
    ecc_braking_sx: pickNonNull(incoming.eccBrakingSX, base.eccBrakingSX ?? base.ecc_braking_sx),
    ecc_braking_dx: pickNonNull(incoming.eccBrakingDX, base.eccBrakingDX ?? base.ecc_braking_dx),
    conc_impulse_sx: pickNonNull(incoming.concImpulseSX, base.concImpulseSX ?? base.conc_impulse_sx),
    conc_impulse_dx: pickNonNull(incoming.concImpulseDX, base.concImpulseDX ?? base.conc_impulse_dx),

    sl_cmj_height_sx: pickNonNull(incoming.slCmjHeightSX, base.slCmjHeightSX ?? base.sl_cmj_height_sx),
    sl_cmj_height_dx: pickNonNull(incoming.slCmjHeightDX, base.slCmjHeightDX ?? base.sl_cmj_height_dx),
    sl_cmj_ct_sx: pickNonNull(incoming.slCmjCtSX, base.slCmjCtSX ?? base.sl_cmj_ct_sx),
    sl_cmj_ct_dx: pickNonNull(incoming.slCmjCtDX, base.slCmjCtDX ?? base.sl_cmj_ct_dx),
    sl_cmj_peak_power_sx: pickNonNull(incoming.slCmjPeakPowerSX, base.slCmjPeakPowerSX ?? base.sl_cmj_peak_power_sx),
    sl_cmj_peak_power_dx: pickNonNull(incoming.slCmjPeakPowerDX, base.slCmjPeakPowerDX ?? base.sl_cmj_peak_power_dx),
    sl_cmj_rsi_sx: pickNonNull(incoming.slCmjRsiSX, base.slCmjRsiSX ?? base.sl_cmj_rsi_sx),
    sl_cmj_rsi_dx: pickNonNull(incoming.slCmjRsiDX, base.slCmjRsiDX ?? base.sl_cmj_rsi_dx),
    sl_cmj_depth_sx: pickNonNull(incoming.slCmjDepthSX, base.slCmjDepthSX ?? base.sl_cmj_depth_sx),
    sl_cmj_depth_dx: pickNonNull(incoming.slCmjDepthDX, base.slCmjDepthDX ?? base.sl_cmj_depth_dx),
    sl_cmj_ecc_impulse_sx: pickNonNull(incoming.slCmjEccImpulseSX, base.slCmjEccImpulseSX ?? base.sl_cmj_ecc_impulse_sx),
    sl_cmj_ecc_impulse_dx: pickNonNull(incoming.slCmjEccImpulseDX, base.slCmjEccImpulseDX ?? base.sl_cmj_ecc_impulse_dx),

    dj_box_height: pickNonNull(incoming.djBoxHeight, base.djBoxHeight ?? base.dj_box_height),
    dj_jump_height: pickNonNull(incoming.djJumpHeight, base.djJumpHeight ?? base.dj_jump_height),
    dj_contact_time: pickNonNull(incoming.djContactTime, base.djContactTime ?? base.dj_contact_time),
    dj_rsi: pickNonNull(incoming.rsiDropJump, base.rsiDropJump ?? base.dj_rsi),
    dj_ttpf_ms: pickNonNull(incoming.djTtpfMs, base.djTtpfMs ?? base.dj_ttpf_ms),
    dj_takeoff_asym_ms: pickNonNull(incoming.djTakeoffAsymMs, base.djTakeoffAsymMs ?? base.dj_takeoff_asym_ms),
    dj_landing_peak_sx: pickNonNull(incoming.djLandingPeakSX, base.djLandingPeakSX ?? base.dj_landing_peak_sx),
    dj_landing_peak_dx: pickNonNull(incoming.djLandingPeakDX, base.djLandingPeakDX ?? base.dj_landing_peak_dx),
    dj_conc_impulse_sx: pickNonNull(incoming.djConcImpulseSX, base.djConcImpulseSX ?? base.dj_conc_impulse_sx),
    dj_conc_impulse_dx: pickNonNull(incoming.djConcImpulseDX, base.djConcImpulseDX ?? base.dj_conc_impulse_dx),
    dj_braking_force: pickNonNull(incoming.djBrakingForce, base.djBrakingForce ?? base.dj_braking_force),
    dj_braking_impulse: pickNonNull(incoming.djBrakingImpulse, base.djBrakingImpulse ?? base.dj_braking_impulse),

    sl_dj_box_height: pickNonNull(incoming.slDjBoxHeight, base.slDjBoxHeight ?? base.sl_dj_box_height),
    sl_dj_ct_sx: pickNonNull(incoming.slDjCtSX, base.slDjCtSX ?? base.sl_dj_ct_sx),
    sl_dj_ct_dx: pickNonNull(incoming.slDjCtDX, base.slDjCtDX ?? base.sl_dj_ct_dx),
    sl_dj_rsi_sx: pickNonNull(incoming.slDjRsiSX, base.slDjRsiSX ?? base.sl_dj_rsi_sx),
    sl_dj_rsi_dx: pickNonNull(incoming.slDjRsiDX, base.slDjRsiDX ?? base.sl_dj_rsi_dx),
    sl_dj_height_sx: pickNonNull(incoming.slDjHeightSX, base.slDjHeightSX ?? base.sl_dj_height_sx),
    sl_dj_height_dx: pickNonNull(incoming.slDjHeightDX, base.slDjHeightDX ?? base.sl_dj_height_dx),
    sl_dj_braking_sx: pickNonNull(incoming.slDjBrakingSX, base.slDjBrakingSX ?? base.sl_dj_braking_sx),
    sl_dj_braking_dx: pickNonNull(incoming.slDjBrakingDX, base.slDjBrakingDX ?? base.sl_dj_braking_dx)
  };

  return createTestObject(mergedRaw, patientId || base.patient_id, base.num || 1);
}

/**
 * Raggruppa solo rilevazioni che condividono esplicitamente lo stesso `id` o `session_id`,
 * mantenendo separate tutte le sessioni distinte in ordine cronologico crescente.
 */
export function aggregateTestsIntoSessions(tests) {
  const sorted = sortTestsByDate(tests);
  if (sorted.length <= 1) {
    return sorted.map(t => ({
      ...t,
      sourceIds: Array.isArray(t.sourceIds) && t.sourceIds.length > 0 ? t.sourceIds : [t.id],
      aggregatedCount: t.aggregatedCount || 1,
      dateRange: t.date
    }));
  }

  const groupedSessions = [];

  for (const t of sorted) {
    const lastSession = groupedSessions[groupedSessions.length - 1];

    if (!lastSession) {
      groupedSessions.push({
        ...t,
        sourceIds: Array.isArray(t.sourceIds) && t.sourceIds.length > 0 ? t.sourceIds : [t.id],
        aggregatedCount: 1,
        dateRange: t.date
      });
      continue;
    }

    const sameExplicitSession =
      (t.id && lastSession.id && t.id === lastSession.id) ||
      (t.session_id &&
        lastSession.session_id &&
        t.session_id === lastSession.session_id &&
        t.id === lastSession.id);

    if (sameExplicitSession) {
      const merged = mergeTestIntoSession(lastSession, t, t.patient_id || lastSession.patient_id);
      const firstDate = lastSession.firstDate || lastSession.date;
      const lastDate = t.date;
      const dateRange =
        firstDate && lastDate && firstDate !== lastDate
          ? `${firstDate} → ${lastDate}`
          : lastDate || firstDate;

      groupedSessions[groupedSessions.length - 1] = {
        ...merged,
        id: lastSession.id,
        sourceIds: Array.from(new Set([...(lastSession.sourceIds || [lastSession.id]), t.id])),
        firstDate,
        date: lastDate || merged.date,
        dateRange,
        aggregatedCount: (lastSession.aggregatedCount || 1) + 1,
        session_name: t.session_name || lastSession.session_name || lastSession.label
      };
    } else {
      groupedSessions.push({
        ...t,
        sourceIds: Array.isArray(t.sourceIds) && t.sourceIds.length > 0 ? t.sourceIds : [t.id],
        firstDate: t.date,
        dateRange: t.date,
        aggregatedCount: 1
      });
    }
  }

  return sortTestsByDate(groupedSessions);
}

export async function saveTestToSupabase(newTest) {
  if (!isSupabaseConfigured || !newTest) return;
  try {
    const { vald_trial_groups: _vtg, ...dbPayload } = newTest;
    const { data, error } = await supabase
      .from('evaluations')
      .upsert([dbPayload], { onConflict: 'id' });
    if (error) {
      const msg = String(error.message || '');
      if (error.code === 'PGRST204' || error.code === '42703' || msg.includes('vald_test_id')) {
        const { vald_test_id: _v1, vald_test_ids: _v2, ...compatTest } = dbPayload;
        await supabase.from('evaluations').upsert([compatTest], { onConflict: 'id' });
        return;
      }
      console.warn('Info salvataggio Supabase evaluations:', error.message);
    } else {
      console.log('Test salvato con successo su Supabase evaluations:', data);
    }
  } catch (err) {
    console.warn('Eccezione Supabase evaluations:', err);
  }
}

/**
 * Elimina una o più sessioni di test dalla tabella `evaluations` di Supabase.
 */
export async function deleteTestsFromSupabase(testIds) {
  if (!isSupabaseConfigured) return;
  const ids = (Array.isArray(testIds) ? testIds : [testIds]).filter(Boolean);
  if (ids.length === 0) return;
  try {
    const { error } = await supabase
      .from('evaluations')
      .delete()
      .in('id', ids);
    if (error) {
      console.warn('Info eliminazione Supabase evaluations:', error.message);
    }
  } catch (err) {
    console.warn('Eccezione eliminazione Supabase evaluations:', err);
  }
}

/**
 * Rimuove/azzera un singolo modulo/dominio di test (es. ISO_EXT, ISO_CURL, CMJ_BILATERAL, CMJ_SL, DJ_BILATERAL, DJ_SL, CLINICAL_SCORES)
 * da una sessione esistente, mantenendo intatti gli altri test della sessione e ricalcolando tutti i valori LSI/Ratio.
 */
export function clearTestModuleFromSession(sessionObj, moduleId, operatedLimb = 'DX') {
  if (!sessionObj) return null;
  const cleaned = { ...sessionObj };
  const nullOut = (keys) => {
    keys.forEach((k) => {
      cleaned[k] = null;
    });
  };

  switch (moduleId) {
    case 'ISO_EXT':
      nullOut(['quadSano', 'quadOp', 'iso_leg_ext_sx', 'iso_leg_ext_dx', 'lsiQuad', 'lsi_quad_calculated', 'quadOpNmKg', 'quad_rel_op', 'hqRatio', 'hqRatioPct', 'hq_ratio_pct']);
      break;
    case 'ISO_CURL':
      nullOut(['flexSano', 'flexOp', 'iso_leg_curl_sx', 'iso_leg_curl_dx', 'lsiFlex', 'lsi_curl_calculated', 'hqRatio', 'hqRatioPct', 'hq_ratio_pct']);
      break;
    case 'FORZA_DINAMICA':
      nullOut(['bulgarianSX', 'bulgarianDX', 'bulgarian_sx', 'bulgarian_dx', 'calfRaiseSX', 'calfRaiseDX', 'calf_raise_sx', 'calf_raise_dx', 'soleoSX', 'soleoDX', 'soleo_sx', 'soleo_dx', 'imtpForce', 'imtp_peak_force']);
      break;
    case 'CMJ_BILATERAL':
      nullOut([
        'jumpHeight', 'jump_height_cm', 'altezza_salto',
        'contractionTime', 'contraction_time_ms', 'tempo_contrazione',
        'peakPower', 'peak_power_w', 'potenza_picco',
        'rsiCmj', 'rsi_cmj', 'rsi_mod',
        'cmjDepth', 'cmj_depth',
        'eccBrakingRfd', 'ecc_braking_rfd',
        'eccBrakingSX', 'ecc_braking_sx', 'eccBrakingDX', 'ecc_braking_dx',
        'brakingAsym', 'ecc_braking_asym_calculated', 'cmjImpulseLsi',
        'concImpulseSX', 'conc_impulse_sx', 'concImpulseDX', 'conc_impulse_dx',
        'concImpulseAsym', 'conc_impulse_asym_calculated'
      ]);
      break;
    case 'CMJ_SL':
      nullOut([
        'slCmjHeightSX', 'sl_cmj_height_sx', 'slCmjHeightDX', 'sl_cmj_height_dx',
        'slCmjCtSX', 'sl_cmj_ct_sx', 'slCmjCtDX', 'sl_cmj_ct_dx',
        'slCmjPeakPowerSX', 'sl_cmj_peak_power_sx', 'slCmjPeakPowerDX', 'sl_cmj_peak_power_dx',
        'slCmjRsiSX', 'sl_cmj_rsi_sx', 'slCmjRsiDX', 'sl_cmj_rsi_dx',
        'slCmjDepthSX', 'sl_cmj_depth_sx', 'slCmjDepthDX', 'sl_cmj_depth_dx',
        'slCmjEccImpulseSX', 'sl_cmj_ecc_impulse_sx', 'slCmjEccImpulseDX', 'sl_cmj_ecc_impulse_dx',
        'slCmjHeightLsi', 'lsi_sl_cmj_height_calculated',
        'slCmjBrakingLsi', 'lsi_sl_cmj_braking', 'lsi_sl_cmj_ecc_impulse_calculated',
        'slCmjDepthLsi', 'lsi_sl_cmj_depth_calculated'
      ]);
      break;
    case 'DJ_BILATERAL':
      nullOut([
        'djBoxHeight', 'dj_box_height',
        'djJumpHeight', 'dj_jump_height',
        'djContactTime', 'dj_contact_time',
        'rsiDropJump', 'djRSI', 'dj_rsi',
        'djTtpfMs', 'dj_ttpf_ms',
        'djTakeoffAsymMs', 'dj_takeoff_asym_ms',
        'djLandingPeakSX', 'dj_landing_peak_sx', 'djLandingPeakDX', 'dj_landing_peak_dx', 'djLandingPeakLsi', 'dj_landing_peak_lsi',
        'djConcImpulseSX', 'dj_conc_impulse_sx', 'djConcImpulseDX', 'dj_conc_impulse_dx', 'djConcImpulseLsi', 'dj_conc_impulse_lsi',
        'djBrakingForce', 'dj_braking_force', 'djBrakingImpulse', 'dj_braking_impulse',
        'djValidationStatus', 'djFailReason'
      ]);
      break;
    case 'DJ_SL':
      nullOut([
        'slDjBoxHeight', 'sl_dj_box_height',
        'slDjCtSX', 'sl_dj_ct_sx', 'slDjCtDX', 'sl_dj_ct_dx',
        'slDjRsiSX', 'sl_dj_rsi_sx', 'slDjRsiDX', 'sl_dj_rsi_dx',
        'slDjHeightSX', 'sl_dj_height_sx', 'slDjHeightDX', 'sl_dj_height_dx',
        'slDjBrakingSX', 'sl_dj_braking_sx', 'slDjBrakingDX', 'sl_dj_braking_dx',
        'slDjRsiLsi', 'lsi_sl_dj_rsi_calculated'
      ]);
      break;
    case 'CLINICAL_SCORES':
      nullOut(['ikdc', 'ikdc_score', 'aclrsi', 'acl_rsi', 'lsiSingleHop', 'lsi_single_hop', 'lsiTripleHop', 'lsi_triple_hop']);
      break;
    default:
      break;
  }

  cleaned.ginocchio_operato = resolveOperatedLimb(cleaned, operatedLimb);
  return createTestObject(cleaned, cleaned.patient_id || cleaned.patientId, cleaned.num || 1);
}

/**
 * Rimuove una singola riga/metrica (o coppia SX/DX) da una sessione esistente e ricalcola i derivati.
 */
export function clearSingleRowFromSession(sessionObj, rowKey, operatedLimb = 'DX') {
  if (!sessionObj || !rowKey) return sessionObj;
  const cleaned = { ...sessionObj };
  const nullOut = (keys) => keys.forEach((k) => { cleaned[k] = null; });

  const rowKeyToFields = {
    lsiQuad: ['quadSano', 'quadOp', 'iso_leg_ext_sx', 'iso_leg_ext_dx', 'lsiQuad', 'lsi_quad_calculated', 'quadOpNmKg', 'quad_rel_op', 'hqRatio', 'hqRatioPct', 'hq_ratio_pct'],
    lsiFlex: ['flexSano', 'flexOp', 'iso_leg_curl_sx', 'iso_leg_curl_dx', 'lsiFlex', 'lsi_curl_calculated', 'hqRatio', 'hqRatioPct', 'hq_ratio_pct'],
    lsiSingleHop: ['lsiSingleHop', 'lsi_single_hop'],
    lsiTripleHop: ['lsiTripleHop', 'lsi_triple_hop'],
    ikdc: ['ikdc', 'ikdc_score'],
    aclrsi: ['aclrsi', 'acl_rsi'],
    quadSano: ['quadSano', 'iso_leg_ext_sx', 'lsiQuad', 'lsi_quad_calculated'],
    quadOp: ['quadOp', 'iso_leg_ext_dx', 'lsiQuad', 'lsi_quad_calculated', 'quadOpNmKg', 'quad_rel_op'],
    flexSano: ['flexSano', 'iso_leg_curl_sx', 'lsiFlex', 'lsi_curl_calculated'],
    flexOp: ['flexOp', 'iso_leg_curl_dx', 'lsiFlex', 'lsi_curl_calculated'],
    bulgarianSX: ['bulgarianSX', 'bulgarian_sx'],
    bulgarianDX: ['bulgarianDX', 'bulgarian_dx'],
    soleoSX: ['soleoSX', 'soleo_sx'],
    soleoDX: ['soleoDX', 'soleo_dx'],
    imtpForce: ['imtpForce', 'imtp_peak_force'],
    jumpHeight: ['jumpHeight', 'jump_height_cm', 'altezza_salto', 'rsiCmj', 'rsi_cmj'],
    rsiCmj: ['rsiCmj', 'rsi_cmj', 'rsi_mod'],
    peakPower: ['peakPower', 'peak_power_w', 'potenza_picco'],
    cmjDepth: ['cmjDepth', 'cmj_depth'],
    contractionTime: ['contractionTime', 'contraction_time_ms', 'rsiCmj', 'rsi_cmj'],
    eccBrakingRfd: ['eccBrakingRfd', 'ecc_braking_rfd'],
    concImpulseSplit: ['concImpulseSX', 'conc_impulse_sx', 'concImpulseDX', 'conc_impulse_dx', 'concImpulseAsym', 'conc_impulse_asym_calculated'],
    slCmjHeightSplit: ['slCmjHeightSX', 'sl_cmj_height_sx', 'slCmjHeightDX', 'sl_cmj_height_dx', 'slCmjHeightLsi', 'lsi_sl_cmj_height_calculated'],
    slCmjPeakPowerSplit: ['slCmjPeakPowerSX', 'sl_cmj_peak_power_sx', 'slCmjPeakPowerDX', 'sl_cmj_peak_power_dx'],
    slCmjRsiSplit: ['slCmjRsiSX', 'sl_cmj_rsi_sx', 'slCmjRsiDX', 'sl_cmj_rsi_dx'],
    slCmjDepthSplit: ['slCmjDepthSX', 'sl_cmj_depth_sx', 'slCmjDepthDX', 'sl_cmj_depth_dx', 'slCmjDepthLsi', 'lsi_sl_cmj_depth_calculated'],
    djBoxHeight: ['djBoxHeight', 'dj_box_height'],
    djJumpHeight: ['djJumpHeight', 'dj_jump_height', 'rsiDropJump', 'djRSI', 'dj_rsi'],
    djContactTime: ['djContactTime', 'dj_contact_time', 'rsiDropJump', 'djRSI', 'dj_rsi'],
    rsiDropJump: ['rsiDropJump', 'djRSI', 'dj_rsi'],
    djTtpfMs: ['djTtpfMs', 'dj_ttpf_ms'],
    djTakeoffAsymMs: ['djTakeoffAsymMs', 'dj_takeoff_asym_ms'],
    djLandingPeakLsi: ['djLandingPeakSX', 'dj_landing_peak_sx', 'djLandingPeakDX', 'dj_landing_peak_dx', 'djLandingPeakLsi', 'dj_landing_peak_lsi'],
    djConcImpulseLsi: ['djConcImpulseSX', 'dj_conc_impulse_sx', 'djConcImpulseDX', 'dj_conc_impulse_dx', 'djConcImpulseLsi', 'dj_conc_impulse_lsi'],
    slDjBoxHeight: ['slDjBoxHeight', 'sl_dj_box_height'],
    slDjCtSplit: ['slDjCtSX', 'sl_dj_ct_sx', 'slDjCtDX', 'sl_dj_ct_dx'],
    slDjRsiSplit: ['slDjRsiSX', 'sl_dj_rsi_sx', 'slDjRsiDX', 'sl_dj_rsi_dx', 'slDjRsiLsi', 'lsi_sl_dj_rsi_calculated'],
    slDjHeightSplit: ['slDjHeightSX', 'sl_dj_height_sx', 'slDjHeightDX', 'sl_dj_height_dx'],
    slDjBrakingSplit: ['slDjBrakingSX', 'sl_dj_braking_sx', 'slDjBrakingDX', 'sl_dj_braking_dx']
  };

  if (rowKeyToFields[rowKey]) {
    nullOut(rowKeyToFields[rowKey]);
  } else {
    nullOut([rowKey]);
  }

  cleaned.ginocchio_operato = resolveOperatedLimb(cleaned, operatedLimb);
  return createTestObject(cleaned, cleaned.patient_id || cleaned.patientId, cleaned.num || 1);
}

/**
 * Ricava il timestamp Unix in ms dalla data del test (data_valutazione, date o created_at)
 */
export function getTestTimestamp(t) {
  if (!t) return 0;
  if (t.data_valutazione && typeof t.data_valutazione === 'string') {
    const d = new Date(t.data_valutazione);
    if (!isNaN(d.getTime())) return d.getTime();
  }
  if (t.date && typeof t.date === 'string') {
    if (t.date.includes('/')) {
      const cleanDate = t.date.split('→')[0].trim();
      const parts = cleanDate.split('/');
      if (parts.length === 3) {
        const day = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        let year = parseInt(parts[2], 10);
        if (year < 100) year += 2000;
        const d = new Date(year, month, day);
        if (!isNaN(d.getTime())) return d.getTime();
      }
    } else if (t.date.includes('-')) {
      const d = new Date(t.date);
      if (!isNaN(d.getTime())) return d.getTime();
    }
  }
  if (t.created_at) {
    const d = new Date(t.created_at);
    if (!isNaN(d.getTime())) return d.getTime();
  }
  return 0;
}

/**
 * Ordina automaticamente una lista di test in ordine CRONOLOGICO CRESCENTE per data di esecuzione.
 * Ricalcola numeri di test, etichette e tutti i valori LSI/Ratio/RSI derivati dai dati grezzi SX/DX.
 */
export function sortTestsByDate(tests, bodyMassOverride = null) {
  if (!Array.isArray(tests)) return [];
  const flat = tests.flat(Infinity).filter(t => t && typeof t === 'object' && !Array.isArray(t));
  if (flat.length === 0) return [];

  const sorted = [...flat].sort((a, b) => {
    const diff = getTestTimestamp(a) - getTestTimestamp(b);
    if (diff !== 0) return diff;
    const ca = a?.created_at ? new Date(a.created_at).getTime() : 0;
    const cb = b?.created_at ? new Date(b.created_at).getTime() : 0;
    if (ca !== cb && !isNaN(ca) && !isNaN(cb)) return ca - cb;
    return (Number(a?.num) || 0) - (Number(b?.num) || 0);
  });

  return sorted.map((t, idx) => {
    const num = idx + 1;
    const rawName = (t.session_name || t.label || '').trim();
    const isAutoNumbered = !rawName || /^(Test|Valutazione|Sessione)\s*#\d+$/i.test(rawName);
    const label = isAutoNumbered ? `Test #${num}` : rawName;

    const evalDateIso =
      t.data_valutazione && typeof t.data_valutazione === 'string' && t.data_valutazione.includes('-')
        ? t.data_valutazione
        : t.date && typeof t.date === 'string' && t.date.includes('/')
        ? t.date.split('→')[0].trim().split('/').reverse().join('-')
        : new Date().toISOString().split('T')[0];

    const formattedDate = evalDateIso.includes('-')
      ? evalDateIso.split('-').reverse().join('/')
      : t.date || evalDateIso;

    let lsiQuadDelta = null;
    let lsiFlexDelta = null;

    const curQuad = extractMetricFromSingleTest(t, ['lsiQuad', 'lsi_quad_calculated']);
    if (curQuad !== null && idx > 0) {
      for (let p = idx - 1; p >= 0; p--) {
        const prevQuad = extractMetricFromSingleTest(sorted[p], ['lsiQuad', 'lsi_quad_calculated']);
        if (prevQuad !== null && prevQuad > 0) {
          const diff = (curQuad - prevQuad).toFixed(1);
          lsiQuadDelta = Number(diff) >= 0 ? `+${diff}%` : `${diff}%`;
          break;
        }
      }
    }

    const curFlex = extractMetricFromSingleTest(t, ['lsiFlex', 'lsi_curl_calculated']);
    if (curFlex !== null && idx > 0) {
      for (let p = idx - 1; p >= 0; p--) {
        const prevFlex = extractMetricFromSingleTest(sorted[p], ['lsiFlex', 'lsi_curl_calculated']);
        if (prevFlex !== null && prevFlex > 0) {
          const diff = (curFlex - prevFlex).toFixed(1);
          lsiFlexDelta = Number(diff) >= 0 ? `+${diff}%` : `${diff}%`;
          break;
        }
      }
    }

    const curQuadRel = extractMetricFromSingleTest(
      t,
      ['quadOpNmKg', 'quad_rel_op'],
      false,
      null,
      bodyMassOverride
    );
    const curHqPct = extractMetricFromSingleTest(t, ['hqRatioPct', 'hq_ratio_pct']);
    const curHqDec = extractMetricFromSingleTest(t, ['hqRatio']);
    const curSlCmjHeightLsi = extractMetricFromSingleTest(t, ['slCmjHeightLsi', 'lsi_sl_cmj_height_calculated']);
    const curSlCmjBrakingLsi = extractMetricFromSingleTest(t, ['slCmjBrakingLsi', 'lsi_sl_cmj_braking']);
    const curCmjImpulseLsi = extractMetricFromSingleTest(t, ['cmjImpulseLsi', 'lsi_cmj_braking']);
    const curSlDjRsiLsi = extractMetricFromSingleTest(t, ['slDjRsiLsi', 'lsi_sl_dj_rsi']);
    const curDjRsi = extractMetricFromSingleTest(t, ['rsiDropJump', 'djRSI', 'dj_rsi']);
    const curRsiCmj = extractMetricFromSingleTest(t, ['rsiCmj', 'rsi_cmj', 'rsi_mod']);

    return {
      ...t,
      num,
      label,
      session_name: label,
      data_valutazione: evalDateIso,
      date: formattedDate,
      dateRange: formattedDate,
      custom_metrics: sanitizeCustomMetricsMap(t.custom_metrics),
      lsiQuad: curQuad ?? toStrictNullOrNumber(t.lsiQuad),
      lsi_quad_calculated: curQuad ?? toStrictNullOrNumber(t.lsi_quad_calculated ?? t.lsiQuad),
      lsiFlex: curFlex ?? toStrictNullOrNumber(t.lsiFlex),
      lsi_curl_calculated: curFlex ?? toStrictNullOrNumber(t.lsi_curl_calculated ?? t.lsiFlex),
      quadOpNmKg: curQuadRel ?? toStrictNullOrNumber(t.quadOpNmKg),
      quad_rel_op: curQuadRel ?? toStrictNullOrNumber(t.quad_rel_op ?? t.quadOpNmKg),
      hqRatio: curHqDec ?? toStrictNullOrNumber(t.hqRatio),
      hqRatioPct: curHqPct ?? toStrictNullOrNumber(t.hqRatioPct),
      hq_ratio_pct: curHqPct ?? toStrictNullOrNumber(t.hq_ratio_pct ?? t.hqRatioPct),
      slCmjHeightLsi: curSlCmjHeightLsi ?? toStrictNullOrNumber(t.slCmjHeightLsi),
      lsi_sl_cmj_height_calculated: curSlCmjHeightLsi ?? toStrictNullOrNumber(t.lsi_sl_cmj_height_calculated ?? t.slCmjHeightLsi),
      slCmjBrakingLsi: curSlCmjBrakingLsi ?? toStrictNullOrNumber(t.slCmjBrakingLsi),
      cmjImpulseLsi: curCmjImpulseLsi ?? toStrictNullOrNumber(t.cmjImpulseLsi),
      slDjRsiLsi: curSlDjRsiLsi ?? toStrictNullOrNumber(t.slDjRsiLsi),
      rsiDropJump: curDjRsi ?? toStrictNullOrNumber(t.rsiDropJump),
      rsiCmj: curRsiCmj ?? toStrictNullOrNumber(t.rsiCmj),
      lsiQuadDelta,
      lsiFlexDelta
    };
  });
}

function getLatestAndPrevSessions(sortedTests, hasDomainFn) {
  const matching = sortedTests.filter(hasDomainFn);
  if (matching.length === 0) return { latest: null, prev: null };
  return {
    latest: matching[matching.length - 1],
    prev: matching.length >= 2 ? matching[matching.length - 2] : null
  };
}

function findCustomMetricMatch(session, testTypes, nameRegex, { requireBilateral = false } = {}) {
  if (!session?.custom_metrics) return null;
  const types = Array.isArray(testTypes) ? testTypes : [testTypes];
  for (const tt of types) {
    const list = session.custom_metrics[tt];
    if (!Array.isArray(list)) continue;
    for (const cm of list) {
      if (!cm?.metric_name || !nameRegex.test(cm.metric_name)) continue;
      if (requireBilateral) {
        const sx = toStrictNullOrNumber(cm.metric_value_sx, true);
        const dx = toStrictNullOrNumber(cm.metric_value_dx, true);
        if (cm.is_bilateral_lr && sx !== null && dx !== null) {
          return { ...cm, testType: tt, sx, dx };
        }
      } else {
        const val = toStrictNullOrNumber(cm.metric_value, true);
        if (val !== null) return { ...cm, testType: tt, val };
      }
    }
  }
  return null;
}

function collectBilateralCandidates(session, testTypes, nameRegex) {
  const results = [];
  if (!session?.custom_metrics) return results;
  const types = Array.isArray(testTypes) ? testTypes : [testTypes];
  types.forEach((tt) => {
    const list = session.custom_metrics[tt];
    if (!Array.isArray(list)) return;
    list.forEach((cm) => {
      if (!cm?.metric_name || !cm.is_bilateral_lr || !nameRegex.test(cm.metric_name)) return;
      const sx = toStrictNullOrNumber(cm.metric_value_sx, true);
      const dx = toStrictNullOrNumber(cm.metric_value_dx, true);
      if (sx !== null && dx !== null) {
        results.push({ ...cm, testType: tt, sx, dx });
      }
    });
  });
  return results;
}

function pickOperatedHealthyValues(sx, dx, opLimb) {
  const opVal = opLimb === 'SX' ? sx : dx;
  const healthyVal = opLimb === 'SX' ? dx : sx;
  return { opVal, healthyVal };
}

/**
 * Motore di analisi biomeccanica silenziosa (SOLO LATO STAFF).
 * Analizza l'ultima sessione valida per dominio rispetto all'arto operato,
 * ispezionando sia i campi core che le metriche VALD archiviate (anche con is_hidden: true).
 */
export function detectHiddenCompensations(patientOrTests, operatedLimbOverride = null) {
  const rawTests = Array.isArray(patientOrTests)
    ? patientOrTests
    : Array.isArray(patientOrTests?.tests)
      ? patientOrTests.tests
      : [];
  if (rawTests.length === 0) return [];

  const opLimb = operatedLimbOverride
    ? resolveOperatedLimb({ ginocchio_operato: operatedLimbOverride }, 'DX')
    : resolveOperatedLimb(Array.isArray(patientOrTests) ? {} : patientOrTests, 'DX');

  const sorted = sortTestsByDate(rawTests, opLimb);
  const compensations = [];

  // ---------------------------------------------------------------------------
  // 1. OFFLOADING IN FRENATA / ATTERRAGGIO (Braking & Landing Asymmetry)
  // ---------------------------------------------------------------------------
  const cmjLatest = getLatestAndPrevSessions(sorted, (t) =>
    toStrictNullOrNumber(t.jumpHeight ?? t.jump_height_cm ?? t.altezza_salto) !== null ||
    toStrictNullOrNumber(t.concImpulseSX ?? t.conc_impulse_sx) !== null ||
    Boolean(t.custom_metrics?.CMJ_BILATERALE?.length)
  ).latest;

  const slCmjLatest = getLatestAndPrevSessions(sorted, (t) =>
    toStrictNullOrNumber(t.slCmjHeightSX ?? t.sl_cmj_height_sx) !== null ||
    toStrictNullOrNumber(t.slCmjHeightLsi ?? t.lsi_sl_cmj_height_calculated) !== null ||
    Boolean(t.custom_metrics?.CMJ_MONOPODALICO?.length)
  ).latest;

  const djLatest = getLatestAndPrevSessions(sorted, (t) =>
    toStrictNullOrNumber(t.djLandingPeakSX ?? t.dj_landing_peak_sx) !== null ||
    toStrictNullOrNumber(t.rsiDropJump ?? t.djRSI ?? t.dj_rsi) !== null ||
    Boolean(t.custom_metrics?.RSI_DROP_JUMP?.length)
  ).latest;

  const slDjLatest = getLatestAndPrevSessions(sorted, (t) =>
    toStrictNullOrNumber(t.slDjBrakingSX ?? t.sl_dj_braking_sx) !== null ||
    toStrictNullOrNumber(t.slDjRsiSX ?? t.sl_dj_rsi_sx) !== null ||
    Boolean(t.custom_metrics?.SL_DROP_JUMP?.length)
  ).latest;

  const propulsiveGoodRefs = [];
  if (cmjLatest) {
    const cSx = toStrictNullOrNumber(cmjLatest.concImpulseSX ?? cmjLatest.conc_impulse_sx);
    const cDx = toStrictNullOrNumber(cmjLatest.concImpulseDX ?? cmjLatest.conc_impulse_dx);
    let cmjConcLsi = calculateLimbLsi(cSx, cDx, opLimb) ?? toStrictNullOrNumber(cmjLatest.cmjImpulseLsi);
    if (cmjConcLsi === null) {
      const cm = findCustomMetricMatch(cmjLatest, 'CMJ_BILATERALE', /concentric impulse/i, { requireBilateral: true });
      if (cm) cmjConcLsi = calculateLimbLsi(Math.abs(cm.sx), Math.abs(cm.dx), opLimb);
    }
    if (cmjConcLsi !== null && cmjConcLsi >= 90) {
      propulsiveGoodRefs.push({ label: `Spinta Concentrica CMJ LSI ${cmjConcLsi.toFixed(1)}%`, lsi: cmjConcLsi });
    }
  }
  if (slCmjLatest) {
    const hSx = toStrictNullOrNumber(slCmjLatest.slCmjHeightSX ?? slCmjLatest.sl_cmj_height_sx);
    const hDx = toStrictNullOrNumber(slCmjLatest.slCmjHeightDX ?? slCmjLatest.sl_cmj_height_dx);
    const slHsi =
      calculateLimbLsi(hSx, hDx, opLimb) ??
      toStrictNullOrNumber(slCmjLatest.slCmjHeightLsi ?? slCmjLatest.lsi_sl_cmj_height_calculated);
    if (slHsi !== null && slHsi >= 90) {
      propulsiveGoodRefs.push({ label: `SL CMJ Altezza LSI ${slHsi.toFixed(1)}%`, lsi: slHsi });
    }
  }

  if (propulsiveGoodRefs.length > 0) {
    const brakingFindings = [];
    const pushBrakingFinding = (label, lsi, testType, subTabId, unlockMetric = null) => {
      if (lsi === null || lsi >= 85) return;
      const deficit = parseFloat((100 - lsi).toFixed(1));
      brakingFindings.push({ label, lsi, deficit, testType, subTabId, unlockMetric });
    };

    if (cmjLatest) {
      const sx = toStrictNullOrNumber(cmjLatest.eccBrakingSX ?? cmjLatest.ecc_braking_sx);
      const dx = toStrictNullOrNumber(cmjLatest.eccBrakingDX ?? cmjLatest.ecc_braking_dx);
      pushBrakingFinding(
        'Frenata Eccentrica CMJ',
        calculateLimbLsi(sx, dx, opLimb),
        'CMJ_BILATERALE',
        'CMJ_BILATERAL',
        null
      );
      collectBilateralCandidates(
        cmjLatest,
        'CMJ_BILATERALE',
        /eccentric deceleration impulse|eccentric braking impulse|force at zero velocity|peak landing force|eccentric impulse/i
      ).forEach((cm) => {
        pushBrakingFinding(
          cm.metric_name,
          calculateLimbLsi(Math.abs(cm.sx), Math.abs(cm.dx), opLimb),
          'CMJ_BILATERALE',
          'CMJ_BILATERAL',
          { testType: 'CMJ_BILATERALE', metricName: cm.metric_name, isHidden: Boolean(cm.is_hidden) }
        );
      });
    }

    if (slCmjLatest) {
      const sx = toStrictNullOrNumber(slCmjLatest.slCmjEccImpulseSX ?? slCmjLatest.sl_cmj_ecc_impulse_sx);
      const dx = toStrictNullOrNumber(slCmjLatest.slCmjEccImpulseDX ?? slCmjLatest.sl_cmj_ecc_impulse_dx);
      pushBrakingFinding(
        'Impulso Eccentrico SL CMJ',
        calculateLimbLsi(sx, dx, opLimb) ?? toStrictNullOrNumber(slCmjLatest.slCmjBrakingLsi),
        'CMJ_MONOPODALICO',
        'CMJ_SL',
        null
      );
      collectBilateralCandidates(
        slCmjLatest,
        'CMJ_MONOPODALICO',
        /eccentric deceleration impulse|eccentric braking impulse|force at zero velocity|peak landing force|eccentric impulse/i
      ).forEach((cm) => {
        pushBrakingFinding(
          `${cm.metric_name} (SL CMJ)`,
          calculateLimbLsi(Math.abs(cm.sx), Math.abs(cm.dx), opLimb),
          'CMJ_MONOPODALICO',
          'CMJ_SL',
          { testType: 'CMJ_MONOPODALICO', metricName: cm.metric_name, isHidden: Boolean(cm.is_hidden) }
        );
      });
    }

    if (djLatest) {
      const sx = toStrictNullOrNumber(djLatest.djLandingPeakSX ?? djLatest.dj_landing_peak_sx);
      const dx = toStrictNullOrNumber(djLatest.djLandingPeakDX ?? djLatest.dj_landing_peak_dx);
      pushBrakingFinding(
        'Picco Atterraggio Drop Jump',
        calculateLimbLsi(sx, dx, opLimb),
        'RSI_DROP_JUMP',
        'DJ_BILATERAL',
        null
      );
      collectBilateralCandidates(
        djLatest,
        'RSI_DROP_JUMP',
        /eccentric deceleration impulse|eccentric braking impulse|force at zero velocity|peak landing force|eccentric impulse/i
      ).forEach((cm) => {
        pushBrakingFinding(
          `${cm.metric_name} (Drop Jump)`,
          calculateLimbLsi(Math.abs(cm.sx), Math.abs(cm.dx), opLimb),
          'RSI_DROP_JUMP',
          'DJ_BILATERAL',
          { testType: 'RSI_DROP_JUMP', metricName: cm.metric_name, isHidden: Boolean(cm.is_hidden) }
        );
      });
    }

    if (slDjLatest) {
      const sx = toStrictNullOrNumber(slDjLatest.slDjBrakingSX ?? slDjLatest.sl_dj_braking_sx);
      const dx = toStrictNullOrNumber(slDjLatest.slDjBrakingDX ?? slDjLatest.sl_dj_braking_dx);
      pushBrakingFinding(
        'Frenata SL Drop Jump',
        calculateLimbLsi(sx, dx, opLimb),
        'SL_DROP_JUMP',
        'DJ_SL',
        null
      );
      collectBilateralCandidates(
        slDjLatest,
        'SL_DROP_JUMP',
        /eccentric deceleration impulse|eccentric braking impulse|force at zero velocity|peak landing force|eccentric impulse/i
      ).forEach((cm) => {
        pushBrakingFinding(
          `${cm.metric_name} (SL DJ)`,
          calculateLimbLsi(Math.abs(cm.sx), Math.abs(cm.dx), opLimb),
          'SL_DROP_JUMP',
          'DJ_SL',
          { testType: 'SL_DROP_JUMP', metricName: cm.metric_name, isHidden: Boolean(cm.is_hidden) }
        );
      });
    }

    if (brakingFindings.length > 0) {
      brakingFindings.sort((a, b) => b.deficit - a.deficit);
      const worst = brakingFindings[0];
      const refProp = propulsiveGoodRefs[0];
      compensations.push({
        id: 'braking_landing_offloading',
        signature: 'braking_landing_offloading',
        severity: worst.deficit >= 20 ? 'Attenzione' : 'Monitorare',
        title: 'Offloading in Frenata / Atterraggio',
        comparison: `${refProp.label} vs ${worst.label} LSI ${worst.lsi.toFixed(1)}% — Deficit ${opLimb} -${worst.deficit.toFixed(1)}%`,
        recommendation:
          `S&C: inserire decelerazioni eccentriche unilaterali, landing freeze su arto ${opLimb} e sovraccarico eccentrico progressivo prima di intensificare cambi di direzione.`,
        testType: worst.testType,
        subTabId: worst.subTabId,
        unlockMetric: worst.unlockMetric
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. STRATEGIA DI EVITAMENTO DEL QUADRICIPITE NEL CMJ (Quad Avoidance)
  // ---------------------------------------------------------------------------
  const cmjPair = getLatestAndPrevSessions(sorted, (t) =>
    toStrictNullOrNumber(t.jumpHeight ?? t.jump_height_cm ?? t.altezza_salto) !== null ||
    toStrictNullOrNumber(t.contractionTime ?? t.contraction_time_ms ?? t.tempo_contrazione) !== null ||
    Boolean(t.custom_metrics?.CMJ_BILATERALE?.length)
  );

  if (cmjPair.latest) {
    const readCmjMetrics = (sess) => {
      if (!sess) return {};
      const jhStd = toStrictNullOrNumber(sess.jumpHeight ?? sess.jump_height_cm ?? sess.altezza_salto);
      const jhCm = findCustomMetricMatch(sess, 'CMJ_BILATERALE', /^jump height/i);
      const jh = jhStd ?? jhCm?.val ?? null;

      let ctStd = toStrictNullOrNumber(sess.contractionTime ?? sess.contraction_time_ms ?? sess.tempo_contrazione);
      const ctCm = findCustomMetricMatch(sess, 'CMJ_BILATERALE', /contraction time/i);
      let ct = ctStd ?? ctCm?.val ?? null;
      if (ct !== null && ct > 0 && ct <= 5) ct = ct * 1000;

      const depthStd = toStrictNullOrNumber(sess.cmjDepth ?? sess.cmj_depth, true);
      const depthCm = findCustomMetricMatch(sess, 'CMJ_BILATERALE', /countermovement depth/i);
      const depthRaw = depthStd ?? depthCm?.val ?? null;
      const depth = depthRaw !== null ? Math.abs(depthRaw) : null;

      const rsiStd = toStrictNullOrNumber(sess.rsiCmj ?? sess.rsi_cmj ?? sess.rsi_mod);
      const rsiCm = findCustomMetricMatch(sess, 'CMJ_BILATERALE', /rsi[-\s]?mod|flight time.*contraction|reactive strength/i);
      const rsi = rsiStd ?? rsiCm?.val ?? null;

      const hiddenCandidate =
        (depthCm?.is_hidden && { testType: 'CMJ_BILATERALE', metricName: depthCm.metric_name, isHidden: true }) ||
        (ctCm?.is_hidden && { testType: 'CMJ_BILATERALE', metricName: ctCm.metric_name, isHidden: true }) ||
        (rsiCm?.is_hidden && { testType: 'CMJ_BILATERALE', metricName: rsiCm.metric_name, isHidden: true }) ||
        null;

      return { jh, ct, depth, rsi, hiddenCandidate };
    };

    const cur = readCmjMetrics(cmjPair.latest);
    const prev = readCmjMetrics(cmjPair.prev);

    const jhStableOrUp =
      cur.jh !== null && (prev.jh === null || cur.jh >= prev.jh - 0.05);
    const ctDeltaPct =
      cur.ct !== null && prev.ct !== null && prev.ct > 0 ? ((cur.ct - prev.ct) / prev.ct) * 100 : null;
    const depthDeltaPct =
      cur.depth !== null && prev.depth !== null && prev.depth > 0 ? ((cur.depth - prev.depth) / prev.depth) * 100 : null;

    const ctLengthened = (ctDeltaPct !== null && ctDeltaPct > 10) || (cur.ct !== null && cur.ct > 850);
    const depthIncreased = depthDeltaPct !== null && depthDeltaPct > 5;
    const rsiDroppedOrLow =
      (cur.rsi !== null && prev.rsi !== null && cur.rsi < prev.rsi - 0.005) ||
      (cur.rsi !== null && cur.rsi < 0.35);

    const hasPrevComparison = prev.jh !== null && (ctLengthened || depthIncreased) && rsiDroppedOrLow;
    const hasSingleSessionSlowPattern =
      prev.jh === null && cur.ct !== null && cur.ct > 850 && cur.rsi !== null && cur.rsi < 0.35;

    if (jhStableOrUp && (hasPrevComparison || hasSingleSessionSlowPattern)) {
      const parts = [];
      if (cur.jh !== null) {
        const jhDiff = prev.jh !== null ? ` (${cur.jh >= prev.jh ? '+' : ''}${(cur.jh - prev.jh).toFixed(1)} cm)` : '';
        parts.push(`Altezza CMJ ${cur.jh.toFixed(1)} cm${jhDiff}`);
      }
      if (cur.ct !== null) {
        const ctPctStr = ctDeltaPct !== null ? ` (${ctDeltaPct >= 0 ? '+' : ''}${ctDeltaPct.toFixed(0)}%)` : '';
        parts.push(`Contraction Time ${Math.round(cur.ct)} ms${ctPctStr}`);
      }
      if (depthIncreased && cur.depth !== null) {
        parts.push(`Depth ${cur.depth.toFixed(1)} cm (+${depthDeltaPct.toFixed(0)}%)`);
      }
      if (cur.rsi !== null) {
        parts.push(`RSI-mod ${cur.rsi.toFixed(2)} m/s`);
      }

      compensations.push({
        id: 'cmj_quad_avoidance',
        signature: 'cmj_quad_avoidance',
        severity: cur.ct !== null && cur.ct > 920 && cur.rsi !== null && cur.rsi < 0.3 ? 'Attenzione' : 'Monitorare',
        title: 'Evitamento Quadricipite nel CMJ',
        comparison: parts.join(' vs '),
        recommendation:
          'S&C: ridurre la latenza di inversione con CMJ con focus stiffness, pogo jumps progressivi e lavoro di tasso di sviluppo forza quadricipitale a ginocchio flesso (45–60°).',
        testType: 'CMJ_BILATERALE',
        subTabId: 'CMJ_BILATERAL',
        unlockMetric: cur.hiddenCandidate
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 3. SQUILIBRIO RAPPORTO FLESSORI / ESTENSORI (H/Q Ratio < 60% su arto operato)
  // ---------------------------------------------------------------------------
  const strengthLatest = getLatestAndPrevSessions(sorted, (t) =>
    toStrictNullOrNumber(t.hqRatioPct ?? t.hq_ratio_pct) !== null ||
    (toStrictNullOrNumber(t.quadSano ?? t.iso_leg_ext_sx) !== null &&
      toStrictNullOrNumber(t.flexSano ?? t.iso_leg_curl_sx) !== null) ||
    (Boolean(t.custom_metrics?.ISO_PUSH_LEG_EXT?.length) &&
      Boolean(t.custom_metrics?.ISO_PUSH_LEG_CURL?.length))
  ).latest;

  if (strengthLatest) {
    const qSx = toStrictNullOrNumber(strengthLatest.quadSano ?? strengthLatest.iso_leg_ext_sx ?? strengthLatest.legExtSX);
    const qDx = toStrictNullOrNumber(strengthLatest.quadOp ?? strengthLatest.iso_leg_ext_dx ?? strengthLatest.legExtDX);
    const fSx = toStrictNullOrNumber(strengthLatest.flexSano ?? strengthLatest.iso_leg_curl_sx ?? strengthLatest.legCurlSX);
    const fDx = toStrictNullOrNumber(strengthLatest.flexOp ?? strengthLatest.iso_leg_curl_dx ?? strengthLatest.legCurlDX);

    const { opVal: qOpStd } = pickOperatedHealthyValues(qSx, qDx, opLimb);
    const { opVal: fOpStd } = pickOperatedHealthyValues(fSx, fDx, opLimb);

    const qCm = findCustomMetricMatch(strengthLatest, 'ISO_PUSH_LEG_EXT', /peak force/i, { requireBilateral: true });
    const fCm = findCustomMetricMatch(strengthLatest, 'ISO_PUSH_LEG_CURL', /peak force/i, { requireBilateral: true });
    const qOp = qOpStd ?? (qCm ? pickOperatedHealthyValues(qCm.sx, qCm.dx, opLimb).opVal : null);
    const fOp = fOpStd ?? (fCm ? pickOperatedHealthyValues(fCm.sx, fCm.dx, opLimb).opVal : null);

    const hqPct =
      calculateHqRatioPercent(qOp, fOp) ??
      toStrictNullOrNumber(strengthLatest.hqRatioPct ?? strengthLatest.hq_ratio_pct);

    if (hqPct !== null && hqPct < 60) {
      const detail =
        qOp !== null && fOp !== null
          ? `H/Q Ratio ${opLimb}: ${hqPct.toFixed(1)}% (Flessori ${Math.round(fOp)} N vs Quad ${Math.round(qOp)} N — target >= 60%)`
          : `H/Q Ratio ${opLimb}: ${hqPct.toFixed(1)}% (sotto soglia protettiva 60%)`;

      compensations.push({
        id: 'hq_ratio_imbalance',
        signature: 'hq_ratio_imbalance',
        severity: hqPct < 55 ? 'Attenzione' : 'Monitorare',
        title: 'Squilibrio Rapporto Flessori/Estensori (H/Q)',
        comparison: detail,
        recommendation:
          'S&C: priorità al rinforzo selettivo degli ischiocrurali (Nordic, Razor Curl, leg curl eccentrico) prima di esporre il graft a sprint ad alta velocità o decelerazioni brusche.',
        testType: 'ISO_PUSH_LEG_CURL',
        subTabId: 'FORZA',
        unlockMetric: null
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. DEFICIT DI FORZA ESPLOSIVA PRECOCE (RFD) CON PEAK FORCE ACCETTABILE
  // ---------------------------------------------------------------------------
  const isoConfigs = [
    {
      label: 'Iso Quad 60°',
      testType: 'ISO_PUSH_LEG_EXT',
      sxKeys: ['quadSano', 'iso_leg_ext_sx', 'legExtSX'],
      dxKeys: ['quadOp', 'iso_leg_ext_dx', 'legExtDX'],
      lsiKeys: ['lsiQuad', 'lsi_quad_calculated']
    },
    {
      label: 'Hamstring Prone 90°',
      testType: 'ISO_PUSH_LEG_CURL',
      sxKeys: ['flexSano', 'iso_leg_curl_sx', 'legCurlSX'],
      dxKeys: ['flexOp', 'iso_leg_curl_dx', 'legCurlDX'],
      lsiKeys: ['lsiFlex', 'lsi_curl_calculated']
    }
  ];

  const rfdFindings = [];
  isoConfigs.forEach((cfg) => {
    const sess = getLatestAndPrevSessions(sorted, (t) => {
      const hasStd = cfg.sxKeys.some((k) => toStrictNullOrNumber(t[k]) !== null);
      const hasCm = Boolean(t.custom_metrics?.[cfg.testType]?.length);
      return hasStd || hasCm;
    }).latest;
    if (!sess) return;

    let sxPeak = null;
    for (const k of cfg.sxKeys) {
      sxPeak = toStrictNullOrNumber(sess[k]);
      if (sxPeak !== null) break;
    }
    let dxPeak = null;
    for (const k of cfg.dxKeys) {
      dxPeak = toStrictNullOrNumber(sess[k]);
      if (dxPeak !== null) break;
    }
    let peakLsi = calculateLimbLsi(sxPeak, dxPeak, opLimb);
    if (peakLsi === null) {
      for (const k of cfg.lsiKeys) {
        peakLsi = toStrictNullOrNumber(sess[k]);
        if (peakLsi !== null) break;
      }
    }
    if (peakLsi === null) {
      const pfCm = findCustomMetricMatch(sess, cfg.testType, /peak force/i, { requireBilateral: true });
      if (pfCm) peakLsi = calculateLimbLsi(pfCm.sx, pfCm.dx, opLimb);
    }

    if (peakLsi === null || peakLsi < 85) return;

    collectBilateralCandidates(
      sess,
      cfg.testType,
      /rate of force development|\brfd\b|impulse/i
    ).forEach((cm) => {
      if (/peak force/i.test(cm.metric_name)) return;
      const rfdLsi = calculateLimbLsi(Math.abs(cm.sx), Math.abs(cm.dx), opLimb);
      if (rfdLsi !== null && rfdLsi < 80) {
        const deficit = parseFloat((100 - rfdLsi).toFixed(1));
        rfdFindings.push({
          testLabel: cfg.label,
          testType: cfg.testType,
          peakLsi,
          metricName: cm.metric_name,
          rfdLsi,
          deficit,
          isHidden: Boolean(cm.is_hidden)
        });
      }
    });
  });

  if (rfdFindings.length > 0) {
    rfdFindings.sort((a, b) => b.deficit - a.deficit);
    const worst = rfdFindings[0];
    compensations.push({
      id: 'iso_rfd_deficit',
      signature: 'iso_rfd_deficit',
      severity: worst.deficit >= 25 ? 'Attenzione' : 'Monitorare',
      title: 'Deficit di Forza Esplosiva Precoce (RFD)',
      comparison: `${worst.testLabel}: Peak Force LSI ${worst.peakLsi.toFixed(1)}% vs ${worst.metricName} LSI ${worst.rfdLsi.toFixed(1)}% — Deficit ${opLimb} -${worst.deficit.toFixed(1)}%`,
      recommendation:
        'S&C: introdurre contrazioni isometriche esplosive balistiche (intendere la massima velocità nei primi 100–200 ms) per colmare il ritardo neuromuscolare nonostante il recupero del picco massimale.',
      testType: worst.testType,
      subTabId: 'FORZA',
      unlockMetric: {
        testType: worst.testType,
        metricName: worst.metricName,
        isHidden: worst.isHidden
      }
    });
  }

  return compensations;
}

export function formatCompensationsForAlertText(compensations = []) {
  if (!Array.isArray(compensations) || compensations.length === 0) return '';
  return compensations
    .map((c) => `[${c.severity.toUpperCase()}] ${c.title}: ${c.comparison}`)
    .join(' | ');
}
