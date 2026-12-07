import React, { useState, useMemo, useEffect } from 'react';
import { TrendingUp, Percent, BarChart2 } from 'lucide-react';
import {
  sortTestsByDate,
  extractMetricFromSingleTest,
  toStrictNullOrNumber,
  calculateLimbLsi,
  normalizeTestTypeCode
} from '../utils/testUtils';
import { isDynamicValdCategory } from '../utils/valdSync';

const SUBTAB_CUSTOM_TYPES = {
  LSI: ['SCORE_CLINICI', 'ISO_PUSH_LEG_EXT', 'ISO_PUSH_LEG_CURL'],
  FORZA: ['ISO_PUSH_LEG_EXT', 'ISO_PUSH_LEG_CURL', 'FORZA_ACCESSORIA'],
  CMJ_BILATERAL: ['CMJ_BILATERALE'],
  CMJ_SL: ['CMJ_MONOPODALICO'],
  DJ_BILATERAL: ['RSI_DROP_JUMP'],
  DJ_SL: ['SL_DROP_JUMP']
};

const DYNAMIC_CUSTOM_COLORS = [
  '#0EA5E9',
  '#8B5CF6',
  '#EC4899',
  '#14B8A6',
  '#F59E0B',
  '#6366F1',
  '#10B981',
  '#EF4444'
];

const parsePositiveNum = (v) => toStrictNullOrNumber(v, false);

export const MULTIMETRIC_CONFIG = [
  {
    id: 'lsiQuad',
    cleanKey: 'lsi_quad',
    label: 'LSI Quadricipite',
    unit: '%',
    color: '#059669', // Emerald-600
    categories: ['LSI', 'FORZA'],
    getRawValue: (t, opLimb) =>
      extractMetricFromSingleTest(t, ['lsiQuad', 'lsi_quad_calculated'], false, opLimb)
  },
  {
    id: 'lsiFlex',
    cleanKey: 'lsi_flex',
    label: 'LSI Flessori',
    unit: '%',
    color: '#0284C7', // Sky-600
    categories: ['LSI', 'FORZA'],
    getRawValue: (t, opLimb) =>
      extractMetricFromSingleTest(t, ['lsiFlex', 'lsi_curl_calculated'], false, opLimb)
  },
  {
    id: 'jumpHeight',
    cleanKey: 'cmj_height',
    label: 'Altezza CMJ',
    unit: 'cm',
    color: '#0D9488', // Teal-600
    categories: ['CMJ_BILATERAL'],
    getRawValue: (t) => parsePositiveNum(t?.jumpHeight ?? t?.jump_height_cm ?? t?.altezza_salto)
  },
  {
    id: 'rsiCmj',
    cleanKey: 'rsi_mod',
    label: 'RSImod',
    unit: 'm/s',
    color: '#D97706', // Amber-600
    categories: ['CMJ_BILATERAL'],
    getRawValue: (t, opLimb) =>
      extractMetricFromSingleTest(t, ['rsiCmj', 'rsi_cmj', 'rsi_mod'], false, opLimb)
  },
  {
    id: 'peakPower',
    cleanKey: 'peak_power',
    label: 'Peak Power',
    unit: 'W/kg',
    color: '#7C3AED', // Violet-600
    categories: ['CMJ_BILATERAL'],
    getRawValue: (t) => parsePositiveNum(t?.peakPower ?? t?.peak_power_w ?? t?.potenza_picco)
  },
  {
    id: 'slCmjHeightLsi',
    cleanKey: 'sl_cmj_height_lsi',
    label: 'SL CMJ Altezza LSI',
    unit: '%',
    color: '#2563EB', // Blue-600
    categories: ['CMJ_SL', 'LSI'],
    getRawValue: (t, opLimb) =>
      extractMetricFromSingleTest(t, ['slCmjHeightLsi', 'lsi_sl_cmj_height_calculated'], false, opLimb)
  },
  {
    id: 'rsiDropJump',
    cleanKey: 'dj_rsi',
    label: 'Drop Jump RSI',
    unit: 'm/s',
    color: '#EA580C', // Orange-600
    categories: ['DJ_BILATERAL'],
    getRawValue: (t, opLimb) =>
      extractMetricFromSingleTest(t, ['rsiDropJump', 'djRSI', 'dj_rsi'], false, opLimb)
  },
  {
    id: 'slDjRsiLsi',
    cleanKey: 'sl_dj_rsi_lsi',
    label: 'SL Drop Jump RSI LSI',
    unit: '%',
    color: '#9333EA', // Purple-600
    categories: ['DJ_SL', 'LSI'],
    getRawValue: (t, opLimb) =>
      extractMetricFromSingleTest(t, ['slDjRsiLsi', 'lsi_sl_dj_rsi'], false, opLimb)
  },
  {
    id: 'lsiSingleHop',
    cleanKey: 'single_hop',
    label: 'Single Hop LSI',
    unit: '%',
    color: '#E11D48', // Rose-600
    categories: ['LSI'],
    getRawValue: (t) => parsePositiveNum(t?.lsiSingleHop ?? t?.lsi_single_hop)
  },
  {
    id: 'ikdc',
    cleanKey: 'ikdc_score',
    label: 'Score IKDC',
    unit: '/100',
    color: '#0891B2', // Cyan-600
    categories: ['LSI'],
    getRawValue: (t) => parsePositiveNum(t?.ikdc ?? t?.ikdc_score)
  }
];

export default function GraficoMultimetrica({
  tests,
  activeSubTab = 'CMJ_BILATERAL',
  operatedLimb = 'DX'
}) {
  const [viewMode, setViewMode] = useState('relative'); // 'relative' | 'absolute'
  const [activeMetrics, setActiveMetrics] = useState(['lsiQuad', 'jumpHeight', 'rsiCmj']);
  const [hoveredPoint, setHoveredPoint] = useState(null);

  const testsSignature = useMemo(() => JSON.stringify(tests || []), [tests]);

  // Ordina rigorosamente tutte le sessioni in senso cronologico crescente per data
  const rawTests = useMemo(() => {
    return sortTestsByDate(tests || []);
  }, [tests, testsSignature]);

  // Scopre dinamicamente tutte le metriche personalizzate VISIBILI (!is_hidden) per il dominio corrente
  const isDynTab = isDynamicValdCategory(activeSubTab);
  const allMetricConfigs = useMemo(() => {
    const allowedTypes = isDynTab
      ? new Set([normalizeTestTypeCode(activeSubTab)])
      : new Set(SUBTAB_CUSTOM_TYPES[activeSubTab] || []);
    const customDefs = new Map();
    const hiddenSet = new Set();

    rawTests.forEach((t) => {
      const cmObj = t?.custom_metrics;
      if (!cmObj || typeof cmObj !== 'object') return;
      Object.entries(cmObj).forEach(([rawKey, arr]) => {
        const normKey = normalizeTestTypeCode(rawKey);
        if ((allowedTypes.size > 0 && !allowedTypes.has(normKey)) || !Array.isArray(arr)) return;
        arr.forEach((item) => {
          if (!item?.metric_name) return;
          const cleanName = String(item.metric_name).trim();
          if (!cleanName) return;
          const ck = `${normKey}::${cleanName.toLowerCase()}`;
          if (item.is_hidden) {
            hiddenSet.add(ck);
            customDefs.delete(ck);
            return;
          }
          if (hiddenSet.has(ck)) return;
          const hasBi = Boolean(
            item.is_bilateral_lr ||
              (item.metric_value_sx !== null && item.metric_value_sx !== undefined) ||
              (item.metric_value_dx !== null && item.metric_value_dx !== undefined)
          );
          const prev = customDefs.get(ck);
          customDefs.set(ck, {
            testType: normKey,
            metricName: cleanName,
            unit: item.unit || prev?.unit || '',
            isBilateralLR: Boolean(hasBi || prev?.isBilateralLR)
          });
        });
      });
    });

    const dynamicItems = [];
    let colorIdx = 0;
    const findItemInTest = (t, tType, mNameLower) => {
      const cmObj = t?.custom_metrics;
      if (!cmObj || typeof cmObj !== 'object') return null;
      for (const [k, arr] of Object.entries(cmObj)) {
        if (normalizeTestTypeCode(k) !== tType || !Array.isArray(arr)) continue;
        const found = arr.find(
          (x) => !x.is_hidden && String(x?.metric_name || '').trim().toLowerCase() === mNameLower
        );
        if (found) return found;
      }
      return null;
    };

    customDefs.forEach((def) => {
      const lower = def.metricName.toLowerCase();
      if (def.isBilateralLR) {
        const lsiColor = DYNAMIC_CUSTOM_COLORS[colorIdx % DYNAMIC_CUSTOM_COLORS.length];
        colorIdx += 1;
        dynamicItems.push({
          id: `custom_lsi::${def.testType}::${def.metricName}`,
          cleanKey: `custom_lsi_${lower}`,
          label: `${def.metricName} (LSI %)`,
          unit: '%',
          color: lsiColor,
          isDynamicCustom: true,
          getRawValue: (t, opLimb) => {
            const found = findItemInTest(t, def.testType, lower);
            if (!found) return null;
            const sx = toStrictNullOrNumber(found.metric_value_sx, true);
            const dx = toStrictNullOrNumber(found.metric_value_dx, true);
            if (sx === null || dx === null) return null;
            const lsiStr = calculateLimbLsi(sx, dx, opLimb);
            return lsiStr !== null ? parseFloat(lsiStr) : null;
          }
        });
        const opColor = DYNAMIC_CUSTOM_COLORS[colorIdx % DYNAMIC_CUSTOM_COLORS.length];
        colorIdx += 1;
        dynamicItems.push({
          id: `custom_op::${def.testType}::${def.metricName}`,
          cleanKey: `custom_op_${lower}`,
          label: `${def.metricName} (Arto Op.)`,
          unit: def.unit || '',
          color: opColor,
          isDynamicCustom: true,
          getRawValue: (t, opLimb) => {
            const found = findItemInTest(t, def.testType, lower);
            if (!found) return null;
            const val = opLimb === 'SX' ? found.metric_value_sx : found.metric_value_dx;
            return toStrictNullOrNumber(val, true);
          }
        });
      } else {
        const scColor = DYNAMIC_CUSTOM_COLORS[colorIdx % DYNAMIC_CUSTOM_COLORS.length];
        colorIdx += 1;
        dynamicItems.push({
          id: `custom_scalar::${def.testType}::${def.metricName}`,
          cleanKey: `custom_scalar_${lower}`,
          label: def.unit ? `${def.metricName} (${def.unit})` : def.metricName,
          unit: def.unit || '',
          color: scColor,
          isDynamicCustom: true,
          getRawValue: (t) => {
            const found = findItemInTest(t, def.testType, lower);
            return found ? toStrictNullOrNumber(found.metric_value, true) : null;
          }
        });
      }
    });

    return [...MULTIMETRIC_CONFIG, ...dynamicItems];
  }, [rawTests, testsSignature, activeSubTab]);

  // Se le metriche attive non appartengono al dominio corrente o non hanno dati, attiva le prime disponibili per il dominio
  useEffect(() => {
    if (rawTests.length === 0) return;
    const domainConfigs = allMetricConfigs.filter(
      (m) => m.isDynamicCustom || !m.categories || m.categories.includes(activeSubTab)
    );
    const anyActiveHasData = activeMetrics.some((mId) => {
      const def = domainConfigs.find((m) => m.id === mId);
      return def && rawTests.some((t) => def.getRawValue(t, operatedLimb) !== null);
    });
    if (!anyActiveHasData) {
      const populatedIds = domainConfigs
        .filter((m) => rawTests.some((t) => m.getRawValue(t, operatedLimb) !== null))
        .slice(0, 3)
        .map((m) => m.id);
      if (populatedIds.length > 0) {
        setActiveMetrics(populatedIds);
      } else {
        const anyIds = allMetricConfigs
          .filter((m) => rawTests.some((t) => m.getRawValue(t, operatedLimb) !== null))
          .slice(0, 3)
          .map((m) => m.id);
        if (anyIds.length > 0) setActiveMetrics(anyIds);
      }
    }
  }, [rawTests, testsSignature, operatedLimb, allMetricConfigs, activeSubTab]);

  const toggleMetric = (id) => {
    setActiveMetrics((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== id);
      }
      return [...prev, id];
    });
  };

  // Calcolo reattivo memoizzato di tutte le serie temporali, coordinate X/Y e range
  const chartData = useMemo(() => {
    const startX = 65;
    const endX = 945;
    const topY = 38;
    const bottomY = 250;
    const numTests = rawTests.length;

    const validCountByMetric = {};
    allMetricConfigs.forEach((m) => {
      validCountByMetric[m.id] = rawTests.filter(
        (t) => m.getRawValue(t, operatedLimb) !== null
      ).length;
    });

    const activeMetricDefs = allMetricConfigs.filter((m) => activeMetrics.includes(m.id));
    // Mostra sull'asse X esclusivamente le date in cui le metriche attive hanno almeno un valore
    const plottedSessions = rawTests.filter((t) =>
      activeMetricDefs.some((m) => m.getRawValue(t, operatedLimb) !== null)
    );
    const axisSessions = plottedSessions.length > 0 ? plottedSessions : rawTests;
    const axisNumTests = axisSessions.length;

    const rawSeriesByMetric = {};
    const allPlottedValues = [];

    activeMetricDefs.forEach((m) => {
      const validEntries = [];
      axisSessions.forEach((t, idx) => {
        const absVal = m.getRawValue(t, operatedLimb);
        if (absVal !== null && absVal !== undefined) {
          validEntries.push({
            sessionIdx: idx,
            sessionId: t.id || `sess-${idx}`,
            absVal,
            testLabel: t.session_name || t.label || `Test #${idx + 1}`,
            date: t.dateRange || t.date || ''
          });
        }
      });

      if (validEntries.length === 0) return;

      const baseVal = validEntries[0].absVal > 0 ? validEntries[0].absVal : 1;

      const plotted = validEntries.map((entry) => {
        const val =
          viewMode === 'relative'
            ? parseFloat((((entry.absVal - baseVal) / baseVal) * 100).toFixed(1))
            : entry.absVal;
        allPlottedValues.push(val);
        return {
          ...entry,
          val
        };
      });

      rawSeriesByMetric[m.id] = plotted;
    });

    const minVal = allPlottedValues.length > 0 ? Math.min(...allPlottedValues) : 0;
    const maxVal = allPlottedValues.length > 0 ? Math.max(...allPlottedValues) : 100;
    const span = maxVal - minVal === 0 ? 20 : maxVal - minVal;
    const midVal = ((maxVal + minVal) / 2).toFixed(1);

    const metricLinesData = activeMetricDefs
      .filter((m) => rawSeriesByMetric[m.id] && rawSeriesByMetric[m.id].length > 0)
      .map((m) => {
        const points = rawSeriesByMetric[m.id].map((pt) => {
          const x =
            axisNumTests === 1
              ? 500
              : Math.round(startX + (pt.sessionIdx * (endX - startX)) / (axisNumTests - 1));
          const normalized = (pt.val - minVal) / span;
          const y = Math.round(bottomY - normalized * (bottomY - topY));
          return {
            ...pt,
            x,
            y
          };
        });

        const pathD = points
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
          .join(' ');

        return {
          def: m,
          points,
          pathD
        };
      });

    return {
      topY,
      bottomY,
      minVal,
      maxVal,
      midVal,
      validCountByMetric,
      metricLinesData,
      plottedSessions: axisSessions
    };
  }, [rawTests, testsSignature, activeSubTab, viewMode, activeMetrics, operatedLimb, allMetricConfigs]);

  if (rawTests.length === 0) {
    return (
      <div className="w-full bg-slate-50 p-4 rounded-xl border border-slate-300/60 text-center space-y-2 no-print shadow-none">
        <div className="p-1 bg-sky-100/80 text-sky-900 border border-sky-300/50 rounded w-fit mx-auto">
          <TrendingUp className="w-4 h-4 text-sky-900" />
        </div>
        <h4 className="text-sm font-bold text-slate-800">
          Nessuna sessione disponibile per il Grafico Storico
        </h4>
        <p className="text-xs text-slate-600 font-semibold">
          Inserisci almeno un test nella Batteria Test per visualizzare il trend temporale.
        </p>
      </div>
    );
  }

  const { topY, bottomY, minVal, maxVal, midVal, validCountByMetric, metricLinesData, plottedSessions } = chartData;
  const chartRenderKey = `svg-${plottedSessions.length}-${viewMode}-${testsSignature.length}-${activeMetrics.join(',')}`;
  const visibleLegendConfigs = allMetricConfigs.filter(
    (m) =>
      (validCountByMetric[m.id] || 0) > 0 &&
      (isDynTab
        ? m.isDynamicCustom
        : m.isDynamicCustom || !m.categories || m.categories.includes(activeSubTab) || activeMetrics.includes(m.id))
  );

  return (
    <div className="w-full bg-slate-50 border border-slate-300/60 rounded-xl p-4 shadow-none no-print break-inside-avoid">
      {/* 1. HEADER COMPATTO + TOGGLE MODALITÀ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 mb-3 border-b border-slate-300/60">
        <div className="flex items-center gap-2">
          <div className="p-1 rounded bg-sky-100/80 text-sky-900 border border-sky-300/50 shrink-0">
            <TrendingUp className="w-4 h-4 text-sky-900" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 uppercase tracking-wide leading-tight">
              GRAFICO MULTIMETRICA (TREND TEMPORALE)
            </h3>
            <p className="text-[11px] text-slate-600 font-semibold leading-tight">
              Confronto storico tra {plottedSessions.length}{' '}
              {plottedSessions.length === 1 ? 'sessione eseguita' : 'sessioni eseguite'} (in ordine cronologico)
            </p>
          </div>
        </div>

        <div className="flex items-center bg-slate-200/50 p-1 rounded-lg border border-slate-300/60 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('relative')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer border ${
              viewMode === 'relative'
                ? 'bg-emerald-100/80 text-emerald-900 border-emerald-300/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Percent className="w-3 h-3" />
            <span>Variazione %</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('absolute')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer border ${
              viewMode === 'absolute'
                ? 'bg-emerald-100/80 text-emerald-900 border-emerald-300/50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart2 className="w-3 h-3" />
            <span>Valori Assoluti</span>
          </button>
        </div>
      </div>

      {/* 2. LEGENDA METRICHE COMPATTA (solo metriche con dati reali per questo test) */}
      <div className="flex flex-wrap gap-2 mb-4">
        {visibleLegendConfigs.map((m) => {
          const isActive = activeMetrics.includes(m.id);
          const count = validCountByMetric[m.id] || 0;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => toggleMetric(m.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                isActive
                  ? 'bg-emerald-100/80 text-emerald-900 border-emerald-300/50'
                  : 'bg-slate-100 text-slate-600 border-slate-300/60 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: isActive ? m.color : '#64748B' }}
              />
              <span>{m.label}</span>
              <span className="text-[10px] text-slate-600 font-mono">
                ({count > 0 ? `${count}` : 'N/A'})
              </span>
            </button>
          );
        })}
      </div>

      {/* 3. CONTENITORE GRAFICO CON ALTEZZA FISSA h-[380px] */}
      <div className="w-full h-[380px] min-h-[380px] bg-slate-100/80 rounded-lg border border-slate-300/60 p-3 flex flex-col justify-between relative">
        <div className="w-full flex-1 relative">
          {metricLinesData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-600 font-semibold">
              Nessun dato numerico rilevato per le metriche selezionate (Stato: Non testato / N/A).
            </div>
          ) : (
            <svg
              key={chartRenderKey}
              width="100%"
              height="100%"
              viewBox="0 0 1000 290"
              preserveAspectRatio="none"
              className="w-full h-full overflow-visible"
            >
              {/* Griglia orizzontale e valori asse Y */}
              <line x1="50" y1={topY} x2="975" y2={topY} stroke="#CBD5E1" strokeDasharray="4 4" strokeWidth="1" />
              <text x="42" y={topY + 4} textAnchor="end" fill="#475569" fontSize="11" fontFamily="monospace">
                {viewMode === 'relative' ? `${maxVal >= 0 ? '+' : ''}${maxVal}%` : maxVal}
              </text>

              <line x1="50" y1={(topY + bottomY) / 2} x2="975" y2={(topY + bottomY) / 2} stroke="#CBD5E1" strokeDasharray="4 4" strokeWidth="1" />
              <text x="42" y={(topY + bottomY) / 2 + 4} textAnchor="end" fill="#475569" fontSize="11" fontFamily="monospace">
                {viewMode === 'relative' ? `${midVal >= 0 ? '+' : ''}${midVal}%` : midVal}
              </text>

              <line x1="50" y1={bottomY} x2="975" y2={bottomY} stroke="#CBD5E1" strokeDasharray="4 4" strokeWidth="1" />
              <text x="42" y={bottomY + 4} textAnchor="end" fill="#475569" fontSize="11" fontFamily="monospace">
                {viewMode === 'relative' ? `${minVal >= 0 ? '+' : ''}${minVal}%` : minVal}
              </text>

              {metricLinesData.map((mLine) => (
                <g key={mLine.def.id}>
                  {mLine.points.length > 1 && (
                    <path
                      d={mLine.pathD}
                      fill="none"
                      stroke={mLine.def.color}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {mLine.points.map((pt, pIdx) => (
                    <g key={`${pt.sessionId}-${pIdx}`} className="cursor-pointer">
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="6"
                        fill={mLine.def.color}
                        stroke="#F8FAFC"
                        strokeWidth="2"
                        onMouseEnter={() =>
                          setHoveredPoint({
                            ...pt,
                            metricLabel: mLine.def.label,
                            color: mLine.def.color,
                            unit: mLine.def.unit
                          })
                        }
                        onMouseLeave={() => setHoveredPoint(null)}
                      />
                      <text
                        x={pt.x}
                        y={pt.y - 12}
                        textAnchor="middle"
                        fill="#1E293B"
                        fontSize="11"
                        fontWeight="bold"
                        fontFamily="monospace"
                      >
                        {viewMode === 'relative' ? `${pt.val >= 0 ? '+' : ''}${pt.val}%` : pt.absVal}
                      </text>
                    </g>
                  ))}
                </g>
              ))}
            </svg>
          )}

          {hoveredPoint && (
            <div className="absolute top-2 right-2 bg-slate-50 border border-slate-300/60 p-3 rounded-xl shadow-none text-[11px] space-y-1 font-sans pointer-events-none z-30">
              <div className="text-slate-800 font-bold flex items-center justify-between gap-3 border-b border-slate-200 pb-1">
                <span>{hoveredPoint.testLabel}</span>
                <span className="text-[10px] text-emerald-900 font-mono font-bold">{hoveredPoint.date}</span>
              </div>
              <div className="flex items-center gap-1.5 pt-0.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: hoveredPoint.color }} />
                <span className="text-slate-600 font-bold">{hoveredPoint.metricLabel}:</span>
                <span className="text-slate-800 font-mono font-bold text-xs">
                  {hoveredPoint.absVal} {hoveredPoint.unit}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Etichette Asse Orizzontale: esclusivamente le date in cui questo test ha valori validi */}
        <div className="w-full flex justify-between items-center gap-2 text-xs font-mono font-bold text-slate-600 px-6 pt-2.5 border-t border-slate-300/60 overflow-x-auto">
          {plottedSessions.map((t, idx) => (
            <div key={t.id || idx} className="text-center shrink-0">
              <span className="block text-slate-800 font-bold text-xs">
                {t.session_name || t.label || `Test #${idx + 1}`}
              </span>
              <span className="block text-[10px] text-emerald-900 font-semibold">
                {t.dateRange || t.date || ''}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
