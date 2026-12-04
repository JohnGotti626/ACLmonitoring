import {
  VALD_FORCEDECKS_BASE,
  VALD_DYNAMO_BASE,
  formatDetailedFetchError,
  resolveValdCredentials,
  readRequestJsonBody,
  valdApiFetch,
  fetchForceDecksResultDefinitions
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

function classifyForceDecksTest(testObj) {
  const rawType = String(
    testObj.testType || testObj.testTypeName || testObj.name || testObj.type || ''
  ).toLowerCase();
  const isSingleLeg =
    rawType.includes('single leg') ||
    rawType.includes('slcmj') ||
    rawType.includes('sl cmj') ||
    rawType.includes('sldj') ||
    rawType.includes('sl dj') ||
    rawType.includes('unilateral');

  if (rawType.includes('drop') || rawType.includes('dj')) {
    return isSingleLeg ? 'SL_DJ' : 'DJ_BILATERALE';
  }
  if (
    rawType.includes('iso') ||
    rawType.includes('knee') ||
    rawType.includes('quad') ||
    rawType.includes('hamstring') ||
    rawType.includes('curl') ||
    rawType.includes('nord') ||
    rawType.includes('90:20') ||
    rawType.includes('adduct')
  ) {
    if (
      rawType.includes('ham') ||
      rawType.includes('curl') ||
      rawType.includes('flex') ||
      rawType.includes('nord') ||
      rawType.includes('prone')
    ) {
      return 'ISO_CURL';
    }
    return 'ISO_QUAD';
  }
  if (rawType.includes('cmj') || rawType.includes('countermovement')) {
    return isSingleLeg ? 'SL_CMJ' : 'CMJ_BILATERALE';
  }
  return 'CMJ_BILATERALE';
}

function extractSingleForceDecksTrial(trial, idx, testObj, resultDefsMap, bodyMassKg = 75) {
  const testId = String(testObj.testId || testObj.id || '').trim();
  const category = classifyForceDecksTest(testObj);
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

  const trialLimb = normalizeLimbName(trial.limb || trial.laterality);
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
    const name = String(def.resultName || r.resultName || code).toLowerCase();
    const rawVal = numOrNull(r.value);
    if (rawVal === null) return;

    const limb = normalizeLimbName(r.limb || (trialLimb !== 'TRIAL' ? trialLimb : 'Trial'));
    const key = `${code}::${name}`;
    if (!entriesMap[key]) {
      entriesMap[key] = { code, name, def, values: {} };
    }
    if (trialLimb !== 'TRIAL' && limb === 'TRIAL') {
      entriesMap[key].values[trialLimb] = rawVal;
    } else {
      entriesMap[key].values[limb] = rawVal;
    }
  });

  const entries = Object.values(entriesMap);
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
      customMetricsList.push({
        testType: 'CMJ_BILATERALE',
        metric_name: 'Eccentric Braking RFD',
        unit: 'N/s',
        is_bilateral_lr: true,
        metric_value_sx: round(eccRfdPair.sx, 0),
        metric_value_dx: round(eccRfdPair.dx, 0)
      });
    }
    if (fzvPair.sx !== null || fzvPair.dx !== null) {
      customMetricsList.push({
        testType: 'CMJ_BILATERALE',
        metric_name: 'Force at Zero Velocity',
        unit: 'N',
        is_bilateral_lr: true,
        metric_value_sx: round(fzvPair.sx, 0),
        metric_value_dx: round(fzvPair.dx, 0)
      });
    }
    if (eccImpPair.sx !== null || eccImpPair.dx !== null) {
      customMetricsList.push({
        testType: 'CMJ_BILATERALE',
        metric_name: 'Eccentric Impulse',
        unit: 'N·s',
        is_bilateral_lr: true,
        metric_value_sx: round(eccImpPair.sx, 1),
        metric_value_dx: round(eccImpPair.dx, 1)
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
      customMetricsList.push({
        testType: 'RSI_DROP_JUMP',
        metric_name: 'Eccentric Impulse',
        unit: 'N·s',
        is_bilateral_lr: true,
        metric_value_sx: round(eccPair.sx, 1),
        metric_value_dx: round(eccPair.dx, 1)
      });
    }

    keyMetricName = 'RSI';
    keyMetricUnit = 'm/s';
    keyMetricValue = rsi ?? (jh && ct > 0 ? round(jh / 100 / (ct / 1000), 2) : null);
  } else if (category === 'SL_DJ') {
    const rsiPair = pickPair(findMetric([(h) => h.includes('rsi')]));
    const ctPair = pickPair(findMetric([(h) => h.includes('contact time') || h.includes('gct')]), 'ms');
    const jhPair = pickPair(findMetric([(h) => h.includes('jump height')]), 'cm');

    testModule = 'DJ_SL';
    if (rsiPair.sx !== null) metrics.sl_dj_rsi_sx = round(rsiPair.sx, 2);
    if (rsiPair.dx !== null) metrics.sl_dj_rsi_dx = round(rsiPair.dx, 2);
    if (ctPair.sx !== null) metrics.sl_dj_ct_sx = round(ctPair.sx, 0);
    if (ctPair.dx !== null) metrics.sl_dj_ct_dx = round(ctPair.dx, 0);
    if (jhPair.sx !== null) metrics.sl_dj_height_sx = round(jhPair.sx, 1);
    if (jhPair.dx !== null) metrics.sl_dj_height_dx = round(jhPair.dx, 1);

    keyMetricName = 'RSI';
    keyMetricUnit = 'm/s';
    keyMetricValue =
      trialLimb === 'SX'
        ? round(rsiPair.sx, 2)
        : trialLimb === 'DX'
        ? round(rsiPair.dx, 2)
        : round(Math.max(rsiPair.sx || 0, rsiPair.dx || 0) || null, 2);
  } else {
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
  }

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

function extractDynamoTrials(testObj) {
  const testId = String(testObj.testId || testObj.id || '').trim();
  if (!testId) return [];

  const region = String(testObj.bodyRegion || '').toLowerCase();
  const movement = String(testObj.movement || '').toLowerCase();
  const position = String(testObj.position || '').toLowerCase();
  const fullDesc = `${region} ${movement} ${position}`.trim();

  const isHamstring =
    fullDesc.includes('flexion') ||
    fullDesc.includes('hamstring') ||
    fullDesc.includes('curl') ||
    fullDesc.includes('prone');
  const isQuad =
    fullDesc.includes('extension') || fullDesc.includes('quad') || fullDesc.includes('knee');

  if (!isHamstring && !isQuad) return [];

  const category = isHamstring ? 'ISO_CURL' : 'ISO_QUAD';
  const testModule = isHamstring ? 'ISO_CURL' : 'ISO_EXT';
  const rawBaseDate =
    testObj.startTimeUTC || testObj.recordedDateUtc || testObj.testDate || testObj.createdAt || '';
  const isoDate = rawBaseDate
    ? String(rawBaseDate).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const out = [];
  const reps = Array.isArray(testObj.repetitions) ? testObj.repetitions : [];

  if (reps.length > 0) {
    reps.forEach((rep, idx) => {
      const side = normalizeLimbName(rep.laterality || rep.limb || rep.side);
      const val = numOrNull(rep.maxForce ?? rep.peakForce ?? rep.maxForceNewtons);
      if (val === null || (side !== 'SX' && side !== 'DX')) return;
      const metrics = {};
      if (isHamstring) {
        if (side === 'SX') metrics.iso_leg_curl_sx = round(val, 1);
        else metrics.iso_leg_curl_dx = round(val, 1);
      } else {
        if (side === 'SX') metrics.iso_leg_ext_sx = round(val, 1);
        else metrics.iso_leg_ext_dx = round(val, 1);
      }
      out.push({
        trialId: String(rep.id || rep.repetitionId || `${testId}:rep-${idx + 1}`),
        valdTestId: `dynamo:${testId}`,
        source: 'dynamo',
        category,
        testModule,
        data_valutazione: isoDate,
        recordedAt: rep.startTimeUTC || rep.recordedUTC || rawBaseDate || null,
        trialLimb: side,
        selected: true,
        keyMetricName: 'Peak Force',
        keyMetricUnit: 'N',
        keyMetricValue: round(val, 1),
        metrics,
        customMetricsList: []
      });
    });
    return out;
  }

  const summaries = Array.isArray(testObj.repetitionTypeSummaries)
    ? testObj.repetitionTypeSummaries
    : [];
  summaries.forEach((s, idx) => {
    const side = normalizeLimbName(s.laterality || s.limb || s.side);
    const val = numOrNull(s.maxForce ?? s.peakForce ?? s.maxForceNewtons);
    if (val === null || (side !== 'SX' && side !== 'DX')) return;
    const metrics = {};
    if (isHamstring) {
      if (side === 'SX') metrics.iso_leg_curl_sx = round(val, 1);
      else metrics.iso_leg_curl_dx = round(val, 1);
    } else {
      if (side === 'SX') metrics.iso_leg_ext_sx = round(val, 1);
      else metrics.iso_leg_ext_dx = round(val, 1);
    }
    out.push({
      trialId: String(s.id || `${testId}:sum-${idx + 1}`),
      valdTestId: `dynamo:${testId}`,
      source: 'dynamo',
      category,
      testModule,
      data_valutazione: isoDate,
      recordedAt: rawBaseDate || null,
      trialLimb: side,
      selected: true,
      keyMetricName: 'Peak Force',
      keyMetricUnit: 'N',
      keyMetricValue: round(val, 1),
      metrics,
      customMetricsList: []
    });
  });
  return out;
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

  const isSplitCategory = ['SL_CMJ', 'SL_DJ', 'ISO_QUAD', 'ISO_CURL'].includes(category);
  if (isSplitCategory) {
    const sxBest = pickBestTrial(groupTrials.filter((t) => t.trialLimb === 'SX'));
    const dxBest = pickBestTrial(groupTrials.filter((t) => t.trialLimb === 'DX'));
    const bothBest = pickBestTrial(groupTrials.filter((t) => t.trialLimb === 'TRIAL'));
    if (bothBest) Object.assign(metrics, bothBest.metrics);
    if (sxBest) Object.assign(metrics, sxBest.metrics);
    if (dxBest) Object.assign(metrics, dxBest.metrics);
  } else {
    const best = pickBestTrial(groupTrials);
    if (best) {
      Object.assign(metrics, best.metrics);
      (best.customMetricsList || []).forEach((cm) => {
        if (!customMap[cm.testType]) customMap[cm.testType] = [];
        customMap[cm.testType].push({
          metric_name: cm.metric_name,
          unit: cm.unit,
          is_bilateral_lr: cm.is_bilateral_lr,
          metric_value_sx: cm.metric_value_sx,
          metric_value_dx: cm.metric_value_dx
        });
      });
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

    const existingSet = new Set(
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

      const newFdTests = fdTests.filter((t) => {
        const tId = String(t.testId || t.id || '').trim();
        const tProf = String(t.profileId || t.athleteId || profileId).trim();
        if (!tId || tProf !== profileId) return false;
        return !existingSet.has(`forcedecks:${tId}`) && !existingSet.has(tId);
      });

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

      const newDyTests = dyTests.filter((t) => {
        const tId = String(t.testId || t.id || '').trim();
        const tAth = String(t.athleteId || t.profileId || profileId).trim();
        if (!tId || tAth !== profileId) return false;
        return !existingSet.has(`dynamo:${tId}`) && !existingSet.has(tId);
      });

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
