import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  Sliders,
  CheckSquare,
  RotateCcw,
  User,
  Calendar,
  Activity,
  Zap,
  Footprints,
  TrendingDown,
  MessageSquare,
  CheckCircle2,
  BookOpen,
  Plus,
  Trash2,
  Edit3,
  Save,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  GripVertical,
  FileText,
  Columns,
  Maximize2,
  Dumbbell,
  Check
} from 'lucide-react';
import LogoN from './LogoN';
import ModalLibreriaScientifica, { DEFAULT_BIBLIO_SOURCES } from './ModalLibreriaScientifica';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { createTestObject, sortTestsByDate } from '../utils/testUtils';

// ============================================================================
// 1. DATABASE CITAZIONI SCIENTIFICHE & RATIONALE CLINICO (MODIFICABILE DALL'UTENTE)
// ============================================================================
export const EVIDENCE_BASED_CITATIONS = {
  lsiQuad: {
    id: 'lsiQuad',
    name: 'Knee Extension Seated (Quadricipite)',
    authors: 'Kyritsis et al., 2016 / Buckthorpe et al., 2019',
    journal: 'Br J Sports Med / Sports Med',
    title: 'Likelihood of ACL graft rupture after return to sport: Is limb symmetry index predictive of re-injury?',
    rationale: 'Il recupero della simmetria del quadricipite (LSI ≥ 90%) riduce fino al 75% il rischio di re-infortunio sul legamento crociato o sul ginocchio controlaterale.'
  },
  lsiFlex: {
    id: 'lsiFlex',
    name: 'Knee Flexion Prone (Ischiocrurali)',
    authors: 'Kyritsis et al., 2016',
    journal: 'Br J Sports Med',
    title: 'Hamstring strength symmetry and dynamic posterior tibial stability in ACLR athletes',
    rationale: 'Flessori simmetrici garantiscono la stabilizzazione dinamica posteriore della tibia e contrastano la traslazione anteriore nelle accelerazioni e virate.'
  },
  lsiBrakingImpulse: {
    id: 'lsiBrakingImpulse',
    name: 'Drop Jump Landing Force & Impulse',
    authors: 'Read et al., 2020',
    journal: 'Am J Sports Med',
    title: 'Eccentric Braking Impulse Asymmetry and Landing Mechanics Post-ACL Reconstruction',
    rationale: 'L\'asimmetria nell\'impulso di frenata eccentrica rivela deficit di assorbimento del carico in atterraggio monopodalico non rilevabili dai soli test isometrici.'
  },
  slCmjHeight: {
    id: 'slCmjHeight',
    name: 'Single Leg Jump (CMJ Monopodalico)',
    authors: 'Kotsifaki et al., 2021',
    journal: 'Br J Sports Med',
    title: 'Single-Leg Vertical Jump Biomechanics Post-ACL Reconstruction',
    rationale: 'Il CMJ monopodalico isola la capacità di produzione di potenza verticale triple-extension dell\'arto operato eliminando i compensi del sano.'
  },
  djRsi: {
    id: 'djRsi',
    name: 'Single Leg Drop Jump RSI & GCT',
    authors: 'Ebbs et al., 2023 / Lloyd et al., 2012',
    journal: 'J Strength Cond Res',
    title: 'Reactive Strength Index Modified & Tendon Stiffness in Post-ACLR Athletes',
    rationale: 'Rileva la rigidezza muscolo-tendinea (stiffness) e la tolleranza al ciclo allungamento-accorciamento (SSC rapido < 250ms), precondizione per l\'agilità agonistica.'
  },
  cmjRsiMod: {
    id: 'cmjRsiMod',
    name: 'Countermovement Jump Dinamica & RSImod',
    authors: 'Gathercole et al., 2015',
    journal: 'Int J Sports Physiol Perform',
    title: 'Alternative Countermovement Jump Variables to Monitor Neuromuscular Fatigue',
    rationale: 'Il RSImod da CMJ monitora la fatica neuromuscolare e la dinamica temporale di spinta senza compensi nel tempo di contrazione.'
  },
  peakPower: {
    id: 'peakPower',
    name: 'CMJ Potenza, Velocità & RFD',
    authors: 'Cormie et al., 2011',
    journal: 'Sports Med',
    title: 'Developing Maximal Neuromuscular Power: Part 1 and 2',
    rationale: 'La potenza di picco (W o W/kg), la velocità di stacco (m/s) e il RFD (N/s) quantificano l\'esplosività neuromuscolare complessiva.'
  },
  ikdcScore: {
    id: 'ikdcScore',
    name: 'Punteggio IKDC & PROMs',
    authors: 'Irrgang et al., 2001',
    journal: 'Am J Sports Med',
    title: 'Development and Validation of the International Knee Documentation Committee Subjective Knee Form',
    rationale: 'Gold-standard per la quantificazione della percezione di stabilità, dolore e funzionalità quotidiana/sportiva riferita dal paziente.'
  },
  lsiSingleHop: {
    id: 'lsiSingleHop',
    name: 'Single Hop for Distance',
    authors: 'Grindem et al., 2016',
    journal: 'Br J Sports Med',
    title: 'Simple decision rules reduce re-injury risk after anterior cruciate ligament reconstruction',
    rationale: 'Il salto singolo in avanti misura la capacità di proiezione orizzontale e controllo in decelerazione monopodale immediata.'
  },
  imtpForce: {
    id: 'imtpForce',
    name: 'Isometric Mid-Thigh Pull (IMTP)',
    authors: 'Comfort et al., 2019',
    journal: 'Sports Med',
    title: 'Standardizing the Isometric Mid-Thigh Pull: A Systematic Review',
    rationale: 'L\'IMTP valuta la massima forza verticale sviluppabile isometricamente su tutta la catena estensoria degli arti inferiori.'
  }
};

// ============================================================================
// 2. CATALOGO GERARCHICO TEST CLINICI -> METRICHE SPECIFICHE -> MODALITA' ARTO
// ============================================================================
export const REPORT_TEST_CATEGORIES = [
  {
    id: 'ISO_QUAD',
    label: 'ISO Push Quadricipite',
    iconKey: 'Activity',
    citationKey: 'lsiQuad',
    metrics: [
      { id: 'quad_max_force_lr', label: 'Peak Force (N)', supportsLimb: true },
      { id: 'quad_force_rel', label: 'Forza Relativa (N/kg)', supportsLimb: true },
      { id: 'quad_rfd_100', label: 'RFD 100ms (N/s)', supportsLimb: true },
      { id: 'quad_lsi_pct', label: 'LSI (%)', supportsLimb: false }
    ]
  },
  {
    id: 'ISO_CURL',
    label: 'ISO Push Leg Curl (Hamstring)',
    iconKey: 'Activity',
    citationKey: 'lsiFlex',
    metrics: [
      { id: 'flex_max_force_lr', label: 'Peak Force (N)', supportsLimb: true },
      { id: 'flex_force_rel', label: 'Forza Relativa (N/kg)', supportsLimb: true },
      { id: 'hq_ratio_pct', label: 'H/Q Ratio (%)', supportsLimb: true },
      { id: 'flex_lsi_pct', label: 'LSI (%)', supportsLimb: false }
    ]
  },
  {
    id: 'CMJ_BILATERALE',
    label: 'CMJ Bipodalico',
    iconKey: 'Zap',
    citationKey: 'cmjRsiMod',
    metrics: [
      { id: 'cmj_jump_height', label: 'Altezza Salto (cm)', supportsLimb: false },
      { id: 'cmj_rsi_mod', label: 'RSImod (m/s)', supportsLimb: false },
      { id: 'cmj_peak_power_bm', label: 'Peak Power / BM (W/kg)', supportsLimb: false },
      { id: 'cmj_contraction_time', label: 'Contraction Time (ms)', supportsLimb: false },
      { id: 'cmj_rfd_braking', label: 'Eccentric Braking RFD (N/s)', supportsLimb: false },
      { id: 'cmj_conc_impulse', label: 'Concentric Impulse SX vs DX (N·s)', supportsLimb: true }
    ]
  },
  {
    id: 'SL_CMJ',
    label: 'Single Leg CMJ (SL CMJ)',
    iconKey: 'Footprints',
    citationKey: 'slCmjHeight',
    metrics: [
      { id: 'sl_cmj_height', label: 'Altezza Salto (cm)', supportsLimb: true },
      { id: 'sl_cmj_power', label: 'Peak Power (W)', supportsLimb: true },
      { id: 'sl_cmj_ecc_impulse', label: 'Eccentric Braking Impulse (N·s)', supportsLimb: true },
      { id: 'sl_cmj_lsi_height', label: 'LSI Altezza (%)', supportsLimb: false }
    ]
  },
  {
    id: 'DJ_BILATERALE',
    label: 'Drop Jump Bipodalico',
    iconKey: 'TrendingDown',
    citationKey: 'lsiBrakingImpulse',
    metrics: [
      { id: 'dj_rsi_mod', label: 'RSI (m/s)', supportsLimb: false },
      { id: 'dj_contact_time', label: 'Contact Time / GCT (ms)', supportsLimb: false },
      { id: 'dj_landing_force', label: 'Peak Landing Force SX vs DX (N)', supportsLimb: true }
    ]
  },
  {
    id: 'SL_DJ',
    label: 'Single Leg Drop Jump (SL Drop Jump)',
    iconKey: 'TrendingDown',
    citationKey: 'djRsi',
    metrics: [
      { id: 'sl_dj_rsi', label: 'RSI (m/s)', supportsLimb: true },
      { id: 'sl_dj_ct', label: 'Contact Time / GCT (ms)', supportsLimb: true },
      { id: 'sl_dj_height', label: 'Jump Height (cm)', supportsLimb: true },
      { id: 'sl_dj_lsi_rsi', label: 'LSI RSI (%)', supportsLimb: false }
    ]
  },
  {
    id: 'IMTP_HOP',
    label: 'IMTP & Hop Test',
    iconKey: 'Zap',
    citationKey: 'imtpForce',
    metrics: [
      { id: 'imtp_peak_force', label: 'IMTP Peak Vertical Force (N)', supportsLimb: false },
      { id: 'imtp_force_rel', label: 'IMTP Relative Peak Force (N/kg)', supportsLimb: false },
      { id: 'single_hop_lsi', label: 'Single Hop LSI (%)', supportsLimb: false },
      { id: 'triple_hop_lsi', label: 'Triple Hop LSI (%)', supportsLimb: false }
    ]
  }
];

const PARAM_LEGACY_ALIAS = {
  cmj_peak_power: 'cmj_peak_power_bm',
  cmj_jump_height_m: 'cmj_jump_height',
  cmj_contraction_time_s: 'cmj_contraction_time',
  cmj_braking_impulse: 'cmj_conc_impulse',
  cmj_peak_velocity: 'cmj_peak_power_bm',
  cmj_depth: 'cmj_jump_height',
  sl_cmj_rsi: 'sl_cmj_height',
  sl_cmj_depth: 'sl_cmj_height',
  sl_cmj_ct: 'sl_cmj_height',
  dj_jump_height: 'dj_rsi_mod',
  dj_conc_impulse: 'dj_landing_force',
  dj_braking_impulse: 'dj_landing_force',
  dj_ttpf: 'dj_contact_time',
  sl_dj_braking: 'sl_dj_rsi'
};

const DEFAULT_FINAL_COMMENT_TEXT =
  "Quadro clinico-funzionale in netta progressione con ottima risposta biologica dell'innesto e completa assenza di versamento articolare o dolore durante i carichi controllati. L'arto operato evidenzia un trend di recupero positivo su forza e parametri neuromuscolari; prosegue il lavoro differenziato mirato a colmare il residuo gap di simmetria verso il target LSI ≥ 90%.\nSi attende il benestare clinico del Chirurgo Ortopedico alla prossima visita di controllo prima di introdurre cambi di direzione ad alta intensità, contrasti e progressioni sport-specifiche sul campo.";

const GRAFT_TYPE_SUGGESTIONS = [
  'STG - Semitendinoso/Gracile',
  'Tendine Rotuleo - BPTB',
  'Tendine Quadricipitale',
  'Allograft',
  'STG + Sutura Meniscale',
  'STG + Tenodesi Antero-Laterale (LET)'
];

const resolveOperatedSideCode = (patientOrStr) => {
  const raw =
    typeof patientOrStr === 'string'
      ? patientOrStr
      : patientOrStr?.lato_lesione || patientOrStr?.injured_side || patientOrStr?.ginocchio_operato || '';
  const lower = String(raw).toLowerCase();
  if (lower.includes('sx') || lower.includes('sinistr')) return 'SX';
  return 'DX';
};

const parseIsoOrEuDate = (rawStr) => {
  if (!rawStr) return null;
  const s = String(rawStr).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/').map(Number);
    const dt = new Date(y, m - 1, d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  return null;
};

const computePostOpMonthsLabel = (surgeryDateStr, referenceDateStr) => {
  const surg = parseIsoOrEuDate(surgeryDateStr);
  if (!surg) return null;
  const ref = parseIsoOrEuDate(referenceDateStr) || new Date();
  const diffDays = Math.round((ref.getTime() - surg.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'Pre-op';
  const months = Math.max(1, Math.round(diffDays / 30.4375));
  return `${months}° mese post-op`;
};

const createDefaultClinicalChecklistItems = () => [
  {
    id: `chk-med-${Date.now()}-1`,
    tier: 'medical',
    tierLabel: 'Validazione Medico-Ortopedica',
    status: 'In attesa di visita',
    text: 'Nulla osta clinico a cambi di direzione (COD), contrasti e progressione sport-specifica sul campo.',
    checked: false
  },
  {
    id: `chk-team-${Date.now()}-2`,
    tier: 'team',
    tierLabel: 'Monitoraggio Funzionale del Team',
    status: 'In corso',
    text: 'Assenza di versamento articolare / dolore (VAS ≤ 1/10) e progressione dei parametri LSI verso il target ≥ 90%.',
    checked: true
  }
];

const createDefaultWorkloadRows = (operatedSide = 'DX') => {
  const op = operatedSide === 'SX' ? 'SX' : 'DX';
  const healthy = op === 'SX' ? 'DX' : 'SX';
  return [
    {
      id: `wl-def-${Date.now()}-1`,
      exercise: 'Squat Bulgaro (Unilaterale)',
      isUnilateral: true,
      setsRepsOp: '4 × 6',
      loadOp: '35 kg',
      setsRepsHealthy: '2 × 6',
      loadHealthy: '45 kg',
      setsReps: `4×6 (${op}) / 2×6 (${healthy})`,
      load: `35 kg (${op}) / 45 kg (${healthy})`
    },
    {
      id: `wl-def-${Date.now()}-2`,
      exercise: 'Leg Extension / Leg Curl Mono',
      isUnilateral: true,
      setsRepsOp: '4 × 8',
      loadOp: '30 kg',
      setsRepsHealthy: '2 × 8',
      loadHealthy: '40 kg',
      setsReps: `4×8 (${op}) / 2×8 (${healthy})`,
      load: `30 kg (${op}) / 40 kg (${healthy})`
    },
    {
      id: `wl-def-${Date.now()}-3`,
      exercise: 'Back Squat / Trap Bar Deadlift',
      isUnilateral: false,
      setsRepsOp: '',
      loadOp: '',
      setsRepsHealthy: '',
      loadHealthy: '',
      setsReps: '4 × 6 reps',
      load: '80% 1RM / 0.55 m/s'
    }
  ];
};

export const MULTI_METRIC_PALETTE = [
  {
    stroke: '#2563eb',
    labelFill: '#1e3a8a',
    dotClass: 'bg-blue-600',
    pillActiveClass: 'bg-blue-50 text-blue-900 border-blue-400',
    boxClass: 'border-l-blue-600 bg-blue-50/40 print:bg-white'
  },
  {
    stroke: '#059669',
    labelFill: '#065f46',
    dotClass: 'bg-emerald-600',
    pillActiveClass: 'bg-emerald-50 text-emerald-900 border-emerald-400',
    boxClass: 'border-l-emerald-600 bg-emerald-50/40 print:bg-white'
  },
  {
    stroke: '#d97706',
    labelFill: '#92400e',
    dotClass: 'bg-amber-500',
    pillActiveClass: 'bg-amber-50 text-amber-900 border-amber-400',
    boxClass: 'border-l-amber-500 bg-amber-50/40 print:bg-white'
  }
];

export function normalizeSelectedParamsForTestType(testTypeId, selectedParams, fallbackParamId) {
  const cat = getTestCategoryById(testTypeId);
  const rawList =
    Array.isArray(selectedParams) && selectedParams.length > 0
      ? selectedParams
      : fallbackParamId
      ? [fallbackParamId]
      : [cat.metrics[0].id];

  const validSet = new Set(cat.metrics.map((m) => m.id));
  const unique = [];
  rawList.forEach((raw) => {
    const norm = normalizeMetricForTestType(cat.id, raw);
    if (validSet.has(norm) && !unique.includes(norm) && unique.length < 3) {
      unique.push(norm);
    }
  });

  if (unique.length === 0) {
    unique.push(cat.metrics[0].id);
  }
  return unique;
}

export function getTestCategoryById(testTypeId) {
  return REPORT_TEST_CATEGORIES.find((c) => c.id === testTypeId) || REPORT_TEST_CATEGORIES[0];
}

export function inferTestTypeFromParam(paramId, fallbackTitle = '') {
  if (paramId) {
    const resolvedParam = PARAM_LEGACY_ALIAS[paramId] || paramId;
    const owner = REPORT_TEST_CATEGORIES.find((cat) =>
      cat.metrics.some((m) => m.id === resolvedParam || m.id === paramId)
    );
    if (owner) return owner.id;
  }
  const titleLower = String(fallbackTitle || '').toLowerCase();
  if (titleLower.includes('quad')) return 'ISO_QUAD';
  if (titleLower.includes('flex') || titleLower.includes('curl') || titleLower.includes('hamstring'))
    return 'ISO_CURL';
  if (titleLower.includes('single leg drop') || titleLower.includes('sl drop')) return 'SL_DJ';
  if (titleLower.includes('drop jump')) return 'DJ_BILATERALE';
  if (titleLower.includes('single leg') || titleLower.includes('sl cmj')) return 'SL_CMJ';
  if (titleLower.includes('cmj') || titleLower.includes('countermovement')) return 'CMJ_BILATERALE';
  if (titleLower.includes('imtp') || titleLower.includes('hop')) return 'IMTP_HOP';
  return 'ISO_QUAD';
}

export function normalizeMetricForTestType(testTypeId, paramId) {
  const cat = getTestCategoryById(testTypeId);
  const aliased = PARAM_LEGACY_ALIAS[paramId] || paramId;
  const match = cat.metrics.find((m) => m.id === aliased || m.id === paramId);
  return match ? match.id : cat.metrics[0].id;
}

export function getMetricMeta(testTypeId, paramId) {
  const cat = getTestCategoryById(testTypeId);
  return cat.metrics.find((m) => m.id === paramId) || cat.metrics[0];
}

export const DEFAULT_REPORT_CARDS = [
  {
    id: 'card-1',
    testType: 'ISO_QUAD',
    title: 'ISO Push Quadricipite',
    icon: Activity,
    citationKey: 'lsiQuad',
    selectedParam: 'quad_max_force_lr',
    selectedParams: ['quad_max_force_lr', 'quad_force_rel'],
    limbMode: 'BOTH'
  },
  {
    id: 'card-2',
    testType: 'ISO_CURL',
    title: 'ISO Push Leg Curl (Hamstring)',
    icon: Activity,
    citationKey: 'lsiFlex',
    selectedParam: 'flex_max_force_lr',
    selectedParams: ['flex_max_force_lr', 'hq_ratio_pct'],
    limbMode: 'BOTH'
  },
  {
    id: 'card-3',
    testType: 'CMJ_BILATERALE',
    title: 'CMJ Bipodalico',
    icon: Zap,
    citationKey: 'cmjRsiMod',
    selectedParam: 'cmj_jump_height',
    selectedParams: ['cmj_jump_height', 'cmj_rsi_mod', 'cmj_peak_power_bm'],
    limbMode: 'BOTH'
  },
  {
    id: 'card-4',
    testType: 'SL_CMJ',
    title: 'Single Leg CMJ (SL CMJ)',
    icon: Footprints,
    citationKey: 'slCmjHeight',
    selectedParam: 'sl_cmj_height',
    selectedParams: ['sl_cmj_height', 'sl_cmj_power'],
    limbMode: 'BOTH'
  },
  {
    id: 'card-5',
    testType: 'DJ_BILATERALE',
    title: 'Drop Jump Bipodalico',
    icon: TrendingDown,
    citationKey: 'lsiBrakingImpulse',
    selectedParam: 'dj_rsi_mod',
    selectedParams: ['dj_rsi_mod', 'dj_contact_time'],
    limbMode: 'BOTH'
  }
];

// ============================================================================
// 3. HELPER DI LETTURA RIGOROSA DALLE COLONNE SUPABASE CON FALLBACK CRONOLOGICO
// ============================================================================
const parseNum = (val) => {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  const cleaned = String(val).replace('%', '').replace(',', '.').trim();
  const n = Number(cleaned);
  return isNaN(n) || n <= 0 ? null : n;
};

const formatNum = (val, decimals = 1) => {
  if (val === null || val === undefined || isNaN(val)) return 'N/D';
  if (decimals === 0) return String(Math.round(val));
  return Number(val).toFixed(decimals);
};

const calcDeltaPct = (curr, prev) => {
  if (curr === null || prev === null || prev <= 0) return null;
  const diff = ((curr - prev) / prev) * 100;
  if (Math.abs(diff) < 0.1) return '0.0%';
  return `${diff > 0 ? '↑ +' : '↓ '}${diff.toFixed(1)}%`;
};

const calcClinicalLsiSummary = (leftVal, rightVal, operatedSide = 'DX') => {
  if (leftVal === null || rightVal === null || leftVal <= 0 || rightVal <= 0) return null;
  const opSide = operatedSide === 'SX' ? 'SX' : 'DX';
  const opVal = opSide === 'SX' ? leftVal : rightVal;
  const healthyVal = opSide === 'SX' ? rightVal : leftVal;
  if (healthyVal <= 0) return null;
  const lsiPct = (opVal / healthyVal) * 100;
  const deficitPct = lsiPct - 100;
  const sign = deficitPct > 0 ? '+' : '';
  return {
    lsiPct,
    lsiFormatted: `${lsiPct.toFixed(1)}%`,
    deficitFormatted: `${sign}${deficitPct.toFixed(1)}%`,
    operatedSide: opSide,
    isTargetReached: lsiPct >= 90
  };
};

/**
 * Estrae i valori grezzi (Left/Right o Singolo Bilaterale) da un singolo oggetto test Supabase
 * per lo specifico parametro `paramId`, applicando il mapping rigoroso delle Unità di Misura:
 * - Jump Height / Displacement -> cm o m
 * - Peak / Mean Power -> W o W/kg
 * - Concentric / Braking Impulse -> N·s
 * - Peak Force / Landing Force -> N o N/kg
 * - RSI / RSI-modified -> m/s (index)
 * - Contraction Time / Time to Takeoff -> ms o s
 * - Peak Velocity -> m/s
 * - RFD (Rate of Force Development) -> N/s
 */
function extractCustomRfdSide(test, expectedKeys = ['ISO_PUSH_LEG_EXT', 'ISO_EXT'], side = 'SX') {
  const cmObj = test?.custom_metrics;
  if (!cmObj || typeof cmObj !== 'object') return null;
  const sideLower = side.toLowerCase();
  for (const [groupKey, list] of Object.entries(cmObj)) {
    const keyUpper = String(groupKey || '').toUpperCase();
    if (!expectedKeys.some((k) => keyUpper.includes(k))) continue;
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || item.is_hidden || !item.metric_name) continue;
      const nameLower = String(item.metric_name).toLowerCase();
      if (nameLower.includes('rfd') && nameLower.includes(sideLower)) {
        const val = parseNum(item.metric_value);
        if (val !== null) return val;
      }
    }
  }
  return null;
}

export function extractParamFromSingleTest(
  test,
  paramId,
  bodyMassKg = 75,
  expectedTestType = null
) {
  if (!test || typeof test !== 'object') return null;
  const bm = bodyMassKg > 0 ? bodyMassKg : 75;
  const resolvedParam = PARAM_LEGACY_ALIAS[paramId] || paramId;

  if (expectedTestType) {
    const ownerCat = REPORT_TEST_CATEGORIES.find((c) => c.id === expectedTestType);
    if (ownerCat && !ownerCat.metrics.some((m) => m.id === resolvedParam || m.id === paramId)) {
      return null;
    }
  }

  switch (resolvedParam) {
    // --- TEST 1: SINGLE LEG DROP JUMP (SL_DJ) ---
    case 'sl_dj_rsi': {
      const l = parseNum(test.slDjRsiSX ?? test.sl_dj_rsi_sx);
      const r = parseNum(test.slDjRsiDX ?? test.sl_dj_rsi_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'm/s', decimals: 2, yMin: 0, yMax: 2.2 };
    }
    case 'sl_dj_ct': {
      const l = parseNum(test.slDjCtSX ?? test.sl_dj_ct_sx);
      const r = parseNum(test.slDjCtDX ?? test.sl_dj_ct_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'ms', decimals: 0, yMin: 100, yMax: 400 };
    }
    case 'sl_dj_height': {
      const l = parseNum(test.slDjHeightSX ?? test.sl_dj_height_sx);
      const r = parseNum(test.slDjHeightDX ?? test.sl_dj_height_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'cm', decimals: 1, yMin: 0, yMax: 35 };
    }
    case 'sl_dj_lsi_rsi': {
      const l = parseNum(test.slDjRsiSX ?? test.sl_dj_rsi_sx);
      const r = parseNum(test.slDjRsiDX ?? test.sl_dj_rsi_dx);
      let lsi = null;
      if (l !== null && r !== null && Math.max(l, r) > 0) {
        lsi = parseFloat(((Math.min(l, r) / Math.max(l, r)) * 100).toFixed(1));
      } else {
        lsi = parseNum(test.slDjRsiLsi ?? test.lsi_sl_dj_rsi_calculated);
      }
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 105 };
    }

    // --- TEST 2: DROP JUMP BILATERALE (DJ_BILATERALE) ---
    case 'dj_landing_force': {
      const l = parseNum(test.djLandingPeakSX ?? test.dj_landing_peak_sx);
      const r = parseNum(test.djLandingPeakDX ?? test.dj_landing_peak_dx);
      if (l !== null || r !== null) {
        return { isDual: true, left: l, right: r, unit: 'N', decimals: 0, yMin: 0, yMax: 2500 };
      }
      const singleF = parseNum(test.djBrakingForce ?? test.dj_braking_force);
      if (singleF !== null) {
        return { isDual: false, single: singleF, unit: 'N', decimals: 0, yMin: 0, yMax: 3500 };
      }
      return null;
    }
    case 'dj_rsi_mod': {
      let rsi = parseNum(test.rsiDropJump ?? test.dj_rsi);
      if (rsi === null) {
        const jh = parseNum(test.djJumpHeight ?? test.dj_jump_height);
        const ct = parseNum(test.djContactTime ?? test.dj_contact_time);
        if (jh !== null && ct !== null && ct > 0) {
          rsi = parseFloat(((jh / 100) / (ct / 1000)).toFixed(2));
        }
      }
      if (rsi === null) return null;
      return { isDual: false, single: rsi, unit: 'm/s', decimals: 2, yMin: 0, yMax: 2.8 };
    }
    case 'dj_contact_time': {
      const ct = parseNum(test.djContactTime ?? test.dj_contact_time);
      if (ct === null) return null;
      return { isDual: false, single: ct, unit: 'ms', decimals: 0, yMin: 100, yMax: 350 };
    }
    case 'dj_jump_height': {
      const jh = parseNum(test.djJumpHeight ?? test.dj_jump_height);
      if (jh === null) return null;
      return { isDual: false, single: jh, unit: 'cm', decimals: 1, yMin: 0, yMax: 55 };
    }

    // --- TEST 3: SINGLE LEG CMJ (SL_CMJ) ---
    case 'sl_cmj_height': {
      const l = parseNum(test.slCmjHeightSX ?? test.sl_cmj_height_sx);
      const r = parseNum(test.slCmjHeightDX ?? test.sl_cmj_height_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'cm', decimals: 1, yMin: 0, yMax: 30 };
    }
    case 'sl_cmj_power': {
      const l = parseNum(test.slCmjPeakPowerSX ?? test.sl_cmj_peak_power_sx);
      const r = parseNum(test.slCmjPeakPowerDX ?? test.sl_cmj_peak_power_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'W', decimals: 0, yMin: 0, yMax: 3000 };
    }
    case 'sl_cmj_ecc_impulse': {
      const l = parseNum(test.slCmjEccImpulseSX ?? test.sl_cmj_ecc_impulse_sx);
      const r = parseNum(test.slCmjEccImpulseDX ?? test.sl_cmj_ecc_impulse_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 150 };
    }
    case 'sl_cmj_lsi_height': {
      const l = parseNum(test.slCmjHeightSX ?? test.sl_cmj_height_sx);
      const r = parseNum(test.slCmjHeightDX ?? test.sl_cmj_height_dx);
      let lsi = null;
      if (l !== null && r !== null && Math.max(l, r) > 0) {
        lsi = parseFloat(((Math.min(l, r) / Math.max(l, r)) * 100).toFixed(1));
      } else {
        lsi = parseNum(test.slCmjHeightLsi ?? test.lsi_sl_cmj_height_calculated);
      }
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 105 };
    }

    // --- TEST 4: CMJ BILATERALE (CMJ_BILATERALE) ---
    case 'cmj_rsi_mod': {
      let rsi = parseNum(test.rsiCmj ?? test.rsi_cmj ?? test.rsi_mod);
      if (rsi === null) {
        const jh = parseNum(test.jumpHeight ?? test.jump_height_cm ?? test.altezza_salto);
        const ct = parseNum(test.contractionTime ?? test.contraction_time_ms ?? test.tempo_contrazione);
        if (jh !== null && ct !== null && ct > 0) {
          rsi = parseFloat(((jh / 100) / (ct / 1000)).toFixed(2));
        }
      }
      if (rsi === null) return null;
      return { isDual: false, single: rsi, unit: 'm/s', decimals: 2, yMin: 0, yMax: 1.0 };
    }
    case 'cmj_jump_height': {
      const jh = parseNum(test.jumpHeight ?? test.jump_height_cm ?? test.altezza_salto);
      if (jh === null) return null;
      return { isDual: false, single: jh, unit: 'cm', decimals: 1, yMin: 0, yMax: 60 };
    }
    case 'cmj_conc_impulse': {
      const l = parseNum(test.concImpulseSX ?? test.conc_impulse_sx);
      const r = parseNum(test.concImpulseDX ?? test.conc_impulse_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 180 };
    }
    case 'cmj_peak_power_bm': {
      // Peak Power / BM nel database/tabella è già registrato direttamente in W/kg (es. 41.4, 44.2)
      const pp = parseNum(test.peakPower ?? test.peak_power_w ?? test.potenza_picco);
      if (pp === null) return null;
      return { isDual: false, single: parseFloat(pp.toFixed(1)), unit: 'W/kg', decimals: 1, yMin: 20, yMax: 80 };
    }
    case 'cmj_contraction_time': {
      const ct = parseNum(test.contractionTime ?? test.contraction_time_ms ?? test.tempo_contrazione);
      if (ct === null) return null;
      return { isDual: false, single: ct, unit: 'ms', decimals: 0, yMin: 300, yMax: 1100 };
    }
    case 'cmj_rfd_braking': {
      const rfd = parseNum(test.eccBrakingRfd ?? test.ecc_braking_rfd ?? test.eccentric_braking_rfd);
      if (rfd === null) return null;
      return { isDual: false, single: rfd, unit: 'N/s', decimals: 0, yMin: 0, yMax: 12000 };
    }

    // --- TEST 5: ISO PUSH QUADRICIPITE (ISO_QUAD) ---
    case 'quad_max_force_lr': {
      const l = parseNum(test.quadSano ?? test.iso_leg_ext_sx ?? test.legExtSX);
      const r = parseNum(test.quadOp ?? test.iso_leg_ext_dx ?? test.legExtDX);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N', decimals: 0, yMin: 0, yMax: 1000 };
    }
    case 'quad_force_rel': {
      const l = parseNum(test.quadSano ?? test.iso_leg_ext_sx ?? test.legExtSX);
      const r = parseNum(test.quadOp ?? test.iso_leg_ext_dx ?? test.legExtDX);
      if (l === null && r === null) return null;
      return {
        isDual: true,
        left: l !== null ? parseFloat((l / bm).toFixed(2)) : null,
        right: r !== null ? parseFloat((r / bm).toFixed(2)) : null,
        unit: 'N/kg',
        decimals: 2,
        yMin: 0,
        yMax: 14
      };
    }
    case 'quad_rfd_100': {
      const l =
        parseNum(test.rfd100SX ?? test.rfd_100_sx ?? test.quadRfd100SX ?? test.quad_rfd_100_sx) ??
        extractCustomRfdSide(test, ['ISO_PUSH_LEG_EXT', 'ISO_EXT'], 'SX');
      const r =
        parseNum(test.rfd100DX ?? test.rfd_100_dx ?? test.quadRfd100DX ?? test.quad_rfd_100_dx) ??
        extractCustomRfdSide(test, ['ISO_PUSH_LEG_EXT', 'ISO_EXT'], 'DX');
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N/s', decimals: 0, yMin: 0, yMax: 6000 };
    }
    case 'quad_lsi_pct': {
      const l = parseNum(test.quadSano ?? test.iso_leg_ext_sx ?? test.legExtSX);
      const r = parseNum(test.quadOp ?? test.iso_leg_ext_dx ?? test.legExtDX);
      let lsi = null;
      if (l !== null && r !== null && Math.max(l, r) > 0) {
        lsi = parseFloat(((Math.min(l, r) / Math.max(l, r)) * 100).toFixed(1));
      } else {
        lsi = parseNum(test.lsiQuad ?? test.lsi_quad_calculated);
      }
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 105 };
    }

    // --- TEST 6: ISO PUSH LEG CURL (ISO_CURL) ---
    case 'flex_max_force_lr': {
      const l = parseNum(test.flexSano ?? test.iso_leg_curl_sx ?? test.legCurlSX);
      const r = parseNum(test.flexOp ?? test.iso_leg_curl_dx ?? test.legCurlDX);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N', decimals: 0, yMin: 0, yMax: 500 };
    }
    case 'flex_force_rel': {
      const l = parseNum(test.flexSano ?? test.iso_leg_curl_sx ?? test.legCurlSX);
      const r = parseNum(test.flexOp ?? test.iso_leg_curl_dx ?? test.legCurlDX);
      if (l === null && r === null) return null;
      return {
        isDual: true,
        left: l !== null ? parseFloat((l / bm).toFixed(2)) : null,
        right: r !== null ? parseFloat((r / bm).toFixed(2)) : null,
        unit: 'N/kg',
        decimals: 2,
        yMin: 0,
        yMax: 8
      };
    }
    case 'flex_lsi_pct': {
      const l = parseNum(test.flexSano ?? test.iso_leg_curl_sx ?? test.legCurlSX);
      const r = parseNum(test.flexOp ?? test.iso_leg_curl_dx ?? test.legCurlDX);
      let lsi = null;
      if (l !== null && r !== null && Math.max(l, r) > 0) {
        lsi = parseFloat(((Math.min(l, r) / Math.max(l, r)) * 100).toFixed(1));
      } else {
        lsi = parseNum(test.lsiFlex ?? test.lsi_curl_calculated);
      }
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 105 };
    }
    case 'hq_ratio_pct': {
      const fOp = parseNum(test.flexOp ?? test.iso_leg_curl_dx ?? test.legCurlDX);
      const qOp = parseNum(test.quadOp ?? test.iso_leg_ext_dx ?? test.legExtDX);
      const fSano = parseNum(test.flexSano ?? test.iso_leg_curl_sx ?? test.legCurlSX);
      const qSano = parseNum(test.quadSano ?? test.iso_leg_ext_sx ?? test.legExtSX);
      const lRatio = fSano !== null && qSano !== null && qSano > 0 ? parseFloat(((fSano / qSano) * 100).toFixed(1)) : null;
      const rRatio = fOp !== null && qOp !== null && qOp > 0 ? parseFloat(((fOp / qOp) * 100).toFixed(1)) : null;
      if (lRatio === null && rRatio === null) return null;
      return { isDual: true, left: lRatio, right: rRatio, unit: '%', decimals: 1, yMin: 30, yMax: 90 };
    }

    // --- TEST 7: IMTP & HOP TEST (IMTP_HOP) ---
    case 'imtp_peak_force': {
      const f = parseNum(test.imtpForce ?? test.imtp_peak_force);
      if (f === null) return null;
      return { isDual: false, single: f, unit: 'N', decimals: 0, yMin: 1000, yMax: 4000 };
    }
    case 'imtp_force_rel': {
      const f = parseNum(test.imtpForce ?? test.imtp_peak_force);
      if (f === null) return null;
      return { isDual: false, single: parseFloat((f / bm).toFixed(1)), unit: 'N/kg', decimals: 1, yMin: 15, yMax: 55 };
    }
    case 'single_hop_lsi': {
      let sh = parseNum(test.lsiSingleHop ?? test.lsi_single_hop);
      if (sh === null) {
        const l = parseNum(test.singleHopSX ?? test.single_hop_sx);
        const r = parseNum(test.singleHopDX ?? test.single_hop_dx);
        if (l !== null && r !== null && Math.max(l, r) > 0) {
          sh = parseFloat(((Math.min(l, r) / Math.max(l, r)) * 100).toFixed(1));
        }
      }
      if (sh === null) return null;
      return { isDual: false, single: sh, unit: '%', decimals: 1, yMin: 50, yMax: 105 };
    }
    case 'triple_hop_lsi': {
      let th = parseNum(test.lsiTripleHop ?? test.lsi_triple_hop);
      if (th === null) {
        const l = parseNum(test.tripleHopSX ?? test.triple_hop_sx);
        const r = parseNum(test.tripleHopDX ?? test.triple_hop_dx);
        if (l !== null && r !== null && Math.max(l, r) > 0) {
          th = parseFloat(((Math.min(l, r) / Math.max(l, r)) * 100).toFixed(1));
        }
      }
      if (th === null) return null;
      return { isDual: false, single: th, unit: '%', decimals: 1, yMin: 50, yMax: 105 };
    }

    default:
      return null;
  }
}

export function hasRecordedDataForTestType(testTypeId, tests = [], bodyMassKg = 75) {
  const cat = getTestCategoryById(testTypeId);
  if (!Array.isArray(tests) || tests.length === 0) return false;
  return tests.some((t) =>
    cat.metrics.some((m) => extractParamFromSingleTest(t, m.id, bodyMassKg, testTypeId) !== null)
  );
}

/**
 * Risolve i dati reali per una scheda ordinando tutte le sessioni valide in ordine
 * CRONOLOGICO CRESCENTE e selezionando rigorosamente l'ULTIMA sessione valida
 * (`latestSession = validSessions[validSessions.length - 1]`) per il riepilogo a sinistra
 * (LEFT SX, RIGHT DX, Asym. %) e il delta % rispetto alla penultima rilevazione.
 */
function resolveCardMetricData(
  paramId,
  selectedTest,
  allSortedTests,
  bodyMassKg = 75,
  limbMode = 'BOTH',
  expectedTestType = null,
  operatedSide = 'DX'
) {
  const sortedTests = sortTestsByDate(Array.isArray(allSortedTests) ? allSortedTests : []);
  const resolvedParamId = PARAM_LEGACY_ALIAS[paramId] || paramId;
  const dummyUnits = {
    sl_dj_rsi: 'm/s',
    sl_dj_ct: 'ms',
    sl_dj_height: 'cm',
    sl_dj_lsi_rsi: '%',
    dj_landing_force: 'N',
    dj_rsi_mod: 'm/s',
    dj_contact_time: 'ms',
    sl_cmj_height: 'cm',
    sl_cmj_power: 'W',
    sl_cmj_ecc_impulse: 'N·s',
    sl_cmj_lsi_height: '%',
    cmj_rsi_mod: 'm/s',
    cmj_jump_height: 'cm',
    cmj_conc_impulse: 'N·s',
    cmj_peak_power_bm: 'W/kg',
    cmj_rfd_braking: 'N/s',
    quad_max_force_lr: 'N',
    quad_force_rel: 'N/kg',
    quad_rfd_100: 'N/s',
    quad_lsi_pct: '%',
    flex_max_force_lr: 'N',
    flex_force_rel: 'N/kg',
    flex_lsi_pct: '%',
    hq_ratio_pct: '%',
    imtp_peak_force: 'N',
    imtp_force_rel: 'N/kg',
    single_hop_lsi: '%',
    triple_hop_lsi: '%'
  };

  if (sortedTests.length === 0) {
    return {
      hasData: false,
      isDual: false,
      limbMode,
      leftFormatted: 'N/D',
      rightFormatted: 'N/D',
      unit: dummyUnits[resolvedParamId] || '',
      leftChange: null,
      rightChange: null,
      lsiSummary: null,
      sourceDate: null,
      isHistoricalFallback: false,
      series: [],
      yMin: 0,
      yMax: 100
    };
  }

  // 1. Filtra rigorosamente le sessioni valide per (testType + paramId) rispettando limbMode
  const validSessions = [];
  sortedTests.forEach((t, idx) => {
    const extracted = extractParamFromSingleTest(t, resolvedParamId, bodyMassKg, expectedTestType);
    if (!extracted) return;

    if (extracted.isDual) {
      if (limbMode === 'SX' && (extracted.left === null || extracted.left === undefined)) return;
      if (limbMode === 'DX' && (extracted.right === null || extracted.right === undefined)) return;
    }

    validSessions.push({
      testIdx: idx,
      testId: t.id,
      data_valutazione: t.data_valutazione || null,
      date: t.date || t.data_valutazione || `Test #${idx + 1}`,
      label: t.session_name || t.label || `Test #${idx + 1}`,
      ...extracted
    });
  });

  if (validSessions.length === 0) {
    return resolveCardMetricData(
      resolvedParamId,
      null,
      [],
      bodyMassKg,
      limbMode,
      expectedTestType,
      operatedSide
    );
  }

  // 2. Seleziona rigorosamente l'ULTIMO elemento cronologico per il riepilogo a sinistra
  const latestSession = validSessions[validSessions.length - 1];
  const prevEntry = validSessions.length > 1 ? validSessions[validSessions.length - 2] : null;
  const newestOverallTest = sortedTests[sortedTests.length - 1];

  if (latestSession.isDual) {
    const activeLimbMode = limbMode === 'SX' || limbMode === 'DX' ? limbMode : 'BOTH';
    const leftChange = prevEntry ? calcDeltaPct(latestSession.left, prevEntry.left) : null;
    const rightChange = prevEntry ? calcDeltaPct(latestSession.right, prevEntry.right) : null;
    const lsiSummary =
      activeLimbMode === 'BOTH'
        ? calcClinicalLsiSummary(latestSession.left, latestSession.right, operatedSide)
        : null;

    return {
      hasData: true,
      isDual: true,
      limbMode: activeLimbMode,
      leftFormatted: formatNum(latestSession.left, latestSession.decimals),
      rightFormatted: formatNum(latestSession.right, latestSession.decimals),
      unit: latestSession.unit,
      leftChange,
      rightChange,
      lsiSummary,
      sourceDate: latestSession.date,
      isHistoricalFallback:
        newestOverallTest && String(latestSession.testId) !== String(newestOverallTest.id),
      series: validSessions,
      yMin: latestSession.yMin,
      yMax: latestSession.yMax,
      decimals: latestSession.decimals
    };
  } else {
    const singleChange = prevEntry ? calcDeltaPct(latestSession.single, prevEntry.single) : null;
    return {
      hasData: true,
      isDual: false,
      limbMode: 'BOTH',
      leftFormatted: formatNum(latestSession.single, latestSession.decimals),
      rightFormatted: null,
      unit: latestSession.unit,
      leftChange: singleChange,
      rightChange: null,
      lsiSummary: null,
      sourceDate: latestSession.date,
      isHistoricalFallback:
        newestOverallTest && String(latestSession.testId) !== String(newestOverallTest.id),
      series: validSessions,
      yMin: latestSession.yMin,
      yMax: latestSession.yMax,
      decimals: latestSession.decimals
    };
  }
}

function formatShortDateDDMM(entry, idx) {
  const iso = entry?.data_valutazione;
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}`;
  }
  const dStr = entry?.date;
  if (typeof dStr === 'string' && dStr.includes('/')) {
    const parts = dStr.split('→')[0].trim().split('/');
    if (parts.length >= 2) {
      return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}`;
    }
  }
  return `T${idx + 1}`;
}

function resolveMultiMetricCardData(
  paramIds = [],
  selectedTest,
  allSortedTests,
  bodyMassKg = 75,
  limbMode = 'BOTH',
  expectedTestType = null,
  operatedSide = 'DX'
) {
  const sortedTests = sortTestsByDate(Array.isArray(allSortedTests) ? allSortedTests : []);
  const ids =
    Array.isArray(paramIds) && paramIds.length > 0
      ? paramIds.slice(0, 3)
      : ['quad_max_force_lr'];

  const perMetric = ids.map((pid, slotIdx) => {
    const meta = getMetricMeta(expectedTestType, pid);
    const resolved = resolveCardMetricData(
      pid,
      selectedTest,
      sortedTests,
      bodyMassKg,
      meta?.supportsLimb ? limbMode : 'BOTH',
      expectedTestType,
      operatedSide
    );
    return {
      paramId: pid,
      label: meta?.label || pid,
      supportsLimb: Boolean(meta?.supportsLimb),
      palette: MULTI_METRIC_PALETTE[slotIdx] || MULTI_METRIC_PALETTE[0],
      slotIdx,
      ...resolved
    };
  });

  // Costruisce una timeline cronologica unificata contenente tutte le valutazioni valide tra le metriche attive
  const timelineMap = new Map();
  perMetric.forEach((m) => {
    m.series.forEach((entry) => {
      const tKey = String(entry.testId || `${entry.date}-${entry.testIdx}`);
      if (!timelineMap.has(tKey)) {
        timelineMap.set(tKey, {
          testId: entry.testId,
          testIdx: entry.testIdx,
          data_valutazione: entry.data_valutazione,
          date: entry.date,
          label: entry.label
        });
      }
    });
  });

  const timeline = Array.from(timelineMap.values()).sort((a, b) => a.testIdx - b.testIdx);
  const anyHasData = perMetric.some((m) => m.hasData && m.series.length > 0);
  const anyIsHistoricalFallback =
    anyHasData && perMetric.some((m) => m.hasData && m.isHistoricalFallback);
  const latestSourceDate =
    perMetric.find((m) => m.hasData && m.sourceDate)?.sourceDate || null;

  return {
    metrics: perMetric,
    timeline,
    hasData: anyHasData,
    isHistoricalFallback: anyIsHistoricalFallback,
    sourceDate: latestSourceDate,
    limbMode,
    operatedSide: operatedSide === 'SX' ? 'SX' : 'DX'
  };
}

// ============================================================================
// 4. MICRO-GRAFICO SVG MULTI-METRICA CON SCALE Y INDIPENDENTI (15%-85% ALTEZZA)
// ============================================================================
function CardTrendChartSvg({ multiMetricData, metricData, operatedSide = 'DX' }) {
  // Supporta sia la nuova prop `multiMetricData` che eventuale singolo `metricData`
  const resolvedMulti = useMemo(() => {
    if (multiMetricData) return multiMetricData;
    if (!metricData) {
      return { metrics: [], timeline: [], hasData: false, limbMode: 'BOTH', operatedSide };
    }
    const tl = (metricData.series || []).map((s, idx) => ({
      testId: s.testId || `t-${idx}`,
      testIdx: s.testIdx ?? idx,
      data_valutazione: s.data_valutazione,
      date: s.date,
      label: s.label
    }));
    return {
      metrics: [
        {
          paramId: 'single',
          label: metricData.label || 'Metrica',
          palette: MULTI_METRIC_PALETTE[0],
          slotIdx: 0,
          ...metricData
        }
      ],
      timeline: tl,
      hasData: metricData.hasData,
      limbMode: metricData.limbMode || 'BOTH',
      operatedSide
    };
  }, [multiMetricData, metricData, operatedSide]);

  const {
    metrics = [],
    timeline = [],
    hasData,
    limbMode = 'BOTH',
    operatedSide: activeOperatedSide = operatedSide
  } = resolvedMulti;

  const opSide = activeOperatedSide === 'SX' ? 'SX' : 'DX';
  const showRightAxis =
    metrics.filter((m) => m.hasData && m.series?.length > 0).length === 2 &&
    !metrics.some((m) => m.isDual);

  const width = 280;
  const height = 108;
  const margin = {
    top: 16,
    right: showRightAxis ? 28 : 18,
    left: 26,
    bottom: 20
  };

  if (!hasData || timeline.length === 0) {
    return (
      <div className="relative w-full h-[96px] bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-1.5 flex flex-col items-center justify-center text-center font-sans">
        <span className="text-[8.5px] font-bold text-slate-400 leading-tight">
          Nessun dato registrato
        </span>
        <span className="text-[7px] text-slate-400 leading-tight">Batteria Test</span>
      </div>
    );
  }

  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const getX = (i, total) =>
    total > 1 ? margin.left + (i / (total - 1)) * plotW : margin.left + plotW / 2;

  // Mappa indice timeline per Lookup rapido O(1)
  const timelineIndexByKey = new Map();
  timeline.forEach((t, i) => {
    timelineIndexByKey.set(String(t.testId || `${t.date}-${t.testIdx}`), i);
  });

  // Costruisce le linee da tracciare (ogni metrica normalizzata su scala indipendente)
  const lines = [];
  const axisRanges = [];
  const laneBounds = showRightAxis
    ? [
        [0.14, 0.72],
        [0.28, 0.86]
      ]
    : [
        [0.15, 0.85],
        [0.22, 0.78],
        [0.29, 0.71]
      ];

  metrics.forEach((m, metricSlotIdx) => {
    if (!m.hasData || !m.series || m.series.length === 0) return;

    const activeLimb = m.isDual ? (limbMode === 'SX' || limbMode === 'DX' ? limbMode : 'BOTH') : 'BOTH';
    const showLeft = m.isDual && (activeLimb === 'BOTH' || activeLimb === 'SX');
    const showRight = m.isDual && (activeLimb === 'BOTH' || activeLimb === 'DX');

    // Calcola dominio [min, max] proprio ESCLUSIVAMENTE per questa metrica
    const rawVals = [];
    m.series.forEach((s) => {
      if (m.isDual) {
        if (showLeft && s.left !== null && s.left !== undefined) rawVals.push(s.left);
        if (showRight && s.right !== null && s.right !== undefined) rawVals.push(s.right);
      } else if (s.single !== null && s.single !== undefined) {
        rawVals.push(s.single);
      }
    });

    if (rawVals.length === 0) return;
    const rawMin = Math.min(...rawVals);
    const rawMax = Math.max(...rawVals);
    const rawSpan = rawMax - rawMin;
    const pad = rawSpan > 0 ? rawSpan * 0.1 : Math.max(Math.abs(rawMin) * 0.1, 1);
    const sMin = rawMin - pad;
    const sMax = rawMax + pad;
    const valSpan = sMax - sMin;

    const [topFrac, botFrac] =
      metrics.length > 1
        ? laneBounds[metricSlotIdx % laneBounds.length]
        : [0.15, 0.85];

    axisRanges.push({
      slotIdx: metricSlotIdx,
      min: rawMin,
      max: rawMax,
      decimals: m.decimals ?? 1,
      unit: m.unit || '',
      topY: margin.top + plotH * topFrac,
      botY: margin.top + plotH * botFrac,
      stroke: m.isDual ? '#0284c7' : m.palette.stroke,
      labelFill: m.isDual ? '#0369a1' : m.palette.labelFill
    });

    // Normalizza indipendentemente ciascuna serie tra topFrac e botFrac
    const normalizeY = (val, fallbackLaneIdx = 0) => {
      if (valSpan > 0) {
        const ratio = (val - sMin) / valSpan; // 0..1
        return margin.top + plotH * (botFrac - ratio * (botFrac - topFrac));
      }
      const basePos =
        metrics.length === 1 && !m.isDual ? 0.5 : 0.32 + (fallbackLaneIdx % 3) * 0.17;
      return margin.top + plotH * basePos;
    };

    if (m.isDual) {
      const isLeftOperated = opSide === 'SX';
      const isRightOperated = opSide === 'DX';

      if (showLeft) {
        const pts = m.series
          .map((s) => {
            if (s.left === null || s.left === undefined) return null;
            const tKey = String(s.testId || `${s.date}-${s.testIdx}`);
            const tIdx = timelineIndexByKey.get(tKey);
            if (tIdx === undefined) return null;
            return {
              x: getX(tIdx, timeline.length),
              y: normalizeY(s.left, lines.length),
              val: s.left
            };
          })
          .filter(Boolean);

        if (pts.length > 0) {
          const shortPrefix = metrics.length === 1 ? '' : `${m.label.split('(')[0].trim()} `;
          lines.push({
            key: `${m.paramId}-sx`,
            legendLabel: `${shortPrefix}SX ${isLeftOperated ? '(Op.)' : '(Sano)'}`.trim(),
            stroke: isLeftOperated ? '#0284c7' : '#64748b',
            labelFill: isLeftOperated ? '#0369a1' : '#475569',
            dotClass: isLeftOperated ? 'bg-sky-600' : 'bg-slate-500',
            decimals: m.decimals ?? 1,
            unit: m.unit || '',
            dy: isLeftOperated ? -8 : 11,
            points: pts
          });
        }
      }

      if (showRight) {
        const pts = m.series
          .map((s) => {
            if (s.right === null || s.right === undefined) return null;
            const tKey = String(s.testId || `${s.date}-${s.testIdx}`);
            const tIdx = timelineIndexByKey.get(tKey);
            if (tIdx === undefined) return null;
            return {
              x: getX(tIdx, timeline.length),
              y: normalizeY(s.right, lines.length),
              val: s.right
            };
          })
          .filter(Boolean);

        if (pts.length > 0) {
          const shortPrefix = metrics.length === 1 ? '' : `${m.label.split('(')[0].trim()} `;
          lines.push({
            key: `${m.paramId}-dx`,
            legendLabel: `${shortPrefix}DX ${isRightOperated ? '(Op.)' : '(Sano)'}`.trim(),
            stroke: isRightOperated ? '#0284c7' : '#64748b',
            labelFill: isRightOperated ? '#0369a1' : '#475569',
            dotClass: isRightOperated ? 'bg-sky-600' : 'bg-slate-500',
            decimals: m.decimals ?? 1,
            unit: m.unit || '',
            dy: showLeft ? (isRightOperated ? -8 : 11) : -8,
            points: pts
          });
        }
      }
    } else {
      const lineSlot = lines.length;
      const pts = m.series
        .map((s) => {
          if (s.single === null || s.single === undefined) return null;
          const tKey = String(s.testId || `${s.date}-${s.testIdx}`);
          const tIdx = timelineIndexByKey.get(tKey);
          if (tIdx === undefined) return null;
          return {
            x: getX(tIdx, timeline.length),
            y: normalizeY(s.single, lineSlot),
            val: s.single
          };
        })
        .filter(Boolean);

      if (pts.length > 0) {
        lines.push({
          key: m.paramId,
          legendLabel: m.label,
          stroke: m.palette.stroke,
          labelFill: m.palette.labelFill,
          dotClass: m.palette.dotClass,
          decimals: m.decimals ?? 1,
          unit: m.unit || '',
          dy: lineSlot % 2 === 0 ? -8 : 11,
          points: pts
        });
      }
    }
  });

  // Evita rigorosamente sovrapposizioni tra etichette numeriche, punti e assi
  const allPoints = lines.flatMap((l) => l.points);
  const placedLabels = [];
  const minLabelY = 10;
  const maxLabelY = height - margin.bottom - 3;

  lines.forEach((line) => {
    line.points = line.points.map((pt) => {
      const baseDy = line.dy;
      const altDy = baseDy < 0 ? 11 : -8;
      const candidates = [
        { dx: 0, dy: baseDy },
        { dx: 0, dy: altDy },
        { dx: 0, dy: baseDy < 0 ? -13 : 15 },
        { dx: 0, dy: altDy < 0 ? -13 : 15 },
        { dx: -11, dy: baseDy },
        { dx: 11, dy: baseDy },
        { dx: -11, dy: altDy },
        { dx: 11, dy: altDy }
      ];

      let chosen = candidates[0];
      for (const cand of candidates) {
        const lx = pt.x + cand.dx;
        const ly = pt.y + cand.dy;
        if (ly < minLabelY || ly > maxLabelY) continue;
        const hitsLabel = placedLabels.some(
          (prev) => Math.abs(prev.x - lx) < 23 && Math.abs(prev.y - ly) < 10.5
        );
        const hitsOtherDot = allPoints.some(
          (other) =>
            (Math.abs(other.x - pt.x) > 0.5 || Math.abs(other.y - pt.y) > 0.5) &&
            Math.abs(other.x - lx) < 15 &&
            Math.abs(other.y - (ly - 3)) < 8.5
        );
        if (!hitsLabel && !hitsOtherDot) {
          chosen = cand;
          break;
        }
      }
      const finalY = Math.max(minLabelY, Math.min(maxLabelY, pt.y + chosen.dy));
      const finalX = pt.x + chosen.dx;
      placedLabels.push({ x: finalX, y: finalY });
      return { ...pt, ptDx: chosen.dx, ptDy: finalY - pt.y };
    });
  });

  const leftAxis = axisRanges[0] || null;
  const rightAxis = showRightAxis ? axisRanges[1] || null : null;
  const gridRatios = [0.15, 0.5, 0.85];

  return (
    <div className="relative w-full bg-[#f8fafc] print:bg-white border border-slate-200 rounded-lg px-1.5 pt-1 pb-0.5 font-sans">
      {/* Legenda Compatta Color-Coded in cima all'area grafico */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-0.5 mb-0.5 leading-none">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {lines.map((line) => (
            <span
              key={`leg-${line.key}`}
              className="inline-flex items-center gap-1 text-[6.8px] font-extrabold"
              style={{ color: line.labelFill }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full inline-block shrink-0"
                style={{ backgroundColor: line.stroke }}
              />
              <span>{line.legendLabel}</span>
            </span>
          ))}
        </div>
        <span className="text-[6.5px] font-mono font-bold text-slate-500 shrink-0">
          {timeline.length} val.
        </span>
      </div>

      <svg
        width="100%"
        height="94"
        viewBox={`0 0 ${width} ${height}`}
        className="overflow-visible block"
      >
        {/* Griglia Orizzontale Normalizzata (15% - 50% - 85%) */}
        {gridRatios.map((r, idx) => {
          const yPos = margin.top + plotH * r;
          return (
            <line
              key={idx}
              x1={margin.left}
              y1={yPos}
              x2={width - margin.right}
              y2={yPos}
              stroke="#e2e8f0"
              strokeWidth="0.7"
              strokeDasharray="2 2"
            />
          );
        })}

        {/* Asse Y Sinistro (e Asse Y Destro in caso di Doppio Asse es. Drop Jump RSI vs GCT) */}
        {leftAxis && (
          <g className="font-mono">
            <line
              x1={margin.left}
              y1={margin.top}
              x2={margin.left}
              y2={height - margin.bottom}
              stroke="#cbd5e1"
              strokeWidth="0.7"
            />
            <text
              x={margin.left - 3}
              y={leftAxis.topY + 2}
              textAnchor="end"
              fontSize="6.5"
              fill={leftAxis.labelFill}
              fontWeight="700"
            >
              {formatNum(leftAxis.max, leftAxis.decimals)}
            </text>
            <text
              x={margin.left - 3}
              y={leftAxis.botY + 2}
              textAnchor="end"
              fontSize="6.5"
              fill={leftAxis.labelFill}
              fontWeight="700"
            >
              {formatNum(leftAxis.min, leftAxis.decimals)}
            </text>
          </g>
        )}

        {rightAxis && (
          <g className="font-mono">
            <line
              x1={width - margin.right}
              y1={margin.top}
              x2={width - margin.right}
              y2={height - margin.bottom}
              stroke="#cbd5e1"
              strokeWidth="0.7"
            />
            <text
              x={width - margin.right + 3}
              y={rightAxis.topY + 2}
              textAnchor="start"
              fontSize="6.5"
              fill={rightAxis.labelFill}
              fontWeight="700"
            >
              {formatNum(rightAxis.max, rightAxis.decimals)}
            </text>
            <text
              x={width - margin.right + 3}
              y={rightAxis.botY + 2}
              textAnchor="start"
              fontSize="6.5"
              fill={rightAxis.labelFill}
              fontWeight="700"
            >
              {formatNum(rightAxis.min, rightAxis.decimals)}
            </text>
          </g>
        )}

        {/* Linea Asse X & Tick Date (DD/MM) */}
        <line
          x1={margin.left}
          y1={height - margin.bottom}
          x2={width - margin.right}
          y2={height - margin.bottom}
          stroke="#cbd5e1"
          strokeWidth="0.8"
        />
        {timeline.map((entry, i) => {
          const xPos = getX(i, timeline.length);
          const shortDate = formatShortDateDDMM(entry, i);
          return (
            <g key={`x-tick-${entry.testId || i}`}>
              <line
                x1={xPos}
                y1={height - margin.bottom}
                x2={xPos}
                y2={height - margin.bottom + 3}
                stroke="#94a3b8"
                strokeWidth="0.8"
              />
              <text
                x={xPos}
                y={height - 5}
                textAnchor="middle"
                fontSize="7"
                fill="#64748b"
                fontWeight="700"
                className="font-mono"
              >
                {shortDate}
              </text>
            </g>
          );
        })}

        {/* Curve Indipendenti + Dots (r=3.3) + Valori Reali Statici */}
        {lines.map((line) => {
          const polyPoints = line.points.map((p) => `${p.x},${p.y}`).join(' ');
          return (
            <g key={`series-${line.key}`}>
              {line.points.length > 1 && (
                <polyline
                  fill="none"
                  stroke={line.stroke}
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={polyPoints}
                />
              )}
              {line.points.map((p, idx) => (
                <g key={`${line.key}-pt-${idx}`}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={3.2}
                    fill={line.stroke}
                    stroke="#ffffff"
                    strokeWidth="1"
                  />
                  <text
                    x={p.x + (p.ptDx ?? 0)}
                    y={p.y}
                    dy={p.ptDy ?? line.dy}
                    textAnchor="middle"
                    fill={line.labelFill}
                    className="text-[8.5px] font-bold select-none"
                  >
                    {formatNum(p.val, line.decimals)}
                  </text>
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ============================================================================
// 5. SCHEDA METRICA IN STILE VALD / FORCEDECKS CON CONTROLLI DI ORDINAMENTO
// ============================================================================
const ICON_BY_KEY = {
  TrendingDown,
  Footprints,
  Zap,
  Activity
};

function ValdMetricCard({
  card,
  index,
  totalBlocks,
  tests,
  selectedTest,
  bodyMassKg,
  operatedSide = 'DX',
  testAvailabilityMap = {},
  onChangeTestType,
  onToggleParam,
  onChangeLimbMode,
  onMoveBlock,
  onToggleColSpan,
  onInsertNoteAfter,
  onRemoveCard,
  onDragStart,
  onDragOver,
  onDrop
}) {
  const activeTestType =
    card.testType || inferTestTypeFromParam(card.selectedParam, card.title);
  const activeCategory = getTestCategoryById(activeTestType);
  const opSide = operatedSide === 'SX' ? 'SX' : 'DX';

  const activeParams = useMemo(
    () =>
      normalizeSelectedParamsForTestType(
        activeTestType,
        card.selectedParams,
        card.selectedParam
      ),
    [activeTestType, card.selectedParams, card.selectedParam]
  );

  const anySupportsLimb = useMemo(
    () => activeParams.some((pid) => getMetricMeta(activeTestType, pid)?.supportsLimb),
    [activeTestType, activeParams]
  );

  const activeLimbMode = anySupportsLimb
    ? card.limbMode === 'SX' || card.limbMode === 'DX'
      ? card.limbMode
      : 'BOTH'
    : 'BOTH';

  const IconComp = card.icon || ICON_BY_KEY[card.iconKey || activeCategory.iconKey] || Activity;

  const orderedCategories = useMemo(() => {
    return [...REPORT_TEST_CATEGORIES].sort((a, b) => {
      const aHas = testAvailabilityMap[a.id] ? 1 : 0;
      const bHas = testAvailabilityMap[b.id] ? 1 : 0;
      return bHas - aHas;
    });
  }, [testAvailabilityMap]);

  const multiMetricData = useMemo(
    () =>
      resolveMultiMetricCardData(
        activeParams,
        selectedTest,
        tests,
        bodyMassKg,
        activeLimbMode,
        activeTestType,
        opSide
      ),
    [activeParams, selectedTest, tests, bodyMassKg, activeLimbMode, activeTestType, opSide]
  );

  const { metrics = [], sourceDate, isHistoricalFallback } = multiMetricData;

  const spanClass =
    card.colSpan === 2
      ? 'sm:col-span-2 print:col-span-2 print-col-span-2'
      : 'col-span-1 print-col-span-1';

  const displayTitle = card.title || activeCategory.label;

  return (
    <div
      draggable
      onDragStart={() => onDragStart && onDragStart(index)}
      onDragOver={(e) => onDragOver && onDragOver(e, index)}
      onDrop={() => onDrop && onDrop(index)}
      style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
      className={`print-report-card report-card-vald ${spanClass} bg-white print:bg-white print:text-black print:shadow-none border border-slate-200 print:border-slate-300 rounded-xl p-2.5 print:p-2 shadow-2xs space-y-1 flex flex-col justify-between break-inside-avoid text-slate-900 font-sans transition-all`}
    >
      {/* HEADER CARD: STEP 1 TEST SELECTOR + MULTI-METRIC TOGGLE PILLS (1-3) + LIMB TOGGLE */}
      <div className="flex items-start justify-between border-b border-slate-200 pb-1 gap-1.5">
        <div className="flex items-start gap-1.5 min-w-0 flex-1">
          <div
            className="p-0.5 rounded bg-slate-100 border border-slate-300 text-slate-700 shrink-0 cursor-grab no-print mt-0.5"
            title="Trascina per riordinare la scheda"
          >
            <GripVertical className="w-3 h-3" />
          </div>
          <div className="p-1 rounded-md bg-slate-50 print:bg-white border border-slate-200 text-slate-700 print:text-black shrink-0">
            <IconComp className="w-3.5 h-3.5 print:w-3 print:h-3" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            {/* STEP 1: SELECTOR TEST CLINICO + LIMB MODE */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={activeTestType}
                onChange={(e) => onChangeTestType && onChangeTestType(card.id, e.target.value)}
                title="Step 1: Seleziona il Test Clinico"
                className="bg-transparent hover:bg-slate-100 text-slate-900 text-[10.5px] font-black border border-transparent hover:border-slate-300 focus:border-cyan-600 rounded px-0.5 py-0 focus:outline-none cursor-pointer max-w-[230px] truncate no-print"
              >
                {orderedCategories.map((cat) => {
                  const hasData = Boolean(testAvailabilityMap[cat.id]);
                  return (
                    <option key={cat.id} value={cat.id}>
                      {hasData ? `✓ ${cat.label}` : `○ ${cat.label} (N/D)`}
                    </option>
                  );
                })}
              </select>

              <h4 className="hidden print-only-inline text-[10.5px] font-black text-slate-900 print:text-black leading-tight">
                {displayTitle}
              </h4>

              {anySupportsLimb && (
                <div
                  className="inline-flex items-center rounded border border-slate-300 bg-slate-100 p-0.2 no-print"
                  title="Scegli quale arto visualizzare"
                >
                  {[
                    { id: 'BOTH', label: 'Entrambe (SX + DX)', shortLabel: 'SX+DX' },
                    { id: 'SX', label: 'Solo SX', shortLabel: 'Solo SX' },
                    { id: 'DX', label: 'Solo DX', shortLabel: 'Solo DX' }
                  ].map((opt) => {
                    const isSel = activeLimbMode === opt.id;
                    const isOpBtn = opt.id === opSide;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeLimbMode && onChangeLimbMode(card.id, opt.id)}
                        title={opt.label}
                        className={`px-1 py-0.2 rounded text-[7px] font-extrabold transition-colors cursor-pointer ${
                          isSel
                            ? opt.id === 'BOTH'
                              ? 'bg-slate-800 text-white'
                              : isOpBtn
                              ? 'bg-sky-600 text-white'
                              : 'bg-slate-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              )}

              {isHistoricalFallback && sourceDate && (
                <span
                  className="text-[6.5px] font-mono font-bold px-1 py-0.2 bg-amber-50 print:bg-white text-amber-800 print:text-black border border-amber-300 rounded"
                  title="Ultimo dato registrato cronologicamente"
                >
                  Dato del {sourceDate}
                </span>
              )}
            </div>

            {/* STEP 2: MULTI-METRIC TOGGLE PILLS (1-3 METRICHE SIMULTANEE) — NASCOSTI IN STAMPA */}
            <div className="flex flex-wrap items-center gap-1 no-print print:hidden">
              {activeCategory.metrics.map((m) => {
                const slotIdx = activeParams.indexOf(m.id);
                const isSelected = slotIdx !== -1;
                const palette = isSelected
                  ? MULTI_METRIC_PALETTE[slotIdx] || MULTI_METRIC_PALETTE[0]
                  : null;
                const isLockedLast = isSelected && activeParams.length <= 1;
                const isLockedMax = !isSelected && activeParams.length >= 3;

                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isLockedLast || isLockedMax}
                    onClick={() => onToggleParam && onToggleParam(card.id, m.id)}
                    title={
                      isLockedLast
                        ? 'Almeno 1 metrica deve restare attiva'
                        : isLockedMax
                        ? 'Massimo 3 metriche contemporanee: deseleziona una metrica per attivarne un’altra'
                        : isSelected
                        ? `Rimuovi ${m.label}`
                        : `Aggiungi ${m.label} al grafico (max 3)`
                    }
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[7px] font-extrabold border transition-all ${
                      isSelected
                        ? `${palette.pillActiveClass} ${
                            isLockedLast ? 'cursor-default' : 'cursor-pointer'
                          }`
                        : isLockedMax
                        ? 'bg-slate-50 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300 cursor-pointer'
                    }`}
                  >
                    {isSelected && (
                      <span className={`w-1.5 h-1.5 rounded-full ${palette.dotClass} shrink-0`} />
                    )}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* VERSIONE PULITA SOLO STAMPA A4 DELLE METRICHE ATTIVE */}
            <div className="hidden print-only-inline text-[7px] font-bold text-slate-700 print:text-black leading-tight">
              {activeParams
                .map((pid) => getMetricMeta(activeTestType, pid)?.label || pid)
                .join(' • ')}
              {anySupportsLimb && activeLimbMode !== 'BOTH'
                ? ` (${activeLimbMode === 'SX' ? 'Solo SX' : 'Solo DX'})`
                : ''}
            </div>
          </div>
        </div>

        {/* TOOLBAR RAPIDA ORDINAMENTO E INSERIMENTO NOTA (SOLO SCHERMO) */}
        <div className="flex items-center gap-0.5 no-print shrink-0">
          <button
            type="button"
            onClick={() => onMoveBlock && onMoveBlock(index, -1)}
            disabled={index === 0}
            title="Sposta Su"
            className="p-0.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-900 disabled:opacity-25 cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onMoveBlock && onMoveBlock(index, 1)}
            disabled={index === totalBlocks - 1}
            title="Sposta Giù"
            className="p-0.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-900 disabled:opacity-25 cursor-pointer"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onToggleColSpan && onToggleColSpan(card.id)}
            title={card.colSpan === 2 ? 'Riduci a 1 Colonna' : 'Espandi a 2 Colonne (Larghezza Intera)'}
            className="px-1 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[7px] font-bold cursor-pointer"
          >
            {card.colSpan === 2 ? '2Col' : '1Col'}
          </button>
          <button
            type="button"
            onClick={() => onInsertNoteAfter && onInsertNoteAfter(index)}
            title="Inserisci una Nota subito sotto questa scheda"
            className="px-1 py-0.5 rounded bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-300 font-bold text-[7px] flex items-center gap-0.5 cursor-pointer"
          >
            <Plus className="w-2.5 h-2.5" />
            <span>Nota</span>
          </button>
          {onRemoveCard && (
            <button
              type="button"
              onClick={() => onRemoveCard(card.id)}
              title="Rimuovi Scheda"
              className="text-slate-400 hover:text-rose-500 p-0.5 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* BODY CARD: COLOR-CODED LEFT SUMMARY STACK (1-3 METRICHE) vs GRAFICO MULTI-METRICA */}
      <div className="grid grid-cols-12 gap-2 items-center">
        <div className="col-span-5 space-y-1">
          {metrics.map((m) => {
            const isDual = Boolean(m.isDual);
            const showLeft = !isDual || activeLimbMode === 'BOTH' || activeLimbMode === 'SX';
            const showRight = isDual && (activeLimbMode === 'BOTH' || activeLimbMode === 'DX');
            const isCompact = metrics.length > 1;
            const isLeftOp = opSide === 'SX';
            const isRightOp = opSide === 'DX';

            return (
              <div
                key={`sum-${m.paramId}`}
                className={`rounded-md border border-slate-200 border-l-[3px] px-1.5 py-1 ${m.palette.boxClass}`}
              >
                <div className="flex items-center gap-1 leading-none mb-0.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${m.palette.dotClass}`}
                    style={{ backgroundColor: m.palette.stroke }}
                  />
                  <span
                    className="text-[7px] font-extrabold uppercase tracking-wide truncate"
                    style={{ color: m.palette.labelFill }}
                  >
                    {m.label}
                  </span>
                </div>

                {isDual ? (
                  <div className="space-y-0.5">
                    {showLeft && (
                      <div className="flex items-baseline justify-between gap-1 leading-tight flex-wrap">
                        <span
                          className={`text-[7px] font-extrabold uppercase ${
                            isLeftOp ? 'text-sky-700' : 'text-slate-500'
                          }`}
                        >
                          SX {isLeftOp ? '(Op.)' : '(Sano)'}
                        </span>
                        <strong
                          className={`${
                            isCompact ? 'text-[10px]' : 'text-xs'
                          } font-black text-slate-900 print:text-black`}
                        >
                          {m.leftFormatted}{' '}
                          {m.leftFormatted !== 'N/D' && (
                            <span className="text-[7px] font-bold text-slate-600">{m.unit}</span>
                          )}
                        </strong>
                        {m.leftChange && (
                          <span
                            className={`text-[6.2px] font-extrabold px-1 rounded border leading-tight ${
                              m.leftChange.startsWith('↓')
                                ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                                : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                            }`}
                          >
                            {m.leftChange}
                          </span>
                        )}
                      </div>
                    )}

                    {showRight && (
                      <div className="flex items-baseline justify-between gap-1 leading-tight flex-wrap">
                        <span
                          className={`text-[7px] font-extrabold uppercase ${
                            isRightOp ? 'text-sky-700' : 'text-slate-500'
                          }`}
                        >
                          DX {isRightOp ? '(Op.)' : '(Sano)'}
                        </span>
                        <strong
                          className={`${
                            isCompact ? 'text-[10px]' : 'text-xs'
                          } font-black text-slate-900 print:text-black`}
                        >
                          {m.rightFormatted}{' '}
                          {m.rightFormatted !== 'N/D' && (
                            <span className="text-[7px] font-bold text-slate-600">{m.unit}</span>
                          )}
                        </strong>
                        {m.rightChange && (
                          <span
                            className={`text-[6.2px] font-extrabold px-1 rounded border leading-tight ${
                              m.rightChange.startsWith('↓')
                                ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                                : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                            }`}
                          >
                            {m.rightChange}
                          </span>
                        )}
                      </div>
                    )}

                    {m.lsiSummary && activeLimbMode === 'BOTH' && (
                      <div className="pt-0.5 border-t border-slate-200/70 leading-tight">
                        <div
                          className={`text-[8px] font-black ${
                            m.lsiSummary.isTargetReached ? 'text-emerald-700' : 'text-sky-700'
                          } print:text-black`}
                        >
                          LSI: {m.lsiSummary.lsiFormatted}
                        </div>
                        <div className="text-[6.5px] font-bold text-slate-600 print:text-slate-700">
                          Deficit arto operato {m.lsiSummary.operatedSide}:{' '}
                          {m.lsiSummary.deficitFormatted}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-baseline justify-between gap-1 flex-wrap leading-tight">
                    <div
                      className={`${
                        isCompact ? 'text-[11px]' : 'text-sm'
                      } font-black text-slate-900 print:text-black tracking-tight`}
                    >
                      {m.leftFormatted}{' '}
                      {m.leftFormatted !== 'N/D' && (
                        <span className="text-[7.5px] font-bold text-slate-600">{m.unit}</span>
                      )}
                    </div>
                    {m.leftChange && (
                      <span
                        className={`inline-block text-[6.5px] font-extrabold px-1 rounded border leading-tight ${
                          m.leftChange.startsWith('↓')
                            ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                            : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                        }`}
                      >
                        {m.leftChange}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* MICRO-CHART MULTI-METRICA SVG CON SCALE Y INDIPENDENTI */}
        <div className="col-span-7">
          <CardTrendChartSvg
            multiMetricData={multiMetricData}
            activeLimbMode={activeLimbMode}
            operatedSide={opSide}
          />
        </div>
      </div>
    </div>
  );
}

// Costruisce la sequenza predefinita di blocchi completamente ordinabili per 1 singola pagina A4
function buildDefaultReportBlocks(initialFinalComment = '', operatedSide = 'DX') {
  const metricBlocks = DEFAULT_REPORT_CARDS.map((c) => {
    const normalizedParams = normalizeSelectedParamsForTestType(
      c.testType,
      c.selectedParams,
      c.selectedParam
    );
    return {
      id: c.id,
      type: 'metric',
      testType: c.testType,
      title: c.title,
      iconKey:
        c.icon === TrendingDown
          ? 'TrendingDown'
          : c.icon === Footprints
          ? 'Footprints'
          : c.icon === Zap
          ? 'Zap'
          : 'Activity',
      citationKey: c.citationKey,
      selectedParam: normalizedParams[0],
      selectedParams: normalizedParams,
      limbMode: c.limbMode || 'BOTH',
      colSpan: 1
    };
  });

  const resolvedNote =
    initialFinalComment && String(initialFinalComment).trim().length > 0
      ? initialFinalComment
      : DEFAULT_FINAL_COMMENT_TEXT;

  return [
    {
      id: 'block-ikdc',
      type: 'ikdc',
      title: 'Punteggio Questionario Soggettivo IKDC',
      colSpan: 2
    },
    ...metricBlocks,
    {
      id: 'block-checklist-default',
      type: 'checklist',
      title: 'Checklist Clinica & Validazione Ortopedica',
      items: createDefaultClinicalChecklistItems(),
      colSpan: 1
    },
    {
      id: 'block-workloads-default',
      type: 'workloads',
      title: 'Carichi di Lavoro — Strength & Conditioning',
      rows: createDefaultWorkloadRows(operatedSide),
      colSpan: 2
    },
    {
      id: 'block-final-comment',
      type: 'final_comment',
      title: 'Commento Finale & Conclusioni del Team',
      subtitle: 'Valutazione Funzionale & Indicazioni Operative',
      content: resolvedNote,
      colSpan: 2
    }
  ];
}

// Textarea auto-espandibile senza altezza fissa né scroll interno
function AutoResizeTextarea({ value, onChange, placeholder, className = '', minRows = 2 }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      style={{ height: 'auto', overflow: 'hidden' }}
      className={className}
    />
  );
}

// ============================================================================
// 5B. BLOCCHI AGGIUNTIVI: CHECKLIST CLINICA A 2 LIVELLI & TABELLA CARICHI S&C
// ============================================================================
function ReportChecklistBlock({
  block,
  index,
  totalBlocks,
  spanClass,
  onDragStart,
  onDragOver,
  onDrop,
  onUpdateField,
  onMoveBlock,
  onToggleColSpan,
  onRemoveBlock,
  onToggleItem,
  onUpdateItemText,
  onUpdateItemMeta,
  onAddItem,
  onRemoveItem
}) {
  const [newItemText, setNewItemText] = useState('');
  const items = Array.isArray(block.items) ? block.items : [];

  const handleSubmitNew = (e) => {
    e.preventDefault();
    if (!newItemText.trim()) return;
    onAddItem(block.id, newItemText);
    setNewItemText('');
  };

  return (
    <div
      draggable
      onDragStart={() => onDragStart && onDragStart(index)}
      onDragOver={(e) => onDragOver && onDragOver(e, index)}
      onDrop={() => onDrop && onDrop(index)}
      style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
      className={`print-report-section break-inside-avoid ${spanClass} p-2.5 print:p-2 bg-white print:bg-white text-slate-900 print:text-black border border-slate-200 print:border-slate-300 rounded-xl space-y-1.5 shadow-2xs print:shadow-none flex flex-col justify-between`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-1 gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab no-print shrink-0" />
          <CheckSquare className="w-3.5 h-3.5 text-sky-700 shrink-0" />
          <input
            type="text"
            value={block.title || ''}
            onChange={(e) => onUpdateField(block.id, 'title', e.target.value)}
            placeholder="Checklist Clinica & Validazione Ortopedica"
            className="font-extrabold text-slate-900 uppercase tracking-wider text-[8.5px] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-cyan-600 focus:outline-none w-full no-print"
          />
          <span className="hidden print-only-inline font-extrabold text-slate-900 print:text-black uppercase tracking-wider text-[8.5px]">
            {block.title || 'Checklist Clinica & Validazione Ortopedica'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[6.8px] font-bold px-1.5 py-0.5 rounded bg-sky-50 print:bg-white text-sky-800 print:text-black border border-sky-200 print:border-slate-300">
            Validazione 2 Livelli
          </span>
          <div className="flex items-center gap-0.5 no-print">
            <button
              type="button"
              onClick={() => onMoveBlock(index, -1)}
              disabled={index === 0}
              title="Sposta Su"
              className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25 cursor-pointer"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onMoveBlock(index, 1)}
              disabled={index === totalBlocks - 1}
              title="Sposta Giù"
              className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25 cursor-pointer"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onToggleColSpan(block.id)}
              title={block.colSpan === 2 ? 'Riduci a 1 Colonna' : 'Espandi a 2 Colonne'}
              className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-mono text-[7.5px] font-bold cursor-pointer"
            >
              {block.colSpan === 2 ? '2Col' : '1Col'}
            </button>
            <button
              type="button"
              onClick={() => onRemoveBlock(block.id)}
              title="Rimuovi blocco Checklist"
              className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Checklist a 2 Livelli: Validazione Medico-Ortopedica + Monitoraggio Funzionale del Team */}
      <div className="space-y-1.5 flex-1">
        {items.map((item) => {
          const isMedical = item.tier === 'medical';
          const statusLabel =
            item.status || (item.checked ? 'Completato' : isMedical ? 'In attesa di visita' : 'In corso');
          const statusPillClass = item.checked
            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 print:bg-white print:text-black print:border-slate-400'
            : isMedical
            ? 'bg-amber-50 text-amber-800 border-amber-300 print:bg-white print:text-black print:border-slate-400'
            : 'bg-sky-50 text-sky-800 border-sky-300 print:bg-white print:text-black print:border-slate-400';

          return (
            <div
              key={item.id}
              className={`rounded-lg border px-2 py-1.5 space-y-0.5 ${
                isMedical
                  ? 'bg-amber-50/40 border-amber-200 print:bg-white print:border-slate-300'
                  : 'bg-sky-50/40 border-sky-200 print:bg-white print:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div
                  role="checkbox"
                  aria-checked={Boolean(item.checked)}
                  onClick={() => onToggleItem(block.id, item.id)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer select-none"
                >
                  <div
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      item.checked
                        ? 'bg-emerald-600 border-emerald-600 text-white print:bg-emerald-700 print:border-emerald-700'
                        : 'bg-white border-slate-400 print:border-slate-600'
                    }`}
                  >
                    {item.checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </div>

                  {item.tierLabel ? (
                    <div className="flex items-center gap-1 flex-wrap min-w-0">
                      <span className="text-[8px] font-black text-slate-900 print:text-black leading-tight">
                        {item.tierLabel}
                      </span>
                      <input
                        type="text"
                        value={statusLabel}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateItemMeta && onUpdateItemMeta(block.id, item.id, 'status', e.target.value)
                        }
                        className={`text-[6.8px] font-extrabold px-1.5 py-0.2 rounded border focus:outline-none w-[95px] no-print ${statusPillClass}`}
                        title="Stato modificabile"
                      />
                      <span
                        className={`hidden print-only-inline text-[6.8px] font-extrabold px-1 py-0.2 rounded border ${statusPillClass}`}
                      >
                        ({statusLabel})
                      </span>
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveItem(block.id, item.id)}
                  title="Elimina voce"
                  className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer no-print shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              <div className={item.tierLabel ? 'pl-5' : ''}>
                <AutoResizeTextarea
                  minRows={1}
                  value={item.text}
                  onChange={(e) => onUpdateItemText(block.id, item.id, e.target.value)}
                  className="w-full bg-transparent text-[8px] italic text-slate-700 font-medium leading-snug focus:outline-none focus:border-b focus:border-cyan-500 resize-none no-print"
                />
                <div
                  style={{ height: 'auto', overflow: 'visible', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' }}
                  className="hidden print-only-block text-[8px] italic text-slate-800 print:text-black leading-snug"
                >
                  {item.text}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Form inline "+ Aggiungi voce" nascosto in stampa */}
      <form
        onSubmit={handleSubmitNew}
        className="flex items-center gap-1.5 pt-1 border-t border-slate-100 no-print print:hidden"
      >
        <input
          type="text"
          value={newItemText}
          onChange={(e) => setNewItemText(e.target.value)}
          placeholder="Nuovo criterio clinico..."
          className="flex-1 bg-slate-50 border border-slate-300 rounded-md px-2 py-0.5 text-[8px] text-slate-800 focus:border-cyan-500 focus:outline-none"
        />
        <button
          type="submit"
          className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[7.5px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Plus className="w-2.5 h-2.5" />
          <span>Aggiungi</span>
        </button>
      </form>
    </div>
  );
}

function ReportWorkloadsBlock({
  block,
  index,
  totalBlocks,
  spanClass,
  operatedSide = 'DX',
  onDragStart,
  onDragOver,
  onDrop,
  onUpdateField,
  onMoveBlock,
  onToggleColSpan,
  onRemoveBlock,
  onUpdateRow,
  onAddRow,
  onRemoveRow
}) {
  const rows = Array.isArray(block.rows) ? block.rows : [];
  const opSide = operatedSide === 'SX' ? 'SX' : 'DX';
  const healthySide = opSide === 'SX' ? 'DX' : 'SX';

  return (
    <div
      draggable
      onDragStart={() => onDragStart && onDragStart(index)}
      onDragOver={(e) => onDragOver && onDragOver(e, index)}
      onDrop={() => onDrop && onDrop(index)}
      style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
      className={`print-report-section break-inside-avoid ${spanClass} p-2.5 print:p-2 bg-white print:bg-white text-slate-900 print:text-black border border-slate-200 print:border-slate-300 rounded-xl space-y-1 shadow-2xs print:shadow-none`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-1 gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab no-print shrink-0" />
          <Dumbbell className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <input
            type="text"
            value={block.title || ''}
            onChange={(e) => onUpdateField(block.id, 'title', e.target.value)}
            placeholder="Carichi di Lavoro — Strength & Conditioning"
            className="font-extrabold text-slate-900 uppercase tracking-wider text-[8.5px] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-cyan-600 focus:outline-none w-full no-print"
          />
          <span className="hidden print-only-inline font-extrabold text-slate-900 print:text-black uppercase tracking-wider text-[8.5px]">
            {block.title || 'Carichi di Lavoro — Strength & Conditioning'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0 no-print">
          <button
            type="button"
            onClick={() => onMoveBlock(index, -1)}
            disabled={index === 0}
            title="Sposta Su"
            className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25 cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onMoveBlock(index, 1)}
            disabled={index === totalBlocks - 1}
            title="Sposta Giù"
            className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25 cursor-pointer"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onToggleColSpan(block.id)}
            title={block.colSpan === 2 ? 'Riduci a 1 Colonna' : 'Espandi a 2 Colonne'}
            className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-mono text-[7.5px] font-bold cursor-pointer"
          >
            {block.colSpan === 2 ? '2Col' : '1Col'}
          </button>
          <button
            type="button"
            onClick={() => onRemoveBlock(block.id)}
            title="Rimuovi blocco Carichi di Lavoro"
            className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Tabella Editoriale Compatta Carichi di Lavoro (con differenziazione Arto Operato / Arto Sano sugli esercizi unilaterali) */}
      <div className="overflow-hidden rounded-lg border border-slate-200 print:border-slate-300">
        <table className="w-full text-left border-collapse text-[8px]">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100 text-slate-700 print:text-black border-b border-slate-200 print:border-slate-300">
              <th className="py-1 px-2 font-extrabold uppercase tracking-wider w-[36%]">
                Esercizio
              </th>
              <th className="py-1 px-2 font-extrabold uppercase tracking-wider w-[32%]">
                Serie × Reps ({opSide} Op. / {healthySide} Sano)
              </th>
              <th className="py-1 px-2 font-extrabold uppercase tracking-wider">
                Carico ({opSide} Op. / {healthySide} Sano)
              </th>
              <th className="py-1 px-1 w-6 no-print print:hidden" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 print:divide-slate-200">
            {rows.map((row) => {
              const isUni = Boolean(row.isUnilateral);
              const setsOp = row.setsRepsOp ?? '';
              const setsHealthy = row.setsRepsHealthy ?? '';
              const loadOp = row.loadOp ?? '';
              const loadHealthy = row.loadHealthy ?? '';

              return (
                <tr key={row.id} className="bg-white align-middle">
                  <td className="py-1 px-2 font-bold text-slate-900 print:text-black">
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={row.exercise || ''}
                        onChange={(e) => onUpdateRow(block.id, row.id, 'exercise', e.target.value)}
                        placeholder="Nome esercizio..."
                        className="w-full bg-transparent text-[8px] font-bold text-slate-900 focus:outline-none focus:border-b focus:border-cyan-500 no-print"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateRow(block.id, row.id, 'isUnilateral', !isUni)}
                        title={
                          isUni
                            ? 'Modalità Unilaterale (carichi/serie separati DX vs SX) — clicca per Bipodalico'
                            : 'Modalità Bipodalica — clicca per differenziare Arto Operato vs Sano'
                        }
                        className={`px-1 py-0.2 rounded text-[6.5px] font-extrabold border shrink-0 cursor-pointer no-print ${
                          isUni
                            ? 'bg-sky-50 text-sky-800 border-sky-300'
                            : 'bg-slate-100 text-slate-600 border-slate-300'
                        }`}
                      >
                        {isUni ? `${opSide}/${healthySide}` : 'Bip.'}
                      </button>
                    </div>
                    <span className="hidden print-only-inline font-bold">
                      {row.exercise || '—'}
                    </span>
                  </td>

                  <td className="py-1 px-2 font-mono font-semibold text-slate-700 print:text-black">
                    {isUni ? (
                      <>
                        <div className="flex items-center gap-1 no-print">
                          <span className="text-[6.8px] font-extrabold text-sky-700 shrink-0">
                            {opSide}:
                          </span>
                          <input
                            type="text"
                            value={setsOp}
                            onChange={(e) => onUpdateRow(block.id, row.id, 'setsRepsOp', e.target.value)}
                            placeholder="4 × 6"
                            className="w-12 bg-slate-50 border border-slate-200 rounded px-1 text-[7.5px] font-mono text-sky-900 focus:border-sky-500 focus:outline-none"
                          />
                          <span className="text-[6.8px] font-extrabold text-slate-500 shrink-0">
                            {healthySide}:
                          </span>
                          <input
                            type="text"
                            value={setsHealthy}
                            onChange={(e) =>
                              onUpdateRow(block.id, row.id, 'setsRepsHealthy', e.target.value)
                            }
                            placeholder="2 × 6"
                            className="w-12 bg-slate-50 border border-slate-200 rounded px-1 text-[7.5px] font-mono text-slate-700 focus:border-slate-500 focus:outline-none"
                          />
                        </div>
                        <span className="hidden print-only-inline font-mono text-[7.8px]">
                          <strong className="text-sky-800 print:text-black">
                            {setsOp || '—'} ({opSide} Op.)
                          </strong>
                          {' / '}
                          <span>
                            {setsHealthy || '—'} ({healthySide})
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={row.setsReps || ''}
                          onChange={(e) => onUpdateRow(block.id, row.id, 'setsReps', e.target.value)}
                          placeholder="es. 4 × 6 reps"
                          className="w-full bg-transparent font-mono text-[8px] font-semibold text-slate-700 focus:outline-none focus:border-b focus:border-cyan-500 no-print"
                        />
                        <span className="hidden print-only-inline font-mono">
                          {row.setsReps || '—'}
                        </span>
                      </>
                    )}
                  </td>

                  <td className="py-1 px-2 font-mono font-bold text-slate-800 print:text-black">
                    {isUni ? (
                      <>
                        <div className="flex items-center gap-1 no-print">
                          <span className="text-[6.8px] font-extrabold text-sky-700 shrink-0">
                            {opSide}:
                          </span>
                          <input
                            type="text"
                            value={loadOp}
                            onChange={(e) => onUpdateRow(block.id, row.id, 'loadOp', e.target.value)}
                            placeholder="35 kg"
                            className="w-14 bg-slate-50 border border-slate-200 rounded px-1 text-[7.5px] font-mono font-bold text-sky-900 focus:border-sky-500 focus:outline-none"
                          />
                          <span className="text-[6.8px] font-extrabold text-slate-500 shrink-0">
                            {healthySide}:
                          </span>
                          <input
                            type="text"
                            value={loadHealthy}
                            onChange={(e) =>
                              onUpdateRow(block.id, row.id, 'loadHealthy', e.target.value)
                            }
                            placeholder="45 kg"
                            className="w-14 bg-slate-50 border border-slate-200 rounded px-1 text-[7.5px] font-mono text-slate-700 focus:border-slate-500 focus:outline-none"
                          />
                        </div>
                        <span className="hidden print-only-inline font-mono font-bold text-[7.8px]">
                          <strong className="text-sky-800 print:text-black">
                            {loadOp || '—'} ({opSide})
                          </strong>
                          {' / '}
                          <span>
                            {loadHealthy || '—'} ({healthySide})
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={row.load || ''}
                          onChange={(e) => onUpdateRow(block.id, row.id, 'load', e.target.value)}
                          placeholder="es. 80 kg / 0.55 m/s"
                          className="w-full bg-transparent font-mono text-[8px] font-bold text-emerald-800 focus:outline-none focus:border-b focus:border-cyan-500 no-print"
                        />
                        <span className="hidden print-only-inline font-mono font-bold">
                          {row.load || '—'}
                        </span>
                      </>
                    )}
                  </td>

                  <td className="py-1 px-1 text-right no-print print:hidden">
                    <button
                      type="button"
                      onClick={() => onRemoveRow(block.id, row.id)}
                      title="Elimina riga"
                      className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="pt-0.5 no-print print:hidden">
        <button
          type="button"
          onClick={() => onAddRow(block.id)}
          className="px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[7.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-2.5 h-2.5" />
          <span>Aggiungi esercizio</span>
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// 6. COMPONENTE PRINCIPALE: CONFIGURATORE REPORT STAMPA VALD / FORCEDECKS A4
// ============================================================================
export default function PrintConfiguratorModal({ isOpen, onClose, patient, patients = [] }) {
  const activePatients =
    patients && patients.length > 0
      ? patients.filter(
          (p) => !p.stato || p.stato === 'In Carico' || p.stato === 'Attivo' || p.stato !== 'Archiviato'
        )
      : patient
      ? [patient]
      : [];

  const [selectedPatientId, setSelectedPatientId] = useState(
    patient?.id || activePatients[0]?.id || ''
  );
  const [selectedSessionId, setSelectedSessionId] = useState('');

  // Lista unificata e liberamente ordinabile di tutti i blocchi del Report
  const [reportBlocks, setReportBlocks] = useState(() => buildDefaultReportBlocks(''));
  const [draggedBlockIdx, setDraggedBlockIdx] = useState(null);

  // Stato test caricati direttamente da Supabase (`evaluations` + `patient.tests`)
  const [supabaseTests, setSupabaseTests] = useState([]);
  const [isLoadingTests, setIsLoadingTests] = useState(false);

  // Stato salvataggio note su Supabase
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  // Stato IKDC & Citazioni Scientifiche Modificabili
  const [ikdcScore, setIkdcScore] = useState('');
  const [showCitations, setShowCitations] = useState(false);
  const [isBiblioModalOpen, setIsBiblioModalOpen] = useState(false);

  // Stato metadati clinici editabili nell'intestazione A4 (Peso, Tipo Innesto, Data Intervento, Ginocchio Operato)
  const [headerMeta, setHeaderMeta] = useState({
    pesoKg: '75',
    tipoInnesto: 'STG - Semitendinoso/Gracile',
    dataIntervento: '',
    latoLesione: 'Dx',
    sport: ''
  });

  // Mappa delle Citazioni e Rationale personalizzabili dall'utente (persistita in localStorage)
  const [citationsMap, setCitationsMap] = useState(() => {
    try {
      const saved = localStorage.getItem('acl_report_citations_v2');
      if (saved) {
        return { ...EVIDENCE_BASED_CITATIONS, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.warn(e);
    }
    return EVIDENCE_BASED_CITATIONS;
  });

  const [biblioSources, setBiblioSources] = useState(() => {
    try {
      const saved = localStorage.getItem('acl_biblio_sources_v2');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn(e);
    }
    return DEFAULT_BIBLIO_SOURCES;
  });

  useEffect(() => {
    if (patient?.id) {
      setSelectedPatientId(patient.id);
    } else if (activePatients.length > 0 && !selectedPatientId) {
      setSelectedPatientId(activePatients[0].id);
    }
  }, [patient?.id, patients]);

  const activePatientObj =
    activePatients.find((p) => String(p.id) === String(selectedPatientId)) ||
    (patient?.nome ? patient : activePatients[0]);

  // Inizializza e carica da localStorage i metadati clinici dell'intestazione paziente
  useEffect(() => {
    if (!activePatientObj?.id) return;
    const metaKey = `acl_report_header_meta_v1_${activePatientObj.id}`;
    const defaultMeta = {
      pesoKg: String(parseNum(activePatientObj?.peso_kg ?? activePatientObj?.peso) || 75),
      tipoInnesto: activePatientObj?.tipo_innesto || 'STG - Semitendinoso/Gracile',
      dataIntervento: activePatientObj?.data_intervento || '',
      latoLesione: activePatientObj?.lato_lesione || activePatientObj?.injured_side || 'Dx',
      sport: activePatientObj?.sport || ''
    };
    try {
      const saved = localStorage.getItem(metaKey);
      if (saved) {
        setHeaderMeta({ ...defaultMeta, ...JSON.parse(saved) });
        return;
      }
    } catch (e) {
      console.warn(e);
    }
    setHeaderMeta(defaultMeta);
  }, [activePatientObj?.id]);

  const updateHeaderMetaField = (field, value) => {
    setHeaderMeta((prev) => {
      const next = { ...prev, [field]: value };
      if (activePatientObj?.id) {
        try {
          localStorage.setItem(
            `acl_report_header_meta_v1_${activePatientObj.id}`,
            JSON.stringify(next)
          );
        } catch (e) {
          console.warn(e);
        }
      }
      return next;
    });
  };

  // Carica la struttura ordinata dei blocchi del paziente (template v4 A4 1-pagina)
  useEffect(() => {
    if (!activePatientObj?.id) return;
    const blocksKeyV4 = `acl_report_blocks_v4_${activePatientObj.id}`;
    const legacyNoteKey = `acl_report_notes_${activePatientObj.id}`;
    const fallbackNote =
      localStorage.getItem(legacyNoteKey) ?? activePatientObj.note_operative ?? '';
    const opSide = resolveOperatedSideCode(activePatientObj);

    try {
      const savedBlocks = localStorage.getItem(blocksKeyV4);
      if (savedBlocks) {
        const parsed = JSON.parse(savedBlocks);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const hydrated = parsed.map((b) => {
            if (b.type === 'metric') {
              const matchDefault = DEFAULT_REPORT_CARDS.find((d) => d.id === b.id);
              const inferredType =
                b.testType ||
                matchDefault?.testType ||
                inferTestTypeFromParam(b.selectedParam, b.title);
              const cat = getTestCategoryById(inferredType);
              const normalizedParams = normalizeSelectedParamsForTestType(
                cat.id,
                b.selectedParams,
                b.selectedParam || matchDefault?.selectedParam
              );
              const anyLimb = normalizedParams.some(
                (pid) => getMetricMeta(cat.id, pid)?.supportsLimb
              );
              const isGenericOldTitle =
                !b.title ||
                b.title === 'Scheda Metrica Personalizzata' ||
                b.title === 'Metrica Personalizzata' ||
                b.title === 'CMJ Bilaterale' ||
                b.title === 'Drop Jump Bilaterale';
              return {
                ...b,
                testType: cat.id,
                title: isGenericOldTitle ? cat.label : cat.label && !b.customTitle ? cat.label : b.title,
                iconKey: b.iconKey || cat.iconKey,
                citationKey: b.citationKey || cat.citationKey,
                selectedParam: normalizedParams[0],
                selectedParams: normalizedParams,
                limbMode: anyLimb ? b.limbMode || 'BOTH' : 'BOTH'
              };
            }
            if (
              b.type === 'final_comment' &&
              b.title === 'Commento Finale & Conclusioni del Fisioterapista'
            ) {
              return {
                ...b,
                title: 'Commento Finale & Conclusioni del Team'
              };
            }
            return b;
          });
          setReportBlocks(hydrated);
          return;
        }
      }
    } catch (e) {
      console.warn('Errore caricamento blocchi report:', e);
    }

    setReportBlocks(buildDefaultReportBlocks(fallbackNote, opSide));
  }, [activePatientObj?.id]);

  // Salva automaticamente l'ordine e il contenuto dei blocchi in localStorage a ogni modifica
  const persistBlocks = (nextBlocks) => {
    setReportBlocks(nextBlocks);
    if (activePatientObj?.id) {
      try {
        localStorage.setItem(
          `acl_report_blocks_v4_${activePatientObj.id}`,
          JSON.stringify(nextBlocks)
        );
        const finalCommentBlock = nextBlocks.find((b) => b.type === 'final_comment');
        if (finalCommentBlock) {
          localStorage.setItem(`acl_report_notes_${activePatientObj.id}`, finalCommentBlock.content || '');
        }
      } catch (e) {
        console.warn(e);
      }
    }
  };

  // Caricamento diretto e sincronizzazione con la tabella `evaluations` di Supabase
  useEffect(() => {
    let isMounted = true;
    const fetchPatientEvaluations = async () => {
      if (!activePatientObj?.id) {
        setSupabaseTests([]);
        return;
      }

      const localTests = Array.isArray(activePatientObj.tests)
        ? activePatientObj.tests.flat(Infinity).filter((t) => t && typeof t === 'object' && !Array.isArray(t))
        : [];

      if (!isSupabaseConfigured || !supabase) {
        if (isMounted) {
          setSupabaseTests(sortTestsByDate(localTests));
        }
        return;
      }

      setIsLoadingTests(true);
      try {
        const { data, error } = await supabase
          .from('evaluations')
          .select('*')
          .eq('patient_id', activePatientObj.id)
          .order('data_valutazione', { ascending: true });

        if (!error && Array.isArray(data) && data.length > 0) {
          const mappedFromDb = data.map((row, idx) => createTestObject(row, activePatientObj.id, idx + 1));
          const byId = new Map();
          localTests.forEach((t) => byId.set(String(t.id), t));
          mappedFromDb.forEach((t) => byId.set(String(t.id), t));
          const merged = sortTestsByDate(Array.from(byId.values()));
          if (isMounted) setSupabaseTests(merged);
        } else {
          if (isMounted) setSupabaseTests(sortTestsByDate(localTests));
        }
      } catch (err) {
        console.warn('Errore lettura evaluations da Supabase:', err);
        if (isMounted) setSupabaseTests(sortTestsByDate(localTests));
      } finally {
        if (isMounted) setIsLoadingTests(false);
      }
    };

    fetchPatientEvaluations();
    return () => {
      isMounted = false;
    };
  }, [activePatientObj?.id, activePatientObj?.tests]);

  // Salva il Commento Finale e i dati clinici (Innesto, Data Intervento, Lato) su Supabase
  const handleSaveNotesToSupabase = async () => {
    if (!activePatientObj?.id) return;
    setIsSavingNotes(true);
    try {
      const finalBlock = reportBlocks.find((b) => b.type === 'final_comment');
      const noteTextToSave = finalBlock?.content || '';
      localStorage.setItem(`acl_report_notes_${activePatientObj.id}`, noteTextToSave);
      localStorage.setItem(
        `acl_report_blocks_v4_${activePatientObj.id}`,
        JSON.stringify(reportBlocks)
      );
      localStorage.setItem(
        `acl_report_header_meta_v1_${activePatientObj.id}`,
        JSON.stringify(headerMeta)
      );
      if (isSupabaseConfigured && supabase) {
        const dbPatch = { note_operative: noteTextToSave };
        if (headerMeta.tipoInnesto) dbPatch.tipo_innesto = headerMeta.tipoInnesto;
        if (headerMeta.dataIntervento) dbPatch.data_intervento = headerMeta.dataIntervento;
        if (headerMeta.latoLesione) dbPatch.lato_lesione = headerMeta.latoLesione;
        await supabase
          .from('pazienti')
          .update(dbPatch)
          .eq('id', activePatientObj.id);
      }
      setNotesSavedToast(true);
      setTimeout(() => setNotesSavedToast(false), 2500);
    } catch (e) {
      console.warn('Errore salvataggio note:', e);
    } finally {
      setIsSavingNotes(false);
    }
  };

  // Seleziona automaticamente l'ultima sessione cronologica all'apertura o cambio paziente/storico
  useEffect(() => {
    if (supabaseTests.length > 0) {
      setSelectedSessionId(String(supabaseTests[supabaseTests.length - 1].id));
    } else {
      setSelectedSessionId('');
    }
  }, [isOpen, selectedPatientId, supabaseTests]);

  const selectedTest =
    supabaseTests.find((t) => String(t.id) === String(selectedSessionId)) ||
    (supabaseTests.length > 0 ? supabaseTests[supabaseTests.length - 1] : null);

  // Sincronizza punteggio IKDC reale dal test o dal profilo paziente
  useEffect(() => {
    if (activePatientObj) {
      const currentIkdc =
        selectedTest?.ikdc ??
        selectedTest?.ikdc_score ??
        activePatientObj?.ikdc ??
        activePatientObj?.aclrsi_score_iniziale;
      if (currentIkdc !== undefined && currentIkdc !== null && currentIkdc !== '') {
        setIkdcScore(String(currentIkdc));
      } else {
        setIkdcScore('');
      }
    }
  }, [selectedPatientId, selectedSessionId, selectedTest, activePatientObj]);

  // Isola completamente il report in stampa nascondendo #root tramite body.print-modal-open
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isOpen) {
      document.body.classList.add('print-modal-open');
    } else {
      document.body.classList.remove('print-modal-open');
    }
    return () => {
      document.body.classList.remove('print-modal-open');
    };
  }, [isOpen]);

  const bodyMassKg =
    parseNum(headerMeta.pesoKg) ||
    parseNum(activePatientObj?.peso_kg ?? activePatientObj?.peso) ||
    75;
  const operatedSide = resolveOperatedSideCode(
    headerMeta.latoLesione || activePatientObj?.lato_lesione || activePatientObj?.injured_side
  );

  // Mappa disponibilità dati reali per ciascuna categoria di Test (Step 1)
  const testAvailabilityMap = useMemo(() => {
    const map = {};
    REPORT_TEST_CATEGORIES.forEach((cat) => {
      map[cat.id] = hasRecordedDataForTestType(cat.id, supabaseTests, bodyMassKg);
    });
    return map;
  }, [supabaseTests, bodyMassKg]);

  const orderedTestCategories = useMemo(() => {
    return [...REPORT_TEST_CATEGORIES].sort((a, b) => {
      const aHas = testAvailabilityMap[a.id] ? 1 : 0;
      const bHas = testAvailabilityMap[b.id] ? 1 : 0;
      return bHas - aHas;
    });
  }, [testAvailabilityMap]);

  if (!isOpen) return null;

  // Aggiornamento Rationale / Citazione
  const handleUpdateCitation = (citationKey, partialUpdate) => {
    setCitationsMap((prev) => {
      const existing = prev[citationKey] || EVIDENCE_BASED_CITATIONS[citationKey] || { id: citationKey };
      const updated = {
        ...prev,
        [citationKey]: {
          ...existing,
          ...partialUpdate
        }
      };
      try {
        localStorage.setItem('acl_report_citations_v2', JSON.stringify(updated));
      } catch (e) {
        console.warn(e);
      }
      return updated;
    });
  };

  const handleResetCitations = () => {
    setCitationsMap(EVIDENCE_BASED_CITATIONS);
    try {
      localStorage.removeItem('acl_report_citations_v2');
    } catch (e) {
      console.warn(e);
    }
  };

  const formattedPatientName =
    activePatientObj?.nome && activePatientObj?.cognome
      ? `${activePatientObj.nome} ${activePatientObj.cognome}`
      : activePatientObj?.nome || 'Paziente Selezionato';

  const formatDate = (dStr) => {
    if (!dStr) return 'N/D';
    if (dStr.includes('-')) {
      const parts = dStr.slice(0, 10).split('-');
      if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dStr;
  };

  const formatKnee = (kneeStr) => {
    const code = resolveOperatedSideCode(kneeStr);
    return code === 'SX' ? 'Sinistro (SX)' : 'Destro (DX)';
  };

  const operatedKnee = formatKnee(headerMeta.latoLesione || activePatientObj?.lato_lesione);
  const rawSurgeryDate = headerMeta.dataIntervento || activePatientObj?.data_intervento || '';
  const dataInterventoFormatted = formatDate(rawSurgeryDate);
  const postOpMonthsLabel = computePostOpMonthsLabel(
    rawSurgeryDate,
    selectedTest?.data_valutazione || selectedTest?.date
  );
  const displayTipoInnesto =
    headerMeta.tipoInnesto || activePatientObj?.tipo_innesto || 'STG - Semitendinoso/Gracile';
  const displaySport = headerMeta.sport || activePatientObj?.sport || 'N/D';

  // ==========================================================================
  // FUNZIONI DI GESTIONE E ORDINAMENTO LIBERO DEI BLOCCHI DEL REPORT
  // ==========================================================================
  const handleMoveBlock = (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= reportBlocks.length) return;
    const next = [...reportBlocks];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    persistBlocks(next);
  };

  const handleDragStart = (index) => {
    setDraggedBlockIdx(index);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (targetIdx) => {
    if (draggedBlockIdx === null || draggedBlockIdx === targetIdx) {
      setDraggedBlockIdx(null);
      return;
    }
    const next = [...reportBlocks];
    const [moved] = next.splice(draggedBlockIdx, 1);
    next.splice(targetIdx, 0, moved);
    setDraggedBlockIdx(null);
    persistBlocks(next);
  };

  const handleRemoveBlock = (blockId) => {
    persistBlocks(reportBlocks.filter((b) => b.id !== blockId));
  };

  const handleToggleColSpan = (blockId) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId ? { ...b, colSpan: b.colSpan === 2 ? 1 : 2 } : b
      )
    );
  };

  const handleUpdateBlockField = (blockId, field, value) => {
    persistBlocks(
      reportBlocks.map((b) => (b.id === blockId ? { ...b, [field]: value } : b))
    );
  };

  // Step 1: Cambio Test -> aggiorna titolo scheda (in A4 e sidebar), attiva fino a 3 metriche registrate e sincronizza bibliografia
  const handleCardTestTypeChange = (cardId, newTestType) => {
    const cat = getTestCategoryById(newTestType);
    const recordedMetrics = cat.metrics.filter((m) =>
      supabaseTests.some(
        (t) => extractParamFromSingleTest(t, m.id, bodyMassKg, cat.id) !== null
      )
    );
    const initialMetrics = (
      recordedMetrics.length > 0 ? recordedMetrics : [cat.metrics[0]]
    )
      .slice(0, 3)
      .map((m) => m.id);

    persistBlocks(
      reportBlocks.map((b) =>
        b.id === cardId
          ? {
              ...b,
              testType: cat.id,
              title: cat.label,
              customTitle: false,
              iconKey: cat.iconKey,
              citationKey: cat.citationKey,
              selectedParam: initialMetrics[0],
              selectedParams: initialMetrics,
              limbMode: 'BOTH'
            }
          : b
      )
    );
  };

  // Step 2: Toggle Multi-Metrica (1-3 metriche contemporanee nella stessa scheda)
  const handleToggleCardParam = (cardId, paramId) => {
    persistBlocks(
      reportBlocks.map((b) => {
        if (b.id !== cardId) return b;
        const activeType = b.testType || inferTestTypeFromParam(b.selectedParam, b.title);
        const current = normalizeSelectedParamsForTestType(
          activeType,
          b.selectedParams,
          b.selectedParam
        );

        let nextList;
        if (current.includes(paramId)) {
          if (current.length <= 1) return b; // Mantieni almeno 1 metrica attiva
          nextList = current.filter((id) => id !== paramId);
        } else {
          if (current.length >= 3) return b; // Max 3 metriche per scheda
          nextList = [...current, paramId];
        }

        const anyLimb = nextList.some((pid) => getMetricMeta(activeType, pid)?.supportsLimb);
        return {
          ...b,
          selectedParam: nextList[0],
          selectedParams: nextList,
          limbMode: anyLimb ? b.limbMode || 'BOTH' : 'BOTH'
        };
      })
    );
  };

  // Step 3: Cambio Modalità Arto (BOTH | SX | DX)
  const handleCardLimbModeChange = (cardId, newLimbMode) => {
    handleUpdateBlockField(cardId, 'limbMode', newLimbMode);
  };

  const handleCardTitleChange = (cardId, newTitle) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === cardId ? { ...b, title: newTitle, customTitle: true } : b
      )
    );
  };

  // Aggiunge una Nota Libera in una posizione specifica (es. in cima, dopo un blocco, o prima del commento finale)
  const handleAddNoteBlock = (insertAtIndex = null, colSpan = 2) => {
    const newNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'note',
      title: 'Nota Clinica / Osservazione',
      content: '',
      colSpan
    };
    const next = [...reportBlocks];
    if (typeof insertAtIndex === 'number' && insertAtIndex >= 0 && insertAtIndex <= next.length) {
      next.splice(insertAtIndex, 0, newNote);
    } else {
      // Inserisci prima del commento finale o in fondo
      const finalIdx = next.findIndex((b) => b.type === 'final_comment');
      if (finalIdx >= 0) {
        next.splice(finalIdx, 0, newNote);
      } else {
        next.push(newNote);
      }
    }
    persistBlocks(next);
  };

  // Aggiunge o riporta in vista il blocco Commento Finale del Team
  const handleAddFinalCommentBlock = () => {
    const newFinal = {
      id: `final-comment-${Date.now()}`,
      type: 'final_comment',
      title: 'Commento Finale & Conclusioni del Team',
      subtitle: 'Valutazione Funzionale & Indicazioni Operative',
      content: activePatientObj?.note_operative || DEFAULT_FINAL_COMMENT_TEXT,
      colSpan: 2
    };
    const next = [...reportBlocks];
    const biblioIdx = next.findIndex((b) => b.type === 'bibliography');
    if (biblioIdx >= 0) {
      next.splice(biblioIdx, 0, newFinal);
    } else {
      next.push(newFinal);
    }
    persistBlocks(next);
  };

  // Aggiunge un blocco Checklist Clinica a 2 Livelli ordinabile e interattivo
  const handleAddChecklistBlock = () => {
    const newChecklist = {
      id: `checklist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'checklist',
      title: 'Checklist Clinica & Validazione Ortopedica',
      items: createDefaultClinicalChecklistItems(),
      colSpan: 1
    };
    const next = [...reportBlocks];
    const finalIdx = next.findIndex((b) => b.type === 'workloads' || b.type === 'final_comment' || b.type === 'bibliography');
    if (finalIdx >= 0) {
      next.splice(finalIdx, 0, newChecklist);
    } else {
      next.push(newChecklist);
    }
    persistBlocks(next);
  };

  // Aggiunge un blocco Tabella Carichi di Lavoro (Strength & Conditioning)
  const handleAddWorkloadsBlock = () => {
    const newWorkloads = {
      id: `workloads-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'workloads',
      title: 'Carichi di Lavoro — Strength & Conditioning',
      rows: createDefaultWorkloadRows(operatedSide),
      colSpan: 2
    };
    const next = [...reportBlocks];
    const finalIdx = next.findIndex((b) => b.type === 'final_comment' || b.type === 'bibliography');
    if (finalIdx >= 0) {
      next.splice(finalIdx, 0, newWorkloads);
    } else {
      next.push(newWorkloads);
    }
    persistBlocks(next);
  };

  const handleToggleChecklistItem = (blockId, itemId) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              items: (b.items || []).map((it) => {
                if (it.id !== itemId) return it;
                const nextChecked = !it.checked;
                let nextStatus = it.status;
                if (it.tier === 'medical') {
                  nextStatus = nextChecked ? 'Nulla osta concesso' : 'In attesa di visita';
                } else if (it.tier === 'team') {
                  nextStatus = nextChecked ? 'In corso ✓' : 'Da verificare';
                }
                return { ...it, checked: nextChecked, status: nextStatus };
              })
            }
          : b
      )
    );
  };

  const handleUpdateChecklistItemText = (blockId, itemId, text) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              items: (b.items || []).map((it) => (it.id === itemId ? { ...it, text } : it))
            }
          : b
      )
    );
  };

  const handleUpdateChecklistItemMeta = (blockId, itemId, field, value) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              items: (b.items || []).map((it) => (it.id === itemId ? { ...it, [field]: value } : it))
            }
          : b
      )
    );
  };

  const handleAddChecklistItem = (blockId, text) => {
    const trimmed = String(text || '').trim();
    if (!trimmed) return;
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              items: [
                ...(b.items || []),
                {
                  id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  tierLabel: 'Criterio Clinico Aggiuntivo',
                  status: 'In corso',
                  text: trimmed,
                  checked: false
                }
              ]
            }
          : b
      )
    );
  };

  const handleRemoveChecklistItem = (blockId, itemId) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? { ...b, items: (b.items || []).filter((it) => it.id !== itemId) }
          : b
      )
    );
  };

  const handleUpdateWorkloadRow = (blockId, rowId, field, value) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              rows: (b.rows || []).map((r) => (r.id === rowId ? { ...r, [field]: value } : r))
            }
          : b
      )
    );
  };

  const handleAddWorkloadRow = (blockId) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              rows: [
                ...(b.rows || []),
                {
                  id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  exercise: '',
                  isUnilateral: true,
                  setsRepsOp: '',
                  loadOp: '',
                  setsRepsHealthy: '',
                  loadHealthy: '',
                  setsReps: '',
                  load: ''
                }
              ]
            }
          : b
      )
    );
  };

  const handleRemoveWorkloadRow = (blockId, rowId) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId
          ? { ...b, rows: (b.rows || []).filter((r) => r.id !== rowId) }
          : b
      )
    );
  };

  // Aggiunge una nuova Scheda Grafico pre-selezionando il primo Test che ha dati reali (fino a 3 metriche)
  const handleAddMetricCard = () => {
    const chosenCategory = orderedTestCategories[0] || REPORT_TEST_CATEGORIES[0];
    const recordedMetrics = chosenCategory.metrics.filter((m) =>
      supabaseTests.some(
        (t) => extractParamFromSingleTest(t, m.id, bodyMassKg, chosenCategory.id) !== null
      )
    );
    const initialMetrics = (
      recordedMetrics.length > 0 ? recordedMetrics : [chosenCategory.metrics[0]]
    )
      .slice(0, 3)
      .map((m) => m.id);

    const newCard = {
      id: `card-${Date.now()}`,
      type: 'metric',
      testType: chosenCategory.id,
      title: chosenCategory.label,
      iconKey: chosenCategory.iconKey,
      citationKey: chosenCategory.citationKey,
      selectedParam: initialMetrics[0],
      selectedParams: initialMetrics,
      limbMode: 'BOTH',
      colSpan: 1
    };
    const next = [...reportBlocks];
    const finalIdx = next.findIndex((b) => b.type === 'final_comment' || b.type === 'bibliography');
    if (finalIdx >= 0) {
      next.splice(finalIdx, 0, newCard);
    } else {
      next.push(newCard);
    }
    persistBlocks(next);
  };

  const handleToggleSpecialBlock = (blockType) => {
    const exists = reportBlocks.some((b) => b.type === blockType);
    if (exists) {
      persistBlocks(reportBlocks.filter((b) => b.type !== blockType));
    } else if (blockType === 'ikdc') {
      persistBlocks([
        {
          id: `block-ikdc-${Date.now()}`,
          type: 'ikdc',
          title: 'Punteggio Questionario Soggettivo IKDC',
          colSpan: 2
        },
        ...reportBlocks
      ]);
    } else if (blockType === 'bibliography') {
      persistBlocks([
        ...reportBlocks,
        {
          id: `block-biblio-${Date.now()}`,
          type: 'bibliography',
          title: 'Note & Riferimenti Bibliografici Scientifici (Evidence-Based ACL RTS)',
          colSpan: 2
        }
      ]);
    }
  };

  const handleResetBlocks = () => {
    const defaultList = buildDefaultReportBlocks(
      activePatientObj?.note_operative || DEFAULT_FINAL_COMMENT_TEXT,
      operatedSide
    );
    persistBlocks(defaultList);
  };

  const handlePrint = () => {
    window.print();
  };

  const hasIkdcBlock = reportBlocks.some((b) => b.type === 'ikdc');
  const hasBiblioBlock = reportBlocks.some((b) => b.type === 'bibliography');

  const modalContent = (
    <div className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 backdrop-blur-md overflow-y-auto font-sans print:static print:block print:bg-white print:text-black print:shadow-none print:p-0 print:m-0 print:border-0 print:backdrop-blur-none print:overflow-visible">
      {/* MODAL WRAPPER CONTAINER */}
      <div className="w-full max-w-7xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh] print-modal-container print:bg-white print:text-black print:shadow-none print:border-0 print:rounded-none print:max-w-none print:max-h-none print:p-0 print:m-0 print:overflow-visible print:block">
        
        {/* TOP MODAL HEADER (no-print) */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-950 border-b border-slate-800 no-print print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <span>Report VALD / ForceDecks Dashboard</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-500/40 font-mono">
                  Blocchi & Note Liberamente Ordinabili • A4
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Aggiungi note dove vuoi, riordina liberamente ogni scheda, nota o commento finale con le frecce ↑↓ o trascinandoli.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsBiblioModalOpen(true)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-400 border border-cyan-500/30 font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>Libreria Fonti & Rationale</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-4 py-2 bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white font-extrabold text-xs rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Conferma e Stampa Report A4</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Chiudi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MODAL BODY: CONTROLLI A SINISTRA vs ANTEPRIMA REPORT A4 A DESTRA */}
        <div className="print-modal-body flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden print:block print:bg-white print:text-black print:shadow-none print:p-0 print:m-0 print:overflow-visible">
          
          {/* PANNELLO DI SINISTRA: AGGIUNTA E ORDINAMENTO LIBERO DI TUTTI GLI ELEMENTI (no-print) */}
          <div className="lg:col-span-4 p-5 bg-slate-900 border-r border-slate-800 overflow-y-auto space-y-4 no-print print:hidden text-xs">
            
            {/* 1. SELEZIONE PAZIENTE & SESSIONE SUPABASE */}
            <div className="space-y-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <div>
                <label className="block font-bold text-slate-200 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-cyan-400" />
                    <span>1. Paziente in Carico:</span>
                  </span>
                  <span className="text-[10px] text-emerald-400 font-mono font-bold bg-emerald-950 px-1.5 py-0.5 rounded border border-emerald-500/30">
                    {activePatients.length} Attivi
                  </span>
                </label>

                <select
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="w-full bg-slate-900 text-white font-bold text-xs border border-slate-700 rounded-xl p-2.5 focus:border-cyan-500 focus:outline-none cursor-pointer"
                >
                  {activePatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} {p.cognome} ({p.lato_lesione || 'Dx'}) — {p.sport || 'Sport'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-200 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                    <span>2. Dati Test da caricare (Supabase):</span>
                  </span>
                  {isLoadingTests && (
                    <RefreshCw className="w-3 h-3 text-cyan-400 animate-spin" />
                  )}
                </label>
                <select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full bg-slate-900 text-white font-bold text-xs border border-slate-700 rounded-xl p-2.5 focus:border-cyan-500 focus:outline-none cursor-pointer"
                >
                  {supabaseTests.length > 0 ? (
                    supabaseTests.map((t, idx) => (
                      <option key={t.id || idx} value={t.id}>
                        {t.label || `Test #${idx + 1}`} — {t.date || t.data_valutazione || ''}
                      </option>
                    ))
                  ) : (
                    <option value="">Nessun test registrato per questo paziente</option>
                  )}
                </select>
              </div>
            </div>

            {/* 2. PULSANTI RAPIDI PER AGGIUNGERE NOTE DOVE VUOI, COMMENTO FINALE E SCHEDE */}
            <div className="bg-slate-950 p-3.5 rounded-xl border border-cyan-500/30 space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-extrabold text-cyan-400 flex items-center gap-1.5 uppercase tracking-wide">
                  <Plus className="w-4 h-4 text-cyan-400" />
                  <span>Aggiungi Elementi al Report</span>
                </span>
                <button
                  type="button"
                  onClick={handleSaveNotesToSupabase}
                  disabled={isSavingNotes}
                  className="px-2.5 py-1 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 rounded-lg font-bold text-[10px] flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>{isSavingNotes ? 'Salvataggio...' : 'Salva Note'}</span>
                </button>
              </div>

              {notesSavedToast && (
                <div className="text-[10px] font-bold text-emerald-400 flex items-center gap-1 bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-500/30">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Layout e Note salvate sul profilo paziente!
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleAddNoteBlock(0, 2)}
                  className="py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  title="Aggiunge una nota libera in cima al report (spostabile ovunque)"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>+ Nota in Cima</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleAddNoteBlock( null, 2)}
                  className="py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-teal-300 border border-teal-500/40 font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  title="Aggiunge una nota libera (spostabile tra qualsiasi scheda)"
                >
                  <Plus className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>+ Nota Libera</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddFinalCommentBlock}
                  className="py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/40 font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  title="Aggiunge un blocco Commento Finale / Conclusioni"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>+ Commento Finale</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddMetricCard}
                  className="py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-white border border-slate-700 font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  title="Aggiunge una nuova scheda grafico VALD"
                >
                  <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>+ Scheda Grafico</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddChecklistBlock}
                  className="py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/40 font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  title="Aggiunge il blocco Checklist Clinica Return-to-Sport"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>+ Checklist Clinica</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddWorkloadsBlock}
                  className="py-2 px-2.5 bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/40 font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  title="Aggiunge la tabella Carichi di Lavoro (Strength & Conditioning)"
                >
                  <Dumbbell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>+ Carichi di Lavoro</span>
                </button>
              </div>
              <p className="text-[10px] text-slate-400 leading-snug">
                💡 Puoi anche cliccare <strong>"+ Nota"</strong> direttamente sopra qualsiasi scheda nel foglio A4 per inserire una nota subito sotto quella scheda.
              </p>
            </div>

            {/* 3. ORDINE COMPLETO DEI BLOCCHI (TUTTO ORDINABILE CON FRECCE ↑↓ O DRAG & DROP) */}
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-extrabold text-cyan-400 flex items-center gap-1.5 uppercase tracking-wide">
                  <Sliders className="w-4 h-4 text-cyan-400" />
                  <span>Ordine Elementi nel Report ({reportBlocks.length})</span>
                </span>
                <button
                  type="button"
                  onClick={handleResetBlocks}
                  title="Ripristina l'ordine e i blocchi predefiniti"
                  className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {reportBlocks.map((block, index) => {
                  const isNote = block.type === 'note';
                  const isFinal = block.type === 'final_comment';
                  const isMetric = block.type === 'metric';
                  const isChecklist = block.type === 'checklist';
                  const isWorkloads = block.type === 'workloads';
                  const isIkdc = block.type === 'ikdc';
                  const isBiblio = block.type === 'bibliography';

                  return (
                    <div
                      key={block.id}
                      draggable
                      onDragStart={() => handleDragStart(index)}
                      onDragOver={handleDragOver}
                      onDrop={() => handleDrop(index)}
                      className={`p-2.5 rounded-xl border space-y-2 transition-all ${
                        isNote
                          ? 'bg-cyan-950/25 border-cyan-500/40'
                          : isFinal
                          ? 'bg-emerald-950/25 border-emerald-500/40'
                          : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0 cursor-grab" />
                          <span className="px-1.5 py-0.5 rounded bg-slate-950 text-cyan-400 font-mono text-[9px] font-black shrink-0">
                            #{index + 1}
                          </span>
                          <input
                            type="text"
                            value={block.title || ''}
                            onChange={(e) => handleUpdateBlockField(block.id, 'title', e.target.value)}
                            className="w-full bg-transparent text-white font-bold text-xs focus:outline-none focus:border-b focus:border-cyan-500 truncate"
                            placeholder="Titolo blocco..."
                          />
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveBlock(index, -1)}
                            disabled={index === 0}
                            title="Sposta Su"
                            className="p-1 rounded bg-slate-950 hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveBlock(index, 1)}
                            disabled={index === reportBlocks.length - 1}
                            title="Sposta Giù"
                            className="p-1 rounded bg-slate-950 hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleColSpan(block.id)}
                            title={
                              block.colSpan === 2
                                ? 'Larghezza Intera (2 Colonne) — Clicca per 1 Colonna'
                                : 'Mezza Larghezza (1 Colonna) — Clicca per 2 Colonne'
                            }
                            className="px-1.5 py-0.5 rounded bg-slate-950 hover:bg-slate-800 text-cyan-300 border border-slate-700 font-mono text-[9px] font-bold cursor-pointer"
                          >
                            {block.colSpan === 2 ? '2 Col' : '1 Col'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveBlock(block.id)}
                            title="Rimuovi questo blocco dal report"
                            className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Se è una Scheda Metrica: selezione Test (Step 1) -> Pills Multi-Metrica (1-3) -> Toggle Arto */}
                      {isMetric && (() => {
                        const activeType =
                          block.testType || inferTestTypeFromParam(block.selectedParam, block.title);
                        const cat = getTestCategoryById(activeType);
                        const activeParams = normalizeSelectedParamsForTestType(
                          activeType,
                          block.selectedParams,
                          block.selectedParam
                        );
                        const anyLimb = activeParams.some(
                          (pid) => getMetricMeta(activeType, pid)?.supportsLimb
                        );
                        const activeLimb = block.limbMode === 'SX' || block.limbMode === 'DX' ? block.limbMode : 'BOTH';

                        return (
                          <div className="space-y-1.5">
                            <select
                              value={activeType}
                              onChange={(e) => handleCardTestTypeChange(block.id, e.target.value)}
                              className="w-full bg-slate-950 text-white border border-slate-700 rounded-lg p-1.5 text-[11px] font-bold"
                              title="Step 1: Test Clinico"
                            >
                              {orderedTestCategories.map((c) => {
                                const hasData = Boolean(testAvailabilityMap[c.id]);
                                return (
                                  <option key={c.id} value={c.id}>
                                    {hasData ? `✓ ${c.label}` : `○ ${c.label} (N/D)`}
                                  </option>
                                );
                              })}
                            </select>

                            <div className="flex flex-wrap gap-1 bg-slate-950 p-1.5 rounded-lg border border-slate-700">
                              {cat.metrics.map((m) => {
                                const slotIdx = activeParams.indexOf(m.id);
                                const isSel = slotIdx !== -1;
                                const pal = isSel
                                  ? MULTI_METRIC_PALETTE[slotIdx] || MULTI_METRIC_PALETTE[0]
                                  : null;
                                const isLockedLast = isSel && activeParams.length <= 1;
                                const isLockedMax = !isSel && activeParams.length >= 3;

                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    disabled={isLockedLast || isLockedMax}
                                    onClick={() => handleToggleCardParam(block.id, m.id)}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border transition-all ${
                                      isSel
                                        ? 'bg-slate-800 text-white border-slate-500 cursor-pointer'
                                        : isLockedMax
                                        ? 'bg-slate-900 text-slate-600 border-slate-800 opacity-50 cursor-not-allowed'
                                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700 cursor-pointer'
                                    }`}
                                  >
                                    {isSel && (
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: pal.stroke }}
                                      />
                                    )}
                                    <span>{m.label}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {anyLimb && (
                              <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-700">
                                {[
                                  { id: 'BOTH', label: 'Entrambe SX+DX' },
                                  { id: 'SX', label: 'Solo SX' },
                                  { id: 'DX', label: 'Solo DX' }
                                ].map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleCardLimbModeChange(block.id, opt.id)}
                                    className={`py-1 px-1.5 rounded text-[9px] font-bold transition-colors cursor-pointer ${
                                      activeLimb === opt.id
                                        ? opt.id === 'BOTH'
                                          ? 'bg-cyan-600 text-white'
                                          : opt.id === operatedSide
                                          ? 'bg-sky-600 text-white'
                                          : 'bg-slate-600 text-white'
                                        : 'text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Se è una Nota Libera o il Commento Finale: textarea espandibile */}
                      {(isNote || isFinal) && (
                        <AutoResizeTextarea
                          minRows={isFinal ? 3 : 2}
                          value={block.content || ''}
                          onChange={(e) => handleUpdateBlockField(block.id, 'content', e.target.value)}
                          placeholder={
                            isFinal
                              ? 'Scrivi il commento finale / conclusioni cliniche del Team...'
                              : 'Scrivi il contenuto di questa nota...'
                          }
                          className="w-full bg-slate-950 text-white border border-slate-700 rounded-lg p-2 text-[11px] leading-snug focus:border-cyan-500 focus:outline-none resize-none"
                        />
                      )}

                      {isChecklist && (
                        <div className="text-[10px] text-sky-300 font-mono">
                          Checklist Clinica ({(block.items || []).length} livelli) — Modificabile sul foglio A4
                        </div>
                      )}

                      {isWorkloads && (
                        <div className="text-[10px] text-amber-300 font-mono">
                          Tabella Carichi di Lavoro ({(block.rows || []).length} esercizi) — Modificabile sul foglio A4
                        </div>
                      )}

                      {(isIkdc || isBiblio) && (
                        <div className="text-[10px] text-slate-400 font-mono">
                          {isIkdc ? `Banner Punteggio IKDC (${ikdcScore || 'N/D'}/100)` : 'Blocco Fonti Scientifiche'} — Usa ↑↓ per posizionarlo dove preferisci
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4. OPZIONI IKDC & NOTE BIBLIOGRAFICHE OPZIONALI */}
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Mostra Banner Questionario IKDC:</span>
                </span>
                <input
                  type="checkbox"
                  checked={hasIkdcBlock}
                  onChange={() => handleToggleSpecialBlock('ikdc')}
                  className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
                />
              </label>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <BookOpen className="w-3.5 h-3.5 text-teal-400" />
                  <span className="font-bold text-slate-200">Includi Note Bibliografiche Finali (pag. extra):</span>
                </label>
                <input
                  type="checkbox"
                  checked={hasBiblioBlock}
                  onChange={() => handleToggleSpecialBlock('bibliography')}
                  className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
                />
              </div>
            </div>

            {/* BUTTON STAMPA */}
            <button
              onClick={handlePrint}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Conferma e Stampa Report A4</span>
            </button>
          </div>

          {/* PANNELLO DI DESTRA: ANTEPRIMA REPORT A4 VALD / FORCEDECKS DASHBOARD */}
          <div className="print-preview-pane lg:col-span-8 bg-[#faf9f6] p-4 sm:p-6 overflow-y-auto flex justify-center items-start print:bg-white print:text-black print:shadow-none print:p-0 print:m-0 print:border-0 print:block print:overflow-visible">
            
            {/* CANVAS A4 (Target unico isolato di stampa su 1 singola facciata A4) */}
            <div
              id="report-a4-container"
              style={{
                pageBreakBefore: 'avoid',
                breakBefore: 'avoid',
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact'
              }}
              className="print-report-container printable-report w-full max-w-[820px] bg-white text-slate-900 p-4 rounded-2xl shadow-lg border border-stone-200 print:bg-white print:text-black print:shadow-none print:border-0 print:rounded-none print:p-0 print:m-0 print:w-full print:max-w-none text-[10px] leading-tight space-y-2 print:space-y-1.5 font-sans"
            >
              {/* HEADER REPORT INTEGRATO SU 2 RIGHE PULITE (NOME + DATI CHIRURGICO-CLINICI EDITABILI) */}
              <div
                style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                className="print-report-section break-inside-avoid pb-1.5 border-b border-slate-200 print:bg-white print:text-black print:shadow-none space-y-1"
              >
                {/* RIGA 1: LOGO + NOME ATLETA + BADGE TEAM */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <LogoN className="w-7 h-7 print:w-6 print:h-6 rounded-lg shrink-0 border border-slate-200 shadow-2xs print:shadow-none" />
                    <h1 className="text-[13px] font-black text-slate-900 print:text-black tracking-tight leading-none uppercase">
                      {formattedPatientName}
                    </h1>
                  </div>

                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[8px] font-extrabold uppercase tracking-wider text-slate-700 print:bg-white print:border-slate-300 print:text-black shrink-0">
                    Team Riabilitativo & Performance
                  </span>
                </div>

                {/* RIGA 2: GINOCCHIO OPERATO + SPORT + PESO + TIPO INNESTO + DATA INTERVENTO */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[8.5px] font-semibold text-slate-600 print:text-black leading-tight pl-9 print:pl-8">
                  <span className="inline-flex items-center gap-1">
                    <span>Ginocchio Operato:</span>
                    <select
                      value={operatedSide}
                      onChange={(e) => updateHeaderMetaField('latoLesione', e.target.value)}
                      className="bg-sky-50 border border-sky-200 rounded px-1 py-0 text-[8.5px] font-black text-sky-700 focus:outline-none cursor-pointer no-print"
                    >
                      <option value="DX">DX</option>
                      <option value="SX">SX</option>
                    </select>
                    <strong className="hidden print-only-inline text-sky-800 print:text-black font-black">
                      {operatedKnee}
                    </strong>
                  </span>

                  <span className="text-slate-300">•</span>

                  <span className="inline-flex items-center gap-1">
                    <span>Sport:</span>
                    <input
                      type="text"
                      value={headerMeta.sport}
                      onChange={(e) => updateHeaderMetaField('sport', e.target.value)}
                      placeholder={activePatientObj?.sport || 'Sport'}
                      className="w-20 bg-transparent border-b border-dashed border-slate-300 focus:border-cyan-600 focus:outline-none font-bold text-slate-900 text-[8.5px] no-print"
                    />
                    <strong className="hidden print-only-inline text-slate-900 print:text-black">
                      {displaySport}
                    </strong>
                  </span>

                  <span className="text-slate-300">•</span>

                  <span className="inline-flex items-center gap-1">
                    <span>Peso:</span>
                    <input
                      type="number"
                      step="0.5"
                      min="30"
                      max="160"
                      value={headerMeta.pesoKg}
                      onChange={(e) => updateHeaderMetaField('pesoKg', e.target.value)}
                      className="w-10 bg-transparent border-b border-dashed border-slate-300 focus:border-cyan-600 focus:outline-none font-mono font-bold text-slate-900 text-center text-[8.5px] no-print"
                    />
                    <span className="no-print font-bold text-slate-700">kg</span>
                    <strong className="hidden print-only-inline font-mono text-slate-900 print:text-black">
                      {bodyMassKg} kg
                    </strong>
                  </span>

                  <span className="text-slate-300">•</span>

                  <span className="inline-flex items-center gap-1">
                    <span>Innesto:</span>
                    <input
                      type="text"
                      list="graft-type-suggestions"
                      value={headerMeta.tipoInnesto}
                      onChange={(e) => updateHeaderMetaField('tipoInnesto', e.target.value)}
                      placeholder="STG / BPTB / Quadricipitale..."
                      className="w-40 bg-transparent border-b border-dashed border-slate-300 focus:border-cyan-600 focus:outline-none font-bold text-slate-900 text-[8.5px] no-print"
                    />
                    <datalist id="graft-type-suggestions">
                      {GRAFT_TYPE_SUGGESTIONS.map((opt) => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                    <strong className="hidden print-only-inline text-slate-900 print:text-black">
                      {displayTipoInnesto}
                    </strong>
                  </span>

                  <span className="text-slate-300">•</span>

                  <span className="inline-flex items-center gap-1">
                    <span>Intervento:</span>
                    <input
                      type="date"
                      value={rawSurgeryDate ? String(rawSurgeryDate).slice(0, 10) : ''}
                      onChange={(e) => updateHeaderMetaField('dataIntervento', e.target.value)}
                      className="bg-transparent border-b border-dashed border-slate-300 focus:border-cyan-600 focus:outline-none font-mono font-bold text-slate-900 text-[8px] no-print"
                    />
                    <strong className="hidden print-only-inline font-mono text-slate-900 print:text-black">
                      {dataInterventoFormatted}
                    </strong>
                    {postOpMonthsLabel && (
                      <span className="text-[7.8px] font-bold text-sky-800 print:text-black bg-sky-50 print:bg-white border border-sky-200 print:border-slate-300 px-1 rounded">
                        {postOpMonthsLabel}
                      </span>
                    )}
                  </span>
                </div>
              </div>

              {/* GRIGLIA UNIFICATA E ORDINABILE DI TUTTI I BLOCCHI DEL REPORT (Fit compatto 1 pagina A4) */}
              <div className="print-cards-grid grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3.5 print:gap-2.5 pt-0.5">
                {reportBlocks.map((block, index) => {
                  const spanClass =
                    block.colSpan === 2
                      ? 'sm:col-span-2 print:col-span-2 print-col-span-2'
                      : 'col-span-1 print-col-span-1';

                  // 1. BLOCCO BANNER IKDC (COMPATTO & INK-FRIENDLY IN STAMPA)
                  if (block.type === 'ikdc') {
                    if (!ikdcScore) return null;
                    return (
                      <div
                        key={block.id}
                        draggable
                        onDragStart={() => handleDragStart(index)}
                        onDragOver={handleDragOver}
                        onDrop={() => handleDrop(index)}
                        style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                        className={`print-report-section break-inside-avoid ${spanClass} py-1 px-3 print:py-1 print:px-2.5 bg-emerald-50/70 print:bg-white text-slate-900 print:text-black rounded-xl shadow-xs print:shadow-none border border-emerald-300 print:border-slate-300 flex items-center justify-between`}
                      >
                        <div className="flex items-center gap-1.5">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab no-print" />
                          <span className="text-[8.5px] font-black uppercase tracking-widest text-emerald-950 print:text-black">
                            {block.title || 'PUNTEGGIO QUESTIONARIO SOGGETTIVO IKDC'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <strong className="text-[9.5px] font-black font-mono bg-white print:bg-white text-emerald-900 print:text-black border border-emerald-300 print:border-slate-300 px-2 py-0.5 rounded-lg">
                            IKDC SCORE: {ikdcScore}/100
                          </strong>
                          <div className="flex items-center gap-0.5 no-print">
                            <button
                              type="button"
                              onClick={() => handleMoveBlock(index, -1)}
                              disabled={index === 0}
                              className="p-0.5 rounded hover:bg-emerald-100 text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="Sposta Su"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveBlock(index, 1)}
                              disabled={index === reportBlocks.length - 1}
                              className="p-0.5 rounded hover:bg-emerald-100 text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="Sposta Giù"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddNoteBlock(index + 1, 2)}
                              className="px-1.5 py-0.5 rounded bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold text-[7.5px] cursor-pointer"
                              title="Inserisci una nota subito sotto"
                            >
                              + Nota
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveBlock(block.id)}
                              className="p-0.5 rounded hover:bg-rose-100 text-slate-500 hover:text-rose-700 cursor-pointer"
                              title="Rimuovi"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // 2. BLOCCO SCHEDA METRICA VALD / FORCEDECKS (ORDINABILE)
                  if (block.type === 'metric') {
                    return (
                      <ValdMetricCard
                        key={block.id}
                        card={block}
                        index={index}
                        totalBlocks={reportBlocks.length}
                        tests={supabaseTests}
                        selectedTest={selectedTest}
                        bodyMassKg={bodyMassKg}
                        operatedSide={operatedSide}
                        testAvailabilityMap={testAvailabilityMap}
                        onChangeTestType={handleCardTestTypeChange}
                        onToggleParam={handleToggleCardParam}
                        onChangeLimbMode={handleCardLimbModeChange}
                        onChangeTitle={handleCardTitleChange}
                        onMoveBlock={handleMoveBlock}
                        onToggleColSpan={handleToggleColSpan}
                        onInsertNoteAfter={(idx) => handleAddNoteBlock(idx + 1, 2)}
                        onRemoveCard={handleRemoveBlock}
                        onDragStart={handleDragStart}
                        onDragOver={handleDragOver}
                        onDrop={handleDrop}
                      />
                    );
                  }

                  // 3. BLOCCO NOTA LIBERA POSIZIONABILE OVUNQUE O COMMENTO FINALE (AUTO-ESPANDIBILE, NO TAGLI, NO SCROLL)
                  if (block.type === 'note' || block.type === 'final_comment') {
                    const isFinal = block.type === 'final_comment';
                    return (
                      <div
                        key={block.id}
                        draggable
                        onDragStart={() => handleDragStart(index)}
                        onDragOver={handleDragOver}
                        onDrop={() => handleDrop(index)}
                        style={{ breakInside: 'avoid', pageBreakInside: 'avoid', height: 'auto', overflow: 'visible' }}
                        className={`print-report-section break-inside-avoid ${spanClass} p-2.5 print:p-2 print:bg-white print:text-black print:shadow-none ${
                          isFinal
                            ? 'bg-slate-50/70 border border-slate-300'
                            : 'bg-white border border-slate-200 print:border-slate-300'
                        } rounded-xl space-y-1`}
                      >
                        <div className="flex items-center justify-between border-b border-slate-200 pb-1 gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab no-print shrink-0" />
                            <MessageSquare
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isFinal ? 'text-emerald-700' : 'text-cyan-700'
                              }`}
                            />
                            <input
                              type="text"
                              value={block.title || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(block.id, 'title', e.target.value)
                              }
                              placeholder={
                                isFinal
                                  ? 'Commento Finale & Conclusioni del Team'
                                  : 'Titolo Nota Clinica...'
                              }
                              className="font-extrabold text-slate-900 uppercase tracking-wider text-[8.5px] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-cyan-600 focus:outline-none w-full no-print"
                            />
                            <span className="hidden print-only-inline font-extrabold text-slate-900 print:text-black uppercase tracking-wider text-[8.5px]">
                              {block.title ||
                                (isFinal
                                  ? 'Commento Finale & Conclusioni del Team'
                                  : 'Nota Clinica')}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isFinal && (
                              <span className="text-[7px] font-bold text-slate-500 uppercase mr-1">
                                {block.subtitle || 'Valutazione Funzionale & Conclusioni'}
                              </span>
                            )}
                            <div className="flex items-center gap-0.5 no-print">
                              <button
                                type="button"
                                onClick={() => handleMoveBlock(index, -1)}
                                disabled={index === 0}
                                title="Sposta Su"
                                className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveBlock(index, 1)}
                                disabled={index === reportBlocks.length - 1}
                                title="Sposta Giù"
                                className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleColSpan(block.id)}
                                title={
                                  block.colSpan === 2
                                    ? 'Riduci a 1 Colonna (Mezza Larghezza)'
                                    : 'Espandi a 2 Colonne (Larghezza Intera)'
                                }
                                className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-mono text-[7.5px] font-bold cursor-pointer"
                              >
                                {block.colSpan === 2 ? '2Col' : '1Col'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAddNoteBlock(index + 1, 2)}
                                title="Aggiungi un'altra nota sotto questa"
                                className="px-1.5 py-0.5 rounded bg-cyan-100 hover:bg-cyan-200 text-cyan-900 font-bold text-[7.5px] cursor-pointer"
                              >
                                + Nota
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveBlock(block.id)}
                                title="Rimuovi questo blocco nota"
                                className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Textarea auto-espandibile su schermo (nessun taglio, nessuna scrollbar) */}
                        <AutoResizeTextarea
                          minRows={isFinal ? 2 : 1}
                          value={block.content || ''}
                          onChange={(e) =>
                            handleUpdateBlockField(block.id, 'content', e.target.value)
                          }
                          placeholder={
                            isFinal
                              ? 'Digita qui il commento finale del Team, le conclusioni cliniche o le indicazioni per il ritorno in campo...'
                              : 'Digita qui la tua nota personalizzata (puoi spostare questo box ovunque nel report con le frecce ↑↓)...'
                          }
                          className="w-full bg-transparent text-slate-800 text-[8.5px] font-medium leading-snug focus:outline-none resize-none no-print"
                        />

                        {/* Div fluido per stampa A4: height auto, overflow visible, 100% di ogni paragrafo visibile */}
                        <div
                          style={{
                            height: 'auto',
                            maxHeight: 'none',
                            overflow: 'visible',
                            whiteSpace: 'pre-wrap',
                            overflowWrap: 'break-word'
                          }}
                          className="hidden print-only-block text-slate-800 print:text-black text-[8.5px] font-medium leading-snug"
                        >
                          {block.content && block.content.trim().length > 0
                            ? block.content
                            : '—'}
                        </div>
                      </div>
                    );
                  }

                  // 4. BLOCCO FOOTER BIBLIOGRAFICO OPZIONALE (solo se esplicitamente attivato dalla sidebar)
                  if (block.type === 'bibliography') {
                    return (
                      <div
                        key={block.id}
                        draggable
                        onDragStart={() => handleDragStart(index)}
                        onDragOver={handleDragOver}
                        onDrop={() => handleDrop(index)}
                        style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                        className={`print-report-section break-inside-avoid ${spanClass} pt-2 border-t border-slate-300 space-y-1 font-sans text-[7.5px] text-slate-600 print:text-black print:bg-white leading-tight mt-1`}
                      >
                        <div className="font-extrabold text-slate-800 print:text-black uppercase tracking-wider text-[8px] flex items-center justify-between">
                          <span className="flex items-center gap-1">
                            <GripVertical className="w-3 h-3 text-slate-400 cursor-grab no-print" />
                            <BookOpen className="w-3 h-3 text-slate-700" />
                            <span>
                              {block.title ||
                                'NOTE & RIFERIMENTI BIBLIOGRAFICI SCIENTIFICI (EVIDENCE-BASED ACL RTS)'}
                            </span>
                          </span>
                          <div className="flex items-center gap-1 no-print">
                            <button
                              type="button"
                              onClick={() => handleMoveBlock(index, -1)}
                              disabled={index === 0}
                              className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                              title="Sposta Su"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveBlock(index, 1)}
                              disabled={index === reportBlocks.length - 1}
                              className="p-0.5 rounded hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                              title="Sposta Giù"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsBiblioModalOpen(true)}
                              className="text-[7.5px] text-cyan-700 hover:underline font-bold ml-1 cursor-pointer"
                            >
                              Modifica Libreria & Rationale
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveBlock(block.id)}
                              className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Rimuovi"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                          {biblioSources.slice(0, 6).map((src, i) => (
                            <div key={src.id || i} className="truncate">
                              <sup>{i + 1}</sup> <strong>{src.autori} ({src.anno}):</strong>{' '}
                              <em>{src.titolo}.</em> {src.journal}.
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  if (block.type === 'checklist') {
                    return (
                      <ReportChecklistBlock
                        key={block.id}
                        block={block}
                        index={index}
                        totalBlocks={reportBlocks.length}
                        spanClass={spanClass}
                        onDragStart={handleDragStart}
                        onDragOver={handleDragOver}
                        onDrop={handleDrop}
                        onUpdateField={handleUpdateBlockField}
                        onMoveBlock={handleMoveBlock}
                        onToggleColSpan={handleToggleColSpan}
                        onRemoveBlock={handleRemoveBlock}
                        onToggleItem={handleToggleChecklistItem}
                        onUpdateItemText={handleUpdateChecklistItemText}
                        onUpdateItemMeta={handleUpdateChecklistItemMeta}
                        onAddItem={handleAddChecklistItem}
                        onRemoveItem={handleRemoveChecklistItem}
                      />
                    );
                  }

                  if (block.type === 'workloads') {
                    return (
                      <ReportWorkloadsBlock
                        key={block.id}
                        block={block}
                        index={index}
                        totalBlocks={reportBlocks.length}
                        spanClass={spanClass}
                        operatedSide={operatedSide}
                        onDragStart={handleDragStart}
                        onDragOver={handleDragOver}
                        onDrop={handleDrop}
                        onUpdateField={handleUpdateBlockField}
                        onMoveBlock={handleMoveBlock}
                        onToggleColSpan={handleToggleColSpan}
                        onRemoveBlock={handleRemoveBlock}
                        onUpdateRow={handleUpdateWorkloadRow}
                        onAddRow={handleAddWorkloadRow}
                        onRemoveRow={handleRemoveWorkloadRow}
                      />
                    );
                  }

                  return null;
                })}
              </div>

              {/* MICRO-NOTA STRUMENTAZIONE AD ALTA PRECISIONE (visibile su schermo e in stampa A4) */}
              <div className="mt-1.5 pt-1 border-t border-slate-200/80 print:border-slate-300 text-center">
                <p className="text-[8px] text-slate-500 print:text-slate-600 tracking-tight leading-snug">
                  Valutazioni biomeccaniche e neuromuscolari acquisite mediante strumentazione ad alta precisione: Pedane di forza VALD ForceDecks, Dinamometro VALD Dynamo, Accelerometri Vitruve ed Encoder lineare GymAware.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Gestione Libreria Scientifica, Rationale Modificabile & DOI CrossRef API */}
      <ModalLibreriaScientifica
        isOpen={isBiblioModalOpen}
        onClose={() => setIsBiblioModalOpen(false)}
        citationsMap={citationsMap}
        onUpdateCitation={handleUpdateCitation}
        onResetCitations={handleResetCitations}
        sources={biblioSources}
        onSaveLibrary={(updatedSources) => setBiblioSources(updatedSources)}
      />
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
}
