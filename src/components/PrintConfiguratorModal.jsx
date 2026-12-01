import React, { useState, useEffect, useMemo } from 'react';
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
  Maximize2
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
// 2. SCHEDE METRICHE CONFIGURABILI CON MAPPING RIGOROSO UNITA' DI MISURA
// ============================================================================
export const DEFAULT_REPORT_CARDS = [
  {
    id: 'card-1',
    title: 'Single Leg Drop Jump',
    icon: TrendingDown,
    citationKey: 'djRsi',
    selectedParam: 'sl_dj_rsi',
    parameters: [
      { id: 'sl_dj_rsi', label: 'Max RSI (m/s o index)' },
      { id: 'sl_dj_ct', label: 'Contact Time / GCT (ms)' },
      { id: 'sl_dj_height', label: 'Jump Height / Displacement (cm)' },
      { id: 'sl_dj_braking', label: 'Braking Force / Landing (N)' }
    ]
  },
  {
    id: 'card-2',
    title: 'Drop Jump Bilaterale',
    icon: TrendingDown,
    citationKey: 'lsiBrakingImpulse',
    selectedParam: 'dj_landing_force',
    parameters: [
      { id: 'dj_landing_force', label: 'Peak Landing Force SX vs DX (N)' },
      { id: 'dj_rsi_mod', label: 'Drop Jump RSI (m/s o index)' },
      { id: 'dj_contact_time', label: 'Contact Time / Time to Takeoff (ms)' },
      { id: 'dj_jump_height', label: 'Jump Height / Displacement (cm)' },
      { id: 'dj_conc_impulse', label: 'Concentric Impulse SX vs DX (N·s)' },
      { id: 'dj_braking_impulse', label: 'Braking Impulse (N·s)' },
      { id: 'dj_ttpf', label: 'Time to Peak Force - TTPF (ms)' }
    ]
  },
  {
    id: 'card-3',
    title: 'Single Leg Jump (SL CMJ)',
    icon: Footprints,
    citationKey: 'slCmjHeight',
    selectedParam: 'sl_cmj_height',
    parameters: [
      { id: 'sl_cmj_height', label: 'Single Leg Jump Height (cm)' },
      { id: 'sl_cmj_power', label: 'Peak Power SX vs DX (W)' },
      { id: 'sl_cmj_rsi', label: 'Single Leg RSI-modified (m/s)' },
      { id: 'sl_cmj_ecc_impulse', label: 'Eccentric Braking Impulse (N·s)' },
      { id: 'sl_cmj_depth', label: 'Countermovement Depth (cm)' },
      { id: 'sl_cmj_ct', label: 'Contraction Time (ms)' }
    ]
  },
  {
    id: 'card-4',
    title: 'Countermovement Jump (Dinamica)',
    icon: Zap,
    citationKey: 'cmjRsiMod',
    selectedParam: 'cmj_rsi_mod',
    parameters: [
      { id: 'cmj_rsi_mod', label: 'Max RSI-modified (m/s)' },
      { id: 'cmj_jump_height', label: 'Jump Height / Displacement (cm)' },
      { id: 'cmj_jump_height_m', label: 'Jump Height / Displacement (m)' },
      { id: 'cmj_contraction_time', label: 'Contraction Time / Time to Takeoff (ms)' },
      { id: 'cmj_contraction_time_s', label: 'Contraction Time / Time to Takeoff (s)' },
      { id: 'cmj_conc_impulse', label: 'Concentric Impulse SX vs DX (N·s)' },
      { id: 'cmj_braking_impulse', label: 'Eccentric Braking Impulse SX vs DX (N·s)' }
    ]
  },
  {
    id: 'card-5',
    title: 'Countermovement Jump (Esplosività)',
    icon: Zap,
    citationKey: 'peakPower',
    selectedParam: 'cmj_peak_power',
    parameters: [
      { id: 'cmj_peak_power', label: 'Max Peak Power (W)' },
      { id: 'cmj_peak_power_bm', label: 'Relative Peak Power (W/kg)' },
      { id: 'cmj_peak_velocity', label: 'Peak Takeoff Velocity (m/s)' },
      { id: 'cmj_rfd_braking', label: 'Eccentric Braking RFD (N/s)' },
      { id: 'cmj_depth', label: 'Countermovement Depth (cm)' }
    ]
  },
  {
    id: 'card-6',
    title: 'Knee Extension Seated (Quadricipite)',
    icon: Activity,
    citationKey: 'lsiQuad',
    selectedParam: 'quad_max_force_lr',
    parameters: [
      { id: 'quad_max_force_lr', label: 'Peak Force - Left vs Right (N)' },
      { id: 'quad_force_rel', label: 'Relative Peak Force (N/kg)' },
      { id: 'quad_lsi_pct', label: 'Limb Symmetry Index - LSI (%)' }
    ]
  },
  {
    id: 'card-7',
    title: 'Knee Flexion Prone (Ischiocrurali)',
    icon: Activity,
    citationKey: 'lsiFlex',
    selectedParam: 'flex_max_force_lr',
    parameters: [
      { id: 'flex_max_force_lr', label: 'Peak Force - Left vs Right (N)' },
      { id: 'flex_force_rel', label: 'Relative Peak Force (N/kg)' },
      { id: 'flex_lsi_pct', label: 'Limb Symmetry Index - LSI (%)' },
      { id: 'hq_ratio_pct', label: 'Hamstring / Quad H:Q Ratio (%)' }
    ]
  },
  {
    id: 'card-8',
    title: 'Isometric Mid-Thigh Pull & Hop Test',
    icon: Zap,
    citationKey: 'imtpForce',
    selectedParam: 'imtp_peak_force',
    parameters: [
      { id: 'imtp_peak_force', label: 'IMTP Peak Vertical Force (N)' },
      { id: 'imtp_force_rel', label: 'IMTP Relative Peak Force (N/kg)' },
      { id: 'single_hop_lsi', label: 'Single Hop LSI (%)' },
      { id: 'triple_hop_lsi', label: 'Triple Hop LSI (%)' }
    ]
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

const calcAsymmetryBadge = (leftVal, rightVal) => {
  if (leftVal === null || rightVal === null || (leftVal <= 0 && rightVal <= 0)) return null;
  const maxV = Math.max(leftVal, rightVal);
  const minV = Math.min(leftVal, rightVal);
  if (maxV <= 0) return null;
  const asymPct = ((maxV - minV) / maxV) * 100;
  if (asymPct < 0.5) return '0.0% Simmetrico';
  const dominantSide = leftVal >= rightVal ? 'Left' : 'Right';
  return `${asymPct.toFixed(1)}% ${dominantSide}`;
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
export function extractParamFromSingleTest(test, paramId, bodyMassKg = 75) {
  if (!test || typeof test !== 'object') return null;
  const bm = bodyMassKg > 0 ? bodyMassKg : 75;

  switch (paramId) {
    // --- CARD 1: SINGLE LEG DROP JUMP ---
    case 'sl_dj_rsi': {
      const l = parseNum(test.slDjRsiSX ?? test.sl_dj_rsi_sx ?? test.slCmjRsiSX ?? test.sl_cmj_rsi_sx);
      const r = parseNum(test.slDjRsiDX ?? test.sl_dj_rsi_dx ?? test.slCmjRsiDX ?? test.sl_cmj_rsi_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'm/s', decimals: 2, yMin: 0, yMax: 2.2 };
    }
    case 'sl_dj_ct': {
      const l = parseNum(test.slDjCtSX ?? test.sl_dj_ct_sx ?? test.slCmjCtSX ?? test.sl_cmj_ct_sx);
      const r = parseNum(test.slDjCtDX ?? test.sl_dj_ct_dx ?? test.slCmjCtDX ?? test.sl_cmj_ct_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'ms', decimals: 0, yMin: 100, yMax: 400 };
    }
    case 'sl_dj_height': {
      const l = parseNum(test.slDjHeightSX ?? test.sl_dj_height_sx ?? test.slCmjHeightSX ?? test.sl_cmj_height_sx);
      const r = parseNum(test.slDjHeightDX ?? test.sl_dj_height_dx ?? test.slCmjHeightDX ?? test.sl_cmj_height_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'cm', decimals: 1, yMin: 0, yMax: 35 };
    }
    case 'sl_dj_braking': {
      const l = parseNum(test.slDjBrakingSX ?? test.sl_dj_braking_sx ?? test.djLandingPeakSX ?? test.dj_landing_peak_sx);
      const r = parseNum(test.slDjBrakingDX ?? test.sl_dj_braking_dx ?? test.djLandingPeakDX ?? test.dj_landing_peak_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N', decimals: 0, yMin: 0, yMax: 2500 };
    }

    // --- CARD 2: DROP JUMP BILATERALE ---
    case 'dj_landing_force': {
      const l = parseNum(test.djLandingPeakSX ?? test.dj_landing_peak_sx ?? test.slDjBrakingSX ?? test.sl_dj_braking_sx);
      const r = parseNum(test.djLandingPeakDX ?? test.dj_landing_peak_dx ?? test.slDjBrakingDX ?? test.sl_dj_braking_dx);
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
    case 'dj_conc_impulse': {
      const l = parseNum(test.djConcImpulseSX ?? test.dj_conc_impulse_sx ?? test.concImpulseSX ?? test.conc_impulse_sx);
      const r = parseNum(test.djConcImpulseDX ?? test.dj_conc_impulse_dx ?? test.concImpulseDX ?? test.conc_impulse_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 200 };
    }
    case 'dj_braking_impulse': {
      const bi = parseNum(test.djBrakingImpulse ?? test.dj_braking_impulse);
      if (bi !== null) {
        return { isDual: false, single: bi, unit: 'N·s', decimals: 1, yMin: 0, yMax: 250 };
      }
      const l = parseNum(test.eccBrakingSX ?? test.ecc_braking_sx);
      const r = parseNum(test.eccBrakingDX ?? test.ecc_braking_dx);
      if (l !== null || r !== null) {
        return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 180 };
      }
      return null;
    }
    case 'dj_ttpf': {
      const ttpf = parseNum(test.djTtpfMs ?? test.dj_ttpf_ms);
      if (ttpf === null) return null;
      return { isDual: false, single: ttpf, unit: 'ms', decimals: 0, yMin: 40, yMax: 180 };
    }

    // --- CARD 3: SINGLE LEG JUMP (SL CMJ) ---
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
    case 'sl_cmj_rsi': {
      const l = parseNum(test.slCmjRsiSX ?? test.sl_cmj_rsi_sx);
      const r = parseNum(test.slCmjRsiDX ?? test.sl_cmj_rsi_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'm/s', decimals: 2, yMin: 0, yMax: 1.0 };
    }
    case 'sl_cmj_ecc_impulse': {
      const l = parseNum(test.slCmjEccImpulseSX ?? test.sl_cmj_ecc_impulse_sx ?? test.eccBrakingSX ?? test.ecc_braking_sx);
      const r = parseNum(test.slCmjEccImpulseDX ?? test.sl_cmj_ecc_impulse_dx ?? test.eccBrakingDX ?? test.ecc_braking_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 150 };
    }
    case 'sl_cmj_depth': {
      const l = parseNum(test.slCmjDepthSX ?? test.sl_cmj_depth_sx);
      const r = parseNum(test.slCmjDepthDX ?? test.sl_cmj_depth_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'cm', decimals: 1, yMin: 0, yMax: 45 };
    }
    case 'sl_cmj_ct': {
      const l = parseNum(test.slCmjCtSX ?? test.sl_cmj_ct_sx);
      const r = parseNum(test.slCmjCtDX ?? test.sl_cmj_ct_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'ms', decimals: 0, yMin: 200, yMax: 1100 };
    }

    // --- CARD 4: COUNTERMOVEMENT JUMP (DINAMICA) ---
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
    case 'cmj_jump_height_m': {
      const jh = parseNum(test.jumpHeight ?? test.jump_height_cm ?? test.altezza_salto);
      if (jh === null) return null;
      return { isDual: false, single: parseFloat((jh / 100).toFixed(2)), unit: 'm', decimals: 2, yMin: 0, yMax: 0.7 };
    }
    case 'cmj_contraction_time': {
      const ct = parseNum(test.contractionTime ?? test.contraction_time_ms ?? test.tempo_contrazione);
      if (ct === null) return null;
      return { isDual: false, single: ct, unit: 'ms', decimals: 0, yMin: 300, yMax: 1100 };
    }
    case 'cmj_contraction_time_s': {
      const ct = parseNum(test.contractionTime ?? test.contraction_time_ms ?? test.tempo_contrazione);
      if (ct === null) return null;
      return { isDual: false, single: parseFloat((ct / 1000).toFixed(2)), unit: 's', decimals: 2, yMin: 0.3, yMax: 1.2 };
    }
    case 'cmj_conc_impulse': {
      const l = parseNum(test.concImpulseSX ?? test.conc_impulse_sx ?? test.djConcImpulseSX ?? test.dj_conc_impulse_sx);
      const r = parseNum(test.concImpulseDX ?? test.conc_impulse_dx ?? test.djConcImpulseDX ?? test.dj_conc_impulse_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 180 };
    }
    case 'cmj_braking_impulse': {
      const l = parseNum(test.eccBrakingSX ?? test.ecc_braking_sx ?? test.slCmjEccImpulseSX ?? test.sl_cmj_ecc_impulse_sx);
      const r = parseNum(test.eccBrakingDX ?? test.ecc_braking_dx ?? test.slCmjEccImpulseDX ?? test.sl_cmj_ecc_impulse_dx);
      if (l === null && r === null) return null;
      return { isDual: true, left: l, right: r, unit: 'N·s', decimals: 1, yMin: 0, yMax: 160 };
    }

    // --- CARD 5: COUNTERMOVEMENT JUMP (ESPLOSIVITÀ: POWER, VELOCITY, RFD, DEPTH) ---
    case 'cmj_peak_power': {
      const pp = parseNum(test.peakPower ?? test.peak_power_w ?? test.potenza_picco);
      if (pp === null) return null;
      return { isDual: false, single: pp, unit: 'W', decimals: 0, yMin: 1000, yMax: 6000 };
    }
    case 'cmj_peak_power_bm': {
      const pp = parseNum(test.peakPower ?? test.peak_power_w ?? test.potenza_picco);
      if (pp === null) return null;
      return { isDual: false, single: parseFloat((pp / bm).toFixed(1)), unit: 'W/kg', decimals: 1, yMin: 20, yMax: 80 };
    }
    case 'cmj_peak_velocity': {
      const pv = parseNum(test.peakVelocity ?? test.peak_velocity_ms);
      if (pv !== null) {
        return { isDual: false, single: pv, unit: 'm/s', decimals: 2, yMin: 1.0, yMax: 4.0 };
      }
      // Derivazione fisica rigorosa da Jump Height (v = sqrt(2 * g * h)) se non salvata separatamente
      const jh = parseNum(test.jumpHeight ?? test.jump_height_cm ?? test.altezza_salto);
      if (jh !== null && jh > 0) {
        const vel = Math.sqrt(2 * 9.81 * (jh / 100));
        return { isDual: false, single: parseFloat(vel.toFixed(2)), unit: 'm/s', decimals: 2, yMin: 1.0, yMax: 4.0 };
      }
      return null;
    }
    case 'cmj_rfd_braking': {
      const rfd = parseNum(test.eccBrakingRfd ?? test.ecc_braking_rfd ?? test.eccentric_braking_rfd);
      if (rfd === null) return null;
      return { isDual: false, single: rfd, unit: 'N/s', decimals: 0, yMin: 0, yMax: 12000 };
    }
    case 'cmj_depth': {
      const d = parseNum(test.cmjDepth ?? test.cmj_depth ?? test.countermovement_depth);
      if (d === null) return null;
      return { isDual: false, single: d, unit: 'cm', decimals: 1, yMin: 10, yMax: 50 };
    }

    // --- CARD 6: KNEE EXTENSION SEATED (QUADRICIPITE) ---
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

    // --- CARD 7: KNEE FLEXION PRONE (ISCHIOCRURALI) ---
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

    // --- CARD 8: IMTP & HOP TEST ---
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

/**
 * Risolve i dati reali per una scheda ordinando tutte le sessioni valide in ordine
 * CRONOLOGICO CRESCENTE e selezionando rigorosamente l'ULTIMA sessione valida
 * (`latestSession = validSessions[validSessions.length - 1]`) per il riepilogo a sinistra
 * (LEFT SX, RIGHT DX, Asym. %) e il delta % rispetto alla penultima rilevazione.
 */
function resolveCardMetricData(paramId, selectedTest, allSortedTests, bodyMassKg = 75) {
  const sortedTests = sortTestsByDate(Array.isArray(allSortedTests) ? allSortedTests : []);
  if (sortedTests.length === 0) {
    const dummyUnits = {
      sl_dj_rsi: 'm/s',
      sl_dj_ct: 'ms',
      sl_dj_height: 'cm',
      sl_dj_braking: 'N',
      dj_landing_force: 'N',
      dj_rsi_mod: 'm/s',
      dj_contact_time: 'ms',
      dj_jump_height: 'cm',
      dj_conc_impulse: 'N·s',
      dj_braking_impulse: 'N·s',
      dj_ttpf: 'ms',
      sl_cmj_height: 'cm',
      sl_cmj_power: 'W',
      sl_cmj_rsi: 'm/s',
      sl_cmj_ecc_impulse: 'N·s',
      sl_cmj_depth: 'cm',
      sl_cmj_ct: 'ms',
      cmj_rsi_mod: 'm/s',
      cmj_jump_height: 'cm',
      cmj_jump_height_m: 'm',
      cmj_contraction_time: 'ms',
      cmj_contraction_time_s: 's',
      cmj_conc_impulse: 'N·s',
      cmj_braking_impulse: 'N·s',
      cmj_peak_power: 'W',
      cmj_peak_power_bm: 'W/kg',
      cmj_peak_velocity: 'm/s',
      cmj_rfd_braking: 'N/s',
      cmj_depth: 'cm',
      quad_max_force_lr: 'N',
      quad_force_rel: 'N/kg',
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
    return {
      hasData: false,
      isDual: false,
      leftFormatted: 'N/D',
      rightFormatted: 'N/D',
      unit: dummyUnits[paramId] || '',
      leftChange: null,
      rightChange: null,
      asymmetry: null,
      sourceDate: null,
      isHistoricalFallback: false,
      series: [],
      yMin: 0,
      yMax: 100
    };
  }

  // 1. Filtra tutte le sessioni con valori validi per questa metrica (già ordinate dal più vecchio al più recente)
  const validSessions = [];
  sortedTests.forEach((t, idx) => {
    const extracted = extractParamFromSingleTest(t, paramId, bodyMassKg);
    if (extracted) {
      validSessions.push({
        testIdx: idx,
        testId: t.id,
        data_valutazione: t.data_valutazione || null,
        date: t.date || t.data_valutazione || `Test #${idx + 1}`,
        label: t.session_name || t.label || `Test #${idx + 1}`,
        ...extracted
      });
    }
  });

  if (validSessions.length === 0) {
    return resolveCardMetricData(paramId, null, [], bodyMassKg);
  }

  // 2. Seleziona rigorosamente l'ULTIMO elemento cronologico (valutazione più recente)
  const latestSession = validSessions[validSessions.length - 1];
  const prevEntry = validSessions.length > 1 ? validSessions[validSessions.length - 2] : null;
  const newestOverallTest = sortedTests[sortedTests.length - 1];

  if (latestSession.isDual) {
    const leftChange = prevEntry ? calcDeltaPct(latestSession.left, prevEntry.left) : null;
    const rightChange = prevEntry ? calcDeltaPct(latestSession.right, prevEntry.right) : null;
    const asymmetry = calcAsymmetryBadge(latestSession.left, latestSession.right);

    return {
      hasData: true,
      isDual: true,
      leftFormatted: formatNum(latestSession.left, latestSession.decimals),
      rightFormatted: formatNum(latestSession.right, latestSession.decimals),
      unit: latestSession.unit,
      leftChange,
      rightChange,
      asymmetry,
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
      leftFormatted: formatNum(latestSession.single, latestSession.decimals),
      rightFormatted: null,
      unit: latestSession.unit,
      leftChange: singleChange,
      rightChange: null,
      asymmetry: null,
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

// ============================================================================
// 4. MICRO-GRAFICO SVG CON PUNTI EVIDENTI, ETICHETTE STATICHE SX/DX E DATE DD/MM
// ============================================================================
function CardTrendChartSvg({ metricData }) {
  const width = 270;
  const height = 108;
  const margin = { top: 18, right: 22, left: 26, bottom: 22 };

  const { hasData, isDual, series = [], yMin = 0, yMax = 100, unit = '', decimals = 1 } =
    metricData || {};

  if (!hasData || series.length === 0) {
    return (
      <div className="relative w-full h-[108px] bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-1.5 flex flex-col items-center justify-center text-center font-sans">
        <span className="text-[8.5px] font-bold text-slate-400 leading-tight">
          Nessun dato registrato
        </span>
        <span className="text-[7px] text-slate-400 leading-tight">Batteria Test</span>
      </div>
    );
  }

  // Calcola scala Y dinamica sui valori reali così i punti e le etichette non vengano mai tagliati
  const allVals = [];
  series.forEach((s) => {
    if (s.isDual) {
      if (s.left !== null && s.left !== undefined) allVals.push(s.left);
      if (s.right !== null && s.right !== undefined) allVals.push(s.right);
    } else if (s.single !== null && s.single !== undefined) {
      allVals.push(s.single);
    }
  });

  const dataMin = allVals.length > 0 ? Math.min(...allVals) : yMin;
  const dataMax = allVals.length > 0 ? Math.max(...allVals) : yMax;
  const span = dataMax - dataMin;

  let minScale;
  let maxScale;
  if (span > 0) {
    minScale = Math.max(0, dataMin - span * 0.35);
    maxScale = dataMax + span * 0.35;
  } else {
    const base = dataMax > 0 ? dataMax : yMax || 100;
    minScale = Math.max(0, base * 0.72);
    maxScale = base * 1.28;
  }

  const range = maxScale - minScale > 0 ? maxScale - minScale : 1;
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const yTicks = [minScale, minScale + range * 0.5, maxScale].map((v) =>
    decimals === 0 ? Math.round(v) : Number(v.toFixed(decimals === 2 ? 1 : decimals))
  );

  const getX = (i, total) =>
    total > 1 ? margin.left + (i / (total - 1)) * plotW : margin.left + plotW / 2;

  const getY = (val) => {
    const clamped = Math.min(maxScale, Math.max(minScale, val ?? minScale));
    return height - margin.bottom - ((clamped - minScale) / range) * plotH;
  };

  const leftPoints = series
    .map((s, i) => {
      const v = s.isDual ? s.left : s.single;
      if (v === null || v === undefined) return null;
      return { x: getX(i, series.length), y: getY(v), val: v, idx: i };
    })
    .filter(Boolean);

  const rightPoints = isDual
    ? series
        .map((s, i) => {
          if (s.right === null || s.right === undefined) return null;
          return { x: getX(i, series.length), y: getY(s.right), val: s.right, idx: i };
        })
        .filter(Boolean)
    : [];

  const leftPoly = leftPoints.map((p) => `${p.x},${p.y}`).join(' ');
  const rightPoly = rightPoints.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="relative w-full bg-[#f8fafc] print:bg-white border border-slate-200 rounded-lg px-1 pt-1 pb-0.5 font-sans">
      {/* Mini legenda compatta sopra l'area grafico per non coprire punti né etichette */}
      <div className="flex items-center justify-between px-1 mb-0.5 leading-none">
        <span className="text-[7px] font-bold text-slate-500 uppercase tracking-wider">
          Trend ({series.length} {series.length === 1 ? 'val.' : 'val.'})
        </span>
        {isDual ? (
          <div className="flex items-center gap-2 text-[7px] font-extrabold font-mono">
            <span className="flex items-center gap-0.5 text-blue-800">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 inline-block" />
              SX
            </span>
            <span className="flex items-center gap-0.5 text-red-800">
              <span className="w-1.5 h-1.5 rounded-full bg-red-600 inline-block" />
              DX
            </span>
            {unit && <span className="text-slate-500">({unit})</span>}
          </div>
        ) : (
          <span className="text-[7px] font-extrabold font-mono text-slate-700">
            {unit ? `Unità: ${unit}` : ''}
          </span>
        )}
      </div>

      <svg
        width="100%"
        height="96"
        viewBox={`0 0 ${width} ${height}`}
        className="overflow-visible block"
      >
        {/* Griglia Asse Y */}
        {yTicks.map((tick, idx) => {
          const yPos = getY(tick);
          return (
            <g key={idx}>
              <line
                x1={margin.left}
                y1={yPos}
                x2={width - margin.right}
                y2={yPos}
                stroke="#e2e8f0"
                strokeWidth="0.7"
                strokeDasharray="2 2"
              />
              <text
                x={margin.left - 4}
                y={yPos + 2.5}
                textAnchor="end"
                fontSize="6.5"
                fill="#64748b"
                fontWeight="700"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Linea Asse X & Tick Date (DD/MM) sotto ogni valutazione */}
        <line
          x1={margin.left}
          y1={height - margin.bottom}
          x2={width - margin.right}
          y2={height - margin.bottom}
          stroke="#cbd5e1"
          strokeWidth="0.8"
        />
        {series.map((entry, i) => {
          const xPos = getX(i, series.length);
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

        {/* Linee + Punti Circolari + Etichette Numeriche Permanenti */}
        {isDual ? (
          <>
            {leftPoints.length > 1 && (
              <polyline
                fill="none"
                stroke="#2563eb"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={leftPoly}
              />
            )}
            {rightPoints.length > 1 && (
              <polyline
                fill="none"
                stroke="#dc2626"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={rightPoly}
              />
            )}
            {leftPoints.map((p, i) => (
              <g key={`l-${i}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={3.5}
                  fill="#2563eb"
                  stroke="#ffffff"
                  strokeWidth="1"
                />
                <text
                  x={p.x}
                  y={p.y}
                  dy={-6}
                  textAnchor="middle"
                  fill="#1e3a8a"
                  className="text-[9px] font-bold select-none"
                >
                  {formatNum(p.val, decimals)}
                </text>
              </g>
            ))}
            {rightPoints.map((p, i) => (
              <g key={`r-${i}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={3.5}
                  fill="#dc2626"
                  stroke="#ffffff"
                  strokeWidth="1"
                />
                <text
                  x={p.x}
                  y={p.y}
                  dy={12}
                  textAnchor="middle"
                  fill="#7f1d1d"
                  className="text-[9px] font-bold select-none"
                >
                  {formatNum(p.val, decimals)}
                </text>
              </g>
            ))}
          </>
        ) : (
          <>
            {leftPoints.length > 1 && (
              <polyline
                fill="none"
                stroke="#0f172a"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={leftPoly}
              />
            )}
            {leftPoints.map((p, i) => (
              <g key={`s-${i}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={3.5}
                  fill="#0f172a"
                  stroke="#ffffff"
                  strokeWidth="1"
                />
                <text
                  x={p.x}
                  y={p.y}
                  dy={-6}
                  textAnchor="middle"
                  fill="#0f172a"
                  className="text-[9px] font-bold select-none"
                >
                  {formatNum(p.val, decimals)}
                </text>
              </g>
            ))}
          </>
        )}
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
  showCitations,
  citationsMap,
  onUpdateCitation,
  onChangeParam,
  onChangeTitle,
  onMoveBlock,
  onToggleColSpan,
  onInsertNoteAfter,
  onRemoveCard,
  onDragStart,
  onDragOver,
  onDrop
}) {
  const [isEditingRationale, setIsEditingRationale] = useState(false);
  const IconComp = card.icon || ICON_BY_KEY[card.iconKey] || Activity;
  const allParams =
    Array.isArray(card.parameters) && card.parameters.length > 0
      ? card.parameters
      : DEFAULT_REPORT_CARDS.flatMap((c) => c.parameters);

  const citation =
    (citationsMap && citationsMap[card.citationKey]) ||
    EVIDENCE_BASED_CITATIONS[card.citationKey] ||
    EVIDENCE_BASED_CITATIONS.lsiQuad;

  const metricData = useMemo(
    () => resolveCardMetricData(card.selectedParam, selectedTest, tests, bodyMassKg),
    [card.selectedParam, selectedTest, tests, bodyMassKg]
  );

  const {
    isDual,
    leftFormatted,
    rightFormatted,
    unit,
    leftChange,
    rightChange,
    asymmetry,
    sourceDate,
    isHistoricalFallback
  } = metricData;

  const spanClass =
    card.colSpan === 2
      ? 'sm:col-span-2 print:col-span-2 print-col-span-2'
      : 'col-span-1 print-col-span-1';

  return (
    <div
      draggable
      onDragStart={() => onDragStart && onDragStart(index)}
      onDragOver={(e) => onDragOver && onDragOver(e, index)}
      onDrop={() => onDrop && onDrop(index)}
      style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
      className={`print-report-card report-card-vald ${spanClass} bg-white print:bg-white print:text-black print:shadow-none border border-slate-200 print:border-slate-300 rounded-xl p-3 print:p-2.5 shadow-2xs space-y-1.5 flex flex-col justify-between break-inside-avoid text-slate-900 font-sans transition-all`}
    >
      {/* HEADER CARD (Compatto, icone w-4 h-4) */}
      <div className="flex items-start justify-between border-b border-slate-200 pb-1 gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div
            className="p-0.5 rounded bg-slate-100 border border-slate-300 text-slate-700 shrink-0 cursor-grab no-print"
            title="Trascina per riordinare la scheda"
          >
            <GripVertical className="w-3 h-3" />
          </div>
          <div className="p-1 rounded-md bg-slate-50 print:bg-white border border-slate-200 text-slate-700 print:text-black shrink-0">
            <IconComp className="w-4 h-4 print:w-3.5 print:h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 flex-wrap">
              <input
                type="text"
                value={card.title}
                onChange={(e) => onChangeTitle && onChangeTitle(card.id, e.target.value)}
                className="text-[11px] font-black text-slate-900 leading-tight bg-transparent border-b border-transparent hover:border-slate-300 focus:border-cyan-600 focus:outline-none w-full max-w-[200px] no-print"
                title="Clicca per modificare il titolo della scheda"
              />
              <h4 className="hidden print-only-inline text-[11px] font-black text-slate-900 print:text-black leading-tight">
                {card.title}
              </h4>
              {isHistoricalFallback && sourceDate && (
                <span
                  className="text-[6.5px] font-mono font-bold px-1 py-0.2 bg-amber-50 print:bg-white text-amber-800 print:text-black border border-amber-300 rounded"
                  title="Ultimo dato registrato cronologicamente"
                >
                  Dato del {sourceDate}
                </span>
              )}
            </div>

            {/* PARAMETER SELECTION DROPDOWN */}
            <div className="flex items-center gap-1 mt-0.5">
              <select
                value={card.selectedParam}
                onChange={(e) => onChangeParam(card.id, e.target.value)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-[8px] font-bold border border-slate-300 rounded px-1 py-0.2 focus:outline-none focus:border-cyan-500 cursor-pointer no-print"
              >
                {allParams.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <span className="hidden print-only-inline text-[8px] font-bold text-slate-700 print:text-black bg-slate-50 print:bg-white px-1 py-0.2 rounded border border-slate-300 leading-tight">
                {allParams.find((p) => p.id === card.selectedParam)?.label || card.selectedParam}
              </span>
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

      {/* BODY CARD: VALORI REALI SUPABASE + UNITA' DI MISURA A SINISTRA vs GRAFICO COMPATTO A DESTRA */}
      <div className="grid grid-cols-12 gap-2 items-center">
        <div className="col-span-5 space-y-0.5">
          {isDual ? (
            <div className="space-y-0.5">
              <div>
                <span className="text-blue-700 text-[7.5px] font-extrabold block uppercase tracking-wider leading-none">
                  Left (SX)
                </span>
                <div className="flex items-baseline gap-1 flex-wrap leading-tight">
                  <strong className="text-xs font-black text-slate-900 print:text-black">
                    {leftFormatted}{' '}
                    {leftFormatted !== 'N/D' && (
                      <span className="text-[8.5px] font-bold text-slate-600">{unit}</span>
                    )}
                  </strong>
                  {leftChange && (
                    <span
                      className={`text-[7px] font-extrabold px-1 rounded border leading-tight ${
                        leftChange.startsWith('↓')
                          ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                          : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                      }`}
                    >
                      {leftChange}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <span className="text-red-700 text-[7.5px] font-extrabold block uppercase tracking-wider leading-none">
                  Right (DX)
                </span>
                <div className="flex items-baseline gap-1 flex-wrap leading-tight">
                  <strong className="text-xs font-black text-slate-900 print:text-black">
                    {rightFormatted}{' '}
                    {rightFormatted !== 'N/D' && (
                      <span className="text-[8.5px] font-bold text-slate-600">{unit}</span>
                    )}
                  </strong>
                  {rightChange && (
                    <span
                      className={`text-[7px] font-extrabold px-1 rounded border leading-tight ${
                        rightChange.startsWith('↓')
                          ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                          : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                      }`}
                    >
                      {rightChange}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="text-base font-black text-slate-900 print:text-black tracking-tight leading-tight">
                {leftFormatted}{' '}
                {leftFormatted !== 'N/D' && (
                  <span className="text-[10px] font-bold text-slate-600">{unit}</span>
                )}
              </div>
              {leftChange && (
                <span
                  className={`inline-block text-[7.5px] font-extrabold px-1 py-0.2 rounded border mt-0.5 leading-tight ${
                    leftChange.startsWith('↓')
                      ? 'text-amber-700 bg-amber-50 print:bg-white border-amber-200'
                      : 'text-emerald-700 bg-emerald-50 print:bg-white border-emerald-200'
                  }`}
                >
                  {leftChange}
                </span>
              )}
            </div>
          )}

          {/* BADGE ASIMMETRIA CALCOLATA DAI DATI REALI */}
          {asymmetry && (
            <div className="text-[7.5px] font-extrabold text-blue-800 leading-tight pt-0.5">
              Asym. <span className="font-black">{asymmetry}</span>
            </div>
          )}
        </div>

        {/* MICRO-CHART SVG SUI DATI REALI */}
        <div className="col-span-7">
          <CardTrendChartSvg metricData={metricData} />
        </div>
      </div>

      {/* FOOTER CARD: REFERENCE SCIENTIFICA & RATIONALE COMPATTO (leading-tight) */}
      {showCitations && (
        <div className="pt-1 border-t border-slate-200">
          <div className="w-full bg-slate-50 print:bg-white border border-slate-200 rounded p-1.5 text-[9.5px] print:text-[8px] leading-tight text-slate-700 print:text-black">
            <div className="flex items-center justify-between gap-1">
              <span className="font-extrabold text-slate-900 print:text-black text-[8px] print:text-[7px] uppercase tracking-wider leading-tight">
                Ref: {citation.authors} ({citation.journal})
              </span>
              <button
                type="button"
                onClick={() => setIsEditingRationale((v) => !v)}
                className="text-cyan-700 hover:text-cyan-900 font-bold text-[7px] flex items-center gap-0.5 no-print cursor-pointer shrink-0"
                title="Modifica il Rationale di questa scheda"
              >
                <Edit3 className="w-2.5 h-2.5" />
                <span>{isEditingRationale ? 'Chiudi' : 'Modifica'}</span>
              </button>
            </div>

            {isEditingRationale ? (
              <div className="mt-1 space-y-1 no-print">
                <textarea
                  rows={2}
                  value={citation.rationale || ''}
                  onChange={(e) =>
                    onUpdateCitation &&
                    onUpdateCitation(card.citationKey, { rationale: e.target.value })
                  }
                  className="w-full bg-white border border-cyan-500 rounded p-1 text-[8px] text-slate-900 focus:outline-none"
                  placeholder="Scrivi il Rationale clinico personalizzato..."
                />
              </div>
            ) : null}

            <div className="text-[9px] print:text-[7.5px] text-slate-700 print:text-black italic mt-0.5 leading-tight">
              <strong className="not-italic text-slate-900 print:text-black">Rationale:</strong> {citation.rationale}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Costruisce la sequenza predefinita di blocchi completamente ordinabili
function buildDefaultReportBlocks(initialFinalComment = '') {
  const metricBlocks = DEFAULT_REPORT_CARDS.map((c) => ({
    id: c.id,
    type: 'metric',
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
    selectedParam: c.selectedParam,
    parameters: c.parameters,
    colSpan: 1
  }));

  return [
    {
      id: 'block-ikdc',
      type: 'ikdc',
      title: 'Punteggio Questionario Soggettivo IKDC',
      colSpan: 2
    },
    ...metricBlocks,
    {
      id: 'block-final-comment',
      type: 'final_comment',
      title: 'Commento Finale & Conclusioni del Fisioterapista',
      subtitle: 'Valutazione Funzionale & Indicazioni Operative',
      content: initialFinalComment || '',
      colSpan: 2
    },
    {
      id: 'block-bibliography',
      type: 'bibliography',
      title: 'Note & Riferimenti Bibliografici Scientifici (Evidence-Based ACL RTS)',
      colSpan: 2
    }
  ];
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
  const [showCitations, setShowCitations] = useState(true);
  const [isBiblioModalOpen, setIsBiblioModalOpen] = useState(false);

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

  // Carica la struttura ordinata dei blocchi del paziente (o inizializza con le note del paziente)
  useEffect(() => {
    if (!activePatientObj?.id) return;
    const blocksKey = `acl_report_blocks_v3_${activePatientObj.id}`;
    const legacyNoteKey = `acl_report_notes_${activePatientObj.id}`;
    const fallbackNote =
      localStorage.getItem(legacyNoteKey) ?? activePatientObj.note_operative ?? '';

    try {
      const savedBlocks = localStorage.getItem(blocksKey);
      if (savedBlocks) {
        const parsed = JSON.parse(savedBlocks);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Ricollega l'elenco parametri alle schede metriche
          const hydrated = parsed.map((b) => {
            if (b.type === 'metric') {
              const matchDefault = DEFAULT_REPORT_CARDS.find((d) => d.id === b.id);
              return {
                ...b,
                parameters:
                  matchDefault?.parameters ||
                  b.parameters ||
                  DEFAULT_REPORT_CARDS.flatMap((c) => c.parameters)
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

    setReportBlocks(buildDefaultReportBlocks(fallbackNote));
  }, [activePatientObj?.id]);

  // Salva automaticamente l'ordine e il contenuto dei blocchi in localStorage a ogni modifica
  const persistBlocks = (nextBlocks) => {
    setReportBlocks(nextBlocks);
    if (activePatientObj?.id) {
      try {
        localStorage.setItem(
          `acl_report_blocks_v3_${activePatientObj.id}`,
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

  // Salva il Commento Finale e le Note sul profilo paziente in Supabase
  const handleSaveNotesToSupabase = async () => {
    if (!activePatientObj?.id) return;
    setIsSavingNotes(true);
    try {
      const finalBlock = reportBlocks.find((b) => b.type === 'final_comment');
      const noteTextToSave = finalBlock?.content || '';
      localStorage.setItem(`acl_report_notes_${activePatientObj.id}`, noteTextToSave);
      localStorage.setItem(
        `acl_report_blocks_v3_${activePatientObj.id}`,
        JSON.stringify(reportBlocks)
      );
      if (isSupabaseConfigured && supabase) {
        await supabase
          .from('pazienti')
          .update({ note_operative: noteTextToSave })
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
      const parts = dStr.split('-');
      if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dStr;
  };

  const formatKnee = (kneeStr) => {
    if (!kneeStr) return 'Destro (Dx)';
    const lower = kneeStr.toLowerCase();
    if (lower.includes('sx') || lower.includes('sinistr')) return 'Sinistro (Sx)';
    if (lower.includes('dx') || lower.includes('destr')) return 'Destro (Dx)';
    return kneeStr;
  };

  const operatedKnee = formatKnee(activePatientObj?.lato_lesione);
  const dataIntervento = formatDate(activePatientObj?.data_intervento);
  const bodyMassKg = parseNum(activePatientObj?.peso_kg ?? activePatientObj?.peso) || 75;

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

  const handleCardParamChange = (cardId, newParamId) => {
    handleUpdateBlockField(cardId, 'selectedParam', newParamId);
  };

  const handleCardTitleChange = (cardId, newTitle) => {
    handleUpdateBlockField(cardId, 'title', newTitle);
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

  // Aggiunge o riporta in vista il blocco Commento Finale
  const handleAddFinalCommentBlock = () => {
    const newFinal = {
      id: `final-comment-${Date.now()}`,
      type: 'final_comment',
      title: 'Commento Finale & Conclusioni del Fisioterapista',
      subtitle: 'Valutazione Funzionale & Indicazioni Operative',
      content: activePatientObj?.note_operative || '',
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

  // Aggiunge una nuova Scheda Metrica
  const handleAddMetricCard = () => {
    const newCard = {
      id: `card-${Date.now()}`,
      type: 'metric',
      title: 'Scheda Metrica Personalizzata',
      iconKey: 'Activity',
      citationKey: 'lsiQuad',
      selectedParam: 'quad_max_force_lr',
      parameters: DEFAULT_REPORT_CARDS.flatMap((c) => c.parameters),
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
    const defaultList = buildDefaultReportBlocks(activePatientObj?.note_operative || '');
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

                      {/* Se è una Scheda Metrica: selettore parametro */}
                      {isMetric && (
                        <select
                          value={block.selectedParam}
                          onChange={(e) => handleCardParamChange(block.id, e.target.value)}
                          className="w-full bg-slate-950 text-cyan-300 border border-slate-700 rounded-lg p-1.5 text-[11px] font-bold"
                        >
                          {(block.parameters || DEFAULT_REPORT_CARDS.flatMap((c) => c.parameters)).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      )}

                      {/* Se è una Nota Libera o il Commento Finale: textarea diretta */}
                      {(isNote || isFinal) && (
                        <textarea
                          rows={isFinal ? 3 : 2}
                          value={block.content || ''}
                          onChange={(e) => handleUpdateBlockField(block.id, 'content', e.target.value)}
                          placeholder={
                            isFinal
                              ? 'Scrivi il commento finale / conclusioni cliniche del fisioterapista...'
                              : 'Scrivi il contenuto di questa nota...'
                          }
                          className="w-full bg-slate-950 text-white border border-slate-700 rounded-lg p-2 text-[11px] leading-snug focus:border-cyan-500 focus:outline-none resize-y"
                        />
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

            {/* 4. OPZIONI IKDC & LIBRERIA FONTI / RATIONALE */}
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
                  <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="font-bold text-slate-200">Mostra Box Scientific Reference:</span>
                </label>
                <input
                  type="checkbox"
                  checked={showCitations}
                  onChange={(e) => setShowCitations(e.target.checked)}
                  className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <BookOpen className="w-3.5 h-3.5 text-teal-400" />
                  <span className="font-bold text-slate-200">Includi Note Bibliografiche Finali:</span>
                </label>
                <input
                  type="checkbox"
                  checked={hasBiblioBlock}
                  onChange={() => handleToggleSpecialBlock('bibliography')}
                  className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={() => setIsBiblioModalOpen(true)}
                className="w-full py-2 mt-1 bg-slate-900 hover:bg-slate-800 text-cyan-400 border border-cyan-500/30 font-extrabold rounded-xl text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Personalizza Libreria Fonti & Rationale</span>
              </button>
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
          <div className="print-preview-pane lg:col-span-8 bg-[#faf9f6] p-4 sm:p-8 overflow-y-auto flex justify-center items-start print:bg-white print:text-black print:shadow-none print:p-0 print:m-0 print:border-0 print:block print:overflow-visible">
            
            {/* CANVAS A4 (Target unico isolato di stampa per @media print) */}
            <div
              id="report-a4-container"
              style={{
                pageBreakBefore: 'avoid',
                breakBefore: 'avoid',
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact'
              }}
              className="print-report-container printable-report w-full max-w-[820px] bg-white text-slate-900 p-4 sm:p-5 rounded-2xl shadow-lg border border-stone-200 print:bg-white print:text-black print:shadow-none print:border-0 print:rounded-none print:p-0 print:m-0 print:w-full print:max-w-none text-[10px] leading-tight space-y-2.5 print:space-y-2 font-sans"
            >
              {/* HEADER REPORT INTEGRATO CON SCHEDA PAZIENTE (Compatto per risparmiare spazio verticale su A4) */}
              <div
                style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                className="print-report-section break-inside-avoid flex items-center justify-between pb-2 border-b border-slate-200 print:bg-white print:text-black print:shadow-none"
              >
                <div className="flex items-center gap-2.5">
                  <LogoN className="w-8 h-8 print:w-7 print:h-7 rounded-lg shrink-0 border border-slate-200 shadow-2xs print:shadow-none" />

                  <div>
                    <h1 className="text-sm font-black text-slate-900 print:text-black tracking-tight leading-none uppercase">
                      {formattedPatientName}
                    </h1>
                    <p className="text-[9px] font-bold text-slate-600 print:text-black tracking-wide mt-0.5 leading-tight">
                      Chirurgia: <strong>{dataIntervento}</strong> • Ginocchio Operato:{' '}
                      <strong className="text-emerald-800 print:text-black font-extrabold">{operatedKnee}</strong> • Sport:{' '}
                      <strong>{activePatientObj?.sport || 'N/D'}</strong>
                    </p>
                  </div>
                </div>
              </div>

              {/* GRIGLIA UNIFICATA E ORDINABILE DI TUTTI I BLOCCHI DEL REPORT (Gap generoso gap-6 / print:gap-5, 4 righe esatte per foglio A4) */}
              <div className="print-cards-grid grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 print:gap-5 pt-0.5">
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
                        className={`print-report-section break-inside-avoid ${spanClass} py-1.5 px-3.5 print:py-1.5 print:px-3 bg-emerald-50/70 print:bg-white text-slate-900 print:text-black rounded-xl shadow-xs print:shadow-none border border-emerald-300 print:border-slate-300 flex items-center justify-between`}
                      >
                        <div className="flex items-center gap-1.5">
                          <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab no-print" />
                          <span className="text-[8.5px] font-black uppercase tracking-widest text-emerald-950 print:text-black">
                            {block.title || 'PUNTEGGIO QUESTIONARIO SOGGETTIVO IKDC'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <strong className="text-[10px] font-black font-mono bg-white print:bg-white text-emerald-900 print:text-black border border-emerald-300 print:border-slate-300 px-2.5 py-0.5 rounded-lg">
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
                        showCitations={showCitations}
                        citationsMap={citationsMap}
                        onUpdateCitation={handleUpdateCitation}
                        onChangeParam={handleCardParamChange}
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

                  // 3. BLOCCO NOTA LIBERA POSIZIONABILE OVUNQUE O COMMENTO FINALE (ORDINABILE & SENZA MIN-H)
                  if (block.type === 'note' || block.type === 'final_comment') {
                    const isFinal = block.type === 'final_comment';
                    return (
                      <div
                        key={block.id}
                        draggable
                        onDragStart={() => handleDragStart(index)}
                        onDragOver={handleDragOver}
                        onDrop={() => handleDrop(index)}
                        style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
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
                                  ? 'Commento Finale & Conclusioni del Fisioterapista'
                                  : 'Titolo Nota Clinica...'
                              }
                              className="font-extrabold text-slate-900 uppercase tracking-wider text-[8.5px] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-cyan-600 focus:outline-none w-full no-print"
                            />
                            <span className="hidden print-only-inline font-extrabold text-slate-900 print:text-black uppercase tracking-wider text-[8.5px]">
                              {block.title ||
                                (isFinal
                                  ? 'Commento Finale & Conclusioni del Fisioterapista'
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

                        {/* Textarea modificabile direttamente sull'anteprima A4 */}
                        <textarea
                          rows={isFinal ? 2 : 1}
                          value={block.content || ''}
                          onChange={(e) =>
                            handleUpdateBlockField(block.id, 'content', e.target.value)
                          }
                          placeholder={
                            isFinal
                              ? 'Digita qui il commento finale del fisioterapista, le conclusioni cliniche o le indicazioni per il ritorno in campo...'
                              : 'Digita qui la tua nota personalizzata (puoi spostare questo box ovunque nel report con le frecce ↑↓)...'
                          }
                          className="w-full bg-transparent text-slate-800 text-[9px] font-medium leading-tight focus:outline-none resize-y no-print"
                        />

                        {/* Testo formattato per la stampa A4 (senza min-h forzato) */}
                        <div className="hidden print-only-block text-slate-800 print:text-black text-[9px] font-medium leading-tight whitespace-pre-wrap">
                          {block.content && block.content.trim().length > 0
                            ? block.content
                            : '—'}
                        </div>
                      </div>
                    );
                  }

                  // 4. BLOCCO FOOTER BIBLIOGRAFICO A4 (COMPATTO & ORDINABILE)
                  if (block.type === 'bibliography' && showCitations) {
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

                  return null;
                })}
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
