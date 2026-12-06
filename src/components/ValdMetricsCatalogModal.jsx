import React, { useMemo, useState } from 'react';
import { X, Search, Star, Activity, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import {
  collectValdMetricCatalogForTestType,
  setAthleteValdMetricVisibility,
  toggleTeamDefaultValdMetric
} from '../utils/valdSync';
import { resolveOperatedLimb } from '../utils/testUtils';

export default function ValdMetricsCatalogModal({
  isOpen,
  onClose,
  title = 'Catalogo Metriche VALD Hub',
  patient,
  testsList = [],
  testTypes = [],
  onTestsUpdated
}) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState('ALL'); // 'ALL' | 'VISIBLE' | 'HIDDEN' | 'TEAM_DEFAULT'
  const [busyKey, setBusyKey] = useState('');
  const [teamVersion, setTeamVersion] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const operatedLimb = resolveOperatedLimb(patient, 'DX');

  const catalog = useMemo(() => {
    void teamVersion;
    return collectValdMetricCatalogForTestType(testsList, testTypes, operatedLimb);
  }, [testsList, testTypes, operatedLimb, teamVersion]);

  const counts = useMemo(() => {
    let visible = 0;
    let hidden = 0;
    let defaults = 0;
    catalog.forEach((m) => {
      if (m.isVisible) visible += 1;
      else hidden += 1;
      if (m.isTeamDefault) defaults += 1;
    });
    return { total: catalog.length, visible, hidden, defaults };
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((m) => {
      if (filterMode === 'VISIBLE' && !m.isVisible) return false;
      if (filterMode === 'HIDDEN' && m.isVisible) return false;
      if (filterMode === 'TEAM_DEFAULT' && !m.isTeamDefault) return false;
      if (!q) return true;
      return (
        m.metricName.toLowerCase().includes(q) ||
        (m.valdCode || '').toLowerCase().includes(q) ||
        (m.unit || '').toLowerCase().includes(q) ||
        (m.testLabel || '').toLowerCase().includes(q)
      );
    });
  }, [catalog, filterMode, query]);

  if (!isOpen) return null;

  const handleToggleVisible = async (item) => {
    const nextVis = !item.isVisible;
    setBusyKey(item.id);
    setFeedbackMsg('');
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
          ? `"${item.metricName}" resa visibile nei grafici e nel report.`
          : `"${item.metricName}" nascosta dalla vista (dati preservati in archivio).`
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleToggleTeamDefault = (item) => {
    const res = toggleTeamDefaultValdMetric(item.testType, item.metricName, item.unit);
    setTeamVersion((v) => v + 1);
    setFeedbackMsg(
      res.isDefault
        ? `"${item.metricName}" salvata come Default Team per tutti i nuovi test futuri.`
        : `"${item.metricName}" rimossa dai Default Team.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-50 border border-slate-300/80 shadow-xl overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-5 py-4 bg-white border-b border-slate-300/60 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800">
                <Activity className="w-4 h-4" />
              </span>
              <h3 className="text-base font-bold text-slate-900 truncate">{title}</h3>
              <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded-full bg-slate-100 border border-slate-300/60 text-slate-700">
                {counts.visible}/{counts.total} visibili
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Tutte le metriche VALD sono archiviate con il nome ufficiale. Attiva quelle da mostrare per questo atleta o impostale come Default Team.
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

        {/* RICERCA E FILTRI */}
        <div className="px-5 py-3 bg-slate-100/70 border-b border-slate-300/60 flex flex-col gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cerca metrica VALD, es. RFD, Impulse, Peak Force..."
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
                { id: 'VISIBLE', label: `Visibili (${counts.visible})` },
                { id: 'HIDDEN', label: `Nascoste (${counts.hidden})` },
                { id: 'TEAM_DEFAULT', label: `Default Team (${counts.defaults})` }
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

        {/* LISTA METRICHE */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center px-4">
              <p className="text-sm font-semibold text-slate-700">
                {counts.total === 0
                  ? 'Nessuna metrica VALD aggiuntiva ancora archiviata per questa categoria.'
                  : 'Nessuna metrica corrisponde ai filtri selezionati.'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {counts.total === 0
                  ? 'Esegui una sincronizzazione con VALD Hub per importare e archiviare silenziosamente tutte le metriche ForceDecks / DynaMo.'
                  : 'Prova a cercare un termine diverso oppure seleziona "Tutte".'}
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              const isBusy = busyKey === item.id;
              const multiType = Array.isArray(testTypes) && testTypes.length > 1;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
                    item.isVisible
                      ? 'bg-white border-emerald-300/80'
                      : 'bg-slate-100/65 border-slate-300/60 hover:bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">
                        {item.metricName}
                      </span>
                      {item.unit && (
                        <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700">
                          {item.unit}
                        </span>
                      )}
                      {item.isBilateralLR ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-900 border border-emerald-300/50">
                          SX / DX
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100/80 text-sky-900 border border-sky-300/50">
                          Scalare
                        </span>
                      )}
                      {multiType && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/60 text-slate-600">
                          {item.testLabel}
                        </span>
                      )}
                    </div>

                    {/* ANTEPRIMA ULTIMO VALORE ARCHIVIATO */}
                    <div className="mt-1 flex items-center gap-2 flex-wrap text-[11px] font-mono text-slate-600">
                      {item.isBilateralLR ? (
                        <>
                          <span>
                            SX: <strong className="text-slate-800">{item.latestSx !== null ? item.latestSx : '—'}</strong>
                          </span>
                          <span className="text-slate-300">|</span>
                          <span>
                            DX: <strong className="text-slate-800">{item.latestDx !== null ? item.latestDx : '—'}</strong>
                          </span>
                          {item.latestLsi !== null && (
                            <>
                              <span className="text-slate-300">•</span>
                              <span className="text-emerald-800 font-bold">
                                LSI: {item.latestLsi}%
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        <span>
                          Ultimo: <strong className="text-slate-800">{item.latestValue !== null ? item.latestValue : '—'}</strong>
                          {item.unit ? ` ${item.unit}` : ''}
                        </span>
                      )}
                      <span className="text-slate-400 font-sans">
                        • {item.sessionsCount} {item.sessionsCount === 1 ? 'sessione' : 'sessioni'}
                      </span>
                    </div>
                  </div>

                  {/* CONTROLLI: DEFAULT TEAM + VISIBILE */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleTeamDefault(item)}
                      title={
                        item.isTeamDefault
                          ? 'Default Team attivo (visibile di default nei nuovi test futuri). Clicca per rimuovere.'
                          : 'Imposta come Default Team (mostra automaticamente nei nuovi test futuri di tutti gli atleti)'
                      }
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        item.isTeamDefault
                          ? 'bg-amber-100/90 text-amber-900 border-amber-300'
                          : 'bg-white text-slate-500 border-slate-300/70 hover:text-amber-700 hover:border-amber-300'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          item.isTeamDefault ? 'fill-amber-500 text-amber-600' : ''
                        }`}
                      />
                      <span className="hidden sm:inline">Default Team</span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.isVisible}
                      disabled={isBusy}
                      onClick={() => handleToggleVisible(item)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-60 ${
                        item.isVisible
                          ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                          : 'bg-white text-slate-600 border-slate-300/80 hover:bg-slate-200/70'
                      }`}
                      title={
                        item.isVisible
                          ? 'Visibile per questo atleta. Clicca per nascondere.'
                          : 'Nascosta. Clicca per mostrare subito in grafici e report.'
                      }
                    >
                      {item.isVisible ? (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Visibile</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Mostra</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 bg-white border-t border-slate-300/60 flex items-center justify-between text-xs text-slate-500">
          <span>
            Le modifiche di visibilità si applicano in tempo reale alla tabella, ai grafici e al Report A4.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer transition-colors"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
