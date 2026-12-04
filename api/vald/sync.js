import {
  VALD_FORCEDECKS_BASE,
  VALD_DYNAMO_BASE,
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
    // Se ForceDecks restituisce metri (< 2.5 con unità m), converti in cm
    if (unitName === 'm' || unitName === 'meter' || unitName === 'meters' || (v > 0 && v < 2.5 && !unitName.includes('cm'))) {
      v = v * 100;
    }
  } else if (targetUnit === 'ms') {
    if (unitName === 's' || unitName === 'sec' || unitName === 'seconds' || (v > 0 && v < 10 && !unitName.includes('ms'))) {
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

function parseTrialMetrics(trials, resultDefsMap, bodyMassKg = 75) {
  // Mappa metricCode -> { TRIAL: val, SX: val, DX: val } scegliendo il miglior trial (Jump Height / Peak Force / RSI più alto)
  const trialParsedList = (trials || []).map((trial) => {
    const trialLimb = normalizeLimbName(trial.limb || trial.laterality);
    const results = Array.isArray(trial.results) ? trial.results : [];
    const metricsByCode = {};
    let score = 0;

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
      if (!metricsByCode[key]) {
        metricsByCode[key] = { code, name, def, values: {} };
      }
      metricsByCode[key].values[limb] = rawVal;

      if (name.includes('jump height') && limb !== 'ASYM') {
        score = Math.max(score, normalizeUnitValue(rawVal, def, 'cm') || 0);
      } else if (name.includes('peak force') && limb !== 'ASYM') {
        score = Math.max(score, rawVal / 100);
      } else if ((name.includes('rsi') || code.includes('RSI')) && limb !== 'ASYM') {
        score = Math.max(score, rawVal * 20);
      }
    });

    return { trialLimb, metricsByCode, score };
  });

  // Se test monopodalico (trials separati Left e Right), combina miglior trial SX e miglior trial DX
  const bestSX = trialParsedList
    .filter((t) => t.trialLimb === 'SX')
    .sort((a, b) => b.score - a.score)[0];
  const bestDX = trialParsedList
    .filter((t) => t.trialLimb === 'DX')
    .sort((a, b) => b.score - a.score)[0];
  const bestOverall = [...trialParsedList].sort((a, b) => b.score - a.score)[0];

  const merged = {};
  const ingestParsed = (parsed, forcedSide = null) => {
    if (!parsed) return;
    Object.values(parsed.metricsByCode).forEach((entry) => {
      const targetKey = entry.code || entry.name;
      if (!merged[targetKey]) {
        merged[targetKey] = { code: entry.code, name: entry.name, def: entry.def, values: {} };
      }
      Object.entries(entry.values).forEach(([limb, val]) => {
        if (forcedSide && (limb === 'TRIAL' || limb === forcedSide)) {
          merged[targetKey].values[forcedSide] = val;
        } else {
          merged[targetKey].values[limb] = val;
        }
      });
    });
  };

  if (bestSX || bestDX) {
    if (bestSX) ingestParsed(bestSX, 'SX');
    if (bestDX) ingestParsed(bestDX, 'DX');
  }
  if (bestOverall && (!bestSX && !bestDX)) {
    ingestParsed(bestOverall, null);
  }

  const entries = Object.values(merged);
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

  return { entries, findMetric, bodyMassKg };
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
    if (rawType.includes('ham') || rawType.includes('curl') || rawType.includes('flex') || rawType.includes('nord') || rawType.includes('prone')) {
      return 'ISO_CURL';
    }
    return 'ISO_QUAD';
  }
  if (rawType.includes('cmj') || rawType.includes('countermovement')) {
    return isSingleLeg ? 'SL_CMJ' : 'CMJ_BILATERALE';
  }
  return 'CMJ_BILATERALE';
}

function mapForceDecksToRecord(testObj, trials, resultDefsMap, bodyMassKg = 75) {
  const testId = String(testObj.testId || testObj.id || '').trim();
  if (!testId) return null;
  const recordedRaw =
    testObj.recordedDateUtc || testObj.modifiedDateUtc || testObj.recordedUTC || testObj.date || '';
  const isoDate = recordedRaw ? String(recordedRaw).slice(0, 10) : new Date().toISOString().slice(0, 10);
  const weight = numOrNull(testObj.weight) || bodyMassKg || 75;
  const category = classifyForceDecksTest(testObj);
  const { findMetric } = parseTrialMetrics(trials, resultDefsMap, weight);

  const pickScalar = (entry, targetUnit = null) => {
    if (!entry) return null;
    const raw =
      entry.values.TRIAL ??
      (entry.values.SX !== undefined && entry.values.DX !== undefined
        ? (entry.values.SX + entry.values.DX) / 2
        : entry.values.SX ?? entry.values.DX ?? null);
    return targetUnit ? normalizeUnitValue(raw, entry.def, targetUnit) : raw;
  };

  const pickPair = (entry, targetUnit = null) => {
    if (!entry) return { sx: null, dx: null };
    const sxRaw = entry.values.SX ?? null;
    const dxRaw = entry.values.DX ?? null;
    return {
      sx: targetUnit ? normalizeUnitValue(sxRaw, entry.def, targetUnit) : sxRaw,
      dx: targetUnit ? normalizeUnitValue(dxRaw, entry.def, targetUnit) : dxRaw
    };
  };

  const payload = {
    vald_test_id: `forcedecks:${testId}`,
    source: 'forcedecks',
    data_valutazione: isoDate,
    category,
    custom_metrics: {}
  };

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
    const ppAbsEntry = findMetric(
      [(h) => h.includes('peak power')],
      ['bm', 'relative']
    );
    const ctEntry = findMetric([
      (h) => h.includes('contraction time')
    ]);
    const concImpEntry = findMetric([
      (h) => h.includes('concentric impulse')
    ]);
    const eccRfdEntry = findMetric([
      (h) => h.includes('eccentric braking rfd') || (h.includes('braking rfd') && !h.includes('landing'))
    ]);
    const forceZeroVelEntry = findMetric([
      (h) => h.includes('force at zero velocity')
    ]);
    const eccImpEntry = findMetric([
      (h) => h.includes('eccentric deceleration impulse') || h.includes('eccentric braking impulse') || h.includes('eccentric impulse')
    ]);

    const jh = round(pickScalar(jhEntry, 'cm'), 1);
    const ct = round(pickScalar(ctEntry, 'ms'), 0);
    let rsiMod = round(pickScalar(rsiModEntry), 2);
    if (rsiMod === null && jh !== null && ct > 0) {
      rsiMod = round((jh / 100) / (ct / 1000), 2);
    }

    let ppBm = round(pickScalar(ppBmEntry), 1);
    if (ppBm === null) {
      const ppAbs = pickScalar(ppAbsEntry);
      if (ppAbs !== null && weight > 0) {
        ppBm = round(ppAbs / weight, 1);
      }
    }

    const concPair = pickPair(concImpEntry);
    const eccRfdPair = pickPair(eccRfdEntry);
    const eccRfdScalar = round(pickScalar(eccRfdEntry), 0);
    const fzvPair = pickPair(forceZeroVelEntry);
    const eccImpPair = pickPair(eccImpEntry);

    payload.test_module = 'CMJ_BILATERAL';
    if (jh !== null) payload.jump_height_cm = jh;
    if (rsiMod !== null) payload.rsi_cmj = rsiMod;
    if (ppBm !== null) payload.peak_power_w = ppBm;
    if (ct !== null) payload.contraction_time_ms = ct;
    if (concPair.sx !== null) payload.conc_impulse_sx = round(concPair.sx, 1);
    if (concPair.dx !== null) payload.conc_impulse_dx = round(concPair.dx, 1);
    if (eccRfdScalar !== null) payload.ecc_braking_rfd = eccRfdScalar;
    if (eccImpPair.sx !== null) payload.ecc_braking_sx = round(eccImpPair.sx, 1);
    if (eccImpPair.dx !== null) payload.ecc_braking_dx = round(eccImpPair.dx, 1);

    const cmjCustom = [];
    if (eccRfdPair.sx !== null || eccRfdPair.dx !== null) {
      cmjCustom.push({
        metric_name: 'Eccentric Braking RFD',
        unit: 'N/s',
        is_bilateral_lr: true,
        metric_value_sx: round(eccRfdPair.sx, 0),
        metric_value_dx: round(eccRfdPair.dx, 0)
      });
    }
    if (fzvPair.sx !== null || fzvPair.dx !== null) {
      cmjCustom.push({
        metric_name: 'Force at Zero Velocity',
        unit: 'N',
        is_bilateral_lr: true,
        metric_value_sx: round(fzvPair.sx, 0),
        metric_value_dx: round(fzvPair.dx, 0)
      });
    }
    if (eccImpPair.sx !== null || eccImpPair.dx !== null) {
      cmjCustom.push({
        metric_name: 'Eccentric Impulse',
        unit: 'N·s',
        is_bilateral_lr: true,
        metric_value_sx: round(eccImpPair.sx, 1),
        metric_value_dx: round(eccImpPair.dx, 1)
      });
    }
    if (cmjCustom.length > 0) {
      payload.custom_metrics.CMJ_BILATERALE = cmjCustom;
    }
    return payload;
  }

  if (category === 'SL_CMJ') {
    const jhEntry = findMetric([
      (h) => h.includes('jump height') && h.includes('imp-mom'),
      (h) => h.includes('jump height')
    ]);
    const ppBmEntry = findMetric([
      (h) => h.includes('peak power') && (h.includes('/ bm') || h.includes('bm') || h.includes('relative'))
    ]);
    const ppAbsEntry = findMetric([(h) => h.includes('peak power')], ['bm', 'relative']);
    const eccImpEntry = findMetric([
      (h) => h.includes('eccentric deceleration impulse') || h.includes('eccentric braking impulse') || h.includes('eccentric impulse')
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

    payload.test_module = 'CMJ_SL';
    if (jhPair.sx !== null) payload.sl_cmj_height_sx = round(jhPair.sx, 1);
    if (jhPair.dx !== null) payload.sl_cmj_height_dx = round(jhPair.dx, 1);
    if (ppPair.sx !== null) payload.sl_cmj_peak_power_sx = round(ppPair.sx, 1);
    if (ppPair.dx !== null) payload.sl_cmj_peak_power_dx = round(ppPair.dx, 1);
    if (eccPair.sx !== null) payload.sl_cmj_ecc_impulse_sx = round(eccPair.sx, 1);
    if (eccPair.dx !== null) payload.sl_cmj_ecc_impulse_dx = round(eccPair.dx, 1);
    if (ctPair.sx !== null) payload.sl_cmj_ct_sx = round(ctPair.sx, 0);
    if (ctPair.dx !== null) payload.sl_cmj_ct_dx = round(ctPair.dx, 0);
    return payload;
  }

  if (category === 'DJ_BILATERALE') {
    const rsiEntry = findMetric([
      (h) => h.includes('rsi') && !h.includes('rsimod') && !h.includes('modified'),
      (h) => h.includes('reactive strength index')
    ]);
    const ctEntry = findMetric([
      (h) => h.includes('contact time') || h.includes('ground contact') || h.includes('gct')
    ]);
    const jhEntry = findMetric([(h) => h.includes('jump height')]);
    const eccImpEntry = findMetric([
      (h) => h.includes('eccentric deceleration impulse') || h.includes('eccentric braking impulse') || h.includes('eccentric impulse')
    ]);

    const rsi = round(pickScalar(rsiEntry), 2);
    const ct = round(pickScalar(ctEntry, 'ms'), 0);
    const jh = round(pickScalar(jhEntry, 'cm'), 1);
    const eccPair = pickPair(eccImpEntry);

    payload.test_module = 'DJ_BILATERAL';
    if (rsi !== null) payload.dj_rsi = rsi;
    if (ct !== null) payload.dj_contact_time = ct;
    if (jh !== null) payload.dj_jump_height = jh;
    if (eccPair.sx !== null || eccPair.dx !== null) {
      payload.custom_metrics.RSI_DROP_JUMP = [
        {
          metric_name: 'Eccentric Impulse',
          unit: 'N·s',
          is_bilateral_lr: true,
          metric_value_sx: round(eccPair.sx, 1),
          metric_value_dx: round(eccPair.dx, 1)
        }
      ];
    }
    return payload;
  }

  if (category === 'SL_DJ') {
    const rsiPair = pickPair(findMetric([(h) => h.includes('rsi')]));
    const ctPair = pickPair(findMetric([(h) => h.includes('contact time') || h.includes('gct')]), 'ms');
    const jhPair = pickPair(findMetric([(h) => h.includes('jump height')]), 'cm');
    payload.test_module = 'DJ_SL';
    if (rsiPair.sx !== null) payload.sl_dj_rsi_sx = round(rsiPair.sx, 2);
    if (rsiPair.dx !== null) payload.sl_dj_rsi_dx = round(rsiPair.dx, 2);
    if (ctPair.sx !== null) payload.sl_dj_ct_sx = round(ctPair.sx, 0);
    if (ctPair.dx !== null) payload.sl_dj_ct_dx = round(ctPair.dx, 0);
    if (jhPair.sx !== null) payload.sl_dj_height_sx = round(jhPair.sx, 1);
    if (jhPair.dx !== null) payload.sl_dj_height_dx = round(jhPair.dx, 1);
    return payload;
  }

  // Test Isometrici ForceDecks (Iso Quad Strength Test 60° / Hamstring Prone 90°)
  const peakForcePair = pickPair(
    findMetric([(h) => h.includes('peak force') || h.includes('max force') || h.includes('peak vertical force')])
  );
  if (category === 'ISO_CURL') {
    payload.test_module = 'ISO_CURL';
    if (peakForcePair.sx !== null) payload.iso_leg_curl_sx = round(peakForcePair.sx, 1);
    if (peakForcePair.dx !== null) payload.iso_leg_curl_dx = round(peakForcePair.dx, 1);
  } else {
    payload.test_module = 'ISO_EXT';
    if (peakForcePair.sx !== null) payload.iso_leg_ext_sx = round(peakForcePair.sx, 1);
    if (peakForcePair.dx !== null) payload.iso_leg_ext_dx = round(peakForcePair.dx, 1);
  }
  return payload;
}

function mapDynamoTestToRecord(testObj) {
  const testId = String(testObj.testId || testObj.id || '').trim();
  if (!testId) return null;

  const region = String(testObj.bodyRegion || '').toLowerCase();
  const movement = String(testObj.movement || '').toLowerCase();
  const position = String(testObj.position || '').toLowerCase();
  const fullDesc = `${region} ${movement} ${position}`.trim();

  // Mappa Knee Extension -> Iso Quad Strength Test 60°; Knee Flexion / Hamstring -> Hamstring Prone 90°
  const isHamstring =
    fullDesc.includes('flexion') ||
    fullDesc.includes('hamstring') ||
    fullDesc.includes('curl') ||
    fullDesc.includes('prone');
  const isQuad =
    fullDesc.includes('extension') ||
    fullDesc.includes('quad') ||
    fullDesc.includes('knee');

  if (!isHamstring && !isQuad) return null;

  let sxMax = null;
  let dxMax = null;

  const summaries = Array.isArray(testObj.repetitionTypeSummaries)
    ? testObj.repetitionTypeSummaries
    : [];
  summaries.forEach((s) => {
    const side = normalizeLimbName(s.laterality || s.limb || s.side);
    const val = numOrNull(s.maxForce ?? s.peakForce ?? s.maxForceNewtons);
    if (val === null) return;
    if (side === 'SX') sxMax = sxMax === null ? val : Math.max(sxMax, val);
    if (side === 'DX') dxMax = dxMax === null ? val : Math.max(dxMax, val);
  });

  if (sxMax === null && dxMax === null && Array.isArray(testObj.repetitions)) {
    testObj.repetitions.forEach((rep) => {
      const side = normalizeLimbName(rep.laterality || rep.limb || rep.side);
      const val = numOrNull(rep.maxForce ?? rep.peakForce ?? rep.maxForceNewtons);
      if (val === null) return;
      if (side === 'SX') sxMax = sxMax === null ? val : Math.max(sxMax, val);
      if (side === 'DX') dxMax = dxMax === null ? val : Math.max(dxMax, val);
    });
  }

  if (sxMax === null && dxMax === null) return null;

  const rawDate = testObj.startTimeUTC || testObj.recordedDateUtc || testObj.testDate || testObj.createdAt || '';
  const isoDate = rawDate ? String(rawDate).slice(0, 10) : new Date().toISOString().slice(0, 10);

  if (isHamstring) {
    return {
      vald_test_id: `dynamo:${testId}`,
      source: 'dynamo',
      data_valutazione: isoDate,
      category: 'ISO_CURL',
      test_module: 'ISO_CURL',
      iso_leg_curl_sx: sxMax !== null ? round(sxMax, 1) : null,
      iso_leg_curl_dx: dxMax !== null ? round(dxMax, 1) : null,
      custom_metrics: {}
    };
  }

  return {
    vald_test_id: `dynamo:${testId}`,
    source: 'dynamo',
    data_valutazione: isoDate,
    category: 'ISO_QUAD',
    test_module: 'ISO_EXT',
    iso_leg_ext_sx: sxMax !== null ? round(sxMax, 1) : null,
    iso_leg_ext_dx: dxMax !== null ? round(dxMax, 1) : null,
    custom_metrics: {}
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
    const modifiedFromUtc =
      body.modifiedFromUtc || '2020-01-01T00:00:00.000Z';

    const tid = encodeURIComponent(creds.tenantId);
    const pid = encodeURIComponent(profileId);
    const sinceEnc = encodeURIComponent(modifiedFromUtc);
    const warnings = [];
    const importedRecords = [];

    // =========================================================================
    // 1. FORCEDECKS EUW SYNC
    // =========================================================================
    try {
      const resultDefsMap = await fetchForceDecksResultDefinitions(creds);
      const fdUrls = [
        `${VALD_FORCEDECKS_BASE}/tests?tenantId=${tid}&profileId=${pid}&modifiedFromUtc=${sinceEnc}`,
        `${VALD_FORCEDECKS_BASE}/v2019q3/teams/${tid}/tests?profileId=${pid}&modifiedFromUtc=${sinceEnc}`
      ];

      let fdTests = [];
      for (const fdUrl of fdUrls) {
        const resp = await valdApiFetch(fdUrl, creds);
        if (!resp.ok) {
          if (resp.status !== 404 && resp.status !== 204) {
            warnings.push(`ForceDecks ${resp.status}`);
          }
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

      // Fetch trials in piccoli batch per evitare rate limit / timeout serverless
      const limitedFdTests = newFdTests.slice(0, 25);
      for (const fdTest of limitedFdTests) {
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
        const mapped = mapForceDecksToRecord(fdTest, trials, resultDefsMap, bodyMassKg);
        if (mapped) importedRecords.push(mapped);
      }
    } catch (fdErr) {
      warnings.push(`ForceDecks: ${fdErr?.message || 'errore'}`);
    }

    // =========================================================================
    // 2. DYNAMO EUW SYNC
    // =========================================================================
    try {
      const dyUrls = [
        `${VALD_DYNAMO_BASE}/v2022q2/teams/${tid}/tests?athleteId=${pid}&testFromUtc=${sinceEnc}`,
        `${VALD_DYNAMO_BASE}/v2022q2/teams/${tid}/tests?profileId=${pid}&modifiedFromUtc=${sinceEnc}`
      ];

      let dyTests = [];
      for (const dyUrl of dyUrls) {
        const resp = await valdApiFetch(dyUrl, creds);
        if (!resp.ok) {
          if (resp.status !== 404 && resp.status !== 204) {
            warnings.push(`DynaMo ${resp.status}`);
          }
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

      for (const dyTest of newDyTests.slice(0, 25)) {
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
        const mapped = mapDynamoTestToRecord(fullTest);
        if (mapped) importedRecords.push(mapped);
      }
    } catch (dyErr) {
      warnings.push(`DynaMo: ${dyErr?.message || 'errore'}`);
    }

    return res.status(200).json({
      ok: true,
      importedCount: importedRecords.length,
      records: importedRecords,
      warnings
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Errore sincronizzazione VALD Hub.'
    });
  }
}
