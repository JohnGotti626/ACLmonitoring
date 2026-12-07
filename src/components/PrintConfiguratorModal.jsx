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
import ValdTrialsModal from './ValdTrialsModal';
import ValdMetricsCatalogModal from './ValdMetricsCatalogModal';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  createTestObject,
  fetchAllPatientCustomMetricsRows,
  mergeCustomMetricsMaps,
  sortTestsByDate
} from '../utils/testUtils';
import {
  VALD_CALC_MODES,
  isDynamicValdCategory,
  getValdDynamicDisplayName,
  collectDynamicValdCategories,
  getDefaultValdCalcMode,
  getSessionValdTrialsSummary,
  persistSingleValdSession,
  recalculateAllPatientValdSessions,
  resolvePatientValdProfileId,
  syncValdTestsForPatient,
  collectValdMetricCatalogForTestType,
  fetchTeamSharedValdConfigFromCloud,
  subscribeToTeamSharedValdConfig
} from '../utils/valdSync';

// ============================================================================
// 1. DATABASE CITAZIONI SCIENTIFICHE & RATIONALE CLINICO (MODIFICABILE DALL'UTENTE)
// ============================================================================
export const EVIDENCE_BASED_CITATIONS = {
  lsiQuad: {
    id: 'lsiQuad',
    name: 'Iso Quad Strength Test 60° (Quadricipite)',
    authors: 'Kyritsis et al., 2016 / Buckthorpe et al., 2019',
    journal: 'Br J Sports Med / Sports Med',
    title: 'Likelihood of ACL graft rupture after return to sport: Is limb symmetry index predictive of re-injury?',
    rationale: 'Il recupero della simmetria del quadricipite (LSI ≥ 90%) riduce fino al 75% il rischio di re-infortunio sul legamento crociato o sul ginocchio controlaterale.'
  },
  lsiFlex: {
    id: 'lsiFlex',
    name: 'Hamstring Prone 90° (Ischiocrurali)',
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
    label: 'Iso Quad Strength Test 60°',
    iconKey: 'Activity',
    citationKey: 'lsiQuad',
    metrics: [
      { id: 'quad_max_force_lr', label: 'Peak Force (N)', supportsLimb: true },
      { id: 'quad_force_rel', label: 'Forza Relativa (N/kg)', supportsLimb: true },
      { id: 'quad_rfd_100', label: 'RFD 100ms (N/s)', supportsLimb: true }
    ],
    kpiOptions: [
      { id: 'kpi_quad_lsi', label: 'LSI & Deficit % (Peak Force)' },
      { id: 'kpi_quad_rel', label: 'Forza Relativa Op. vs Sano (N/kg)' },
      { id: 'kpi_quad_rfd_lsi', label: 'RFD 100ms & LSI%' }
    ],
    defaultChartParams: ['quad_max_force_lr'],
    defaultLeftKpis: ['kpi_quad_lsi', 'kpi_quad_rel']
  },
  {
    id: 'ISO_CURL',
    label: 'Hamstring Prone 90°',
    iconKey: 'Activity',
    citationKey: 'lsiFlex',
    metrics: [
      { id: 'flex_max_force_lr', label: 'Peak Force (N)', supportsLimb: true },
      { id: 'flex_force_rel', label: 'Forza Relativa (N/kg)', supportsLimb: true },
      { id: 'hq_ratio_pct', label: 'H/Q Ratio (%)', supportsLimb: true }
    ],
    kpiOptions: [
      { id: 'kpi_flex_lsi', label: 'LSI & Deficit % (Hamstring)' },
      { id: 'kpi_hq_ratio', label: 'H/Q Ratio Op. vs Sano (%)' },
      { id: 'kpi_flex_rel', label: 'Forza Relativa Op. vs Sano (N/kg)' }
    ],
    defaultChartParams: ['flex_max_force_lr'],
    defaultLeftKpis: ['kpi_flex_lsi', 'kpi_hq_ratio']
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
      { id: 'cmj_ecc_impulse', label: 'Eccentric Impulse (L/R) (N·s)', supportsLimb: true },
      { id: 'cmj_contraction_time', label: 'Contraction Time (ms)', supportsLimb: false },
      { id: 'cmj_rfd_braking', label: 'Eccentric Braking RFD (N/s)', supportsLimb: false }
    ],
    kpiOptions: [
      { id: 'kpi_cmj_power_bm', label: 'Peak Power / BM (W/kg)' },
      { id: 'kpi_cmj_impulse_bars', label: 'Frenata vs Spinta (Barre L/R)' },
      { id: 'kpi_cmj_ecc_impulse_lr', label: 'Eccentric Impulse (L/R) & LSI%' },
      { id: 'kpi_cmj_rfd', label: 'Eccentric Braking RFD (N/s)' },
      { id: 'kpi_cmj_ct', label: 'Contraction Time (ms)' }
    ],
    defaultChartParams: ['cmj_jump_height', 'cmj_rsi_mod'],
    defaultLeftKpis: ['kpi_cmj_power_bm', 'kpi_cmj_impulse_bars']
  },
  {
    id: 'SL_CMJ',
    label: 'Single Leg CMJ (SL CMJ)',
    iconKey: 'Footprints',
    citationKey: 'slCmjHeight',
    metrics: [
      { id: 'sl_cmj_height', label: 'Altezza Salto (cm)', supportsLimb: true },
      { id: 'sl_cmj_power', label: 'Peak Power / BM (W/kg)', supportsLimb: true },
      { id: 'sl_cmj_ecc_impulse', label: 'Eccentric Braking Impulse (N·s)', supportsLimb: true }
    ],
    kpiOptions: [
      { id: 'kpi_sl_cmj_lsi', label: 'LSI & Deficit % (Altezza Salto)' },
      { id: 'kpi_sl_cmj_power_bm', label: 'Peak Power / BM Op. vs Sano (W/kg)' },
      { id: 'kpi_sl_cmj_ecc_lsi', label: 'Eccentric Impulse & LSI%' }
    ],
    defaultChartParams: ['sl_cmj_height'],
    defaultLeftKpis: ['kpi_sl_cmj_lsi', 'kpi_sl_cmj_power_bm']
  },
  {
    id: 'DJ_BILATERALE',
    label: 'Drop Jump Bipodalico',
    iconKey: 'TrendingDown',
    citationKey: 'lsiBrakingImpulse',
    metrics: [
      { id: 'dj_rsi_mod', label: 'RSI (m/s)', supportsLimb: false },
      { id: 'dj_contact_time', label: 'Contact Time / GCT (ms)', supportsLimb: false },
      { id: 'dj_ecc_impulse', label: 'Eccentric Impulse SX vs DX (N·s)', supportsLimb: true },
      { id: 'dj_landing_force', label: 'Peak Landing Force SX vs DX (N)', supportsLimb: true }
    ],
    kpiOptions: [
      { id: 'kpi_dj_ecc_impulse_lsi', label: 'Eccentric Impulse & LSI% (N·s)' },
      { id: 'kpi_dj_gct_target', label: 'Soglia Reattività GCT (< 250ms)' },
      { id: 'kpi_dj_rsi_delta', label: 'Progressione RSI (Δ% vs Prec.)' },
      { id: 'kpi_dj_landing_lsi', label: 'Peak Landing Force & LSI% (N)' }
    ],
    defaultChartParams: ['dj_rsi_mod', 'dj_contact_time'],
    defaultLeftKpis: ['kpi_dj_ecc_impulse_lsi', 'kpi_dj_gct_target']
  },
  {
    id: 'SL_DJ',
    label: 'Single Leg Drop Jump (SL Drop Jump)',
    iconKey: 'TrendingDown',
    citationKey: 'djRsi',
    metrics: [
      { id: 'sl_dj_rsi', label: 'RSI (m/s)', supportsLimb: true },
      { id: 'sl_dj_ct', label: 'Contact Time / GCT (ms)', supportsLimb: true },
      { id: 'sl_dj_height', label: 'Jump Height (cm)', supportsLimb: true }
    ],
    kpiOptions: [
      { id: 'kpi_sl_dj_lsi', label: 'LSI & Deficit % (RSI)' },
      { id: 'kpi_sl_dj_ct', label: 'Contact Time / GCT Op. vs Sano (ms)' },
      { id: 'kpi_sl_dj_height', label: 'Jump Height Op. vs Sano (cm)' }
    ],
    defaultChartParams: ['sl_dj_rsi'],
    defaultLeftKpis: ['kpi_sl_dj_lsi', 'kpi_sl_dj_ct']
  },
  {
    id: 'IMTP_HOP',
    label: 'IMTP & Hop Test',
    iconKey: 'Zap',
    citationKey: 'imtpForce',
    metrics: [
      { id: 'imtp_peak_force', label: 'IMTP Peak Vertical Force (N)', supportsLimb: false },
      { id: 'imtp_force_rel', label: 'IMTP Relative Peak Force (N/kg)', supportsLimb: false }
    ],
    kpiOptions: [
      { id: 'kpi_imtp_rel', label: 'IMTP Forza Relativa (N/kg)' },
      { id: 'kpi_hop_lsi', label: 'Single & Triple Hop LSI (%)' }
    ],
    defaultChartParams: ['imtp_peak_force'],
    defaultLeftKpis: ['kpi_imtp_rel', 'kpi_hop_lsi']
  }
];

const PARAM_LEGACY_ALIAS = {
  cmj_peak_power: 'cmj_peak_power_bm',
  cmj_jump_height_m: 'cmj_jump_height',
  cmj_contraction_time_s: 'cmj_contraction_time',
  cmj_braking_impulse: 'cmj_rfd_braking',
  cmj_conc_impulse: 'cmj_rsi_mod',
  cmj_peak_velocity: 'cmj_peak_power_bm',
  cmj_depth: 'cmj_jump_height',
  sl_cmj_rsi: 'sl_cmj_height',
  sl_cmj_depth: 'sl_cmj_height',
  sl_cmj_ct: 'sl_cmj_height',
  sl_cmj_lsi_height: 'sl_cmj_height',
  dj_jump_height: 'dj_rsi_mod',
  dj_conc_impulse: 'dj_landing_force',
  dj_braking_impulse: 'dj_landing_force',
  dj_ttpf: 'dj_contact_time',
  sl_dj_braking: 'sl_dj_rsi',
  sl_dj_lsi_rsi: 'sl_dj_rsi',
  quad_lsi_pct: 'quad_max_force_lr',
  flex_lsi_pct: 'flex_max_force_lr',
  single_hop_lsi: 'imtp_peak_force',
  triple_hop_lsi: 'imtp_peak_force'
};

const FINAL_COMMENT_SECOND_PARAGRAPH =
  'Si attende il benestare clinico del Chirurgo Ortopedico alla prossima visita di controllo prima di introdurre cambi di direzione, corsa ad alta intensità e progressioni sport-specifiche sul campo.';

const DEFAULT_FINAL_COMMENT_TEXT =
  "Quadro clinico-funzionale in netta progressione con ottima risposta biologica dell'innesto e completa assenza di versamento articolare o dolore durante i carichi controllati. L'arto operato evidenzia un trend di recupero positivo su forza e parametri neuromuscolari; prosegue il lavoro differenziato mirato a colmare il residuo gap di simmetria verso il target LSI ≥ 90%.\n" +
  FINAL_COMMENT_SECOND_PARAGRAPH;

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

export const REPORT_CATEGORY_CUSTOM_KEYS = {
  ISO_QUAD: ['ISO_PUSH_LEG_EXT', 'ISO_EXT'],
  ISO_CURL: ['ISO_PUSH_LEG_CURL', 'ISO_CURL'],
  CMJ_BILATERALE: ['CMJ_BILATERALE', 'CMJ_BILATERAL'],
  SL_CMJ: ['CMJ_MONOPODALICO', 'CMJ_SL'],
  DJ_BILATERALE: ['RSI_DROP_JUMP', 'DJ_BILATERAL'],
  SL_DJ: ['SL_DROP_JUMP', 'DJ_SL'],
  IMTP_HOP: ['FORZA_ACCESSORIA', 'FORZA_DINAMICA', 'SCORE_CLINICI', 'CLINICAL_SCORES']
};

export function parseCustomChartParamId(paramId) {
  if (typeof paramId !== 'string' || !paramId.startsWith('custom_metric::')) return null;
  const parts = paramId.split('::');
  if (parts.length < 3) return null;
  return { customTestType: parts[1], metricName: parts.slice(2).join('::') };
}

export function parseCustomKpiId(kpiId) {
  if (typeof kpiId !== 'string') return null;
  if (kpiId.startsWith('kpi_custom_lr::')) {
    const parts = kpiId.split('::');
    return parts.length >= 3
      ? { mode: 'lr', customTestType: parts[1], metricName: parts.slice(2).join('::') }
      : null;
  }
  if (kpiId.startsWith('kpi_custom_bar::')) {
    const parts = kpiId.split('::');
    return parts.length >= 3
      ? { mode: 'bar', customTestType: parts[1], metricName: parts.slice(2).join('::') }
      : null;
  }
  if (kpiId.startsWith('kpi_custom_scalar::')) {
    const parts = kpiId.split('::');
    return parts.length >= 3
      ? { mode: 'scalar', customTestType: parts[1], metricName: parts.slice(2).join('::') }
      : null;
  }
  return null;
}

export function cleanMetricUnit(rawUnit) {
  return String(rawUnit || '')
    .replace(/^\(+|\)+$/g, '')
    .replace(/N-s/gi, 'N·s')
    .trim();
}

export function formatMetricLabelWithUnit(rawName, rawUnit) {
  const baseName = String(rawName || '')
    .replace(/\(+\s*([^()]+?)\s*\)+/g, '($1)')
    .replace(/N-s/gi, 'N·s')
    .trim();
  const unit = cleanMetricUnit(rawUnit);
  if (!unit) return baseName;
  if (
    baseName.toLowerCase().includes(`(${unit.toLowerCase()})`) ||
    /\([^()]+\)\s*$/.test(baseName)
  ) {
    return baseName;
  }
  return `${baseName} (${unit})`;
}

export function collectCustomMetricDefsForCategory(testTypeId, tests = []) {
  const keys =
    REPORT_CATEGORY_CUSTOM_KEYS[testTypeId] ||
    (isDynamicValdCategory(testTypeId) ? [testTypeId] : []);
  if (keys.length === 0 || !Array.isArray(tests) || tests.length === 0) {
    return { extraMetrics: [], extraKpiOptions: [] };
  }
  const allowedUpper = new Set([...keys, testTypeId].map((k) => String(k).toUpperCase()));
  const canonicalType = keys[0];
  const defsMap = new Map();
  const hiddenSet = new Set();

  tests.forEach((t) => {
    const cmObj = t?.custom_metrics;
    if (!cmObj || typeof cmObj !== 'object') return;
    Object.entries(cmObj).forEach(([groupKey, list]) => {
      if (!allowedUpper.has(String(groupKey || '').toUpperCase()) || !Array.isArray(list)) return;
      list.forEach((item) => {
        if (!item?.metric_name) return;
        const name = item.metric_name.trim();
        if (!name) return;
        const compositeKey = `${canonicalType}::${name.toLowerCase()}`;
        if (item.is_hidden) {
          hiddenSet.add(compositeKey);
          defsMap.delete(compositeKey);
          return;
        }
        if (hiddenSet.has(compositeKey)) return;
        const hasLR = Boolean(
          item.is_bilateral_lr ||
            (item.metric_value_sx !== null && item.metric_value_sx !== undefined) ||
            (item.metric_value_dx !== null && item.metric_value_dx !== undefined)
        );
        const prev = defsMap.get(compositeKey);
        defsMap.set(compositeKey, {
          customTestType: canonicalType,
          metricName: name,
          unit: cleanMetricUnit(item.unit) || prev?.unit || '',
          isBilateralLR: Boolean(hasLR || prev?.isBilateralLR)
        });
      });
    });
  });

  const extraMetrics = [];
  const extraKpiOptions = [];
  defsMap.forEach((def) => {
    extraMetrics.push({
      id: `custom_metric::${def.customTestType}::${def.metricName}`,
      label: formatMetricLabelWithUnit(def.metricName, def.unit),
      supportsLimb: def.isBilateralLR,
      isCustom: true,
      customTestType: def.customTestType,
      customName: def.metricName,
      customUnit: def.unit,
      isBilateralLR: def.isBilateralLR
    });
    if (def.isBilateralLR) {
      extraKpiOptions.push({
        id: `kpi_custom_lr::${def.customTestType}::${def.metricName}`,
        label: `${def.metricName.replace(/\(+\s*([^()]+?)\s*\)+/g, '($1)')} (SX/DX & LSI%)`
      });
      extraKpiOptions.push({
        id: `kpi_custom_bar::${def.customTestType}::${def.metricName}`,
        label: `${def.metricName.replace(/\(+\s*([^()]+?)\s*\)+/g, '($1)')} (Barra Bilanc. L/R)`
      });
    } else {
      extraKpiOptions.push({
        id: `kpi_custom_scalar::${def.customTestType}::${def.metricName}`,
        label: formatMetricLabelWithUnit(def.metricName, def.unit)
      });
    }
  });

  return { extraMetrics, extraKpiOptions };
}

export function getDynamicCategory(testTypeId, tests = []) {
  const base = getTestCategoryById(testTypeId);
  const { extraMetrics, extraKpiOptions } = collectCustomMetricDefsForCategory(base.id, tests);
  if (base.isDynamicVald) {
    const firstMetricIds = extraMetrics.slice(0, 2).map((m) => m.id);
    const firstKpiIds = extraKpiOptions.slice(0, 2).map((k) => k.id);
    return {
      ...base,
      metrics: extraMetrics,
      kpiOptions: extraKpiOptions,
      defaultChartParams: firstMetricIds,
      defaultLeftKpis: firstKpiIds
    };
  }
  if (extraMetrics.length === 0 && extraKpiOptions.length === 0) return base;
  return {
    ...base,
    metrics: [...base.metrics, ...extraMetrics],
    kpiOptions: [...(base.kpiOptions || []), ...extraKpiOptions]
  };
}

export function stripNumericTitlePrefix(titleStr) {
  return String(titleStr || '')
    .replace(/^[\s\u00A0\u200B]*#?\d+[\s\u00A0.):°\-–•/]*(?=[A-Za-zÀ-ÿ])/u, '')
    .trim();
}

export function normalizeSelectedParamsForTestType(
  testTypeId,
  selectedParams,
  fallbackParamId,
  tests = []
) {
  const cat = isDynamicValdCategory(testTypeId)
    ? getDynamicCategory(testTypeId, tests)
    : getTestCategoryById(testTypeId);
  const rawList =
    Array.isArray(selectedParams) && selectedParams.length > 0
      ? selectedParams
      : fallbackParamId
      ? [fallbackParamId]
      : cat.defaultChartParams || (cat.metrics[0] ? [cat.metrics[0].id] : []);

  const validSet = new Set(cat.metrics.map((m) => m.id));
  const unique = [];
  rawList.forEach((raw) => {
    if (parseCustomChartParamId(raw)) {
      if (!unique.includes(raw) && unique.length < 2) unique.push(raw);
      return;
    }
    const norm = normalizeMetricForTestType(cat.id, raw);
    if (validSet.has(norm) && !unique.includes(norm) && unique.length < 2) {
      unique.push(norm);
    }
  });

  if (unique.length === 0) {
    const fallbackList = cat.defaultChartParams?.length
      ? cat.defaultChartParams
      : cat.metrics[0]
      ? [cat.metrics[0].id]
      : [];
    fallbackList.slice(0, 2).forEach((id) => {
      if ((validSet.has(id) || parseCustomChartParamId(id)) && !unique.includes(id)) {
        unique.push(id);
      }
    });
  }
  return unique;
}

export function normalizeLeftKpisForTestType(testTypeId, leftKpis, tests = []) {
  const cat = isDynamicValdCategory(testTypeId)
    ? getDynamicCategory(testTypeId, tests)
    : getTestCategoryById(testTypeId);
  const options = cat.kpiOptions || [];
  const validSet = new Set(options.map((k) => k.id));
  const rawList =
    Array.isArray(leftKpis) && leftKpis.length > 0 ? leftKpis : cat.defaultLeftKpis || [];

  const unique = [];
  rawList.forEach((rawId) => {
    // Migra vecchio KPI DJ Peak Landing Force -> Eccentric Impulse (N·s)
    const id =
      cat.id === 'DJ_BILATERALE' && rawId === 'kpi_dj_landing_lsi'
        ? 'kpi_dj_ecc_impulse_lsi'
        : rawId;
    if (parseCustomKpiId(id)) {
      if (!unique.includes(id) && unique.length < 3) unique.push(id);
      return;
    }
    if (validSet.has(id) && !unique.includes(id) && unique.length < 3) {
      unique.push(id);
    }
  });
  if (unique.length === 0) {
    (cat.defaultLeftKpis || options.slice(0, 2).map((o) => o.id)).forEach((id) => {
      if ((validSet.has(id) || parseCustomKpiId(id)) && !unique.includes(id)) {
        unique.push(id);
      }
    });
  }
  return unique;
}

export function getTestCategoryById(testTypeId) {
  const staticMatch = REPORT_TEST_CATEGORIES.find((c) => c.id === testTypeId);
  if (staticMatch) return staticMatch;
  if (isDynamicValdCategory(testTypeId)) {
    const label = getValdDynamicDisplayName(testTypeId);
    return {
      id: testTypeId,
      label,
      shortLabel: label,
      iconKey: 'Activity',
      citationKey: 'cmj',
      isDynamicVald: true,
      metrics: [],
      kpiOptions: [],
      defaultChartParams: [],
      defaultLeftKpis: []
    };
  }
  return REPORT_TEST_CATEGORIES[0];
}

export function inferTestTypeFromParam(paramId, fallbackTitle = '') {
  if (paramId) {
    const customParsed = parseCustomChartParamId(paramId);
    if (customParsed) {
      if (isDynamicValdCategory(customParsed.customTestType)) {
        return customParsed.customTestType;
      }
      const ownerByCustom = Object.entries(REPORT_CATEGORY_CUSTOM_KEYS).find(([, ks]) =>
        ks.includes(customParsed.customTestType)
      );
      if (ownerByCustom) return ownerByCustom[0];
    }
    const resolvedParam = PARAM_LEGACY_ALIAS[paramId] || paramId;
    const owner = REPORT_TEST_CATEGORIES.find((cat) =>
      cat.metrics.some((m) => m.id === resolvedParam || m.id === paramId)
    );
    if (owner) return owner.id;
  }
  const titleLower = String(fallbackTitle || '').toLowerCase();
  if (titleLower.includes('quad') || titleLower.includes('60°')) return 'ISO_QUAD';
  if (
    titleLower.includes('flex') ||
    titleLower.includes('curl') ||
    titleLower.includes('hamstring') ||
    titleLower.includes('prone') ||
    titleLower.includes('90°')
  )
    return 'ISO_CURL';
  if (titleLower.includes('single leg drop') || titleLower.includes('sl drop')) return 'SL_DJ';
  if (titleLower.includes('drop jump')) return 'DJ_BILATERALE';
  if (titleLower.includes('single leg') || titleLower.includes('sl cmj')) return 'SL_CMJ';
  if (titleLower.includes('cmj') || titleLower.includes('countermovement')) return 'CMJ_BILATERALE';
  if (titleLower.includes('imtp') || titleLower.includes('hop')) return 'IMTP_HOP';
  return 'ISO_QUAD';
}

export function normalizeMetricForTestType(testTypeId, paramId) {
  if (parseCustomChartParamId(paramId)) return paramId;
  const cat = getTestCategoryById(testTypeId);
  const aliased = PARAM_LEGACY_ALIAS[paramId] || paramId;
  const match = cat.metrics.find((m) => m.id === aliased || m.id === paramId);
  return match ? match.id : cat.metrics[0].id;
}

export function getMetricMeta(testTypeId, paramId, tests = []) {
  const customParsed = parseCustomChartParamId(paramId);
  if (customParsed) {
    const dynCat = getDynamicCategory(testTypeId, tests);
    const match = dynCat.metrics.find((m) => m.id === paramId);
    if (match) return match;
    return {
      id: paramId,
      label: customParsed.metricName,
      supportsLimb: true,
      isCustom: true,
      customTestType: customParsed.customTestType,
      customName: customParsed.metricName,
      customUnit: ''
    };
  }
  const cat = getDynamicCategory(testTypeId, tests);
  return cat.metrics.find((m) => m.id === paramId) || cat.metrics[0];
}

export const DEFAULT_REPORT_CARDS = [
  {
    id: 'card-1',
    testType: 'ISO_QUAD',
    title: 'Iso Quad Strength Test 60°',
    icon: Activity,
    citationKey: 'lsiQuad',
    selectedParam: 'quad_max_force_lr',
    selectedParams: ['quad_max_force_lr'],
    leftKpis: ['kpi_quad_lsi', 'kpi_quad_rel'],
    limbMode: 'BOTH'
  },
  {
    id: 'card-2',
    testType: 'ISO_CURL',
    title: 'Hamstring Prone 90°',
    icon: Activity,
    citationKey: 'lsiFlex',
    selectedParam: 'flex_max_force_lr',
    selectedParams: ['flex_max_force_lr'],
    leftKpis: ['kpi_flex_lsi', 'kpi_hq_ratio'],
    limbMode: 'BOTH'
  },
  {
    id: 'card-3',
    testType: 'CMJ_BILATERALE',
    title: 'CMJ Bipodalico',
    icon: Zap,
    citationKey: 'cmjRsiMod',
    selectedParam: 'cmj_jump_height',
    selectedParams: ['cmj_jump_height', 'cmj_rsi_mod'],
    leftKpis: ['kpi_cmj_power_bm', 'kpi_cmj_impulse_bars'],
    limbMode: 'BOTH'
  },
  {
    id: 'card-4',
    testType: 'SL_CMJ',
    title: 'Single Leg CMJ (SL CMJ)',
    icon: Footprints,
    citationKey: 'slCmjHeight',
    selectedParam: 'sl_cmj_height',
    selectedParams: ['sl_cmj_height'],
    leftKpis: ['kpi_sl_cmj_lsi', 'kpi_sl_cmj_power_bm'],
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
    leftKpis: ['kpi_dj_ecc_impulse_lsi', 'kpi_dj_gct_target'],
    limbMode: 'BOTH'
  }
];

// ============================================================================
// 3. HELPER DI LETTURA RIGOROSA DALLE COLONNE SUPABASE CON FALLBACK CRONOLOGICO
// ============================================================================
const parseNum = (val, allowZero = false) => {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  const cleaned = String(val).replace('%', '').replace(',', '.').trim();
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return allowZero ? (n < 0 ? null : n) : n <= 0 ? null : n;
};

const formatNum = (val, decimals = 1) => {
  if (val === null || val === undefined) return 'N/D';
  const n = Number(val);
  if (!Number.isFinite(n)) return 'N/D';
  if (decimals === 0) return String(Math.round(n));
  return n.toFixed(decimals);
};

const calcDeltaPct = (curr, prev) => {
  if (curr === null || prev === null) return null;
  if (prev === 0 && curr === 0) return '0.0%';
  if (prev <= 0) return null;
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

function findCustomMetricItemInTest(test, customTestType, metricName) {
  const cmObj = test?.custom_metrics;
  if (!cmObj || typeof cmObj !== 'object' || !metricName) return null;
  const targetLower = String(metricName).trim().toLowerCase();
  const requestedUpper = String(customTestType || '').trim().toUpperCase();
  const ownerEntry = requestedUpper
    ? Object.entries(REPORT_CATEGORY_CUSTOM_KEYS).find(
        ([catId, ks]) =>
          catId.toUpperCase() === requestedUpper ||
          ks.some((k) => k.toUpperCase() === requestedUpper)
      )
    : null;
  const allowedGroupKeys = ownerEntry
    ? new Set([ownerEntry[0].toUpperCase(), ...ownerEntry[1].map((k) => k.toUpperCase())])
    : requestedUpper
    ? new Set([requestedUpper])
    : null;

  const candidates = [];
  if (requestedUpper) {
    Object.entries(cmObj).forEach(([gk, list]) => {
      if (String(gk).toUpperCase() === requestedUpper && Array.isArray(list)) {
        candidates.push(list);
      }
    });
  }
  Object.entries(cmObj).forEach(([gk, list]) => {
    if (!Array.isArray(list) || candidates.includes(list)) return;
    if (!allowedGroupKeys || allowedGroupKeys.has(String(gk).toUpperCase())) {
      candidates.push(list);
    }
  });
  for (const list of candidates) {
    const found = list.find(
      (item) =>
        item &&
        !item.is_hidden &&
        item.metric_name &&
        String(item.metric_name).trim().toLowerCase() === targetLower
    );
    if (found) return found;
  }
  return null;
}

function findBilateralCustomMetricByKeywords(test, expectedKeys = [], keywords = []) {
  const cmObj = test?.custom_metrics;
  if (!cmObj || typeof cmObj !== 'object') return null;
  for (const [groupKey, list] of Object.entries(cmObj)) {
    const keyUpper = String(groupKey || '').toUpperCase();
    if (
      expectedKeys.length > 0 &&
      !expectedKeys.some((k) => keyUpper.includes(String(k).toUpperCase()))
    ) {
      continue;
    }
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || item.is_hidden || !item.metric_name) continue;
      const nameLower = String(item.metric_name).trim().toLowerCase();
      if (!keywords.some((kw) => nameLower.includes(kw.toLowerCase()))) continue;
      const sx = parseNum(item.metric_value_sx);
      const dx = parseNum(item.metric_value_dx);
      if (sx !== null || dx !== null) {
        return {
          sx,
          dx,
          unit: item.unit ? String(item.unit).trim() : '',
          name: item.metric_name.trim()
        };
      }
    }
  }
  return null;
}

export function extractParamFromSingleTest(
  test,
  paramId,
  bodyMassKg = 75,
  expectedTestType = null,
  operatedSide = null
) {
  if (!test || typeof test !== 'object') return null;
  const bm = bodyMassKg > 0 ? bodyMassKg : 75;
  const effOpSide = resolveOperatedSideCode(operatedSide || test);
  const resolvedParam = PARAM_LEGACY_ALIAS[paramId] || paramId;

  const customParsed = parseCustomChartParamId(resolvedParam);
  if (customParsed) {
    if (expectedTestType) {
      const allowedKeys = REPORT_CATEGORY_CUSTOM_KEYS[expectedTestType] || [];
      if (allowedKeys.length > 0 && !allowedKeys.includes(customParsed.customTestType)) {
        return null;
      }
    }
    const item = findCustomMetricItemInTest(
      test,
      customParsed.customTestType,
      customParsed.metricName
    );
    if (!item) return null;
    const unit = cleanMetricUnit(item.unit);
    const isBi = Boolean(
      item.is_bilateral_lr ||
        (item.metric_value_sx !== null && item.metric_value_sx !== undefined) ||
        (item.metric_value_dx !== null && item.metric_value_dx !== undefined)
    );
    if (isBi) {
      const l = parseNum(item.metric_value_sx, true);
      const r = parseNum(item.metric_value_dx, true);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit, decimals: 1, yMin: 0, yMax: 100 };
    }
    const singleVal = parseNum(item.metric_value, true);
    if (singleVal === null) return null;
    return { isDual: false, single: singleVal, unit, decimals: 1, yMin: 0, yMax: 100 };
  }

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
      const lsiSummary = l !== null && r !== null ? calcClinicalLsiSummary(l, r, effOpSide) : null;
      const lsi = lsiSummary
        ? parseFloat(lsiSummary.lsiPct.toFixed(1))
        : parseNum(test.slDjRsiLsi ?? test.lsi_sl_dj_rsi_calculated);
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 115 };
    }

    // --- TEST 2: DROP JUMP BILATERALE (DJ_BILATERALE) ---
    case 'dj_ecc_impulse': {
      let l = parseNum(
        test.djEccImpulseSX ??
          test.dj_ecc_impulse_sx ??
          test.djBrakingImpulseSX ??
          test.dj_braking_impulse_sx
      );
      let r = parseNum(
        test.djEccImpulseDX ??
          test.dj_ecc_impulse_dx ??
          test.djBrakingImpulseDX ??
          test.dj_braking_impulse_dx
      );
      if (l === null && r === null) {
        const cmMatch = findBilateralCustomMetricByKeywords(
          test,
          ['RSI_DROP_JUMP', 'DJ_BILATERAL'],
          ['eccentric impulse', 'impulso eccentrico', 'eccentric braking', 'eccentric decel', 'ecc impulse', 'braking impulse', 'frenata']
        );
        if (cmMatch) {
          l = cmMatch.sx;
          r = cmMatch.dx;
        }
      }
      if (l !== null || r !== null) {
        return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 200 };
      }
      const singleImp = parseNum(test.djBrakingImpulse ?? test.dj_braking_impulse);
      if (singleImp !== null) {
        return { isDual: false, single: singleImp, unit: 'N·s', decimals: 1, yMin: 0, yMax: 250 };
      }
      return null;
    }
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
      // sl_cmj_peak_power_sx / _dx è salvato in W/kg (es. 28.5, 30.0, 24.0)
      const l = parseNum(test.slCmjPeakPowerSX ?? test.sl_cmj_peak_power_sx);
      const r = parseNum(test.slCmjPeakPowerDX ?? test.sl_cmj_peak_power_dx);
      if (l === null && r === null) return null;
      return {
        isDual: true,
        left: l !== null ? parseFloat(l.toFixed(1)) : null,
        right: r !== null ? parseFloat(r.toFixed(1)) : null,
        unit: 'W/kg',
        decimals: 1,
        yMin: 0,
        yMax: 50
      };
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
      const lsiSummary = l !== null && r !== null ? calcClinicalLsiSummary(l, r, effOpSide) : null;
      const lsi = lsiSummary
        ? parseFloat(lsiSummary.lsiPct.toFixed(1))
        : parseNum(test.slCmjHeightLsi ?? test.lsi_sl_cmj_height_calculated);
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 115 };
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
    case 'cmj_ecc_impulse': {
      let l = parseNum(
        test.eccBrakingSX ??
          test.ecc_braking_sx ??
          test.eccDecelSX ??
          test.ecc_decel_sx ??
          test.eccentricImpulseSX ??
          test.eccentric_impulse_sx
      );
      let r = parseNum(
        test.eccBrakingDX ??
          test.ecc_braking_dx ??
          test.eccDecelDX ??
          test.ecc_decel_dx ??
          test.eccentricImpulseDX ??
          test.eccentric_impulse_dx
      );
      const cmEcc = findBilateralCustomMetricByKeywords(
        test,
        ['CMJ_BILATERALE', 'CMJ_BILATERAL'],
        ['eccentric impulse', 'eccentric decel', 'eccentric braking', 'braking impulse', 'impulso frenata', 'impulso eccentrico', 'frenata']
      );
      if (cmEcc && (cmEcc.sx !== null || cmEcc.dx !== null)) {
        if (l === null || r === null || (l === r && cmEcc.sx !== cmEcc.dx)) {
          l = cmEcc.sx;
          r = cmEcc.dx;
        }
      }
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 200 };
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
      const lsi = calcClinicalLsiSummary(l, r, effOpSide) ?? parseNum(test.lsiQuad ?? test.lsi_quad_calculated);
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 115 };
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
      const lsi = calcClinicalLsiSummary(l, r, effOpSide) ?? parseNum(test.lsiFlex ?? test.lsi_curl_calculated);
      if (lsi === null) return null;
      return { isDual: false, single: lsi, unit: '%', decimals: 1, yMin: 40, yMax: 115 };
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
      const l = parseNum(test.singleHopSX ?? test.single_hop_sx);
      const r = parseNum(test.singleHopDX ?? test.single_hop_dx);
      const lsiSummary = l !== null && r !== null ? calcClinicalLsiSummary(l, r, effOpSide) : null;
      const sh = lsiSummary
        ? parseFloat(lsiSummary.lsiPct.toFixed(1))
        : parseNum(test.lsiSingleHop ?? test.lsi_single_hop);
      if (sh === null) return null;
      return { isDual: false, single: sh, unit: '%', decimals: 1, yMin: 50, yMax: 115 };
    }
    case 'triple_hop_lsi': {
      const l = parseNum(test.tripleHopSX ?? test.triple_hop_sx);
      const r = parseNum(test.tripleHopDX ?? test.triple_hop_dx);
      const lsiSummary = l !== null && r !== null ? calcClinicalLsiSummary(l, r, effOpSide) : null;
      const th = lsiSummary
        ? parseFloat(lsiSummary.lsiPct.toFixed(1))
        : parseNum(test.lsiTripleHop ?? test.lsi_triple_hop);
      if (th === null) return null;
      return { isDual: false, single: th, unit: '%', decimals: 1, yMin: 50, yMax: 115 };
    }

    default:
      return null;
  }
}

export function hasRecordedDataForTestType(
  testTypeId,
  tests = [],
  bodyMassKg = 75,
  operatedSide = null
) {
  const cat = getDynamicCategory(testTypeId, tests);
  if (!Array.isArray(tests) || tests.length === 0) return false;
  return tests.some((t) =>
    cat.metrics.some(
      (m) => extractParamFromSingleTest(t, m.id, bodyMassKg, testTypeId, operatedSide) !== null
    )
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
    sl_cmj_power: 'W/kg',
    sl_cmj_ecc_impulse: 'N·s',
    sl_cmj_lsi_height: '%',
    cmj_rsi_mod: 'm/s',
    cmj_jump_height: 'cm',
    cmj_conc_impulse: 'N·s',
    cmj_ecc_impulse: 'N·s',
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
    const extracted = extractParamFromSingleTest(
      t,
      resolvedParamId,
      bodyMassKg,
      expectedTestType,
      operatedSide
    );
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
      ? paramIds.slice(0, 2)
      : ['quad_max_force_lr'];

  const perMetric = ids.map((pid, slotIdx) => {
    const meta = getMetricMeta(expectedTestType, pid, sortedTests);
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

  return {
    metrics: perMetric,
    timeline,
    hasData: anyHasData,
    limbMode,
    operatedSide: operatedSide === 'SX' ? 'SX' : 'DX'
  };
}

function buildBalanceBarData(title, subtitle, leftVal, rightVal, unit, opSide = 'DX') {
  if (
    leftVal === null ||
    rightVal === null ||
    leftVal === undefined ||
    rightVal === undefined ||
    !Number.isFinite(Number(leftVal)) ||
    !Number.isFinite(Number(rightVal)) ||
    leftVal + rightVal <= 0
  ) {
    return { title, subtitle, hasData: false };
  }
  const total = leftVal + rightVal;
  const sxShare = (leftVal / total) * 100;
  const dxShare = 100 - sxShare;
  const opVal = opSide === 'SX' ? leftVal : rightVal;
  const healthyVal = opSide === 'SX' ? rightVal : leftVal;
  const lsiPct = healthyVal > 0 ? (opVal / healthyVal) * 100 : 0;
  // Formula clinica uniforme a tutti i test: Deficit = -(100 - LSI) = LSI - 100
  const deficitPct = lsiPct - 100;
  const deficitSign = deficitPct > 0 ? '+' : '';
  const isTarget = lsiPct >= 90;
  const metricSuffix = isTarget
    ? `LSI: ${lsiPct.toFixed(1)}%`
    : `LSI: ${lsiPct.toFixed(1)}% • Deficit ${opSide}: ${deficitSign}${deficitPct.toFixed(1)}%`;

  return {
    title,
    subtitle: cleanMetricUnit(subtitle) || subtitle,
    hasData: true,
    sxShare,
    dxShare,
    sxRaw: leftVal,
    dxRaw: rightVal,
    unit: cleanMetricUnit(unit) || unit,
    lsiPct,
    isTarget,
    operatedSide: opSide,
    summaryLabel: `SX ${sxShare.toFixed(1)}% | ${dxShare.toFixed(1)}% DX • ${metricSuffix}`
  };
}

function resolveLeftKpiItems(
  testTypeId,
  leftKpiIds = [],
  allSortedTests = [],
  bodyMassKg = 75,
  operatedSide = 'DX'
) {
  const sortedTests = sortTestsByDate(Array.isArray(allSortedTests) ? allSortedTests : []);
  const opSide = operatedSide === 'SX' ? 'SX' : 'DX';
  const healthySide = opSide === 'SX' ? 'DX' : 'SX';
  const bm = bodyMassKg > 0 ? bodyMassKg : 75;
  const normalizedIds = normalizeLeftKpisForTestType(testTypeId, leftKpiIds);

  const findLatestValid = (extractor) => {
    const valid = [];
    for (let i = 0; i < sortedTests.length; i += 1) {
      const res = extractor(sortedTests[i]);
      if (res !== null && res !== undefined) valid.push(res);
    }
    if (valid.length === 0) return { latest: null, prev: null };
    return {
      latest: valid[valid.length - 1],
      prev: valid.length > 1 ? valid[valid.length - 2] : null
    };
  };

  return normalizedIds.map((kpiId) => {
    switch (kpiId) {
      // --- QUADRICIPITE ---
      case 'kpi_quad_lsi': {
        const { latest, prev } = findLatestValid((t) => {
          const sx = parseNum(t.quadSano ?? t.iso_leg_ext_sx ?? t.legExtSX);
          const dx = parseNum(t.quadOp ?? t.iso_leg_ext_dx ?? t.legExtDX);
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        const prevLsi = prev ? calcClinicalLsiSummary(prev.sx, prev.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'lsi_hero',
          label: 'Simmetria Estensori (Peak Force)',
          lsi,
          delta: lsi && prevLsi ? calcDeltaPct(lsi.lsiPct, prevLsi.lsiPct) : null
        };
      }
      case 'kpi_quad_rel': {
        const { latest } = findLatestValid((t) => {
          const sx = parseNum(t.quadSano ?? t.iso_leg_ext_sx ?? t.legExtSX);
          const dx = parseNum(t.quadOp ?? t.iso_leg_ext_dx ?? t.legExtDX);
          if (sx === null && dx === null) return null;
          return {
            sx: sx !== null ? parseFloat((sx / bm).toFixed(2)) : null,
            dx: dx !== null ? parseFloat((dx / bm).toFixed(2)) : null
          };
        });
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Forza Relativa (N/kg)',
          unit: 'N/kg',
          decimals: 2,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          opSide
        };
      }
      case 'kpi_quad_rfd_lsi': {
        const { latest } = findLatestValid((t) => {
          const sx =
            parseNum(t.rfd100SX ?? t.rfd_100_sx ?? t.quadRfd100SX ?? t.quad_rfd_100_sx) ??
            extractCustomRfdSide(t, ['ISO_PUSH_LEG_EXT', 'ISO_EXT'], 'SX');
          const dx =
            parseNum(t.rfd100DX ?? t.rfd_100_dx ?? t.quadRfd100DX ?? t.quad_rfd_100_dx) ??
            extractCustomRfdSide(t, ['ISO_PUSH_LEG_EXT', 'ISO_EXT'], 'DX');
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'RFD 100ms',
          unit: 'N/s',
          decimals: 0,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          lsi,
          opSide
        };
      }

      // --- HAMSTRING ---
      case 'kpi_flex_lsi': {
        const { latest, prev } = findLatestValid((t) => {
          const sx = parseNum(t.flexSano ?? t.iso_leg_curl_sx ?? t.legCurlSX);
          const dx = parseNum(t.flexOp ?? t.iso_leg_curl_dx ?? t.legCurlDX);
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        const prevLsi = prev ? calcClinicalLsiSummary(prev.sx, prev.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'lsi_hero',
          label: 'Simmetria Flessori (Leg Curl)',
          lsi,
          delta: lsi && prevLsi ? calcDeltaPct(lsi.lsiPct, prevLsi.lsiPct) : null
        };
      }
      case 'kpi_hq_ratio': {
        const { latest } = findLatestValid((t) => {
          const fOp = parseNum(t.flexOp ?? t.iso_leg_curl_dx ?? t.legCurlDX);
          const qOp = parseNum(t.quadOp ?? t.iso_leg_ext_dx ?? t.legExtDX);
          const fSano = parseNum(t.flexSano ?? t.iso_leg_curl_sx ?? t.legCurlSX);
          const qSano = parseNum(t.quadSano ?? t.iso_leg_ext_sx ?? t.legExtSX);
          const sx = fSano !== null && qSano !== null && qSano > 0 ? parseFloat(((fSano / qSano) * 100).toFixed(1)) : null;
          const dx = fOp !== null && qOp !== null && qOp > 0 ? parseFloat(((fOp / qOp) * 100).toFixed(1)) : null;
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'H/Q Ratio (Target ≥ 60%)',
          unit: '%',
          decimals: 1,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          opSide
        };
      }
      case 'kpi_flex_rel': {
        const { latest } = findLatestValid((t) => {
          const sx = parseNum(t.flexSano ?? t.iso_leg_curl_sx ?? t.legCurlSX);
          const dx = parseNum(t.flexOp ?? t.iso_leg_curl_dx ?? t.legCurlDX);
          if (sx === null && dx === null) return null;
          return {
            sx: sx !== null ? parseFloat((sx / bm).toFixed(2)) : null,
            dx: dx !== null ? parseFloat((dx / bm).toFixed(2)) : null
          };
        });
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Forza Relativa (N/kg)',
          unit: 'N/kg',
          decimals: 2,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          opSide
        };
      }

      // --- CMJ BIPODALICO ---
      case 'kpi_cmj_power_bm': {
        const { latest, prev } = findLatestValid((t) => {
          const pp = parseNum(t.peakPower ?? t.peak_power_w ?? t.potenza_picco);
          return pp !== null ? parseFloat(pp.toFixed(1)) : null;
        });
        return {
          id: kpiId,
          kind: 'scalar',
          label: 'Peak Power / BM',
          value: latest,
          unit: 'W/kg',
          decimals: 1,
          delta: calcDeltaPct(latest, prev)
        };
      }
      case 'kpi_cmj_impulse_bars': {
        const { latest: latestEcc } = findLatestValid((t) => {
          let sx = parseNum(
            t.eccBrakingSX ??
              t.ecc_braking_sx ??
              t.eccDecelSX ??
              t.ecc_decel_sx ??
              t.eccentricBrakingSX ??
              t.eccentric_braking_sx ??
              t.eccentricImpulseSX ??
              t.eccentric_impulse_sx
          );
          let dx = parseNum(
            t.eccBrakingDX ??
              t.ecc_braking_dx ??
              t.eccDecelDX ??
              t.ecc_decel_dx ??
              t.eccentricBrakingDX ??
              t.eccentric_braking_dx ??
              t.eccentricImpulseDX ??
              t.eccentric_impulse_dx
          );
          const cmEcc = findBilateralCustomMetricByKeywords(
            t,
            ['CMJ_BILATERALE', 'CMJ_BILATERAL'],
            ['eccentric impulse', 'eccentric decel', 'eccentric braking', 'braking impulse', 'impulso frenata', 'impulso eccentrico', 'frenata']
          );
          if (cmEcc && cmEcc.sx !== null && cmEcc.dx !== null) {
            if (sx === null || dx === null || (sx === dx && cmEcc.sx !== cmEcc.dx)) {
              sx = cmEcc.sx;
              dx = cmEcc.dx;
            }
          }
          if (sx === null || dx === null) return null;
          return { sx, dx };
        });
        const { latest: latestConc } = findLatestValid((t) => {
          let sx = parseNum(t.concImpulseSX ?? t.conc_impulse_sx);
          let dx = parseNum(t.concImpulseDX ?? t.conc_impulse_dx);
          if (sx === null || dx === null) {
            const cmConc = findBilateralCustomMetricByKeywords(
              t,
              ['CMJ_BILATERALE', 'CMJ_BILATERAL'],
              ['concentric impulse', 'impulso concentrico', 'spinta']
            );
            if (cmConc && cmConc.sx !== null && cmConc.dx !== null) {
              sx = sx ?? cmConc.sx;
              dx = dx ?? cmConc.dx;
            }
          }
          if (sx === null || dx === null) return null;
          return { sx, dx };
        });
        return {
          id: kpiId,
          kind: 'impulse_balance',
          brakingBar: buildBalanceBarData(
            'Asimmetria Frenata',
            'Eccentric Impulse',
            latestEcc?.sx ?? null,
            latestEcc?.dx ?? null,
            'N·s',
            opSide
          ),
          propulsionBar: buildBalanceBarData(
            'Asimmetria Spinta',
            'Concentric Imp.',
            latestConc?.sx ?? null,
            latestConc?.dx ?? null,
            'N·s',
            opSide
          )
        };
      }
      case 'kpi_cmj_ecc_impulse_lr': {
        const { latest } = findLatestValid((t) => {
          let sx = parseNum(
            t.eccBrakingSX ??
              t.ecc_braking_sx ??
              t.eccDecelSX ??
              t.ecc_decel_sx ??
              t.eccentricImpulseSX ??
              t.eccentric_impulse_sx
          );
          let dx = parseNum(
            t.eccBrakingDX ??
              t.ecc_braking_dx ??
              t.eccDecelDX ??
              t.ecc_decel_dx ??
              t.eccentricImpulseDX ??
              t.eccentric_impulse_dx
          );
          const cmEcc = findBilateralCustomMetricByKeywords(
            t,
            ['CMJ_BILATERALE', 'CMJ_BILATERAL'],
            ['eccentric impulse', 'eccentric decel', 'eccentric braking', 'braking impulse', 'impulso frenata', 'impulso eccentrico', 'frenata']
          );
          if (cmEcc && (cmEcc.sx !== null || cmEcc.dx !== null)) {
            if (sx === null || dx === null || (sx === dx && cmEcc.sx !== cmEcc.dx)) {
              sx = cmEcc.sx;
              dx = cmEcc.dx;
            }
          }
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Eccentric Impulse (N·s)',
          unit: 'N·s',
          decimals: 1,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          lsi,
          opSide
        };
      }
      case 'kpi_cmj_rfd': {
        const { latest, prev } = findLatestValid((t) =>
          parseNum(t.eccBrakingRfd ?? t.ecc_braking_rfd ?? t.eccentric_braking_rfd)
        );
        return {
          id: kpiId,
          kind: 'scalar',
          label: 'Eccentric Braking RFD',
          value: latest,
          unit: 'N/s',
          decimals: 0,
          delta: calcDeltaPct(latest, prev)
        };
      }
      case 'kpi_cmj_ct': {
        const { latest, prev } = findLatestValid((t) =>
          parseNum(t.contractionTime ?? t.contraction_time_ms ?? t.tempo_contrazione)
        );
        return {
          id: kpiId,
          kind: 'scalar',
          label: 'Contraction Time',
          value: latest,
          unit: 'ms',
          decimals: 0,
          delta: calcDeltaPct(latest, prev)
        };
      }

      // --- SL CMJ ---
      case 'kpi_sl_cmj_lsi': {
        const { latest, prev } = findLatestValid((t) => {
          const sx = parseNum(t.slCmjHeightSX ?? t.sl_cmj_height_sx);
          const dx = parseNum(t.slCmjHeightDX ?? t.sl_cmj_height_dx);
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        const prevLsi = prev ? calcClinicalLsiSummary(prev.sx, prev.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'lsi_hero',
          label: 'Simmetria SL CMJ (Altezza)',
          lsi,
          delta: lsi && prevLsi ? calcDeltaPct(lsi.lsiPct, prevLsi.lsiPct) : null
        };
      }
      case 'kpi_sl_cmj_power_bm': {
        const { latest } = findLatestValid((t) => {
          const sx = parseNum(t.slCmjPeakPowerSX ?? t.sl_cmj_peak_power_sx);
          const dx = parseNum(t.slCmjPeakPowerDX ?? t.sl_cmj_peak_power_dx);
          if (sx === null && dx === null) return null;
          return {
            sx: sx !== null ? parseFloat(sx.toFixed(1)) : null,
            dx: dx !== null ? parseFloat(dx.toFixed(1)) : null
          };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Peak Power / BM (W/kg)',
          unit: 'W/kg',
          decimals: 1,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          lsi,
          opSide
        };
      }
      case 'kpi_sl_cmj_ecc_lsi': {
        const { latest } = findLatestValid((t) => {
          const sx = parseNum(t.slCmjEccImpulseSX ?? t.sl_cmj_ecc_impulse_sx);
          const dx = parseNum(t.slCmjEccImpulseDX ?? t.sl_cmj_ecc_impulse_dx);
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Eccentric Braking Impulse',
          unit: 'N·s',
          decimals: 1,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          lsi,
          opSide
        };
      }

      // --- DROP JUMP BIPODALICO ---
      case 'kpi_dj_ecc_impulse_lsi': {
        const { latest } = findLatestValid((t) => {
          let sx = parseNum(
            t.djEccImpulseSX ??
              t.dj_ecc_impulse_sx ??
              t.djBrakingImpulseSX ??
              t.dj_braking_impulse_sx
          );
          let dx = parseNum(
            t.djEccImpulseDX ??
              t.dj_ecc_impulse_dx ??
              t.djBrakingImpulseDX ??
              t.dj_braking_impulse_dx
          );
          if (sx === null && dx === null) {
            const cmEcc = findBilateralCustomMetricByKeywords(
              t,
              ['RSI_DROP_JUMP', 'DJ_BILATERAL'],
              ['eccentric impulse', 'impulso eccentrico', 'eccentric braking', 'eccentric decel', 'ecc impulse', 'braking impulse', 'frenata']
            );
            if (cmEcc) {
              sx = cmEcc.sx;
              dx = cmEcc.dx;
            }
          }
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Eccentric Impulse (N·s)',
          unit: 'N·s',
          decimals: 1,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          lsi,
          opSide
        };
      }
      case 'kpi_dj_landing_lsi': {
        const { latest } = findLatestValid((t) => {
          const sx = parseNum(t.djLandingPeakSX ?? t.dj_landing_peak_sx);
          const dx = parseNum(t.djLandingPeakDX ?? t.dj_landing_peak_dx);
          if (sx !== null || dx !== null) return { sx, dx, isDual: true };
          const singleF = parseNum(t.djBrakingForce ?? t.dj_braking_force);
          if (singleF !== null) return { single: singleF, isDual: false };
          return null;
        });
        if (latest && !latest.isDual) {
          return {
            id: kpiId,
            kind: 'scalar',
            label: 'Peak Landing Force',
            value: latest.single,
            unit: 'N',
            decimals: 0
          };
        }
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Peak Landing Force (N)',
          unit: 'N',
          decimals: 0,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          lsi,
          opSide
        };
      }
      case 'kpi_dj_gct_target': {
        const { latest, prev } = findLatestValid((t) => parseNum(t.djContactTime ?? t.dj_contact_time));
        const isFast = latest !== null && latest <= 250;
        return {
          id: kpiId,
          kind: 'status_badge',
          label: 'Soglia Reattività GCT (< 250ms)',
          valueText: latest !== null ? `${Math.round(latest)} ms` : 'N/D',
          badgeText: latest !== null ? (isFast ? 'SSC Rapido OK' : 'Tempo > 250 ms') : 'N/D',
          isPositive: isFast,
          delta: calcDeltaPct(latest, prev)
        };
      }
      case 'kpi_dj_rsi_delta': {
        const { latest, prev } = findLatestValid((t) => {
          let rsi = parseNum(t.rsiDropJump ?? t.dj_rsi);
          if (rsi === null) {
            const jh = parseNum(t.djJumpHeight ?? t.dj_jump_height);
            const ct = parseNum(t.djContactTime ?? t.dj_contact_time);
            if (jh !== null && ct !== null && ct > 0) {
              rsi = parseFloat(((jh / 100) / (ct / 1000)).toFixed(2));
            }
          }
          return rsi;
        });
        return {
          id: kpiId,
          kind: 'status_badge',
          label: 'Progressione RSI',
          valueText: latest !== null ? `${latest.toFixed(2)} m/s` : 'N/D',
          badgeText: calcDeltaPct(latest, prev) || 'Prima Valutazione',
          isPositive: latest !== null && latest >= 1.3
        };
      }

      // --- SL DROP JUMP ---
      case 'kpi_sl_dj_lsi': {
        const { latest, prev } = findLatestValid((t) => {
          const sx = parseNum(t.slDjRsiSX ?? t.sl_dj_rsi_sx);
          const dx = parseNum(t.slDjRsiDX ?? t.sl_dj_rsi_dx);
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        const prevLsi = prev ? calcClinicalLsiSummary(prev.sx, prev.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'lsi_hero',
          label: 'Simmetria SL Drop Jump (RSI)',
          lsi,
          delta: lsi && prevLsi ? calcDeltaPct(lsi.lsiPct, prevLsi.lsiPct) : null
        };
      }
      case 'kpi_sl_dj_ct': {
        const { latest } = findLatestValid((t) => {
          const sx = parseNum(t.slDjCtSX ?? t.sl_dj_ct_sx);
          const dx = parseNum(t.slDjCtDX ?? t.sl_dj_ct_dx);
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Contact Time / GCT (ms)',
          unit: 'ms',
          decimals: 0,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          opSide
        };
      }
      case 'kpi_sl_dj_height_lsi': {
        const { latest } = findLatestValid((t) => {
          const sx = parseNum(t.slDjHeightSX ?? t.sl_dj_height_sx);
          const dx = parseNum(t.slDjHeightDX ?? t.sl_dj_height_dx);
          if (sx === null && dx === null) return null;
          return { sx, dx };
        });
        const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
        return {
          id: kpiId,
          kind: 'dual_compact',
          label: 'Jump Height (cm)',
          unit: 'cm',
          decimals: 1,
          sx: latest?.sx ?? null,
          dx: latest?.dx ?? null,
          lsi,
          opSide
        };
      }

      // --- IMTP & HOP ---
      case 'kpi_imtp_rel': {
        const { latest, prev } = findLatestValid((t) => {
          const f = parseNum(t.imtpForce ?? t.imtp_peak_force);
          return f !== null ? parseFloat((f / bm).toFixed(1)) : null;
        });
        return {
          id: kpiId,
          kind: 'scalar',
          label: 'IMTP Forza Relativa',
          value: latest,
          unit: 'N/kg',
          decimals: 1,
          delta: calcDeltaPct(latest, prev)
        };
      }
      case 'kpi_hop_lsi': {
        const { latest } = findLatestValid((t) => {
          let sh = parseNum(t.lsiSingleHop ?? t.lsi_single_hop);
          if (sh === null) {
            const l = parseNum(t.singleHopSX ?? t.single_hop_sx);
            const r = parseNum(t.singleHopDX ?? t.single_hop_dx);
            if (l !== null && r !== null) {
              sh = calcClinicalLsiSummary(l, r, opSide)?.lsiPct ?? null;
            }
          }
          let th = parseNum(t.lsiTripleHop ?? t.lsi_triple_hop);
          if (th === null) {
            const l = parseNum(t.tripleHopSX ?? t.triple_hop_sx);
            const r = parseNum(t.tripleHopDX ?? t.triple_hop_dx);
            if (l !== null && r !== null) {
              th = calcClinicalLsiSummary(l, r, opSide)?.lsiPct ?? null;
            }
          }
          if (sh === null && th === null) return null;
          return { sh, th };
        });
        return {
          id: kpiId,
          kind: 'status_badge',
          label: `Hop Tests LSI (${opSide}/${healthySide})`,
          valueText: latest
            ? `Single: ${latest.sh !== null ? `${latest.sh.toFixed(1)}%` : 'N/D'} • Triple: ${
                latest.th !== null ? `${latest.th.toFixed(1)}%` : 'N/D'
              }`
            : 'N/D',
          badgeText: latest?.sh >= 90 && (latest?.th === null || latest?.th >= 90) ? 'Target ≥ 90%' : 'In recupero',
          isPositive: Boolean(latest?.sh >= 90)
        };
      }

      default: {
        const customKpi = parseCustomKpiId(kpiId);
        if (customKpi) {
          if (customKpi.mode === 'lr' || customKpi.mode === 'bar') {
            let detectedUnit = '';
            const { latest } = findLatestValid((t) => {
              const item = findCustomMetricItemInTest(
                t,
                customKpi.customTestType,
                customKpi.metricName
              );
              if (!item) return null;
              if (item.unit) detectedUnit = String(item.unit).trim();
              const sx = parseNum(item.metric_value_sx, true);
              const dx = parseNum(item.metric_value_dx, true);
              if (sx === null && dx === null) return null;
              return { sx, dx };
            });
            if (customKpi.mode === 'bar') {
              const cleanU = cleanMetricUnit(detectedUnit);
              return {
                id: kpiId,
                kind: 'single_balance',
                bar: buildBalanceBarData(
                  customKpi.metricName.replace(/\(+\s*([^()]+?)\s*\)+/g, '($1)').trim(),
                  cleanU || 'Bilanciamento L/R',
                  latest?.sx ?? null,
                  latest?.dx ?? null,
                  cleanU,
                  opSide
                )
              };
            }
            const cleanU = cleanMetricUnit(detectedUnit);
            const lsi = latest ? calcClinicalLsiSummary(latest.sx, latest.dx, opSide) : null;
            return {
              id: kpiId,
              kind: 'dual_compact',
              label: formatMetricLabelWithUnit(customKpi.metricName, cleanU),
              unit: cleanU,
              decimals: 1,
              sx: latest?.sx ?? null,
              dx: latest?.dx ?? null,
              lsi,
              opSide
            };
          }

          let detectedUnit = '';
          const { latest, prev } = findLatestValid((t) => {
            const item = findCustomMetricItemInTest(
              t,
              customKpi.customTestType,
              customKpi.metricName
            );
            if (!item) return null;
            if (item.unit) detectedUnit = String(item.unit).trim();
            return parseNum(item.metric_value, true);
          });
          const cleanU = cleanMetricUnit(detectedUnit);
          return {
            id: kpiId,
            kind: 'scalar',
            label: customKpi.metricName.replace(/\(+\s*([^()]+?)\s*\)+/g, '($1)').trim(),
            value: latest,
            unit: cleanU,
            decimals: 1,
            delta: calcDeltaPct(latest, prev)
          };
        }
        return { id: kpiId, kind: 'scalar', label: kpiId, value: null, unit: '', decimals: 1 };
      }
    }
  });
}

// ============================================================================
// 4. MICRO-GRAFICO SVG CON DOPPIO ASSE Y OBBLIGATORIO & ANTI-COLLISIONE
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
  const activeMetricsWithData = metrics.filter((m) => m.hasData && m.series?.length > 0);
  // Doppio Asse Y obbligatorio ogni volta che ci sono 2 metriche con unità/scale distinte
  const showRightAxis =
    activeMetricsWithData.length === 2 &&
    (activeMetricsWithData[0].unit !== activeMetricsWithData[1].unit ||
      !activeMetricsWithData.some((m) => m.isDual));

  const width = 280;
  const height = 132;
  const margin = {
    top: 20,
    right: 20,
    left: 20,
    bottom: 30
  };

  if (!hasData || timeline.length === 0) {
    return (
      <div className="relative w-full h-[108px] bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-1.5 flex flex-col items-center justify-center text-center font-sans">
        <span className="text-[8.5px] font-bold text-slate-400 leading-tight">
          Nessun dato registrato
        </span>
      </div>
    );
  }

  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const getX = (i, total) =>
    total > 1 ? margin.left + (i / (total - 1)) * plotW : margin.left + plotW / 2;

  const timelineIndexByKey = new Map();
  timeline.forEach((t, i) => {
    timelineIndexByKey.set(String(t.testId || `${t.date}-${t.testIdx}`), i);
  });

  const lines = [];
  const axisRanges = [];
  // Due bande verticali strettamente disgiunte per evitare ogni collisione quando sono attive 2 metriche (es. CMJ Altezza + RSImod)
  const laneBounds = showRightAxis
    ? [
        [0.1, 0.36],
        [0.54, 0.8]
      ]
    : [
        [0.14, 0.72],
        [0.52, 0.82]
      ];

  metrics.slice(0, 2).forEach((m, metricSlotIdx) => {
    if (!m.hasData || !m.series || m.series.length === 0) return;

    const activeLimb = m.isDual ? (limbMode === 'SX' || limbMode === 'DX' ? limbMode : 'BOTH') : 'BOTH';
    const showLeft = m.isDual && (activeLimb === 'BOTH' || activeLimb === 'SX');
    const showRight = m.isDual && (activeLimb === 'BOTH' || activeLimb === 'DX');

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
    // Domain con margine verticale ampio (es. dataMin - 2 / dataMax + 2) per non tagliare mai le etichette sotto i punti inferiori (es. 7.1 in SL CMJ)
    const minPad = rawMax <= 3 ? 0.15 : 2;
    const domainPad = rawSpan > 0 ? Math.max(rawSpan * 0.22, minPad) : Math.max(Math.abs(rawMin) * 0.2, minPad);
    const sMin = rawMin - domainPad;
    const sMax = rawMax + domainPad;
    const valSpan = sMax - sMin;

    const [topFrac, botFrac] =
      metrics.length > 1
        ? laneBounds[metricSlotIdx % laneBounds.length]
        : [0.12, 0.6];

    const yAxisId = showRightAxis && metricSlotIdx === 1 ? 'right' : 'left';

    axisRanges.push({
      yAxisId,
      slotIdx: metricSlotIdx,
      min: sMin,
      max: sMax,
      decimals: m.decimals ?? 1,
      unit: m.unit || '',
      topY: margin.top + plotH * topFrac,
      botY: margin.top + plotH * botFrac,
      stroke: m.isDual ? '#0284c7' : m.palette.stroke,
      labelFill: m.isDual ? '#0369a1' : m.palette.labelFill
    });

    const normalizeY = (val) => {
      if (valSpan > 0) {
        const ratio = (val - sMin) / valSpan;
        return margin.top + plotH * (botFrac - ratio * (botFrac - topFrac));
      }
      return margin.top + plotH * ((topFrac + botFrac) / 2);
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
              xIdx: tIdx,
              x: getX(tIdx, timeline.length),
              y: normalizeY(s.left),
              val: s.left
            };
          })
          .filter(Boolean);

        if (pts.length > 0) {
          const shortPrefix = metrics.length === 1 ? '' : `${m.label.split('(')[0].trim()} `;
          lines.push({
            key: `${m.paramId}-sx`,
            yAxisId,
            legendLabel: `${shortPrefix}SX ${isLeftOperated ? '(Op.)' : '(Sano)'}`.trim(),
            stroke: isLeftOperated ? '#0284c7' : '#64748b',
            labelFill: isLeftOperated ? '#0369a1' : '#475569',
            dotClass: isLeftOperated ? 'bg-sky-600' : 'bg-slate-500',
            decimals: m.decimals ?? 1,
            unit: m.unit || '',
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
              xIdx: tIdx,
              x: getX(tIdx, timeline.length),
              y: normalizeY(s.right),
              val: s.right
            };
          })
          .filter(Boolean);

        if (pts.length > 0) {
          const shortPrefix = metrics.length === 1 ? '' : `${m.label.split('(')[0].trim()} `;
          lines.push({
            key: `${m.paramId}-dx`,
            yAxisId,
            legendLabel: `${shortPrefix}DX ${isRightOperated ? '(Op.)' : '(Sano)'}`.trim(),
            stroke: isRightOperated ? '#0284c7' : '#64748b',
            labelFill: isRightOperated ? '#0369a1' : '#475569',
            dotClass: isRightOperated ? 'bg-sky-600' : 'bg-slate-500',
            decimals: m.decimals ?? 1,
            unit: m.unit || '',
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
            xIdx: tIdx,
            x: getX(tIdx, timeline.length),
            y: normalizeY(s.single),
            val: s.single
          };
        })
        .filter(Boolean);

      if (pts.length > 0) {
        lines.push({
          key: m.paramId,
          yAxisId,
          legendLabel: m.label,
          stroke: lineSlot === 0 ? '#0284c7' : '#059669',
          labelFill: lineSlot === 0 ? '#0369a1' : '#065f46',
          dotClass: lineSlot === 0 ? 'bg-sky-600' : 'bg-emerald-600',
          decimals: m.decimals ?? 1,
          unit: m.unit || '',
          points: pts
        });
      }
    }
  });

  // Regola deterministica anti-collisione:
  // Per ogni ascissa X: la serie superiore ha sempre dy=-10 sopra il punto, l'inferiore dy=+16 sotto il punto.
  const ptsByXIdx = new Map();
  lines.forEach((line, lIdx) => {
    line.points.forEach((pt, pIdx) => {
      if (!ptsByXIdx.has(pt.xIdx)) ptsByXIdx.set(pt.xIdx, []);
      ptsByXIdx.get(pt.xIdx).push({ lIdx, pIdx, y: pt.y, x: pt.x });
    });
  });

  const minLabelY = 12;
  const maxLabelY = height - margin.bottom - 3;

  ptsByXIdx.forEach((group) => {
    group.sort((a, b) => a.y - b.y || a.lIdx - b.lIdx);
    group.forEach((item, rank) => {
      const lineObj = lines[item.lIdx];
      const pt = lineObj.points[item.pIdx];
      let targetDy = rank === 0 ? -9 : 14;
      // Quando ci sono 2 metriche con assi Y separati (banda sup. vs banda inf.), mantiene sempre la sup. sopra e l'inf. sotto
      if (showRightAxis && lines.length === 2 && group.length <= 2) {
        targetDy = lineObj.yAxisId === 'left' ? -9 : 14;
      }
      let targetDx = 0;
      if (rank >= 2) {
        targetDy = rank % 2 === 0 ? -14 : 15;
        targetDx = rank % 2 === 0 ? -10 : 10;
      }
      const clampedY = Math.max(minLabelY, Math.min(maxLabelY, pt.y + targetDy));
      pt.ptDy = clampedY - pt.y;
      pt.ptDx = targetDx;
    });
  });

  const leftAxis = axisRanges.find((a) => a.yAxisId === 'left') || axisRanges[0] || null;
  const rightAxis = showRightAxis ? axisRanges.find((a) => a.yAxisId === 'right') || null : null;
  const gridRatios = [0.15, 0.5, 0.85];

  return (
    <div className="relative w-full bg-[#f8fafc] print:bg-white border border-slate-200 rounded-lg px-1.5 pt-1 pb-0.5 font-sans">
      {/* Legenda Compatta Color-Coded (nessun contatore "N val.") */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-0.5 mb-0.5 leading-none">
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

      <svg
        width="100%"
        height="108"
        viewBox={`0 0 ${width} ${height}`}
        className="overflow-visible block"
      >
        {/* Griglia Orizzontale Normalizzata */}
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

        {/* Asse Y Sinistro e Destro senza tick numerici (valori già mostrati sopra ogni punto) */}
        {leftAxis && (
          <line
            x1={margin.left}
            y1={margin.top}
            x2={margin.left}
            y2={height - margin.bottom}
            stroke="#cbd5e1"
            strokeWidth="0.7"
          />
        )}
        {rightAxis && (
          <line
            x1={width - margin.right}
            y1={margin.top}
            x2={width - margin.right}
            y2={height - margin.bottom}
            stroke="#cbd5e1"
            strokeWidth="0.7"
          />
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
                y={height - 7}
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

        {/* Curve Indipendenti + Dots + Valori con alone bianco anti-collisione */}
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
                    strokeWidth="1.1"
                  />
                  <text
                    x={p.x + (p.ptDx ?? 0)}
                    y={p.y}
                    dy={p.ptDy ?? -10}
                    textAnchor="middle"
                    fill={line.labelFill}
                    style={{
                      paintOrder: 'stroke',
                      stroke: 'rgba(255, 255, 255, 0.94)',
                      strokeWidth: '3.4px',
                      strokeLinejoin: 'round'
                    }}
                    className="text-[8.5px] font-extrabold select-none"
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

function ForceDecksBalanceBarRow({ bar }) {
  if (!bar || !bar.hasData) {
    return (
      <div className="space-y-0.5">
        <div className="flex items-center justify-between text-[6.5px] font-bold text-slate-600">
          <span>{bar?.title || 'Bilanciamento L/R'}</span>
          <span className="text-slate-400">N/D</span>
        </div>
        <div className="h-2 w-full rounded bg-slate-100 border border-slate-200 relative">
          <div className="absolute left-1/2 top-0 bottom-0 w-[1.5px] bg-slate-400 -translate-x-1/2" />
        </div>
      </div>
    );
  }

  const opColorHex = bar.isTarget ? '#0284c7' : '#d97706';
  const healthyColorHex = '#64748b';
  const sxBg = bar.operatedSide === 'SX' ? opColorHex : healthyColorHex;
  const dxBg = bar.operatedSide === 'DX' ? opColorHex : healthyColorHex;

  return (
    <div className="space-y-0.5">
      <div className="text-[6.1px] font-extrabold text-slate-800 print:text-black uppercase tracking-tight leading-tight">
        {bar.title}{' '}
        {bar.subtitle && (
          <span className="font-semibold text-slate-500 normal-case">({bar.subtitle})</span>
        )}
      </div>

      {/* Barra orizzontale divergente L/R stile ForceDecks con tacca centrale 0% */}
      <div className="relative h-2.5 w-full rounded overflow-hidden border border-slate-300 flex bg-slate-100">
        <div
          style={{ width: `${bar.sxShare.toFixed(1)}%`, backgroundColor: sxBg }}
          className="h-full transition-all"
          title={`SX: ${bar.sxRaw} ${bar.unit} (${bar.sxShare.toFixed(1)}%)`}
        />
        <div
          style={{ width: `${bar.dxShare.toFixed(1)}%`, backgroundColor: dxBg }}
          className="h-full transition-all"
          title={`DX: ${bar.dxRaw} ${bar.unit} (${bar.dxShare.toFixed(1)}%)`}
        />
        {/* Tacca centrale 0% asimmetria */}
        <div
          className="absolute left-1/2 top-0 bottom-0 w-[1.5px] bg-slate-900 z-10 -translate-x-1/2"
          title="0% Asimmetria (50% / 50%)"
        />
      </div>

      <div
        className={`text-[6.4px] font-extrabold font-mono leading-tight ${
          bar.isTarget ? 'text-sky-700' : 'text-amber-700'
        } print:text-black`}
      >
        {bar.summaryLabel}
      </div>
    </div>
  );
}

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
  onToggleLeftKpi,
  onChangeLimbMode,
  onMoveBlock,
  onToggleColSpan,
  onInsertNoteAfter,
  onRemoveCard,
  onOpenValdCatalog,
  onDragStart,
  onDragOver,
  onDrop
}) {
  const activeTestType =
    card.testType || inferTestTypeFromParam(card.selectedParam, card.title);
  const activeCategory = useMemo(
    () => getDynamicCategory(activeTestType, tests),
    [activeTestType, tests]
  );
  const opSide = operatedSide === 'SX' ? 'SX' : 'DX';
  const valdCatalogCount = useMemo(
    () =>
      collectValdMetricCatalogForTestType(
        tests,
        REPORT_CATEGORY_CUSTOM_KEYS[activeTestType] ||
          (isDynamicValdCategory(activeTestType) ? [activeTestType] : []),
        opSide
      ).length,
    [tests, activeTestType, opSide]
  );

  const activeParams = useMemo(
    () =>
      normalizeSelectedParamsForTestType(
        activeTestType,
        card.selectedParams,
        card.selectedParam,
        tests
      ),
    [activeTestType, card.selectedParams, card.selectedParam, tests]
  );

  const activeLeftKpis = useMemo(
    () => normalizeLeftKpisForTestType(activeTestType, card.leftKpis, tests),
    [activeTestType, card.leftKpis, tests]
  );

  const anySupportsLimb = useMemo(
    () => activeParams.some((pid) => getMetricMeta(activeTestType, pid, tests)?.supportsLimb),
    [activeTestType, activeParams, tests]
  );

  const activeLimbMode = anySupportsLimb
    ? card.limbMode === 'SX' || card.limbMode === 'DX'
      ? card.limbMode
      : 'BOTH'
    : 'BOTH';

  const IconComp = card.icon || ICON_BY_KEY[card.iconKey || activeCategory.iconKey] || Activity;

  const orderedCategories = useMemo(() => {
    const dynCats = collectDynamicValdCategories(tests).map((id) => getDynamicCategory(id, tests));
    return [...REPORT_TEST_CATEGORIES, ...dynCats].sort((a, b) => {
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

  const leftKpiItems = useMemo(
    () =>
      resolveLeftKpiItems(
        activeTestType,
        activeLeftKpis,
        tests,
        bodyMassKg,
        opSide
      ),
    [activeTestType, activeLeftKpis, tests, bodyMassKg, opSide]
  );

  // Metriche VALD flaggate dall'operatore (incluse automaticamente nella scheda Report A4)
  const autoExtraValdItems = useMemo(() => {
    const customKpiIds = (activeCategory.kpiOptions || [])
      .filter(
        (opt) =>
          (opt.id.startsWith('kpi_custom_lr::') || opt.id.startsWith('kpi_custom_scalar::')) &&
          !activeLeftKpis.includes(opt.id)
      )
      .map((opt) => opt.id);
    if (customKpiIds.length === 0) return [];
    return customKpiIds
      .map((kid) => resolveLeftKpiItems(activeTestType, [kid], tests, bodyMassKg, opSide)[0])
      .filter((item) => {
        if (!item) return false;
        if (item.kind === 'dual_compact') return item.sx !== null || item.dx !== null;
        if (item.kind === 'scalar') return item.value !== null;
        return false;
      });
  }, [activeCategory, activeLeftKpis, activeTestType, tests, bodyMassKg, opSide]);

  const spanClass =
    card.colSpan === 2
      ? 'sm:col-span-2 print:col-span-2 print-col-span-2'
      : 'col-span-1 print-col-span-1';

  const displayTitle = card.customTitle
    ? stripNumericTitlePrefix(card.title || activeCategory.label)
    : stripNumericTitlePrefix(activeCategory.label || card.title);

  return (
    <div
      draggable
      onDragStart={() => onDragStart && onDragStart(index)}
      onDragOver={(e) => onDragOver && onDragOver(e, index)}
      onDrop={() => onDrop && onDrop(index)}
      style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
      className={`print-report-card report-card-vald ${spanClass} bg-white print:bg-white print:text-black print:shadow-none border border-slate-200 print:border-slate-300 rounded-xl p-2.5 print:p-2 shadow-2xs space-y-1 flex flex-col justify-between break-inside-avoid text-slate-900 font-sans transition-all`}
    >
      {/* HEADER CARD: TEST SELECTOR + CONFIGURATORE INDIPENDENTE SINISTRA (KPI) / DESTRA (TREND MAX 2) */}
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
            {/* TITOLO PULITO (SENZA NUMERI RESIDUI NE' "DATO DEL ...") */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={activeTestType}
                onChange={(e) => onChangeTestType && onChangeTestType(card.id, e.target.value)}
                title="Seleziona Test Clinico"
                className="bg-transparent hover:bg-slate-100 text-slate-900 text-[10.5px] font-black border border-transparent hover:border-slate-300 focus:border-cyan-600 rounded px-0.5 py-0 focus:outline-none cursor-pointer max-w-[230px] truncate no-print"
              >
                {orderedCategories
                  .filter((cat) => testAvailabilityMap[cat.id] || cat.id === activeTestType)
                  .map((cat) => {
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
                  title="Filtro arto sul grafico destro"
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
            </div>

            {/* PILLS INDIPENDENTI: KPI SINISTRA vs GRAFICO DESTRA (MAX 2) — SOLO SCHERMO */}
            <div className="space-y-0.5 no-print print:hidden">
              {(activeCategory.kpiOptions || []).length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[6.5px] font-extrabold text-slate-500 uppercase mr-0.5">
                    KPI SX:
                  </span>
                  {(activeCategory.kpiOptions || []).map((kOpt) => {
                    const isSelected = activeLeftKpis.includes(kOpt.id);
                    const isLockedLast = isSelected && activeLeftKpis.length <= 1;
                    const isLockedMax = !isSelected && activeLeftKpis.length >= 3;
                    return (
                      <button
                        key={kOpt.id}
                        type="button"
                        disabled={isLockedLast || isLockedMax}
                        onClick={() => onToggleLeftKpi && onToggleLeftKpi(card.id, kOpt.id)}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[6.8px] font-extrabold border transition-all ${
                          isSelected
                            ? 'bg-sky-50 text-sky-900 border-sky-400 cursor-pointer'
                            : isLockedMax
                            ? 'bg-slate-50 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-300 cursor-pointer'
                        }`}
                      >
                        <span>{kOpt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[6.5px] font-extrabold text-slate-500 uppercase mr-0.5">
                  Grafico DX (max 2):
                </span>
                {activeCategory.metrics.map((m) => {
                  const slotIdx = activeParams.indexOf(m.id);
                  const isSelected = slotIdx !== -1;
                  const palette = isSelected
                    ? MULTI_METRIC_PALETTE[slotIdx] || MULTI_METRIC_PALETTE[0]
                    : null;
                  const isLockedLast = isSelected && activeParams.length <= 1;
                  const isLockedMax = !isSelected && activeParams.length >= 2;

                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={isLockedLast || isLockedMax}
                      onClick={() => onToggleParam && onToggleParam(card.id, m.id)}
                      title={
                        isLockedLast
                          ? 'Almeno 1 serie deve restare attiva'
                          : isLockedMax
                          ? 'Massimo 2 serie sul grafico per evitare sovrapposizioni'
                          : isSelected
                          ? `Rimuovi ${m.label}`
                          : `Plotta ${m.label} sul grafico (max 2)`
                      }
                      className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[6.8px] font-extrabold border transition-all ${
                        isSelected
                          ? `${palette.pillActiveClass} ${
                              isLockedLast ? 'cursor-default' : 'cursor-pointer'
                            }`
                          : isLockedMax
                          ? 'bg-slate-50 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-300 cursor-pointer'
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
            </div>

            {/* SOTTOTITOLO PULITO SOLO STAMPA A4 */}
            <div className="hidden print-only-inline text-[6.8px] font-bold text-slate-600 print:text-slate-700 leading-tight">
              Trend: {activeParams.map((pid) => getMetricMeta(activeTestType, pid, tests)?.label || pid).join(' • ')}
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
            onClick={() =>
              onOpenValdCatalog && onOpenValdCatalog(activeTestType, activeCategory.label)
            }
            title="Metti o togli il flag alle metriche VALD da mostrare nel Report A4"
            className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[7px] flex items-center gap-0.5 cursor-pointer"
          >
            <CheckSquare className="w-2.5 h-2.5" />
            <span>Metriche visibili{valdCatalogCount > 0 ? ` (${valdCatalogCount})` : ''}</span>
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

      {/* BODY CARD SVINCOLATO: KPI & ASIMMETRIE (SINISTRA) vs TREND LONGITUDINALE (DESTRA) */}
      <div className="grid grid-cols-12 gap-2 items-center">
        <div className="col-span-5 space-y-1">
          {leftKpiItems.map((item) => {
            if (item.kind === 'lsi_hero') {
              const lsi = item.lsi;
              return (
                <div
                  key={item.id}
                  className={`rounded-md border border-slate-200 border-l-[3px] px-1.5 py-1 ${
                    lsi?.isTargetReached
                      ? 'border-l-sky-600 bg-sky-50/40 print:bg-white'
                      : 'border-l-amber-500 bg-amber-50/40 print:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 leading-tight mb-0.5">
                    <span className="text-[6.1px] font-extrabold uppercase tracking-tight text-slate-600 leading-tight">
                      {item.label}
                    </span>
                    {item.delta && (
                      <span
                        className={`text-[6px] font-extrabold px-1 rounded border leading-tight ${
                          item.delta.startsWith('↓')
                            ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                            : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                        }`}
                      >
                        {item.delta}
                      </span>
                    )}
                  </div>
                  {lsi ? (
                    <>
                      <div
                        className={`text-sm font-black leading-tight ${
                          lsi.isTargetReached ? 'text-sky-700' : 'text-amber-700'
                        } print:text-black`}
                      >
                        LSI: {lsi.lsiFormatted}
                      </div>
                      <div className="text-[6.8px] font-bold text-slate-600 print:text-slate-800 leading-tight">
                        Deficit arto operato {lsi.operatedSide}: {lsi.deficitFormatted}
                      </div>
                    </>
                  ) : (
                    <div className="text-[9px] font-bold text-slate-400">N/D</div>
                  )}
                </div>
              );
            }

            if (item.kind === 'dual_compact') {
              const isLeftOp = item.opSide === 'SX';
              const isRightOp = item.opSide === 'DX';
              return (
                <div
                  key={item.id}
                  className="rounded-md border border-slate-200 border-l-[3px] border-l-slate-400 bg-slate-50/60 print:bg-white px-1.5 py-1 space-y-0.5"
                >
                  <div className="text-[6.1px] font-extrabold uppercase tracking-tight text-slate-600 leading-tight">
                    {item.label}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[8px] leading-tight">
                    <span className={isLeftOp ? 'font-black text-sky-700' : 'font-bold text-slate-600'}>
                      SX {isLeftOp ? '(Op.)' : '(Sano)'}:{' '}
                      <strong className="text-slate-900 print:text-black">
                        {item.sx !== null ? `${formatNum(item.sx, item.decimals)} ${item.unit}` : 'N/D'}
                      </strong>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[8px] leading-tight">
                    <span className={isRightOp ? 'font-black text-sky-700' : 'font-bold text-slate-600'}>
                      DX {isRightOp ? '(Op.)' : '(Sano)'}:{' '}
                      <strong className="text-slate-900 print:text-black">
                        {item.dx !== null ? `${formatNum(item.dx, item.decimals)} ${item.unit}` : 'N/D'}
                      </strong>
                    </span>
                  </div>
                  {item.lsi && (
                    <div
                      className={`text-[6.4px] font-extrabold border-t border-slate-200 pt-0.5 leading-tight ${
                        item.lsi.isTargetReached ? 'text-sky-700' : 'text-amber-700'
                      } print:text-black`}
                    >
                      LSI: {item.lsi.lsiFormatted} • Deficit arto operato {item.lsi.operatedSide}:{' '}
                      {item.lsi.deficitFormatted}
                    </div>
                  )}
                </div>
              );
            }

            if (item.kind === 'single_balance') {
              return (
                <div
                  key={item.id}
                  className="rounded-md border border-slate-200 bg-slate-50/60 print:bg-white px-1.5 py-1"
                >
                  <ForceDecksBalanceBarRow bar={item.bar} />
                </div>
              );
            }

            if (item.kind === 'impulse_balance') {
              return (
                <div
                  key={item.id}
                  className="rounded-md border border-slate-200 bg-slate-50/60 print:bg-white px-1.5 py-1 space-y-1.5"
                >
                  <ForceDecksBalanceBarRow bar={item.brakingBar} />
                  <ForceDecksBalanceBarRow bar={item.propulsionBar} />
                </div>
              );
            }

            if (item.kind === 'status_badge') {
              return (
                <div
                  key={item.id}
                  className="rounded-md border border-slate-200 border-l-[3px] border-l-emerald-600 bg-emerald-50/30 print:bg-white px-1.5 py-1 space-y-0.5"
                >
                  <div className="text-[6.1px] font-extrabold uppercase tracking-tight text-slate-600 leading-tight">
                    {item.label}
                  </div>
                  <div className="flex items-center justify-between gap-1 flex-wrap leading-tight">
                    <strong className="text-[9.5px] font-black text-slate-900 print:text-black">
                      {item.valueText}
                    </strong>
                    {item.badgeText && (
                      <span
                        className={`text-[6.2px] font-extrabold px-1 rounded border ${
                          item.isPositive
                            ? 'text-sky-700 bg-sky-50 border-sky-200 print:bg-white print:text-black'
                            : 'text-amber-700 bg-amber-50 border-amber-200 print:bg-white print:text-black'
                        }`}
                      >
                        {item.badgeText}
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            // Scalar KPI (es. Peak Power / BM W/kg, IMTP Rel. Force N/kg)
            return (
              <div
                key={item.id}
                className="rounded-md border border-slate-200 border-l-[3px] border-l-sky-600 bg-sky-50/40 print:bg-white px-1.5 py-1"
              >
                <div className="text-[6.1px] font-extrabold uppercase tracking-tight text-slate-600 leading-tight mb-0.5">
                  {item.label}
                </div>
                <div className="flex items-baseline justify-between gap-1 leading-tight">
                  <strong className="text-xs font-black text-slate-900 print:text-black">
                    {item.value !== null ? formatNum(item.value, item.decimals) : 'N/D'}{' '}
                    {item.value !== null && (
                      <span className="text-[7.5px] font-bold text-slate-600">{item.unit}</span>
                    )}
                  </strong>
                  {item.delta && (
                    <span
                      className={`text-[6.2px] font-extrabold px-1 rounded border ${
                        item.delta.startsWith('↓')
                          ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                          : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                      }`}
                    >
                      {item.delta}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* GRAFICO DESTRO (SOLO TREND LONGITUDINALE MAX 2 METRICHE CON DOPPIO ASSE Y) */}
        <div className="col-span-7">
          <CardTrendChartSvg
            multiMetricData={multiMetricData}
            activeLimbMode={activeLimbMode}
            operatedSide={opSide}
          />
        </div>
      </div>

      {/* METRICHE VALD FLAGGATE AGGIUNTIVE (INCLUSE AUTOMATICAMENTE NEL REPORT A4) */}
      {autoExtraValdItems.length > 0 && (
        <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-200/80">
          {autoExtraValdItems.map((item) =>
            item.kind === 'dual_compact' ? (
              <div
                key={item.id}
                className="rounded border border-slate-200 bg-slate-50/70 print:bg-white px-1.5 py-0.5 leading-tight"
              >
                <div className="text-[6px] font-extrabold uppercase text-slate-600 truncate">
                  {item.label}
                </div>
                <div className="flex items-center justify-between gap-1 text-[7.3px] font-mono text-slate-800">
                  <span>
                    SX: <strong>{item.sx !== null ? formatNum(item.sx, item.decimals) : 'N/D'}</strong>{' '}
                    | DX: <strong>{item.dx !== null ? formatNum(item.dx, item.decimals) : 'N/D'}</strong>
                    {item.unit ? ` ${item.unit}` : ''}
                  </span>
                  {item.lsi && (
                    <span
                      className={`font-extrabold ${
                        item.lsi.isTargetReached ? 'text-sky-700' : 'text-amber-700'
                      } print:text-black`}
                    >
                      LSI {item.lsi.lsiFormatted} • Def {item.lsi.deficitFormatted}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div
                key={item.id}
                className="rounded border border-slate-200 bg-slate-50/70 print:bg-white px-1.5 py-0.5 leading-tight flex items-center justify-between gap-1"
              >
                <span className="text-[6.2px] font-extrabold uppercase text-slate-600 truncate">
                  {item.label}
                </span>
                <strong className="text-[7.5px] font-mono text-slate-900">
                  {item.value !== null ? formatNum(item.value, item.decimals) : 'N/D'}
                  {item.unit ? ` ${item.unit}` : ''}
                </strong>
              </div>
            )
          )}
        </div>
      )}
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
    const normalizedKpis = normalizeLeftKpisForTestType(c.testType, c.leftKpis);
    return {
      id: c.id,
      type: 'metric',
      testType: c.testType,
      title: stripNumericTitlePrefix(c.title),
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
      leftKpis: normalizedKpis,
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
function AutoResizeTextarea({ value, onChange, onBlur, placeholder, className = '', minRows = 2 }) {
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
      onBlur={onBlur}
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
                isMedical && !item.checked
                  ? 'bg-amber-50/90 border-amber-300 print:bg-amber-50 print:border-amber-400'
                  : isMedical
                  ? 'bg-emerald-50/60 border-emerald-300 print:bg-white print:border-slate-300'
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
                        : isMedical
                        ? 'bg-white border-amber-500 print:border-amber-600'
                        : 'bg-white border-slate-400 print:border-slate-600'
                    }`}
                  >
                    {item.checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </div>

                  {item.tierLabel ? (
                    <div className="flex items-center gap-1 flex-wrap min-w-0">
                      <span
                        className={`text-[8px] font-black leading-tight ${
                          isMedical && !item.checked ? 'text-amber-950' : 'text-slate-900'
                        } print:text-black`}
                      >
                        {item.tierLabel} ({statusLabel})
                      </span>
                      <input
                        type="text"
                        value={statusLabel}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateItemMeta && onUpdateItemMeta(block.id, item.id, 'status', e.target.value)
                        }
                        className={`text-[6.5px] font-extrabold px-1 py-0 rounded border focus:outline-none w-[86px] no-print ${statusPillClass}`}
                        title="Modifica stato"
                      />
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
              <th className="py-1 px-2 font-extrabold uppercase tracking-tight w-[34%]">
                Esercizio
              </th>
              <th className="py-1 px-2 font-extrabold uppercase tracking-tight whitespace-nowrap text-[7.3px] w-[34%]">
                Serie × Reps ({opSide} Op. / {healthySide} Sano)
              </th>
              <th className="py-1 px-2 font-extrabold uppercase tracking-tight whitespace-nowrap text-[7.3px]">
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
class ReportErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '', retryKey: 0 };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Errore imprevisto nella generazione del report A4.'
    };
  }

  componentDidUpdate(prevProps) {
    if (!prevProps.isOpen && this.props.isOpen && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error, info) {
    console.error('ReportA4 Render Error:', error, info);
  }

  handleResetAndRetry = () => {
    try {
      if (this.props.patientId) {
        localStorage.removeItem(`acl_report_blocks_v5_${this.props.patientId}`);
      }
    } catch (_) {}
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      retryKey: prev.retryKey + 1
    }));
  };

  render() {
    if (this.state.hasError && this.props.isOpen) {
      const fallbackUi = (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm font-sans">
          <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl p-6 shadow-2xl space-y-4 text-slate-900">
            <div className="space-y-1">
              <h3 className="text-base font-black text-rose-700">
                Errore durante la generazione del Report A4
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Si è verificato un problema nel rendering di una scheda del report:{' '}
                <span className="font-mono text-rose-600">{this.state.errorMessage}</span>
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={this.handleResetAndRetry}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Ripristina Layout & Riprova
              </button>
              <button
                type="button"
                onClick={() => this.props.onClose && this.props.onClose()}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      );
      return typeof document !== 'undefined'
        ? createPortal(fallbackUi, document.body)
        : fallbackUi;
    }

    return <React.Fragment key={this.state.retryKey}>{this.props.children}</React.Fragment>;
  }
}

const REPORT_CONFIG_MAP_KEY = 'acl_report_config_by_athlete_v1';

function readReportConfigStore() {
  try {
    const raw = localStorage.getItem(REPORT_CONFIG_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function readAthleteReportConfig(athleteId) {
  if (!athleteId) return null;
  const store = readReportConfigStore();
  const entry = store[String(athleteId)];
  return entry && typeof entry === 'object' ? entry : null;
}

function writeAthleteReportConfig(athleteId, partialEntry) {
  if (!athleteId || !partialEntry || typeof partialEntry !== 'object') return;
  const pid = String(athleteId);
  try {
    const store = readReportConfigStore();
    const prev = store[pid] && typeof store[pid] === 'object' ? store[pid] : {};
    const nextEntry = {
      ...prev,
      ...partialEntry,
      updatedAt: new Date().toISOString()
    };
    store[pid] = nextEntry;
    localStorage.setItem(REPORT_CONFIG_MAP_KEY, JSON.stringify(store));
    if (Array.isArray(nextEntry.reportBlocks)) {
      localStorage.setItem(`acl_report_blocks_v5_${pid}`, JSON.stringify(nextEntry.reportBlocks));
      const finalBlock = nextEntry.reportBlocks.find((b) => b?.type === 'final_comment');
      if (finalBlock) {
        localStorage.setItem(`acl_report_notes_${pid}`, finalBlock.content || '');
      }
    }
    if (nextEntry.headerMeta && typeof nextEntry.headerMeta === 'object') {
      localStorage.setItem(`acl_report_header_meta_v1_${pid}`, JSON.stringify(nextEntry.headerMeta));
    }
  } catch (e) {
    console.warn('Errore salvataggio reportConfig locale:', e);
  }
}

function deleteAthleteReportConfig(athleteId) {
  if (!athleteId) return;
  const pid = String(athleteId);
  try {
    const store = readReportConfigStore();
    if (pid in store) {
      delete store[pid];
      localStorage.setItem(REPORT_CONFIG_MAP_KEY, JSON.stringify(store));
    }
    localStorage.removeItem(`acl_report_blocks_v5_${pid}`);
    localStorage.removeItem(`acl_report_blocks_v4_${pid}`);
    localStorage.removeItem(`acl_report_header_meta_v1_${pid}`);
    localStorage.removeItem(`acl_report_notes_${pid}`);
  } catch (e) {
    console.warn('Errore pulizia reportConfig locale:', e);
  }
}

function formatSavedTimeHHMM(date = new Date()) {
  try {
    return date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}

function PrintConfiguratorModalInner({
  isOpen,
  onClose,
  patient,
  patients = [],
  onPatientReportSaved,
  valdConnected = false
}) {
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
  const [isSyncingValdReport, setIsSyncingValdReport] = useState(false);
  const [valdSyncToast, setValdSyncToast] = useState('');
  const [valdCalcModeReport, setValdCalcModeReport] = useState(() => getDefaultValdCalcMode());
  const [valdTrialsModalOpen, setValdTrialsModalOpen] = useState(false);
  const [valdCatalogContext, setValdCatalogContext] = useState(null);
  const autoValdReportSyncRef = useRef('');

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    fetchTeamSharedValdConfigFromCloud()
      .then((cfg) => {
        if (mounted && cfg?.calcMode) {
          setValdCalcModeReport(cfg.calcMode);
        }
      })
      .catch(() => {});
    const unsubscribe = subscribeToTeamSharedValdConfig((cfg) => {
      if (mounted && cfg?.calcMode) {
        setValdCalcModeReport(cfg.calcMode);
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [isOpen]);

  // Stato salvataggio report su Supabase & localStorage (draftReport separato dallo store globale)
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);
  const [lastSavedTimeLabel, setLastSavedTimeLabel] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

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

  const wasModalOpenRef = useRef(false);
  const prevPropPatientIdRef = useRef(patient?.id || '');
  const lastHydratedKeyRef = useRef('');
  const latestPatientsListRef = useRef(activePatients);
  latestPatientsListRef.current = activePatients;

  // Blocca selectedPatientId: aggiorna SOLO all'apertura del modal o al cambio esplicito del prop patient.id, MAI al refresh dell'array patients
  useEffect(() => {
    const openedNow = isOpen && !wasModalOpenRef.current;
    const propPatientChanged =
      Boolean(patient?.id) && String(patient.id) !== String(prevPropPatientIdRef.current || '');
    wasModalOpenRef.current = isOpen;
    if (patient?.id) {
      prevPropPatientIdRef.current = patient.id;
    }
    if (!isOpen) {
      lastHydratedKeyRef.current = '';
      return;
    }
    if (openedNow || propPatientChanged) {
      if (patient?.id) {
        setSelectedPatientId(patient.id);
      } else if (latestPatientsListRef.current.length > 0 && !selectedPatientId) {
        setSelectedPatientId(latestPatientsListRef.current[0].id);
      }
    } else if (!selectedPatientId && latestPatientsListRef.current.length > 0) {
      setSelectedPatientId(latestPatientsListRef.current[0].id);
    }
  }, [isOpen, patient?.id]);

  const activePatientObj =
    activePatients.find((p) => String(p.id) === String(selectedPatientId)) ||
    (patient?.nome ? patient : activePatients[0]);

  const toastTimerRef = useRef(null);
  const latestReportBlocksRef = useRef(reportBlocks);
  const latestHeaderMetaRef = useRef(headerMeta);
  const latestPatientObjRef = useRef(activePatientObj);

  useEffect(() => {
    latestReportBlocksRef.current = reportBlocks;
  }, [reportBlocks]);

  useEffect(() => {
    latestHeaderMetaRef.current = headerMeta;
  }, [headerMeta]);

  useEffect(() => {
    latestPatientObjRef.current = activePatientObj;
  }, [activePatientObj]);

  const buildBaseHeaderMeta = (patObj) => ({
    pesoKg: String(parseNum(patObj?.peso_kg ?? patObj?.peso) || 75),
    tipoInnesto: patObj?.tipo_innesto || 'STG - Semitendinoso/Gracile',
    dataIntervento: patObj?.data_intervento || '',
    latoLesione: patObj?.lato_lesione || patObj?.injured_side || 'Dx',
    sport: patObj?.sport || ''
  });

  // Salvataggio silenzioso su solo localStorage all'uscita da un campo di testo (zero update globali/re-render)
  const persistDraftQuietlyToLocalStorage = () => {
    const pid = latestPatientObjRef.current?.id;
    if (!pid) return;
    writeAthleteReportConfig(pid, {
      reportBlocks: latestReportBlocksRef.current,
      headerMeta: latestHeaderMetaRef.current
    });
  };

  const flushReportConfigToCloud = async (pidInput, blocksToSave, metaToSave, showToast = false) => {
    const pid = pidInput || latestPatientObjRef.current?.id;
    if (!pid) return;
    const finalBlocks = Array.isArray(blocksToSave) ? blocksToSave : latestReportBlocksRef.current;
    const finalMeta = metaToSave || latestHeaderMetaRef.current;
    const finalBlock = finalBlocks.find((b) => b?.type === 'final_comment');
    const noteTextToSave = finalBlock ? (finalBlock.content ?? '') : '';
    const templatePayload = {
      reportBlocks: finalBlocks,
      headerMeta: finalMeta,
      updatedAt: new Date().toISOString()
    };

    const dbPatch = { note_operative: noteTextToSave };
    if (finalMeta?.tipoInnesto) dbPatch.tipo_innesto = finalMeta.tipoInnesto;
    if (finalMeta?.dataIntervento !== undefined) dbPatch.data_intervento = finalMeta.dataIntervento || null;
    if (finalMeta?.latoLesione) dbPatch.lato_lesione = finalMeta.latoLesione;
    if (finalMeta?.sport !== undefined) dbPatch.sport = finalMeta.sport || '';

    const isUuid =
      typeof pid === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pid);
    if (isSupabaseConfigured && supabase && isUuid) {
      try {
        await supabase.from('pazienti').update(dbPatch).eq('id', pid);
      } catch (err) {
        console.warn('Info aggiornamento campi clinici paziente:', err);
      }
      try {
        await supabase
          .from('pazienti')
          .update({ custom_metrics_template: templatePayload })
          .eq('id', pid);
      } catch (_) {
        // Colonna opzionale: ignora silenziosamente se non presente nello schema
      }
    }

    if (typeof onPatientReportSaved === 'function') {
      onPatientReportSaved(pid, {
        ...dbPatch,
        custom_metrics_template: templatePayload
      });
    }

    const savedAt = formatSavedTimeHHMM();
    setLastSavedTimeLabel(savedAt);
    setHasUnsavedChanges(false);
    if (showToast) {
      setNotesSavedToast(true);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setNotesSavedToast(false), 3000);
    }
  };

  // Hydration atomica del draftReport: rieseguita ESCLUSIVAMENTE quando cambia l'atleta selezionato o alla riapertura
  useEffect(() => {
    if (!isOpen) return;
    const patObj = latestPatientObjRef.current;
    if (!patObj?.id) return;
    const pid = String(patObj.id);
    const hydrationKey = `open::${pid}`;
    if (lastHydratedKeyRef.current === hydrationKey) return;
    lastHydratedKeyRef.current = hydrationKey;

    setNotesSavedToast(false);
    setHasUnsavedChanges(false);

    // 1. Hydration Intestazione Clinica (headerMeta)
    const metaKey = `acl_report_header_meta_v1_${pid}`;
    const defaultMeta = buildBaseHeaderMeta(patObj);
    let nextMeta = defaultMeta;
    let savedUpdatedAt = '';
    try {
      const configEntry = readAthleteReportConfig(pid);
      if (configEntry?.headerMeta && typeof configEntry.headerMeta === 'object') {
        nextMeta = { ...defaultMeta, ...configEntry.headerMeta };
        savedUpdatedAt = configEntry.updatedAt || '';
      } else {
        const savedMeta = localStorage.getItem(metaKey);
        if (savedMeta) {
          nextMeta = { ...defaultMeta, ...JSON.parse(savedMeta) };
        } else if (
          patObj?.custom_metrics_template?.headerMeta &&
          typeof patObj.custom_metrics_template.headerMeta === 'object'
        ) {
          nextMeta = { ...defaultMeta, ...patObj.custom_metrics_template.headerMeta };
          savedUpdatedAt = patObj?.custom_metrics_template?.updatedAt || '';
        }
      }
    } catch (e) {
      console.warn(e);
    }
    latestHeaderMetaRef.current = nextMeta;
    setHeaderMeta(nextMeta);
    setLastSavedTimeLabel(savedUpdatedAt ? formatSavedTimeHHMM(new Date(savedUpdatedAt)) : '');

    // 2. Hydration Blocchi Report (reportBlocks)
    const blocksKeyV5 = `acl_report_blocks_v5_${pid}`;
    const blocksKeyV4 = `acl_report_blocks_v4_${pid}`;
    const legacyNoteKey = `acl_report_notes_${pid}`;
    const fallbackNote = localStorage.getItem(legacyNoteKey) ?? patObj.note_operative ?? '';
    const opSide = resolveOperatedSideCode(patObj);

    const hydrateBlocksList = (rawList) => {
      let seenCmj = false;
      const cleaned = [];
      rawList.forEach((b) => {
        if (!b || typeof b !== 'object') return;
        if (b.type === 'metric') {
          const matchDefault = DEFAULT_REPORT_CARDS.find((d) => d.id === b.id);
          const LEGACY_BLOCK_TYPE_MAP = {
            ISO_EXT: 'ISO_QUAD',
            ISO_PUSH_LEG_EXT: 'ISO_QUAD',
            ISO_PUSH_LEG_CURL: 'ISO_CURL'
          };
          const normalizedRawType = LEGACY_BLOCK_TYPE_MAP[b.testType] || b.testType;
          const inferredType =
            normalizedRawType ||
            matchDefault?.testType ||
            inferTestTypeFromParam(b.selectedParam, b.title);
          if (inferredType === 'CMJ_BILATERALE') {
            if (seenCmj) return;
            seenCmj = true;
          }
          const cat = getDynamicCategory(inferredType, Array.isArray(patObj?.tests) ? patObj.tests : []);
          const normalizedParams = normalizeSelectedParamsForTestType(
            cat.id,
            b.selectedParams,
            b.selectedParam || matchDefault?.selectedParam,
            Array.isArray(patObj?.tests) ? patObj.tests : []
          );
          const normalizedLeftKpis = normalizeLeftKpisForTestType(
            cat.id,
            b.leftKpis,
            Array.isArray(patObj?.tests) ? patObj.tests : []
          );
          const anyLimb = normalizedParams.some(
            (pidItem) => getMetricMeta(cat.id, pidItem, Array.isArray(patObj?.tests) ? patObj.tests : [])?.supportsLimb
          );
          const cleanedTitle = stripNumericTitlePrefix(b.title);
          const isGenericOldTitle =
            !cleanedTitle ||
            cleanedTitle === 'Scheda Metrica Personalizzata' ||
            cleanedTitle === 'Metrica Personalizzata' ||
            cleanedTitle === 'CMJ Bilaterale' ||
            cleanedTitle === 'Drop Jump Bilaterale' ||
            cleanedTitle === 'ISO Push Quadricipite' ||
            cleanedTitle === 'ISO Push Leg Curl (Hamstring)' ||
            cleanedTitle === 'Iso Push Leg Ext' ||
            cleanedTitle === 'Iso Push Leg Curl' ||
            cleanedTitle === 'Knee Extension Seated (Quadricipite)' ||
            cleanedTitle === 'Knee Flexion Prone (Ischiocrurali)';
          cleaned.push({
            ...b,
            isVisible: b.isVisible !== false,
            testType: cat.id,
            title: isGenericOldTitle
              ? cat.label
              : cat.label && !b.customTitle
              ? cat.label
              : cleanedTitle,
            iconKey: b.iconKey || cat.iconKey,
            citationKey: b.citationKey || cat.citationKey,
            selectedParam: normalizedParams[0],
            selectedParams: normalizedParams,
            leftKpis: normalizedLeftKpis,
            limbMode: anyLimb ? b.limbMode || 'BOTH' : 'BOTH'
          });
          return;
        }
        if (b.type === 'final_comment') {
          let content =
            b.content !== undefined && b.content !== null
              ? String(b.content)
              : DEFAULT_FINAL_COMMENT_TEXT;
          const oldSecondSentence =
            'Si attende il benestare clinico del Chirurgo Ortopedico alla prossima visita di controllo prima di introdurre cambi di direzione ad alta intensità, contrasti e progressioni sport-specifiche sul campo.';
          if (content.includes(oldSecondSentence)) {
            content = content.replace(oldSecondSentence, FINAL_COMMENT_SECOND_PARAGRAPH);
          }
          cleaned.push({
            ...b,
            isVisible: b.isVisible !== false,
            title:
              !b.title || b.title === 'Commento Finale & Conclusioni del Fisioterapista'
                ? 'Commento Finale & Conclusioni del Team'
                : stripNumericTitlePrefix(b.title),
            content
          });
          return;
        }
        if (b.type === 'checklist') {
          const items = Array.isArray(b.items) ? [...b.items] : [];
          const hasMedical = items.some(
            (it) =>
              it &&
              (it.tier === 'medical' ||
                /validazione medico-ortopedica/i.test(String(it.tierLabel || it.text || '')))
          );
          if (!hasMedical) {
            items.unshift(createDefaultClinicalChecklistItems()[0]);
          }
          cleaned.push({
            ...b,
            isVisible: b.isVisible !== false,
            title: b.title ? stripNumericTitlePrefix(b.title) : b.title,
            items
          });
          return;
        }
        cleaned.push({
          ...b,
          isVisible: b.isVisible !== false,
          title: b.title ? stripNumericTitlePrefix(b.title) : b.title
        });
      });
      return cleaned;
    };

    try {
      const configEntry = readAthleteReportConfig(pid);
      if (Array.isArray(configEntry?.reportBlocks) && configEntry.reportBlocks.length > 0) {
        const hydrated = hydrateBlocksList(configEntry.reportBlocks);
        latestReportBlocksRef.current = hydrated;
        setReportBlocks(hydrated);
        return;
      }

      const savedV5 = localStorage.getItem(blocksKeyV5);
      if (savedV5) {
        const parsed = JSON.parse(savedV5);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const hydrated = hydrateBlocksList(parsed);
          latestReportBlocksRef.current = hydrated;
          setReportBlocks(hydrated);
          return;
        }
      }

      const cloudBlocks = patObj?.custom_metrics_template?.reportBlocks;
      if (Array.isArray(cloudBlocks) && cloudBlocks.length > 0) {
        const hydrated = hydrateBlocksList(cloudBlocks);
        latestReportBlocksRef.current = hydrated;
        setReportBlocks(hydrated);
        return;
      }

      const savedV4 = localStorage.getItem(blocksKeyV4);
      if (savedV4) {
        const parsedV4 = JSON.parse(savedV4);
        if (Array.isArray(parsedV4) && parsedV4.length > 0) {
          const oldNote = parsedV4.find((b) => b.type === 'final_comment')?.content || fallbackNote;
          const oldChecklist = parsedV4.find((b) => b.type === 'checklist');
          const oldWorkloads = parsedV4.find((b) => b.type === 'workloads');
          const migrated = buildDefaultReportBlocks(oldNote, opSide).map((blk) => {
            if (blk.type === 'checklist' && oldChecklist?.items?.length) {
              return { ...blk, title: stripNumericTitlePrefix(oldChecklist.title || blk.title), items: oldChecklist.items };
            }
            if (blk.type === 'workloads' && oldWorkloads?.rows?.length) {
              return { ...blk, title: stripNumericTitlePrefix(oldWorkloads.title || blk.title), rows: oldWorkloads.rows };
            }
            return blk;
          });
          latestReportBlocksRef.current = migrated;
          setReportBlocks(migrated);
          return;
        }
      }
    } catch (e) {
      console.warn('Errore caricamento blocchi report:', e);
    }

    const defaults = buildDefaultReportBlocks(fallbackNote, opSide);
    latestReportBlocksRef.current = defaults;
    setReportBlocks(defaults);
  }, [selectedPatientId, isOpen]);

  // Aggiorna SOLO la bozza locale (draftReport): nessun salvataggio su DB/global store durante la digitazione
  const updateHeaderMetaField = (field, value) => {
    setHeaderMeta((prev) => {
      const next = { ...prev, [field]: value };
      latestHeaderMetaRef.current = next;
      return next;
    });
    setHasUnsavedChanges(true);
  };

  // Aggiorna SOLO la bozza locale (draftReport): nessun re-render globale o reset documento
  const persistBlocks = (nextBlocks) => {
    latestReportBlocksRef.current = nextBlocks;
    setReportBlocks(nextBlocks);
    setHasUnsavedChanges(true);
  };

  const testsSignature = useMemo(() => {
    const list = Array.isArray(activePatientObj?.tests) ? activePatientObj.tests : [];
    return `${list.length}:${list.map((t) => String(t?.id || '')).join(',')}`;
  }, [activePatientObj?.tests]);

  // Caricamento diretto e sincronizzazione con `evaluations` e `patient_custom_metrics` di Supabase
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    const patObj = latestPatientObjRef.current;
    const fetchPatientEvaluations = async () => {
      if (!patObj?.id) {
        setSupabaseTests([]);
        return;
      }

      const localTests = Array.isArray(patObj.tests)
        ? patObj.tests.flat(Infinity).filter((t) => t && typeof t === 'object' && !Array.isArray(t))
        : [];

      if (!isSupabaseConfigured || !supabase) {
        if (isMounted) {
          setSupabaseTests(sortTestsByDate(localTests));
        }
        return;
      }

      setIsLoadingTests(true);
      try {
      const [evalRes, pcmRows] = await Promise.all([
          supabase
            .from('evaluations')
            .select('*')
            .eq('patient_id', patObj.id)
            .order('data_valutazione', { ascending: true }),
          fetchAllPatientCustomMetricsRows(patObj.id)
        ]);

        const { data, error } = evalRes || {};
        const byId = new Map();
        localTests.forEach((t) => byId.set(String(t.id), { ...t }));

        if (!error && Array.isArray(data) && data.length > 0) {
          const mappedFromDb = data.map((row, idx) => createTestObject(row, patObj.id, idx + 1));
          mappedFromDb.forEach((dbTest) => {
            const key = String(dbTest.id);
            const existing = byId.get(key);
            const mergedCustom = mergeCustomMetricsMaps(
              existing?.custom_metrics,
              dbTest?.custom_metrics
            );
            byId.set(key, {
              ...(existing || {}),
              ...dbTest,
              custom_metrics: mergedCustom
            });
          });
        }

        // Unisce eventuali metriche salvate nella tabella relazionale `patient_custom_metrics`
        const enriched = Array.from(byId.values()).map((t) => {
          const fromEvalId = pcmRows?.byEvalId?.[String(t.id)];
          const fromSessionKey = pcmRows?.bySessionKey?.[String(t.session_id || t.id)];
          let mergedCustom = mergeCustomMetricsMaps(t?.custom_metrics, fromSessionKey);
          mergedCustom = mergeCustomMetricsMaps(mergedCustom, fromEvalId);
          return {
            ...t,
            custom_metrics: mergedCustom
          };
        });

        if (isMounted) setSupabaseTests(sortTestsByDate(enriched));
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
  }, [isOpen, selectedPatientId, testsSignature]);

  const handleSyncValdInReport = async (isManual = false) => {
    const patObj = latestPatientObjRef.current;
    const profileId = resolvePatientValdProfileId(patObj);
    if (!patObj?.id || !profileId) {
      if (isManual) {
        setValdSyncToast('Profilo VALD non abbinato per questo atleta.');
        setTimeout(() => setValdSyncToast(''), 3500);
      }
      return;
    }
    setIsSyncingValdReport(true);
    try {
      const baseTests = supabaseTests.length > 0 ? supabaseTests : patObj.tests || [];
      const res = await syncValdTestsForPatient({
        patient: { ...patObj, tests: baseTests },
        valdProfileId: profileId,
        calcMode: valdCalcModeReport
      });
      if (res.importedCount > 0 && Array.isArray(res.updatedTests)) {
        setSupabaseTests(res.updatedTests);
        if (typeof onPatientReportSaved === 'function') {
          onPatientReportSaved(patObj.id, { tests: res.updatedTests });
        }
        setValdSyncToast(
          `+${res.importedCount} sessioni VALD (${res.importedTrialsCount || res.importedCount} trials) importate ✓`
        );
        setTimeout(() => setValdSyncToast(''), 4000);
      } else if (isManual) {
        setValdSyncToast('Test VALD già aggiornati ✓');
        setTimeout(() => setValdSyncToast(''), 3000);
      }
    } catch (err) {
      if (isManual) {
        setValdSyncToast(err?.message || 'Errore sincronizzazione VALD.');
        setTimeout(() => setValdSyncToast(''), 4000);
      }
    } finally {
      setIsSyncingValdReport(false);
    }
  };

  const handleReportValdModeChange = async (nextMode) => {
    setValdCalcModeReport(nextMode);
    const patObj = latestPatientObjRef.current;
    if (!patObj?.id) return;
    const updated = await recalculateAllPatientValdSessions(patObj, supabaseTests, nextMode);
    setSupabaseTests(updated);
    if (typeof onPatientReportSaved === 'function') {
      onPatientReportSaved(patObj.id, { tests: updated });
    }
    setValdSyncToast('Modalità calcolo VALD aggiornata ✓');
    setTimeout(() => setValdSyncToast(''), 2500);
  };

  const handleSaveReportTrialsSession = async (updatedSess) => {
    const patObj = latestPatientObjRef.current;
    if (!patObj?.id || !updatedSess?.id) return;
    const nextList = sortTestsByDate(
      supabaseTests.map((t) => (String(t.id) === String(updatedSess.id) ? updatedSess : t))
    );
    setSupabaseTests(nextList);
    if (typeof onPatientReportSaved === 'function') {
      onPatientReportSaved(patObj.id, { tests: nextList });
    }
    await persistSingleValdSession(patObj.id, updatedSess);
    setValdSyncToast('Report A4 aggiornato con i tentativi selezionati ✓');
    setTimeout(() => setValdSyncToast(''), 3000);
  };

  // Importazione automatica in background all'apertura del Report per atleta abbinato su VALD Hub
  useEffect(() => {
    if (!isOpen || !valdConnected || isLoadingTests) return;
    const patObj = latestPatientObjRef.current;
    const profileId = resolvePatientValdProfileId(patObj);
    if (!patObj?.id || !profileId) return;
    const key = `${patObj.id}::${profileId}`;
    if (autoValdReportSyncRef.current === key) return;
    autoValdReportSyncRef.current = key;
    handleSyncValdInReport(false);
  }, [isOpen, selectedPatientId, valdConnected, isLoadingTests]);

  // Salvataggio esplicito completo ("Salva Report") di tutte le configurazioni atleta
  const handleSaveNotesToSupabase = async () => {
    const pid = latestPatientObjRef.current?.id;
    if (!pid) return;
    setIsSavingNotes(true);
    try {
      const blocksSnap = latestReportBlocksRef.current;
      const metaSnap = latestHeaderMetaRef.current;

      writeAthleteReportConfig(pid, {
        reportBlocks: blocksSnap,
        headerMeta: metaSnap
      });

      await flushReportConfigToCloud(pid, blocksSnap, metaSnap, true);
    } catch (e) {
      console.warn('Errore salvataggio report:', e);
    } finally {
      setIsSavingNotes(false);
    }
  };

  // Seleziona automaticamente l'ultima sessione cronologica solo se nessuna sessione valida è già selezionata
  useEffect(() => {
    setSelectedSessionId((prev) => {
      if (prev && supabaseTests.some((t) => String(t.id) === String(prev))) {
        return prev;
      }
      return supabaseTests.length > 0 ? String(supabaseTests[supabaseTests.length - 1].id) : '';
    });
  }, [isOpen, selectedPatientId, supabaseTests]);

  const selectedTest =
    supabaseTests.find((t) => String(t.id) === String(selectedSessionId)) ||
    (supabaseTests.length > 0 ? supabaseTests[supabaseTests.length - 1] : null);

  // Sincronizza punteggio IKDC reale dal test o dal profilo paziente
  useEffect(() => {
    const patObj = latestPatientObjRef.current;
    if (patObj) {
      const currentIkdc =
        selectedTest?.ikdc ??
        selectedTest?.ikdc_score ??
        patObj?.ikdc ??
        patObj?.aclrsi_score_iniziale;
      if (currentIkdc !== undefined && currentIkdc !== null && currentIkdc !== '') {
        setIkdcScore(String(currentIkdc));
      } else {
        setIkdcScore('');
      }
    }
  }, [selectedPatientId, selectedSessionId, selectedTest?.id]);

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

  // Test dinamici VALD_DYN::* rilevati dalle valutazioni dell'atleta
  const dynamicReportCategories = useMemo(() => {
    const dynIds = collectDynamicValdCategories(supabaseTests);
    return dynIds.map((dynId) => getDynamicCategory(dynId, supabaseTests));
  }, [supabaseTests]);

  const allAvailableReportCategories = useMemo(
    () => [...REPORT_TEST_CATEGORIES, ...dynamicReportCategories],
    [dynamicReportCategories]
  );

  // Mappa disponibilità dati reali per ciascuna categoria di Test (Step 1)
  const testAvailabilityMap = useMemo(() => {
    const map = {};
    allAvailableReportCategories.forEach((cat) => {
      map[cat.id] = hasRecordedDataForTestType(cat.id, supabaseTests, bodyMassKg, operatedSide);
    });
    return map;
  }, [allAvailableReportCategories, supabaseTests, bodyMassKg, operatedSide]);

  const orderedTestCategories = useMemo(() => {
    return [...allAvailableReportCategories].sort((a, b) => {
      const aHas = testAvailabilityMap[a.id] ? 1 : 0;
      const bHas = testAvailabilityMap[b.id] ? 1 : 0;
      return bHas - aHas;
    });
  }, [allAvailableReportCategories, testAvailabilityMap]);

  const dismissedDynCatsRef = useRef(new Set());

  // Auto-genera una ValdMetricCard configurabile per ogni test dinamico VALD_DYN::* eseguito dall'atleta
  useEffect(() => {
    if (!isOpen || dynamicReportCategories.length === 0) return;
    setReportBlocks((prev) => {
      if (!Array.isArray(prev) || prev.length === 0) return prev;
      const existingTypes = new Set(
        prev.filter((b) => b.type === 'metric').map((b) => b.testType)
      );
      const missingDynCards = dynamicReportCategories
        .filter(
          (cat) =>
            !existingTypes.has(cat.id) &&
            !dismissedDynCatsRef.current.has(cat.id) &&
            testAvailabilityMap[cat.id]
        )
        .map((cat) => {
          const initialMetrics = normalizeSelectedParamsForTestType(
            cat.id,
            cat.defaultChartParams,
            cat.metrics[0]?.id,
            supabaseTests
          );
          const initialLeftKpis = normalizeLeftKpisForTestType(
            cat.id,
            cat.defaultLeftKpis,
            supabaseTests
          );
          return {
            id: `vald-dyn-${cat.id}`,
            type: 'metric',
            testType: cat.id,
            title: stripNumericTitlePrefix(cat.label),
            iconKey: cat.iconKey || 'Activity',
            citationKey: cat.citationKey || 'cmj',
            selectedParam: initialMetrics[0],
            selectedParams: initialMetrics,
            leftKpis: initialLeftKpis,
            limbMode: 'BOTH',
            colSpan: 1,
            isVisible: true
          };
        });
      if (missingDynCards.length === 0) return prev;
      const next = [...prev];
      const insertIdx = next.findIndex(
        (b) => b.type === 'checklist' || b.type === 'workloads' || b.type === 'final_comment' || b.type === 'bibliography'
      );
      if (insertIdx >= 0) {
        next.splice(insertIdx, 0, ...missingDynCards);
      } else {
        next.push(...missingDynCards);
      }
      latestReportBlocksRef.current = next;
      return next;
    });
  }, [isOpen, dynamicReportCategories, testAvailabilityMap, supabaseTests]);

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
  const latestCronTest =
    supabaseTests.length > 0 ? supabaseTests[supabaseTests.length - 1] : selectedTest;
  const latestTestDateFormatted = latestCronTest
    ? formatDate(latestCronTest.data_valutazione || latestCronTest.date)
    : 'N/D';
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
    const target = reportBlocks.find((b) => b.id === blockId);
    if (target?.testType && isDynamicValdCategory(target.testType)) {
      dismissedDynCatsRef.current.add(target.testType);
    }
    persistBlocks(reportBlocks.filter((b) => b.id !== blockId));
  };

  const handleToggleBlockVisibility = (blockId) => {
    persistBlocks(
      reportBlocks.map((b) =>
        b.id === blockId ? { ...b, isVisible: b.isVisible === false ? true : false } : b
      )
    );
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

  // Step 1: Cambio Test -> aggiorna titolo pulito, attiva fino a 2 metriche grafico e KPI sx indipendenti
  const handleCardTestTypeChange = (cardId, newTestType) => {
    const cat = getDynamicCategory(newTestType, supabaseTests);
    const initialMetrics = normalizeSelectedParamsForTestType(
      cat.id,
      cat.defaultChartParams,
      cat.metrics[0]?.id,
      supabaseTests
    );
    const initialLeftKpis = normalizeLeftKpisForTestType(
      cat.id,
      cat.defaultLeftKpis,
      supabaseTests
    );

    persistBlocks(
      reportBlocks.map((b) =>
        b.id === cardId
          ? {
              ...b,
              testType: cat.id,
              title: stripNumericTitlePrefix(cat.label),
              customTitle: false,
              iconKey: cat.iconKey,
              citationKey: cat.citationKey,
              selectedParam: initialMetrics[0],
              selectedParams: initialMetrics,
              leftKpis: initialLeftKpis,
              limbMode: 'BOTH'
            }
          : b
      )
    );
  };

  // Toggle serie sul Grafico Destro (1-2 metriche contemporanee per evitare sovrapposizioni)
  const handleToggleCardParam = (cardId, paramId) => {
    persistBlocks(
      reportBlocks.map((b) => {
        if (b.id !== cardId) return b;
        const activeType = b.testType || inferTestTypeFromParam(b.selectedParam, b.title);
        const current = normalizeSelectedParamsForTestType(
          activeType,
          b.selectedParams,
          b.selectedParam,
          supabaseTests
        );

        let nextList;
        if (current.includes(paramId)) {
          if (current.length <= 1) return b; // Mantieni almeno 1 serie sul grafico
          nextList = current.filter((id) => id !== paramId);
        } else {
          if (current.length >= 2) return b; // Max 2 serie sul grafico destro
          nextList = [...current, paramId];
        }

        const anyLimb = nextList.some((pid) =>
          getMetricMeta(activeType, pid, supabaseTests)?.supportsLimb
        );
        return {
          ...b,
          selectedParam: nextList[0],
          selectedParams: nextList,
          limbMode: anyLimb ? b.limbMode || 'BOTH' : 'BOTH'
        };
      })
    );
  };

  // Toggle KPI sul Pannello Sinistro in modo completamente indipendente dal grafico destro
  const handleToggleLeftKpi = (cardId, kpiId) => {
    persistBlocks(
      reportBlocks.map((b) => {
        if (b.id !== cardId) return b;
        const activeType = b.testType || inferTestTypeFromParam(b.selectedParam, b.title);
        const current = normalizeLeftKpisForTestType(activeType, b.leftKpis, supabaseTests);
        let nextList;
        if (current.includes(kpiId)) {
          if (current.length <= 1) return b; // Almeno 1 KPI nel pannello sinistro
          nextList = current.filter((id) => id !== kpiId);
        } else {
          if (current.length >= 3) return b; // Max 3 KPI nel pannello sinistro
          nextList = [...current, kpiId];
        }
        return { ...b, leftKpis: nextList };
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

  // Aggiunge una nuova Scheda Grafico pre-selezionando il primo Test che ha dati reali (max 2 serie grafico + KPI sx svincolati)
  const handleAddMetricCard = () => {
    const chosenCategory = orderedTestCategories[0] || REPORT_TEST_CATEGORIES[0];
    const initialMetrics = normalizeSelectedParamsForTestType(
      chosenCategory.id,
      chosenCategory.defaultChartParams,
      chosenCategory.metrics[0]?.id
    );
    const initialLeftKpis = normalizeLeftKpisForTestType(
      chosenCategory.id,
      chosenCategory.defaultLeftKpis
    );

    const newCard = {
      id: `card-${Date.now()}`,
      type: 'metric',
      testType: chosenCategory.id,
      title: stripNumericTitlePrefix(chosenCategory.label),
      iconKey: chosenCategory.iconKey,
      citationKey: chosenCategory.citationKey,
      selectedParam: initialMetrics[0],
      selectedParams: initialMetrics,
      leftKpis: initialLeftKpis,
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
    setConfirmResetOpen(true);
  };

  const handleConfirmResetBlocks = async () => {
    setConfirmResetOpen(false);
    const patObj = latestPatientObjRef.current;
    if (!patObj?.id) return;

    deleteAthleteReportConfig(patObj.id);
    const defaultMeta = buildBaseHeaderMeta(patObj);
    const defaultSide = resolveOperatedSideCode(defaultMeta.latoLesione || patObj?.lato_lesione);
    const defaultList = buildDefaultReportBlocks(
      patObj?.note_operative || DEFAULT_FINAL_COMMENT_TEXT,
      defaultSide
    );

    latestHeaderMetaRef.current = defaultMeta;
    latestReportBlocksRef.current = defaultList;
    setHeaderMeta(defaultMeta);
    setReportBlocks(defaultList);
    setHasUnsavedChanges(false);

    writeAthleteReportConfig(patObj.id, {
      reportBlocks: defaultList,
      headerMeta: defaultMeta
    });
    await flushReportConfigToCloud(patObj.id, defaultList, defaultMeta, true);
  };

  const handlePrint = () => {
    window.print();
  };

  const hasIkdcBlock = reportBlocks.some((b) => b.type === 'ikdc');
  const hasBiblioBlock = reportBlocks.some((b) => b.type === 'bibliography');

  const modalContent = (
    <div
      onSubmit={(e) => e.preventDefault()}
      className="print-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 backdrop-blur-md overflow-y-auto font-sans print:static print:block print:bg-white print:text-black print:shadow-none print:p-0 print:m-0 print:border-0 print:backdrop-blur-none print:overflow-visible"
    >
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

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {hasUnsavedChanges ? (
              <span className="px-2.5 py-1.5 rounded-xl font-bold text-[11px] flex items-center gap-1.5 border bg-amber-950/70 text-amber-300 border-amber-500/40">
                <span>Modifiche locali non salvate</span>
              </span>
            ) : (notesSavedToast || lastSavedTimeLabel) ? (
              <span
                className={`px-2.5 py-1.5 rounded-xl font-bold text-[11px] flex items-center gap-1.5 border transition-all ${
                  notesSavedToast
                    ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/50 shadow-sm'
                    : 'bg-slate-900 text-slate-300 border-slate-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  Modifiche salvate ✓{lastSavedTimeLabel ? ` ${lastSavedTimeLabel}` : ''}
                </span>
              </span>
            ) : null}

            <button
              type="button"
              onClick={handleSaveNotesToSupabase}
              disabled={isSavingNotes}
              className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
              title="Salva tutta la configurazione del report per questo atleta"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingNotes ? 'Salvataggio...' : 'Salva Report'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetBlocks}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
              title="Ripristina la configurazione predefinita del report per questo atleta"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ripristina Default</span>
            </button>

            <button
              type="button"
              onClick={() => setIsBiblioModalOpen(true)}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-400 border border-cyan-500/30 font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>Libreria Fonti & Rationale</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white font-extrabold text-xs rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Conferma e Stampa Report A4</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Chiudi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {confirmResetOpen && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs no-print print:hidden">
            <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-extrabold text-white">
                    Ripristina Report ai valori predefiniti?
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Tutte le personalizzazioni salvate per{' '}
                    <strong className="text-white">{formattedPatientName}</strong> (ordine blocchi,
                    KPI e grafici selezionati, note, checklist e carichi di lavoro) saranno
                    riportate alle impostazioni iniziali. I test salvati del paziente non verranno
                    toccati.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={handleConfirmResetBlocks}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold cursor-pointer"
                >
                  Conferma Ripristino
                </button>
              </div>
            </div>
          </div>
        )}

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
                  onChange={(e) => {
                    if (hasUnsavedChanges) persistDraftQuietlyToLocalStorage();
                    setSelectedPatientId(e.target.value);
                  }}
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
                <label className="block font-bold text-slate-200 mb-1 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                    <span>2. Dati Test da caricare (Supabase / VALD):</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(valdConnected || resolvePatientValdProfileId(activePatientObj)) && (
                      <button
                        type="button"
                        disabled={isSyncingValdReport}
                        onClick={() => handleSyncValdInReport(true)}
                        title="Scarica nuovi test ForceDecks / DynaMo da VALD Hub"
                        className="px-2 py-0.5 rounded-lg bg-emerald-950 hover:bg-emerald-900 disabled:opacity-50 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className={`w-2.5 h-2.5 ${isSyncingValdReport ? 'animate-spin' : ''}`} />
                        <span>{isSyncingValdReport ? 'Sync...' : 'Sincronizza ora'}</span>
                      </button>
                    )}
                    {isLoadingTests && (
                      <RefreshCw className="w-3 h-3 text-cyan-400 animate-spin" />
                    )}
                  </div>
                </label>
                {valdSyncToast && (
                  <div className="mb-1.5 text-[10px] font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-500/30 rounded-lg px-2 py-1">
                    {valdSyncToast}
                  </div>
                )}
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
                {(() => {
                  const selSummary = getSessionValdTrialsSummary(selectedTest);
                  const hasAnyVald =
                    selSummary.totalTrials > 0 ||
                    supabaseTests.some((s) => getSessionValdTrialsSummary(s).totalTrials > 0);
                  if (!hasAnyVald) return null;
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <select
                        value={valdCalcModeReport}
                        onChange={(e) => handleReportValdModeChange(e.target.value)}
                        className="flex-1 min-w-[140px] bg-slate-900 text-cyan-200 border border-slate-700 rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer focus:border-cyan-500 focus:outline-none"
                      >
                        {VALD_CALC_MODES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      {selSummary.totalTrials > 0 && (
                        <button
                          type="button"
                          onClick={() => setValdTrialsModalOpen(true)}
                          className="px-2.5 py-1 rounded-lg bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-500/40 text-[10px] font-extrabold cursor-pointer shrink-0"
                        >
                          {selSummary.totalTrials} tentativi rilevati
                        </button>
                      )}
                    </div>
                  );
                })()}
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
                  <span>{isSavingNotes ? 'Salvataggio...' : 'Salva Report'}</span>
                </button>
              </div>

              {notesSavedToast && (
                <div className="text-[10px] font-bold text-emerald-400 flex items-center gap-1 bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-500/30">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Modifiche salvate ✓{lastSavedTimeLabel ? ` (${lastSavedTimeLabel})` : ''}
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
                        block.isVisible === false
                          ? 'bg-slate-950/70 border-slate-800/60 opacity-60'
                          : isNote
                          ? 'bg-cyan-950/25 border-cyan-500/40'
                          : isFinal
                          ? 'bg-emerald-950/25 border-emerald-500/40'
                          : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0 cursor-grab" />
                          <input
                            type="checkbox"
                            checked={block.isVisible !== false}
                            onChange={() => handleToggleBlockVisibility(block.id)}
                            title={block.isVisible === false ? 'Mostra nel report A4' : 'Nascondi temporaneamente dal report A4'}
                            className="w-3.5 h-3.5 accent-cyan-500 rounded cursor-pointer shrink-0"
                          />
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

                      {/* Se è una Scheda Metrica: Test (Step 1) -> KPI Sinistra -> Grafico Destra (max 2) -> Toggle Arto */}
                      {isMetric && (() => {
                        const activeType =
                          block.testType || inferTestTypeFromParam(block.selectedParam, block.title);
                        const cat = getDynamicCategory(activeType, supabaseTests);
                        const activeParams = normalizeSelectedParamsForTestType(
                          activeType,
                          block.selectedParams,
                          block.selectedParam,
                          supabaseTests
                        );
                        const activeLeftKpis = normalizeLeftKpisForTestType(
                          activeType,
                          block.leftKpis,
                          supabaseTests
                        );
                        const anyLimb = activeParams.some(
                          (pid) => getMetricMeta(activeType, pid, supabaseTests)?.supportsLimb
                        );
                        const activeLimb = block.limbMode === 'SX' || block.limbMode === 'DX' ? block.limbMode : 'BOTH';

                        return (
                          <div className="space-y-1.5">
                            <select
                              value={activeType}
                              onChange={(e) => handleCardTestTypeChange(block.id, e.target.value)}
                              className="w-full bg-slate-950 text-white border border-slate-700 rounded-lg p-1.5 text-[11px] font-bold"
                              title="Seleziona Test Clinico"
                            >
                              {orderedTestCategories
                                .filter((c) => testAvailabilityMap[c.id] || c.id === activeType)
                                .map((c) => {
                                  const hasData = Boolean(testAvailabilityMap[c.id]);
                                  return (
                                    <option key={c.id} value={c.id}>
                                      {hasData ? `✓ ${c.label}` : `○ ${c.label} (N/D)`}
                                    </option>
                                  );
                                })}
                            </select>

                            {(cat.kpiOptions || []).length > 0 && (
                              <div className="bg-slate-950 p-1.5 rounded-lg border border-slate-700 space-y-1">
                                <div className="text-[8.5px] font-extrabold text-sky-400 uppercase tracking-wider">
                                  Pannello Sinistro (KPI & Asimmetrie)
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {(cat.kpiOptions || []).map((kOpt) => {
                                    const isSel = activeLeftKpis.includes(kOpt.id);
                                    const isLockedLast = isSel && activeLeftKpis.length <= 1;
                                    const isLockedMax = !isSel && activeLeftKpis.length >= 3;
                                    return (
                                      <button
                                        key={kOpt.id}
                                        type="button"
                                        disabled={isLockedLast || isLockedMax}
                                        onClick={() => handleToggleLeftKpi(block.id, kOpt.id)}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border transition-all ${
                                          isSel
                                            ? 'bg-sky-900/60 text-sky-200 border-sky-500 cursor-pointer'
                                            : isLockedMax
                                            ? 'bg-slate-900 text-slate-600 border-slate-800 opacity-50 cursor-not-allowed'
                                            : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700 cursor-pointer'
                                        }`}
                                      >
                                        <span>{kOpt.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="bg-slate-950 p-1.5 rounded-lg border border-slate-700 space-y-1">
                              <div className="text-[8.5px] font-extrabold text-cyan-400 uppercase tracking-wider">
                                Grafico Destro (Trend — max 2 metriche)
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {cat.metrics.map((m) => {
                                  const slotIdx = activeParams.indexOf(m.id);
                                  const isSel = slotIdx !== -1;
                                  const pal = isSel
                                    ? MULTI_METRIC_PALETTE[slotIdx] || MULTI_METRIC_PALETTE[0]
                                    : null;
                                  const isLockedLast = isSel && activeParams.length <= 1;
                                  const isLockedMax = !isSel && activeParams.length >= 2;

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
                          onBlur={persistDraftQuietlyToLocalStorage}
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
              type="button"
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
                {/* RIGA 1: LOGO + NOME ATLETA + ULTIMO TEST + BADGE TEAM */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <LogoN className="w-7 h-7 print:w-6 print:h-6 rounded-lg shrink-0 border border-slate-200 shadow-2xs print:shadow-none" />
                    <h1 className="text-[13px] font-black text-slate-900 print:text-black tracking-tight leading-none uppercase">
                      {formattedPatientName}
                    </h1>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-[8px] font-extrabold font-mono text-sky-800 print:bg-white print:border-slate-300 print:text-black">
                      Ultimo Test: {latestTestDateFormatted}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[8px] font-extrabold uppercase tracking-wider text-slate-700 print:bg-white print:border-slate-300 print:text-black">
                      Team Riabilitativo & Performance
                    </span>
                  </div>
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
                      onBlur={persistDraftQuietlyToLocalStorage}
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
                      onBlur={persistDraftQuietlyToLocalStorage}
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
                      onBlur={persistDraftQuietlyToLocalStorage}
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
                      onBlur={persistDraftQuietlyToLocalStorage}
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
                  if (block.isVisible === false) return null;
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

                  // 2. BLOCCO SCHEDA METRICA VALD / FORCEDECKS (ORDINABILE — NASCONDE LE SCHEDE SENZA DATI)
                  if (block.type === 'metric') {
                    const cardTestType =
                      block.testType || inferTestTypeFromParam(block.selectedParam, block.title);
                    if (!testAvailabilityMap[cardTestType]) {
                      return null;
                    }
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
                        onToggleLeftKpi={handleToggleLeftKpi}
                        onChangeLimbMode={handleCardLimbModeChange}
                        onChangeTitle={handleCardTitleChange}
                        onMoveBlock={handleMoveBlock}
                        onToggleColSpan={handleToggleColSpan}
                        onInsertNoteAfter={(idx) => handleAddNoteBlock(idx + 1, 2)}
                        onRemoveCard={handleRemoveBlock}
                        onOpenValdCatalog={(testType, label) =>
                          setValdCatalogContext({ testType, label })
                        }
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
                          onBlur={persistDraftQuietlyToLocalStorage}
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

      <ValdTrialsModal
        isOpen={valdTrialsModalOpen}
        onClose={() => setValdTrialsModalOpen(false)}
        session={selectedTest}
        patient={activePatientObj}
        onSaveUpdatedSession={handleSaveReportTrialsSession}
      />

      <ValdMetricsCatalogModal
        isOpen={Boolean(valdCatalogContext)}
        onClose={() => setValdCatalogContext(null)}
        title={`Metriche visibili — ${valdCatalogContext?.label || ''}`}
        patient={activePatientObj}
        testsList={supabaseTests}
        testTypes={
          REPORT_CATEGORY_CUSTOM_KEYS[valdCatalogContext?.testType] ||
          (isDynamicValdCategory(valdCatalogContext?.testType)
            ? [valdCatalogContext.testType]
            : [])
        }
        onTestsUpdated={(updatedTests) => {
          setSupabaseTests(updatedTests);
          if (typeof onPatientReportSaved === 'function' && activePatientObj?.id) {
            onPatientReportSaved(activePatientObj.id, { tests: updatedTests });
          }
        }}
      />
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
}

export default function PrintConfiguratorModal(props) {
  return (
    <ReportErrorBoundary
      isOpen={props.isOpen}
      onClose={props.onClose}
      patientId={props.patient?.id}
    >
      <PrintConfiguratorModalInner {...props} />
    </ReportErrorBoundary>
  );
}
