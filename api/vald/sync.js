import {
  VALD_FORCEDECKS_BASE,
  VALD_DYNAMO_BASE,
  formatDetailedFetchError,
  resolveValdCredentials,
  readRequestJsonBody,
  valdApiFetch,
  fetchForceDecksResultDefinitions,
  verifyStaffBearerToken
} from '../_valdCore.js';

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round(v, dec = 1) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return Number(v.toFixed(dec));
}

function extractList(payload, keys = ['tests', 'items', 'data', 'results', 'trials']) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  for (const k of keys) {
    if (Array.isArray(payload[k])) return payload[k];
  }
  return [];
}

const CATEGORY_CUSTOM_KEY = {
  CMJ_BILATERALE: 'CMJ_BILATERALE',
  SL_CMJ: 'CMJ_MONOPODALICO',
  DJ_BILATERALE: 'RSI_DROP_JUMP',
  SL_DJ: 'SL_DROP_JUMP',
  ISO_QUAD: 'ISO_PUSH_LEG_EXT',
  ISO_CURL: 'ISO_PUSH_LEG_CURL'
};

function scaleValdValue(val, defObj) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const scale = Number(defObj?.resultUnitScaleFactor);
  const scaled = Number.isFinite(scale) && scale > 0 && scale !== 1 ? val * scale : val;
  if (Math.abs(scaled) >= 100) return round(scaled, 1);
  if (Math.abs(scaled) >= 10) return round(scaled, 2);
  return round(scaled, 3);
}

function normalizeUnitValue(val, defObj, targetUnit) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const unitName = String(
    defObj?.resultUnitName || defObj?.unitName || defObj?.unit || ''
  ).toLowerCase();
  const scale = Number(defObj?.resultUnitScaleFactor);
  let v = Number.isFinite(scale) && scale > 0 && scale !== 1 ? val * scale : val;

  if (targetUnit === 'cm') {
    if (
      unitName === 'm' ||
      unitName === 'meter' ||
      unitName === 'meters' ||
      (v > 0 && v < 2.5 && !unitName.includes('cm'))
    ) {
      v = v * 100;
    }
  } else if (targetUnit === 'ms') {
    if (
      unitName === 's' ||
      unitName === 'sec' ||
      unitName === 'seconds' ||
      (v > 0 && v < 10 && !unitName.includes('ms'))
    ) {
      v = v * 1000;
    }
  }
  return v;
}

function normalizeLimbName(rawLimb) {
  const s = String(rawLimb || '').trim().toLowerCase();
  if (s.startsWith('l') || s === 'sx' || s.includes('left')) return 'SX';
  if (s.startsWith('r') || s === 'dx' || s.includes('right')) return 'DX';
  if (s.includes('asym')) return 'ASYM';
  return 'TRIAL';
}

function getSingleActiveLimbFromTrial(trial) {
  if (!Array.isArray(trial?.results)) return null;
  const activeSides = new Set();
  trial.results.forEach((r) => {
    const limb = normalizeLimbName(r?.limb || r?.side || r?.laterality);
    if (limb === 'SX' || limb === 'DX') activeSides.add(limb);
  });
  if (activeSides.size === 1) {
    return Array.from(activeSides)[0];
  }
  return null;
}

function resolveOfficialForceDecksName(testObj) {
  const candidates = [
    testObj?.testTypeName,
    testObj?.name,
    testObj?.testType,
    testObj?.type,
    testObj?.abbreviation,
    testObj?.testAbbreviation
  ];
  for (const raw of candidates) {
    const clean = String(raw || '').trim();
    if (clean) return clean;
  }
  return '';
}

function classifyForceDecksTest(testObj, trial = null) {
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

  const explicitLimb = normalizeLimbName(
    trial?.limb ||
      trial?.side ||
      trial?.laterality ||
      testObj?.limb ||
      testObj?.side ||
      testObj?.laterality ||
      testObj?.testLimb
  );
  const hasExplicitSide = explicitLimb === 'SX' || explicitLimb === 'DX';
  const hasSingleActiveLimb = getSingleActiveLimbFromTrial(trial) !== null;
  const hasUnilateralMeta = hasExplicitSide || hasSingleActiveLimb;

  const hasSingleLegText =
    rawType.includes('single leg') ||
    rawType.includes('unilateral') ||
    rawType.includes('- sl') ||
    rawType.includes('sl-') ||
    /\bsl\b/.test(rawType) ||
    rawType.includes('sldj') ||
    rawType.includes('slcmj');

  // PRIORITÀ 1 — I 6 TEST CLINICI STANDARD
  // 1. SL_DJ (Single Leg Drop Jump)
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

  // 2. DJ_BILATERALE (Drop Jump Bipodalico)
  if (hasDropKeyword) {
    return 'DJ_BILATERALE';
  }

  // 3. SL_CMJ (Single Leg CMJ)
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

  // 4. CMJ_BILATERALE
  if (hasCmjKeyword) {
    return 'CMJ_BILATERALE';
  }

  // 5-6. ISO_CURL / ISO_QUAD (esclusivamente flessori / estensori ginocchio)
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

  // PRIORITÀ 2 — Auto-creazione dinamica con nome ufficiale VALD (Zero-Drop, mai fallback su CMJ)
  const officialName = resolveOfficialForceDecksName(testObj);
  return officialName ? `VALD_DYN::${officialName}` : null;
}

function extractSingleForceDecksTrial(trial, idx, testObj, resultDefsMap, bodyMassKg = 75) {
  const testId = String(testObj.testId || testObj.id || '').trim();
  const category = classifyForceDecksTest(testObj, trial);
  if (!category) return null;

  const weight = numOrNull(testObj.weight) || bodyMassKg || 75;
  const recordedRaw =
    trial.recordedUTC ||
    trial.recordedDateUtc ||
    testObj.recordedDateUtc ||
    testObj.recordedUTC ||
    testObj.modifiedDateUtc ||
    '';
  const isoDate = recordedRaw
    ? String(recordedRaw).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  let trialLimb = normalizeLimbName(
    trial.limb || trial.side || trial.laterality || testObj.limb || testObj.side || testObj.laterality
  );
  if (trialLimb === 'TRIAL') {
    const singleSide = getSingleActiveLimbFromTrial(trial);
    if (singleSide) trialLimb = singleSide;
  }
  const results = Array.isArray(trial.results) ? trial.results : [];
  const entriesMap = {};

  results.forEach((r) => {
    const def =
      resultDefsMap.get(String(r.resultId ?? '')) ||
      resultDefsMap.get(String(r.resultIdString || '').toUpperCase()) ||
      r.definition ||
      {};
    const code = String(
      def.resultIdString || r.resultIdString || def.resultName || r.resultName || r.resultId || ''
    )
      .toUpperCase()
      .trim();
    const displayName = String(
      def.resultName || r.resultName || def.resultIdString || r.resultIdString || r.resultId || code
    ).trim();
    const name = displayName.toLowerCase();
    const unitName = String(def.resultUnitName || def.unitName || r.unit || '').trim();
    const rawVal = numOrNull(r.value);
    if (rawVal === null || !displayName) return;

    const limb = normalizeLimbName(
      r.limb || r.side || r.laterality || (trialLimb !== 'TRIAL' ? trialLimb : 'Trial')
    );
    const key = `${code}::${name}`;
    if (!entriesMap[key]) {
      entriesMap[key] = { code, displayName, name, unitName, def, values: {} };
    }
    if (trialLimb !== 'TRIAL' && limb === 'TRIAL') {
      entriesMap[key].values[trialLimb] = rawVal;
    } else {
      entriesMap[key].values[limb] = rawVal;
    }
  });

  const entries = Object.values(entriesMap);
  const coreCustomEntries = new Set();
  const findMetric = (predicates, excludePredicates = []) => {
    for (const p of predicates) {
      const found = entries.find((e) => {
        const hay = `${e.code} ${e.name}`.toLowerCase();
        const excluded = excludePredicates.some((ex) => hay.includes(ex));
        return !excluded && p(hay);
      });
      if (found) return found;
    }
    return null;
  };

  const pickScalar = (entry, targetUnit = null) => {
    if (!entry) return null;
    const raw =
      entry.values.TRIAL ??
      (trialLimb !== 'TRIAL' ? entry.values[trialLimb] : undefined) ??
      (entry.values.SX !== undefined && entry.values.DX !== undefined
        ? (entry.values.SX + entry.values.DX) / 2
        : entry.values.SX ?? entry.values.DX ?? null);
    return targetUnit ? normalizeUnitValue(raw, entry.def, targetUnit) : raw;
  };

  const pickPair = (entry, targetUnit = null) => {
    if (!entry) return { sx: null, dx: null };
    let sxRaw = entry.values.SX ?? null;
    let dxRaw = entry.values.DX ?? null;
    if (sxRaw === null && trialLimb === 'SX') sxRaw = entry.values.TRIAL ?? null;
    if (dxRaw === null && trialLimb === 'DX') dxRaw = entry.values.TRIAL ?? null;
    return {
      sx: targetUnit ? normalizeUnitValue(sxRaw, entry.def, targetUnit) : sxRaw,
      dx: targetUnit ? normalizeUnitValue(dxRaw, entry.def, targetUnit) : dxRaw
    };
  };

  const metrics = {};
  const customMetricsList = [];
  let testModule = 'CMJ_BILATERAL';
  let keyMetricName = 'Jump Height';
  let keyMetricUnit = 'cm';
  let keyMetricValue = null;

  if (category === 'CMJ_BILATERALE') {
    const jhEntry = findMetric([
      (h) => h.includes('jump height') && h.includes('imp-mom'),
      (h) => h.includes('jump height')
    ]);
    const rsiModEntry = findMetric([
      (h) => h.includes('rsi-modified') || h.includes('rsimod') || h.includes('rsi_mod')
    ]);
    const ppBmEntry = findMetric([
      (h) => h.includes('peak power') && (h.includes('/ bm') || h.includes('bm') || h.includes('relative'))
    ]);
    const ppAbsEntry = findMetric([(h) => h.includes('peak power')], ['bm', 'relative']);
    const ctEntry = findMetric([(h) => h.includes('contraction time')]);
    const concImpEntry = findMetric([(h) => h.includes('concentric impulse')]);
    const eccRfdEntry = findMetric([
      (h) => h.includes('eccentric braking rfd') || (h.includes('braking rfd') && !h.includes('landing'))
    ]);
    const forceZeroVelEntry = findMetric([(h) => h.includes('force at zero velocity')]);
    const eccImpEntry = findMetric([
      (h) =>
        h.includes('eccentric deceleration impulse') ||
        h.includes('eccentric braking impulse') ||
        h.includes('eccentric impulse')
    ]);

    const jh = round(pickScalar(jhEntry, 'cm'), 1);
    const ct = round(pickScalar(ctEntry, 'ms'), 0);
    let rsiMod = round(pickScalar(rsiModEntry), 2);
    if (rsiMod === null && jh !== null && ct > 0) {
      rsiMod = round(jh / 100 / (ct / 1000), 2);
    }

    let ppBm = round(pickScalar(ppBmEntry), 1);
    if (ppBm === null) {
      const ppAbs = pickScalar(ppAbsEntry);
      if (ppAbs !== null && weight > 0) ppBm = round(ppAbs / weight, 1);
    }

    const concPair = pickPair(concImpEntry);
    const eccRfdPair = pickPair(eccRfdEntry);
    const eccRfdScalar = round(pickScalar(eccRfdEntry), 0);
    const fzvPair = pickPair(forceZeroVelEntry);
    const eccImpPair = pickPair(eccImpEntry);

    testModule = 'CMJ_BILATERAL';
    if (jh !== null) metrics.jump_height_cm = jh;
    if (rsiMod !== null) metrics.rsi_cmj = rsiMod;
    if (ppBm !== null) metrics.peak_power_w = ppBm;
    if (ct !== null) metrics.contraction_time_ms = ct;
    if (concPair.sx !== null) metrics.conc_impulse_sx = round(concPair.sx, 1);
    if (concPair.dx !== null) metrics.conc_impulse_dx = round(concPair.dx, 1);
    if (eccRfdScalar !== null) metrics.ecc_braking_rfd = eccRfdScalar;
    if (eccImpPair.sx !== null) metrics.ecc_braking_sx = round(eccImpPair.sx, 1);
    if (eccImpPair.dx !== null) metrics.ecc_braking_dx = round(eccImpPair.dx, 1);

    if (eccRfdPair.sx !== null || eccRfdPair.dx !== null) {
      if (eccRfdEntry) coreCustomEntries.add(eccRfdEntry);
      customMetricsList.push({
        testType: 'CMJ_BILATERALE',
        metric_name: eccRfdEntry?.displayName || 'Eccentric Braking RFD',
        vald_code: eccRfdEntry?.code || '',
        unit: 'N/s',
        is_bilateral_lr: true,
        metric_value: null,
        metric_value_sx: round(eccRfdPair.sx, 0),
        metric_value_dx: round(eccRfdPair.dx, 0),
        is_hidden: true,
        is_visible: false,
        is_vald: true
      });
    }
    if (fzvPair.sx !== null || fzvPair.dx !== null) {
      if (forceZeroVelEntry) coreCustomEntries.add(forceZeroVelEntry);
      customMetricsList.push({
        testType: 'CMJ_BILATERALE',
        metric_name: forceZeroVelEntry?.displayName || 'Force at Zero Velocity',
        vald_code: forceZeroVelEntry?.code || '',
        unit: 'N',
        is_bilateral_lr: true,
        metric_value: null,
        metric_value_sx: round(fzvPair.sx, 0),
        metric_value_dx: round(fzvPair.dx, 0),
        is_hidden: true,
        is_visible: false,
        is_vald: true
      });
    }
    if (eccImpPair.sx !== null || eccImpPair.dx !== null) {
      if (eccImpEntry) coreCustomEntries.add(eccImpEntry);
      customMetricsList.push({
        testType: 'CMJ_BILATERALE',
        metric_name: eccImpEntry?.displayName || 'Eccentric Impulse',
        vald_code: eccImpEntry?.code || '',
        unit: 'N·s',
        is_bilateral_lr: true,
        metric_value: null,
        metric_value_sx: round(eccImpPair.sx, 1),
        metric_value_dx: round(eccImpPair.dx, 1),
        is_hidden: true,
        is_visible: false,
        is_vald: true
      });
    }

    keyMetricName = 'Jump Height';
    keyMetricUnit = 'cm';
    keyMetricValue = jh ?? ppBm ?? rsiMod;
  } else if (category === 'SL_CMJ') {
    const jhEntry = findMetric([
      (h) => h.includes('jump height') && h.includes('imp-mom'),
      (h) => h.includes('jump height')
    ]);
    const ppBmEntry = findMetric([
      (h) => h.includes('peak power') && (h.includes('/ bm') || h.includes('bm') || h.includes('relative'))
    ]);
    const ppAbsEntry = findMetric([(h) => h.includes('peak power')], ['bm', 'relative']);
    const eccImpEntry = findMetric([
      (h) =>
        h.includes('eccentric deceleration impulse') ||
        h.includes('eccentric braking impulse') ||
        h.includes('eccentric impulse')
    ]);
    const ctEntry = findMetric([(h) => h.includes('contraction time')]);

    const jhPair = pickPair(jhEntry, 'cm');
    let ppPair = pickPair(ppBmEntry);
    if (ppPair.sx === null && ppPair.dx === null) {
      const absPair = pickPair(ppAbsEntry);
      if (weight > 0) {
        ppPair = {
          sx: absPair.sx !== null ? absPair.sx / weight : null,
          dx: absPair.dx !== null ? absPair.dx / weight : null
        };
      }
    }
    const eccPair = pickPair(eccImpEntry);
    const ctPair = pickPair(ctEntry, 'ms');

    testModule = 'CMJ_SL';
    if (jhPair.sx !== null) metrics.sl_cmj_height_sx = round(jhPair.sx, 1);
    if (jhPair.dx !== null) metrics.sl_cmj_height_dx = round(jhPair.dx, 1);
    if (ppPair.sx !== null) metrics.sl_cmj_peak_power_sx = round(ppPair.sx, 1);
    if (ppPair.dx !== null) metrics.sl_cmj_peak_power_dx = round(ppPair.dx, 1);
    if (eccPair.sx !== null) metrics.sl_cmj_ecc_impulse_sx = round(eccPair.sx, 1);
    if (eccPair.dx !== null) metrics.sl_cmj_ecc_impulse_dx = round(eccPair.dx, 1);
    if (ctPair.sx !== null) metrics.sl_cmj_ct_sx = round(ctPair.sx, 0);
    if (ctPair.dx !== null) metrics.sl_cmj_ct_dx = round(ctPair.dx, 0);

    keyMetricName = 'Jump Height';
    keyMetricUnit = 'cm';
    keyMetricValue =
      trialLimb === 'SX'
        ? round(jhPair.sx, 1)
        : trialLimb === 'DX'
        ? round(jhPair.dx, 1)
        : round(Math.max(jhPair.sx || 0, jhPair.dx || 0) || null, 1);
  } else if (category === 'DJ_BILATERALE') {
    const rsiEntry = findMetric([
      (h) => h.includes('rsi') && !h.includes('rsimod') && !h.includes('modified'),
      (h) => h.includes('reactive strength index')
    ]);
    const ctEntry = findMetric([
      (h) => h.includes('contact time') || h.includes('ground contact') || h.includes('gct')
    ]);
    const jhEntry = findMetric([(h) => h.includes('jump height')]);
    const eccImpEntry = findMetric([
      (h) =>
        h.includes('eccentric deceleration impulse') ||
        h.includes('eccentric braking impulse') ||
        h.includes('eccentric impulse')
    ]);

    const rsi = round(pickScalar(rsiEntry), 2);
    const ct = round(pickScalar(ctEntry, 'ms'), 0);
    const jh = round(pickScalar(jhEntry, 'cm'), 1);
    const eccPair = pickPair(eccImpEntry);

    testModule = 'DJ_BILATERAL';
    if (rsi !== null) metrics.dj_rsi = rsi;
    if (ct !== null) metrics.dj_contact_time = ct;
    if (jh !== null) metrics.dj_jump_height = jh;
    if (eccPair.sx !== null || eccPair.dx !== null) {
      if (eccImpEntry) coreCustomEntries.add(eccImpEntry);
      customMetricsList.push({
        testType: 'RSI_DROP_JUMP',
        metric_name: eccImpEntry?.displayName || 'Eccentric Impulse',
        vald_code: eccImpEntry?.code || '',
        unit: 'N·s',
        is_bilateral_lr: true,
        metric_value: null,
        metric_value_sx: round(eccPair.sx, 1),
        metric_value_dx: round(eccPair.dx, 1),
        is_hidden: true,
        is_visible: false,
        is_vald: true
      });
    }

    keyMetricName = 'RSI';
    keyMetricUnit = 'm/s';
    keyMetricValue = rsi ?? (jh && ct > 0 ? round(jh / 100 / (ct / 1000), 2) : null);
  } else if (category === 'SL_DJ') {
    const rsiEntry = findMetric([
      (h) => h.includes('rsi') && !h.includes('rsimod') && !h.includes('modified'),
      (h) => h.includes('reactive strength index'),
      (h) => h.includes('rsi')
    ]);
    const ctEntry = findMetric([
      (h) => h.includes('contact time') || h.includes('ground contact') || h.includes('gct')
    ]);
    const jhEntry = findMetric([
      (h) => h.includes('jump height') && h.includes('imp-mom'),
      (h) => h.includes('jump height')
    ]);
    const brakingEntry = findMetric([
      (h) =>
        h.includes('eccentric braking impulse') ||
        h.includes('eccentric deceleration impulse') ||
        h.includes('braking impulse') ||
        h.includes('eccentric impulse')
    ]);

    const rsiPair = pickPair(rsiEntry);
    const ctPair = pickPair(ctEntry, 'ms');
    const jhPair = pickPair(jhEntry, 'cm');
    const brakingPair = pickPair(brakingEntry);

    testModule = 'DJ_SL';
    if (rsiPair.sx !== null) metrics.sl_dj_rsi_sx = round(rsiPair.sx, 2);
    if (rsiPair.dx !== null) metrics.sl_dj_rsi_dx = round(rsiPair.dx, 2);
    if (ctPair.sx !== null) metrics.sl_dj_ct_sx = round(ctPair.sx, 0);
    if (ctPair.dx !== null) metrics.sl_dj_ct_dx = round(ctPair.dx, 0);
    if (jhPair.sx !== null) metrics.sl_dj_height_sx = round(jhPair.sx, 1);
    if (jhPair.dx !== null) metrics.sl_dj_height_dx = round(jhPair.dx, 1);
    if (brakingPair.sx !== null) metrics.sl_dj_braking_sx = round(brakingPair.sx, 1);
    if (brakingPair.dx !== null) metrics.sl_dj_braking_dx = round(brakingPair.dx, 1);

    if (brakingPair.sx !== null || brakingPair.dx !== null) {
      if (brakingEntry) coreCustomEntries.add(brakingEntry);
      customMetricsList.push({
        testType: 'SL_DROP_JUMP',
        metric_name: brakingEntry?.displayName || 'Eccentric Braking Impulse',
        vald_code: brakingEntry?.code || '',
        unit: 'N·s',
        is_bilateral_lr: true,
        metric_value: null,
        metric_value_sx: round(brakingPair.sx, 1),
        metric_value_dx: round(brakingPair.dx, 1),
        is_hidden: true,
        is_visible: false,
        is_vald: true
      });
    }

    keyMetricName = 'RSI';
    keyMetricUnit = 'm/s';
    keyMetricValue =
      trialLimb === 'SX'
        ? round(rsiPair.sx, 2)
        : trialLimb === 'DX'
        ? round(rsiPair.dx, 2)
        : round(Math.max(rsiPair.sx || 0, rsiPair.dx || 0) || null, 2);
  }
  const isDynamicCategory = category.startsWith('VALD_DYN::');
  const dynamicTopEntries = new Set();

  if (category === 'ISO_QUAD' || category === 'ISO_CURL') {
    const peakForcePair = pickPair(
      findMetric([(h) => h.includes('peak force') || h.includes('max force') || h.includes('peak vertical force')])
    );
    if (category === 'ISO_CURL') {
      testModule = 'ISO_CURL';
      if (peakForcePair.sx !== null) metrics.iso_leg_curl_sx = round(peakForcePair.sx, 1);
      if (peakForcePair.dx !== null) metrics.iso_leg_curl_dx = round(peakForcePair.dx, 1);
    } else {
      testModule = 'ISO_EXT';
      if (peakForcePair.sx !== null) metrics.iso_leg_ext_sx = round(peakForcePair.sx, 1);
      if (peakForcePair.dx !== null) metrics.iso_leg_ext_dx = round(peakForcePair.dx, 1);
    }
    keyMetricName = 'Peak Force';
    keyMetricUnit = 'N';
    keyMetricValue =
      trialLimb === 'SX'
        ? round(peakForcePair.sx, 1)
        : trialLimb === 'DX'
        ? round(peakForcePair.dx, 1)
        : round(Math.max(peakForcePair.sx || 0, peakForcePair.dx || 0) || null, 1);
  } else if (isDynamicCategory) {
    testModule = category;
    const priorityPatterns = [
      (h) => (h.includes('peak force') || h.includes('max force') || h.includes('peak vertical force')) && !h.includes('asym'),
      (h) => h.includes('jump height') && !h.includes('asym'),
      (h) => h.includes('rsi') && !h.includes('asym'),
      (h) => (h.includes('impulse') || h.includes('torque')) && !h.includes('asym'),
      (h) => (h.includes('peak power') || h.includes('rate of force') || h.includes('rfd')) && !h.includes('asym'),
      (h) => (h.includes('avg force') || h.includes('mean force')) && !h.includes('asym')
    ];
    for (const pred of priorityPatterns) {
      if (dynamicTopEntries.size >= 3) break;
      const match = entries.find((e) => !dynamicTopEntries.has(e) && pred(`${e.code} ${e.name}`.toLowerCase()));
      if (match) dynamicTopEntries.add(match);
    }
    for (const e of entries) {
      if (dynamicTopEntries.size >= 3) break;
      if (!e.name.includes('asym')) dynamicTopEntries.add(e);
    }
    const primaryEntry = Array.from(dynamicTopEntries)[0] || entries[0] || null;
    keyMetricName = primaryEntry?.displayName || 'Metric';
    keyMetricUnit = primaryEntry?.unitName || '';
    if (primaryEntry) {
      const pPair = pickPair(primaryEntry);
      const pScalar = pickScalar(primaryEntry);
      keyMetricValue =
        trialLimb === 'SX'
          ? round(pPair.sx ?? pScalar, 2)
          : trialLimb === 'DX'
          ? round(pPair.dx ?? pScalar, 2)
          : round(
              pScalar ?? (pPair.sx !== null || pPair.dx !== null ? Math.max(pPair.sx || 0, pPair.dx || 0) : null),
              2
            );
    }
  }

  // Archiviazione integrale silenziosa di TUTTE le metriche ForceDecks con nomi e unità ufficiali VALD
  const customCategoryKey = CATEGORY_CUSTOM_KEY[category] || category;
  const seenCustomNames = new Set(
    customMetricsList.map((cm) => `${cm.testType}::${String(cm.metric_name || '').toLowerCase()}`)
  );
  entries.forEach((entry) => {
    if (coreCustomEntries.has(entry)) return;
    const metricName = entry.displayName;
    if (!metricName) return;
    const dedupeKey = `${customCategoryKey}::${metricName.toLowerCase()}`;
    if (seenCustomNames.has(dedupeKey)) return;

    let sxVal = entry.values.SX !== undefined ? scaleValdValue(entry.values.SX, entry.def) : null;
    let dxVal = entry.values.DX !== undefined ? scaleValdValue(entry.values.DX, entry.def) : null;
    const trialVal =
      entry.values.TRIAL !== undefined ? scaleValdValue(entry.values.TRIAL, entry.def) : null;

    if (sxVal === null && trialLimb === 'SX' && trialVal !== null) sxVal = trialVal;
    if (dxVal === null && trialLimb === 'DX' && trialVal !== null) dxVal = trialVal;

    const hasBilateral = sxVal !== null || dxVal !== null;
    const scalarVal = !hasBilateral ? trialVal : null;
    if (!hasBilateral && scalarVal === null) return;

    const autoVisible = isDynamicCategory && dynamicTopEntries.has(entry);
    seenCustomNames.add(dedupeKey);
    customMetricsList.push({
      testType: customCategoryKey,
      metric_name: metricName,
      vald_code: entry.code,
      unit: entry.unitName || '',
      is_bilateral_lr: hasBilateral,
      metric_value: hasBilateral ? null : scalarVal,
      metric_value_sx: sxVal,
      metric_value_dx: dxVal,
      is_hidden: !autoVisible,
      is_visible: autoVisible,
      is_vald: true
    });
  });

  if (Object.keys(metrics).length === 0 && customMetricsList.length === 0) return null;

  return {
    trialId: String(trial.id || trial.trialId || `${testId}:rep-${idx + 1}`),
    valdTestId: `forcedecks:${testId}`,
    source: 'forcedecks',
    category,
    testModule,
    data_valutazione: isoDate,
    recordedAt: recordedRaw || null,
    trialLimb,
    selected: true,
    keyMetricName,
    keyMetricUnit,
    keyMetricValue,
    metrics,
    customMetricsList
  };
}

const DYNAMO_EXTRA_FIELDS = [
  { keys: ['avgForce', 'averageForce', 'meanForce'], name: 'Avg Force', unit: 'N', dec: 1 },
  { keys: ['impulse', 'maxImpulse'], name: 'Impulse', unit: 'N·s', dec: 1 },
  { keys: ['rateOfForceDevelopment', 'maxRateOfForceDevelopment', 'peakRfd', 'rfd'], name: 'Rate of Force Development', unit: 'N/s', dec: 0 },
  { keys: ['avgRateOfForceDevelopment'], name: 'Avg RFD', unit: 'N/s', dec: 0 },
  { keys: ['timeToPeakForce', 'timeToMaxForce'], name: 'Time to Peak Force', unit: 's', dec: 2 },
  { keys: ['rangeOfMotion', 'maxRangeOfMotion'], name: 'Range of Motion', unit: '°', dec: 1 },
  { keys: ['maxTorque', 'torque'], name: 'Max Torque', unit: 'N·m', dec: 1 },
  { keys: ['avgTorque'], name: 'Avg Torque', unit: 'N·m', dec: 1 },
  { keys: ['durationSeconds', 'duration'], name: 'Duration', unit: 's', dec: 2 }
];

function buildDynamoOfficialName(testObj) {
  const directName = String(testObj?.testTypeName || testObj?.name || '').trim();
  if (directName) return directName;
  const reg = String(testObj?.bodyRegion || '').trim();
  const mov = String(testObj?.movement || '').trim();
  const pos = String(testObj?.position || '').trim();
  let label = '';
  if (reg && mov && !mov.toLowerCase().includes(reg.toLowerCase())) {
    label = `${reg} ${mov}`.trim();
  } else {
    label = mov || reg || pos;
  }
  if (pos && label && !label.toLowerCase().includes(pos.toLowerCase())) {
    label = `${label} (${pos})`;
  }
  return label || 'DynaMo Test';
}

function extractDynamoCustomMetrics(item, side, customKey, includePrimaryPeak = false, primaryVal = null) {
  const out = [];
  const seen = new Set();
  const isDyn = String(customKey || '').startsWith('VALD_DYN::');
  let visibleBudget = isDyn ? 3 : 0;

  if (includePrimaryPeak && primaryVal !== null) {
    seen.add('peak force');
    const makeVis = visibleBudget > 0;
    if (makeVis) visibleBudget -= 1;
    out.push({
      testType: customKey,
      metric_name: 'Peak Force',
      vald_code: 'DYNAMO_PEAK_FORCE',
      unit: 'N',
      is_bilateral_lr: side === 'SX' || side === 'DX',
      metric_value: side === 'SX' || side === 'DX' ? null : round(primaryVal, 1),
      metric_value_sx: side === 'SX' ? round(primaryVal, 1) : null,
      metric_value_dx: side === 'DX' ? round(primaryVal, 1) : null,
      is_hidden: !makeVis,
      is_visible: makeVis,
      is_vald: true
    });
  }

  DYNAMO_EXTRA_FIELDS.forEach((spec) => {
    let foundVal = null;
    for (const k of spec.keys) {
      const candidate = numOrNull(item?.[k]);
      if (candidate !== null) {
        foundVal = round(candidate, spec.dec);
        break;
      }
    }
    if (foundVal === null || seen.has(spec.name.toLowerCase())) return;
    seen.add(spec.name.toLowerCase());
    const makeVis = visibleBudget > 0;
    if (makeVis) visibleBudget -= 1;
    const isBi = side === 'SX' || side === 'DX';
    out.push({
      testType: customKey,
      metric_name: spec.name,
      vald_code: `DYNAMO_${spec.keys[0].toUpperCase()}`,
      unit: spec.unit,
      is_bilateral_lr: isBi,
      metric_value: isBi ? null : foundVal,
      metric_value_sx: side === 'SX' ? foundVal : null,
      metric_value_dx: side === 'DX' ? foundVal : null,
      is_hidden: !makeVis,
      is_visible: makeVis,
      is_vald: true
    });
  });
  const nested = Array.isArray(item?.results)
    ? item.results
    : Array.isArray(item?.metrics)
    ? item.metrics
    : [];
  nested.forEach((m) => {
    const mName = String(m?.resultName || m?.metricName || m?.name || '').trim();
    const mVal = numOrNull(m?.value);
    if (!mName || mVal === null || seen.has(mName.toLowerCase())) return;
    seen.add(mName.toLowerCase());
    const makeVis = visibleBudget > 0;
    if (makeVis) visibleBudget -= 1;
    const isBi = side === 'SX' || side === 'DX';
    out.push({
      testType: customKey,
      metric_name: mName,
      vald_code: String(m?.resultIdString || m?.code || mName).toUpperCase().trim(),
      unit: String(m?.unit || m?.unitName || '').trim(),
      is_bilateral_lr: isBi,
      metric_value: isBi ? null : round(mVal, 2),
      metric_value_sx: side === 'SX' ? round(mVal, 2) : null,
      metric_value_dx: side === 'DX' ? round(mVal, 2) : null,
      is_hidden: !makeVis,
      is_visible: makeVis,
      is_vald: true
    });
  });
  return out;
}

function extractDynamoTrials(testObj) {
  const testId = String(testObj.testId || testObj.id || '').trim();
  if (!testId) return [];

  const region = String(testObj.bodyRegion || '').toLowerCase();
  const movement = String(testObj.movement || '').toLowerCase();
  const position = String(testObj.position || '').toLowerCase();
  const fullDesc = `${region} ${movement} ${position}`.trim();

  // Priorità 1: Estensori e Flessori Ginocchio
  const isHamstring =
    (region.includes('knee') && fullDesc.includes('flex')) ||
    fullDesc.includes('knee flexion') ||
    fullDesc.includes('hamstring') ||
    fullDesc.includes('flessor') ||
    fullDesc.includes('leg curl') ||
    (region.includes('knee') && fullDesc.includes('prone'));
  const isQuad =
    !isHamstring &&
    ((region.includes('knee') && fullDesc.includes('ext')) ||
      fullDesc.includes('knee extension') ||
      fullDesc.includes('quad') ||
      fullDesc.includes('estensor') ||
      fullDesc.includes('leg ext'));

  // Priorità 2: Pass-Through dinamico per qualsiasi altro distretto DynaMo
  const isDynamic = !isHamstring && !isQuad;
  const officialDynName = isDynamic ? buildDynamoOfficialName(testObj) : '';
  const category = isHamstring
    ? 'ISO_CURL'
    : isQuad
    ? 'ISO_QUAD'
    : `VALD_DYN::${officialDynName}`;
  const testModule = isHamstring ? 'ISO_CURL' : isQuad ? 'ISO_EXT' : category;
  const rawBaseDate =
    testObj.startTimeUTC || testObj.recordedDateUtc || testObj.testDate || testObj.createdAt || '';
  const isoDate = rawBaseDate
    ? String(rawBaseDate).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const out = [];
  const reps = Array.isArray(testObj.repetitions) ? testObj.repetitions : [];
  const customKey =
    CATEGORY_CUSTOM_KEY[category] ||
    (isHamstring ? 'ISO_PUSH_LEG_CURL' : isQuad ? 'ISO_PUSH_LEG_EXT' : category);

  const buildFromItemList = (list, idPrefix) => {
    list.forEach((item, idx) => {
      const side = normalizeLimbName(item.laterality || item.limb || item.side);
      const peakForceVal = numOrNull(item.maxForce ?? item.peakForce ?? item.maxForceNewtons);
      const fallbackDynVal =
        peakForceVal ?? numOrNull(item.maxTorque ?? item.maxRangeOfMotion ?? item.avgForce);
      if (fallbackDynVal === null) return;
      if (!isDynamic && side !== 'SX' && side !== 'DX') return;

      const metrics = {};
      if (isHamstring) {
        if (side === 'SX') metrics.iso_leg_curl_sx = round(fallbackDynVal, 1);
        else metrics.iso_leg_curl_dx = round(fallbackDynVal, 1);
      } else if (isQuad) {
        if (side === 'SX') metrics.iso_leg_ext_sx = round(fallbackDynVal, 1);
        else metrics.iso_leg_ext_dx = round(fallbackDynVal, 1);
      }

      const customMetricsList = extractDynamoCustomMetrics(
        item,
        side,
        customKey,
        isDynamic,
        peakForceVal
      );
      if (!isDynamic && Object.keys(metrics).length === 0) return;
      if (isDynamic && customMetricsList.length === 0) return;

      out.push({
        trialId: String(item.id || item.repetitionId || `${testId}:${idPrefix}-${idx + 1}`),
        valdTestId: `dynamo:${testId}`,
        source: 'dynamo',
        category,
        testModule,
        data_valutazione: isoDate,
        recordedAt: item.startTimeUTC || item.recordedUTC || rawBaseDate || null,
        trialLimb: side,
        selected: true,
        keyMetricName: peakForceVal !== null ? 'Peak Force' : customMetricsList[0]?.metric_name || 'Metric',
        keyMetricUnit: peakForceVal !== null ? 'N' : customMetricsList[0]?.unit || '',
        keyMetricValue: round(fallbackDynVal, 1),
        metrics,
        customMetricsList
      });
    });
  };

  if (reps.length > 0) {
    buildFromItemList(reps, 'rep');
    return out;
  }

  const summaries = Array.isArray(testObj.repetitionTypeSummaries)
    ? testObj.repetitionTypeSummaries
    : [];
  buildFromItemList(summaries, 'sum');
  return out;
}

function mergeFallbackCustomList(customMap, list = []) {
  list.forEach((cm) => {
    if (!cm?.testType || !cm?.metric_name) return;
    if (!customMap[cm.testType]) customMap[cm.testType] = [];
    const existing = customMap[cm.testType].find(
      (item) => item.metric_name.toLowerCase() === cm.metric_name.toLowerCase()
    );
    if (existing) {
      if (cm.metric_value_sx !== null && cm.metric_value_sx !== undefined) {
        existing.metric_value_sx = cm.metric_value_sx;
      }
      if (cm.metric_value_dx !== null && cm.metric_value_dx !== undefined) {
        existing.metric_value_dx = cm.metric_value_dx;
      }
      if (cm.metric_value !== null && cm.metric_value !== undefined) {
        existing.metric_value = cm.metric_value;
      }
      if (cm.is_bilateral_lr) existing.is_bilateral_lr = true;
    } else {
      customMap[cm.testType].push({
        metric_name: cm.metric_name,
        vald_code: cm.vald_code || '',
        unit: cm.unit || '',
        is_bilateral_lr: Boolean(cm.is_bilateral_lr),
        metric_value: cm.metric_value ?? null,
        metric_value_sx: cm.metric_value_sx ?? null,
        metric_value_dx: cm.metric_value_dx ?? null,
        is_hidden: cm.is_hidden !== false && cm.is_visible !== true ? Boolean(cm.is_hidden) : false,
        is_visible: !(cm.is_hidden !== false && cm.is_visible !== true ? Boolean(cm.is_hidden) : false),
        is_vald: true
      });
    }
  });
}

function buildBestFallbackRecordFromTrials(groupTrials) {
  const first = groupTrials[0];
  const category = first.category;
  const isoDate = first.data_valutazione;
  const valdIds = Array.from(new Set(groupTrials.map((t) => t.valdTestId).filter(Boolean)));
  const metrics = {};
  const customMap = {};

  const pickBestTrial = (list) =>
    [...list].sort((a, b) => (Number(b.keyMetricValue) || -1) - (Number(a.keyMetricValue) || -1))[0];

  const isSplitCategory =
    ['SL_CMJ', 'SL_DJ', 'ISO_QUAD', 'ISO_CURL'].includes(category) ||
    groupTrials.some((t) => t.trialLimb === 'SX' || t.trialLimb === 'DX');
  if (isSplitCategory) {
    const sxBest = pickBestTrial(groupTrials.filter((t) => t.trialLimb === 'SX'));
    const dxBest = pickBestTrial(groupTrials.filter((t) => t.trialLimb === 'DX'));
    const bothBest = pickBestTrial(groupTrials.filter((t) => t.trialLimb === 'TRIAL'));
    if (bothBest) {
      Object.assign(metrics, bothBest.metrics);
      mergeFallbackCustomList(customMap, bothBest.customMetricsList || []);
    }
    if (sxBest) {
      Object.assign(metrics, sxBest.metrics);
      mergeFallbackCustomList(customMap, sxBest.customMetricsList || []);
    }
    if (dxBest) {
      Object.assign(metrics, dxBest.metrics);
      mergeFallbackCustomList(customMap, dxBest.customMetricsList || []);
    }
  } else {
    const best = pickBestTrial(groupTrials);
    if (best) {
      Object.assign(metrics, best.metrics);
      mergeFallbackCustomList(customMap, best.customMetricsList || []);
    }
  }

  return {
    vald_test_id: valdIds[0],
    vald_test_ids: valdIds,
    source: first.source,
    data_valutazione: isoDate,
    category,
    test_module: first.testModule,
    trials: groupTrials.map((t, idx) => ({ ...t, trialNumber: idx + 1 })),
    custom_metrics: customMap,
    ...metrics
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const auth = await verifyStaffBearerToken(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  try {
    const creds = await resolveValdCredentials(req);
    if (!creds) {
      return res.status(401).json({
        ok: false,
        error: 'VALD Hub non collegato. Configura Client ID, Client Secret e Tenant ID.'
      });
    }

    const body = req.method === 'POST' ? await readRequestJsonBody(req) : req.query || {};
    const profileId = String(body.profileId || req.query?.profileId || '').trim();
    if (!profileId) {
      return res.status(400).json({ ok: false, error: 'profileId VALD mancante.' });
    }

    const forceResync = Boolean(body.forceResync);
    const existingSet = forceResync
      ? new Set()
      : new Set(
          (Array.isArray(body.existingValdTestIds) ? body.existingValdTestIds : []).map((id) =>
            String(id).trim()
          )
        );
    const bodyMassKg = Number(body.patientBodyMassKg) > 0 ? Number(body.patientBodyMassKg) : 75;
    const modifiedFromUtc = body.modifiedFromUtc || '2020-01-01T00:00:00.000Z';

    const tid = encodeURIComponent(creds.tenantId);
    const pid = encodeURIComponent(profileId);
    const sinceEnc = encodeURIComponent(modifiedFromUtc);
    const warnings = [];
    const allExtractedTrials = [];

    // 1. FORCEDECKS EUW SYNC
    try {
      const resultDefsMap = await fetchForceDecksResultDefinitions(creds);
      const fdUrls = [
        `${VALD_FORCEDECKS_BASE}/tests?tenantId=${tid}&profileId=${pid}&modifiedFromUtc=${sinceEnc}`,
        `${VALD_FORCEDECKS_BASE}/tests?tenantId=${tid}`
      ];

      let fdTests = [];
      for (const fdUrl of fdUrls) {
        const resp = await valdApiFetch(fdUrl, creds);
        if (!resp.ok) {
          if (resp.status !== 404 && resp.status !== 204) warnings.push(`ForceDecks ${resp.status}`);
          continue;
        }
        if (resp.status === 204) {
          fdTests = [];
          break;
        }
        const json = await resp.json().catch(() => null);
        fdTests = extractList(json, ['tests', 'items', 'data']);
        break;
      }

      const newFdTests = fdTests
        .filter((t) => {
          const tId = String(t.testId || t.id || '').trim();
          const tProf = String(t.profileId || t.athleteId || profileId).trim();
          if (!tId || tProf !== profileId) return false;
          if (forceResync) return true;
          return !existingSet.has(`forcedecks:${tId}`) && !existingSet.has(tId);
        })
        .sort((a, b) =>
          String(b.recordedDateUtc || b.recordedUTC || b.modifiedDateUtc || '').localeCompare(
            String(a.recordedDateUtc || a.recordedUTC || a.modifiedDateUtc || '')
          )
        );

      for (const fdTest of newFdTests.slice(0, 30)) {
        const testId = String(fdTest.testId || fdTest.id).trim();
        const trialUrls = [
          `${VALD_FORCEDECKS_BASE}/v2019q3/teams/${tid}/tests/${encodeURIComponent(testId)}/trials`,
          `${VALD_FORCEDECKS_BASE}/tests/${encodeURIComponent(testId)}/trials?tenantId=${tid}`
        ];
        let trials = [];
        for (const tUrl of trialUrls) {
          const tResp = await valdApiFetch(tUrl, creds);
          if (!tResp.ok) continue;
          if (tResp.status === 204) break;
          const tJson = await tResp.json().catch(() => null);
          trials = extractList(tJson, ['trials', 'items', 'data']);
          break;
        }
        trials.forEach((tr, idx) => {
          const parsedTrial = extractSingleForceDecksTrial(
            tr,
            idx,
            fdTest,
            resultDefsMap,
            bodyMassKg
          );
          if (parsedTrial) allExtractedTrials.push(parsedTrial);
        });
      }
    } catch (fdErr) {
      warnings.push(formatDetailedFetchError(fdErr, 'ForceDecks'));
    }

    // 2. DYNAMO EUW SYNC
    try {
      const dyUrls = [
        `${VALD_DYNAMO_BASE}/tests?tenantId=${tid}`,
        `${VALD_DYNAMO_BASE}/v2022q2/teams/${tid}/tests?athleteId=${pid}&testFromUtc=${sinceEnc}`,
        `${VALD_DYNAMO_BASE}/v2022q2/teams/${tid}/tests?profileId=${pid}&modifiedFromUtc=${sinceEnc}`
      ];

      let dyTests = [];
      for (const dyUrl of dyUrls) {
        const resp = await valdApiFetch(dyUrl, creds);
        if (!resp.ok) {
          if (resp.status !== 404 && resp.status !== 204) warnings.push(`DynaMo ${resp.status}`);
          continue;
        }
        if (resp.status === 204) {
          dyTests = [];
          break;
        }
        const json = await resp.json().catch(() => null);
        dyTests = extractList(json, ['tests', 'items', 'data']);
        break;
      }

      const newDyTests = dyTests
        .filter((t) => {
          const tId = String(t.testId || t.id || '').trim();
          const tAth = String(t.athleteId || t.profileId || profileId).trim();
          if (!tId || tAth !== profileId) return false;
          if (forceResync) return true;
          return !existingSet.has(`dynamo:${tId}`) && !existingSet.has(tId);
        })
        .sort((a, b) =>
          String(b.recordedDateUtc || b.testStartUtc || b.modifiedDateUtc || '').localeCompare(
            String(a.recordedDateUtc || a.testStartUtc || a.modifiedDateUtc || '')
          )
        );

      for (const dyTest of newDyTests.slice(0, 30)) {
        let fullTest = dyTest;
        const hasInlineReps =
          Array.isArray(dyTest.repetitionTypeSummaries) || Array.isArray(dyTest.repetitions);
        if (!hasInlineReps) {
          const testId = String(dyTest.testId || dyTest.id).trim();
          const detailResp = await valdApiFetch(
            `${VALD_DYNAMO_BASE}/v2022q2/teams/${tid}/tests/${encodeURIComponent(testId)}`,
            creds
          );
          if (detailResp.ok && detailResp.status !== 204) {
            const detailJson = await detailResp.json().catch(() => null);
            if (detailJson) fullTest = { ...dyTest, ...detailJson };
          }
        }
        const dyTrials = extractDynamoTrials(fullTest);
        allExtractedTrials.push(...dyTrials);
      }
    } catch (dyErr) {
      warnings.push(formatDetailedFetchError(dyErr, 'DynaMo'));
    }

    // Raggruppa tutti i trials dello stesso giorno e stessa tipologia in un'unica valutazione giornaliera
    const groupedMap = new Map();
    allExtractedTrials
      .sort((a, b) => String(a.recordedAt || '').localeCompare(String(b.recordedAt || '')))
      .forEach((tr) => {
        const gKey = `${tr.data_valutazione}::${tr.category}`;
        if (!groupedMap.has(gKey)) groupedMap.set(gKey, []);
        groupedMap.get(gKey).push(tr);
      });

    const records = Array.from(groupedMap.values()).map((groupTrials) =>
      buildBestFallbackRecordFromTrials(groupTrials)
    );

    return res.status(200).json({
      ok: true,
      importedCount: records.length,
      totalTrialsCount: allExtractedTrials.length,
      records,
      warnings
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: formatDetailedFetchError(err, 'Errore sincronizzazione VALD Hub'),
      cause: err?.cause?.message || null,
      code: err?.cause?.code || null
    });
  }
}
