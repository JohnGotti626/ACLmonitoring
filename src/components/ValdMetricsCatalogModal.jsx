import React, { useEffect, useMemo, useState } from 'react';
import { X, Search, Star, CheckSquare, CheckCircle2 } from 'lucide-react';
import {
  collectValdMetricCatalogForTestType,
  setAthleteValdMetricVisibility,
  toggleTeamDefaultValdMetric,
  fetchTeamSharedValdConfigFromCloud,
  subscribeToTeamSharedValdConfig
} from '../utils/valdSync';
import { resolveOperatedLimb } from '../utils/testUtils';

export default function ValdMetricsCatalogModal({
  isOpen,
  onClose,
  title = 'Metriche visibili',
  patient,
  testsList = [],
  testTypes = [],
  standardItems = [],
  onToggleStandardMetric,
  onTestsUpdated
}) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState('ALL'); // 'ALL' | 'VISIBLE' | 'HIDDEN'
  const [busyKey, setBusyKey] = useState('');
  const [teamVersion, setTeamVersion] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    fetchTeamSharedValdConfigFromCloud()
      .then(() => {
        if (mounted) setTeamVersion((v) => v + 1);
      })
      .catch(() => {});
    const unsubscribe = subscribeToTeamSharedValdConfig(() => {
      if (mounted) setTeamVersion((v) => v + 1);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [isOpen]);

  const operatedLimb = resolveOperatedLimb(patient, 'DX');

  const catalog = useMemo(() => {
    void teamVersion;
    const valdItems = collectValdMetricCatalogForTestType(testsList, testTypes, operatedLimb).map(
      (v) => ({ ...v, isStandard: false })
    );
    const stdFiltered = (Array.isArray(standardItems) ? standardItems : []).map((s) => ({
      id: s.id,
      isStandard: true,
      standardKey: s.standardKey,
      testType: s.subTabId,
      metricName: s.metricName,
      unit: s.unit || '',
      valdCode: '',
      isBilateralLR: Boolean(s.isBilateralLR),
      isVisible: Boolean(s.isVisible),
      isTeamDefault: false,
      sessionsCount: null,
      latestValue: null,
      latestSx: null,
      latestDx: null,
      latestLsi: null
    }));

    const seenNames = new Set(stdFiltered.map((x) => x.metricName.trim().toLowerCase()));
    const merged = [...stdFiltered];
    valdItems.forEach((v) => {
      const lower = v.metricName.trim().toLowerCase();
      if (!seenNames.has(lower) && !seenNames.has(`${lower} (sx / dx)`)) {
        seenNames.add(lower);
        merged.push(v);
      }
    });

    return merged.sort((a, b) => {
      if (a.isVisible !== b.isVisible) return a.isVisible ? -1 : 1;
      if (a.isStandard !== b.isStandard) return a.isStandard ? -1 : 1;
      return a.metricName.localeCompare(b.metricName, 'it', { sensitivity: 'base' });
    });
  }, [testsList, testTypes, operatedLimb, teamVersion, standardItems]);

  const counts = useMemo(() => {
    let visible = 0;
    let hidden = 0;
    catalog.forEach((m) => {
      if (m.isVisible) visible += 1;
      else hidden += 1;
    });
    return { total: catalog.length, visible, hidden };
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((m) => {
      if (filterMode === 'VISIBLE' && !m.isVisible) return false;
      if (filterMode === 'HIDDEN' && m.isVisible) return false;
      if (!q) return true;
      return (
        m.metricName.toLowerCase().includes(q) ||
        (m.valdCode || '').toLowerCase().includes(q) ||
        (m.unit || '').toLowerCase().includes(q)
      );
    });
  }, [catalog, filterMode, query]);

  if (!isOpen) return null;

  const handleToggleCheckbox = async (item) => {
    const nextVis = !item.isVisible;
    setFeedbackMsg('');
    if (item.isStandard) {
      if (typeof onToggleStandardMetric === 'function') {
        onToggleStandardMetric(item.standardKey, nextVis);
      }
      setFeedbackMsg(
        nextVis
          ? `"${item.metricName}" aggiunta alla tabella.`
          : `"${item.metricName}" nascosta dalla tabella.`
      );
      return;
    }

    setBusyKey(item.id);
    try {
      const updatedTests = await setAthleteValdMetricVisibility(
        patient,
        testsList,
        item.testType,
        item.metricName,
        nextVis
      );
      if (onTestsUpdated && Array.isArray(updatedTests)) {
        onTestsUpdated(updatedTests);
      }
      setFeedbackMsg(
        nextVis
          ? `"${item.metricName}" aggiunta a tabella e Report A4.`
          : `"${item.metricName}" nascosta dalla vista (dati salvati in archivio).`
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleToggleTeamDefault = (item) => {
    if (item.isStandard) return;
    const res = toggleTeamDefaultValdMetric(item.testType, item.metricName, item.unit);
    setTeamVersion((v) => v + 1);
    setFeedbackMsg(
      res.isDefault
        ? `"${item.metricName}" salvata come Default Team.`
        : `"${item.metricName}" rimossa dai Default Team.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-slate-50 border border-slate-300/80 shadow-xl overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-5 py-3.5 bg-white border-b border-slate-300/60 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800">
                <CheckSquare className="w-4 h-4" />
              </span>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">{title}</h3>
              <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300/60 text-emerald-900">
                {counts.visible} / {counts.total} selezionate
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Metti il flag sulle metriche da mostrare in tabella e nel Report A4. Togliendo il flag il dato resta salvato in archivio.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
            title="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* RICERCA RAPIDA E FILTRI */}
        <div className="px-5 py-3 bg-slate-100/70 border-b border-slate-300/60 flex flex-col gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca metrica VALD (es. Force at Zero Velocity, Eccentric Impulse, Peak Force...)"
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-white border border-slate-300/80 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              autoFocus
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Pulisci ricerca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'ALL', label: `Tutte (${counts.total})` },
                { id: 'VISIBLE', label: `Selezionate (${counts.visible})` },
                { id: 'HIDDEN', label: `Disponibili (${counts.hidden})` }
              ].map((chip) => {
                const active = filterMode === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilterMode(chip.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer border ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-600 border-slate-300/70 hover:bg-slate-200/60'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {feedbackMsg && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {feedbackMsg}
              </span>
            )}
          </div>
        </div>

        {/* ELENCO SEMPLICE CON CHECKBOX (FLAG) */}
        <div className="flex-1 overflow-y-auto px-5 py-2.5 divide-y divide-slate-200/80 bg-white">
          {filtered.length === 0 ? (
            <div className="py-10 text-center px-4">
              <p className="text-sm font-semibold text-slate-700">
                {counts.total === 0
                  ? 'Nessuna metrica VALD disponibile per questo test.'
                  : 'Nessuna metrica corrisponde alla ricerca.'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {counts.total === 0
                  ? 'Sincronizza un test VALD ForceDecks / DynaMo per visualizzare l’elenco delle metriche.'
                  : 'Prova a cercare un nome diverso oppure clicca "Tutte".'}
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const isBusy = busyKey === item.id;
              const lsiNum = item.latestLsi !== null ? parseFloat(item.latestLsi) : null;
              const deficitNum = lsiNum !== null ? parseFloat((lsiNum - 100).toFixed(1)) : null;

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50 px-2 rounded-lg transition-colors"
                >
                  <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={item.isVisible}
                      disabled={isBusy}
                      onChange={() => handleToggleCheckbox(item)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer shrink-0 accent-emerald-700"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs font-bold ${
                            item.isVisible ? 'text-slate-900' : 'text-slate-700'
                          }`}
                        >
                          {item.metricName}
                        </span>
                        {item.unit && (
                          <span className="text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 text-slate-600">
                            {item.unit}
                          </span>
                        )}
                        {item.isBilateralLR && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                            SX / DX
                          </span>
                        )}
                      </div>

                      {!item.isStandard && (
                        <div className="mt-0.5 flex items-center gap-2 flex-wrap text-[11px] font-mono text-slate-500">
                          {item.isBilateralLR ? (
                            <>
                              <span>
                                SX <strong className="text-slate-800">{item.latestSx ?? '—'}</strong>
                              </span>
                              <span>•</span>
                              <span>
                                DX <strong className="text-slate-800">{item.latestDx ?? '—'}</strong>
                              </span>
                              {item.latestLsi !== null && (
                                <>
                                  <span>•</span>
                                  <span className="text-emerald-800 font-bold">
                                    LSI {item.latestLsi}% (Def {deficitNum > 0 ? `+${deficitNum}` : deficitNum}%)
                                  </span>
                                </>
                              )}
                            </>
                          ) : (
                            <span>
                              Ultimo: <strong className="text-slate-800">{item.latestValue ?? '—'}</strong>
                              {item.unit ? ` ${item.unit}` : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </label>

                  {!item.isStandard && (
                    <button
                      type="button"
                      onClick={() => handleToggleTeamDefault(item)}
                      title={
                        item.isTeamDefault
                          ? 'Default Team attivo nei nuovi test futuri'
                          : 'Salva come Default Team per i futuri test'
                      }
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        item.isTeamDefault
                          ? 'bg-amber-50 text-amber-700 border-amber-300'
                          : 'bg-white text-slate-400 border-slate-200 hover:text-amber-600 hover:border-amber-300'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          item.isTeamDefault ? 'fill-amber-400 text-amber-500' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-300/60 flex items-center justify-between text-xs text-slate-500">
          <span>I flag selezionati aggiornano in tempo reale tabella, grafici e Report A4.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer transition-colors"
          >
            Fatto
          </button>
        </div>
      </div>
    </div>
  );
}
