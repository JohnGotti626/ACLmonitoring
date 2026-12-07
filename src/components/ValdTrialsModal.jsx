import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  CheckCircle2,
  Award,
  BarChart3,
  CheckSquare,
  Clock,
  Sliders
} from 'lucide-react';
import {
  VALD_CALC_MODES,
  VALD_CATEGORY_META,
  getValdDynamicDisplayName,
  computeAggregatedMetricsFromTrials,
  applyValdGroupToSession
} from '../utils/valdSync';
import { resolveOperatedLimb } from '../utils/testUtils';

function formatTrialTime(recordedAt) {
  if (!recordedAt) return '';
  try {
    const d = new Date(recordedAt);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return '';
  }
}

function buildTrialSecondarySummary(trial) {
  const m = trial?.metrics || {};
  const parts = [];
  if (m.rsi_cmj !== undefined && m.rsi_cmj !== null) parts.push(`RSImod: ${m.rsi_cmj} m/s`);
  if (m.peak_power_w !== undefined && m.peak_power_w !== null) parts.push(`Power: ${m.peak_power_w} W/kg`);
  if (m.contraction_time_ms !== undefined && m.contraction_time_ms !== null) parts.push(`CT: ${m.contraction_time_ms} ms`);
  if (m.dj_contact_time !== undefined && m.dj_contact_time !== null) parts.push(`GCT: ${m.dj_contact_time} ms`);
  if (m.sl_cmj_peak_power_sx !== undefined || m.sl_cmj_peak_power_dx !== undefined) {
    const p = m.sl_cmj_peak_power_sx ?? m.sl_cmj_peak_power_dx;
    if (p !== null && p !== undefined) parts.push(`Power: ${p} W/kg`);
  }
  return parts.join(' • ');
}

export default function ValdTrialsModal({
  isOpen,
  onClose,
  session,
  initialCategory = null,
  patient,
  onSaveUpdatedSession
}) {
  const groupsMap =
    session?.vald_trial_groups && typeof session.vald_trial_groups === 'object'
      ? session.vald_trial_groups
      : {};
  const availableCategories = Object.keys(groupsMap).filter(
    (k) => Array.isArray(groupsMap[k]?.trials) && groupsMap[k].trials.length > 0
  );

  const [activeCategory, setActiveCategory] = useState(
    () =>
      (initialCategory && availableCategories.includes(initialCategory)
        ? initialCategory
        : availableCategories[0]) || ''
  );
  const [draftGroups, setDraftGroups] = useState({});

  useEffect(() => {
    if (!isOpen || !session) return;
    const raw =
      session?.vald_trial_groups && typeof session.vald_trial_groups === 'object'
        ? session.vald_trial_groups
        : {};
    const cloned = {};
    Object.entries(raw).forEach(([cat, grp]) => {
      cloned[cat] = {
        category: cat,
        aggregationMode: grp.aggregationMode || 'best',
        manualStrategy: grp.manualStrategy || 'best',
        trials: Array.isArray(grp.trials) ? grp.trials.map((t) => ({ ...t })) : []
      };
    });
    setDraftGroups(cloned);
    const cats = Object.keys(cloned).filter((k) => cloned[k].trials.length > 0);
    setActiveCategory(
      (initialCategory && cats.includes(initialCategory) ? initialCategory : cats[0]) || ''
    );
  }, [isOpen, session?.id, initialCategory]);

  const currentGroup = draftGroups[activeCategory] || null;

  const previewSummary = useMemo(() => {
    if (!currentGroup) return null;
    return computeAggregatedMetricsFromTrials(
      currentGroup.category,
      currentGroup.trials,
      currentGroup.aggregationMode,
      currentGroup.manualStrategy
    );
  }, [currentGroup]);

  if (!isOpen || !session || !currentGroup) return null;

  const updateCurrentGroup = (patch) => {
    setDraftGroups((prev) => ({
      ...prev,
      [activeCategory]: {
        ...prev[activeCategory],
        ...patch
      }
    }));
  };

  const handleToggleTrial = (trialId) => {
    const nextTrials = currentGroup.trials.map((t) =>
      t.trialId === trialId ? { ...t, selected: t.selected === false ? true : false } : t
    );
    updateCurrentGroup({
      trials: nextTrials,
      aggregationMode:
        currentGroup.aggregationMode === 'manual' ? 'manual' : currentGroup.aggregationMode
    });
  };

  const handleSelectAll = (flag) => {
    updateCurrentGroup({
      trials: currentGroup.trials.map((t) => ({ ...t, selected: flag }))
    });
  };

  const handleApplyAndSave = () => {
    const opLimb = resolveOperatedLimb(patient, 'DX');
    let nextSess = { ...session };
    Object.values(draftGroups).forEach((grp) => {
      if (!grp?.category || !Array.isArray(grp.trials) || grp.trials.length === 0) return;
      nextSess = applyValdGroupToSession(nextSess, grp, patient?.id, opLimb);
    });
    if (typeof onSaveUpdatedSession === 'function') {
      onSaveUpdatedSession(nextSess);
    }
    onClose();
  };

  const bestIdSet = new Set(previewSummary?.bestTrialIds || []);
  const usedIdSet = new Set(previewSummary?.usedTrialIds || []);

  return (
    <div
      onSubmit={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs print:hidden"
    >
      <div className="w-full max-w-2xl bg-white border border-stone-200 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] text-slate-900">
        {/* HEADER */}
        <div className="px-6 py-4 bg-[#f4f3ef] border-b border-stone-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-blue-600 text-white shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm text-slate-900 truncate">
                Dettaglio Tentativi VALD (Trials) — {session.dateRange || session.date}
              </h3>
              <p className="text-[11px] font-semibold text-slate-600 truncate">
                Seleziona/escludi i salti di riscaldamento e imposta la modalità di calcolo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-stone-200/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {availableCategories.length > 1 && (
            <div className="flex flex-wrap gap-1.5 pb-2 border-b border-stone-200">
              {availableCategories.map((catId) => {
                const isCat = catId === activeCategory;
                const meta = VALD_CATEGORY_META[catId] || { label: getValdDynamicDisplayName(catId) };
                const cnt = draftGroups[catId]?.trials?.length || 0;
                return (
                  <button
                    key={catId}
                    type="button"
                    onClick={() => setActiveCategory(catId)}
                    className={`px-3 py-1.5 rounded-xl font-extrabold border transition-all cursor-pointer ${
                      isCat
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-[#faf9f6] text-slate-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {meta.label} ({cnt})
                  </button>
                );
              })}
            </div>
          )}

          {/* MODALITÀ DI CALCOLO AUTOMATICA */}
          <div className="p-3.5 rounded-2xl bg-[#faf9f6] border border-stone-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-blue-600" />
                <span>Modalità di Calcolo ({getValdDynamicDisplayName(activeCategory)})</span>
              </span>
              <span className="text-[11px] font-bold text-slate-600">
                {previewSummary?.countSelected || 0}/{previewSummary?.countTotal || 0} inclusi
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {VALD_CALC_MODES.map((m) => {
                const active = currentGroup.aggregationMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateCurrentGroup({ aggregationMode: m.id })}
                    className={`py-2 px-3 rounded-xl font-extrabold text-[11px] border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-white text-slate-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {currentGroup.aggregationMode === 'manual' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
                <span className="text-[11px] font-bold text-slate-700">
                  Calcola sui tentativi spuntati:
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateCurrentGroup({ manualStrategy: 'best' })}
                    className={`px-3 py-1 rounded-lg font-extrabold text-[11px] border cursor-pointer ${
                      currentGroup.manualStrategy !== 'mean'
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-stone-300'
                    }`}
                  >
                    Best tra selezionati
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCurrentGroup({ manualStrategy: 'mean' })}
                    className={`px-3 py-1 rounded-lg font-extrabold text-[11px] border cursor-pointer ${
                      currentGroup.manualStrategy === 'mean'
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-stone-300'
                    }`}
                  >
                    Media tra selezionati
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* AZIONI RAPIDE CHECKBOX */}
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-700">
              Elenco ripetizioni registrate nella sessione:
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectAll(true)}
                className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-slate-800 font-bold text-[11px] cursor-pointer"
              >
                Spunta tutti
              </button>
              <button
                type="button"
                onClick={() => handleSelectAll(false)}
                className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-slate-800 font-bold text-[11px] cursor-pointer"
              >
                Deseleziona tutti
              </button>
            </div>
          </div>

          {/* LISTA TRIALS */}
          <div className="divide-y divide-stone-200 border border-stone-200 rounded-2xl overflow-hidden bg-white">
            {currentGroup.trials.map((tr, idx) => {
              const isChecked = tr.selected !== false;
              const isBest = bestIdSet.has(tr.trialId);
              const isUsed = usedIdSet.has(tr.trialId);
              const timeStr = formatTrialTime(tr.recordedAt);
              const secSummary = buildTrialSecondarySummary(tr);

              return (
                <label
                  key={tr.trialId || idx}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                    !isChecked
                      ? 'bg-stone-100/80 opacity-60'
                      : isUsed
                      ? 'bg-emerald-50/50 hover:bg-emerald-50'
                      : 'hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleTrial(tr.trialId)}
                      className="w-4 h-4 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-slate-900">
                          Trial #{tr.trialNumber || idx + 1}
                        </span>
                        {tr.trialLimb && tr.trialLimb !== 'TRIAL' && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                              tr.trialLimb === 'DX'
                                ? 'bg-blue-100 text-blue-900'
                                : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {tr.trialLimb}
                          </span>
                        )}
                        {timeStr && (
                          <span className="text-[10px] font-mono font-semibold text-slate-500 flex items-center gap-0.5">
                            <Clock className="w-3 h-3" />
                            {timeStr}
                          </span>
                        )}
                        {isBest && isChecked && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-black">
                            <Award className="w-2.5 h-2.5" />
                            Best
                          </span>
                        )}
                        {isUsed && !isBest && isChecked && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-bold">
                            Incluso nel calcolo
                          </span>
                        )}
                      </div>
                      {secSummary && (
                        <p className="text-[10px] text-slate-500 font-medium truncate mt-0.5">
                          {secSummary}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-mono font-black text-sm text-slate-900">
                      {tr.keyMetricValue !== null && tr.keyMetricValue !== undefined
                        ? `${tr.keyMetricValue} ${tr.keyMetricUnit || ''}`
                        : '—'}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-6 py-4 bg-[#f4f3ef] border-t border-stone-200 flex items-center justify-between gap-3">
          <div className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
            <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              {currentGroup.aggregationMode === 'best'
                ? 'Usa il singolo miglior tentativo'
                : currentGroup.aggregationMode === 'top3_mean'
                ? 'Media dei migliori 3 tentativi inclusi'
                : currentGroup.manualStrategy === 'mean'
                ? 'Media dei tentativi selezionati'
                : 'Best tra i tentativi selezionati'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white hover:bg-stone-100 text-slate-800 border border-stone-300 font-extrabold text-xs cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={handleApplyAndSave}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Applica e Aggiorna Grafici &amp; Report</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
