import React, { useState, useEffect } from 'react';
import {
  AuthProvider,
  useAuth,
  isStaffInviteFlowActive
} from './context/AuthContext';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import PatientList from './components/PatientList';
import PatientDetail from './components/PatientDetail';
import ClientPortal from './components/ClientPortal';
import StaffAccessView from './components/StaffAccessView';
import SqlViewerModal from './components/SqlViewerModal';
import PrintConfiguratorModal from './components/PrintConfiguratorModal';
import ValdSettingsModal from './components/ValdSettingsModal';
import { checkValdConnectionStatus } from './utils/valdSync';
import { getStoredClientPortalAuth } from './utils/patientPortalApi';
import { BibliografiaView } from './components/ModalLibreriaScientifica';
import { X, Save, AlertTriangle } from 'lucide-react';
import { supabase } from './lib/supabase';
import {
  fetchPatientsFromCloud as fetchCloudPatientsList,
  savePatientToCloud,
  updatePatientInCloud,
  deletePatientFromCloud
} from './lib/supabaseSync';

function MainApp() {
  const { user, role, session, initializing: authInitializing, onStaffRoute } = useAuth();
  const isStaffAuthorized = Boolean(session && user && ['ADMIN', 'STAFF'].includes(role));
  const [currentView, setCurrentView] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash || '';
    if (isStaffInviteFlowActive()) {
      return 'dashboard';
    }
    if (
      params.get('portal') === 'client' ||
      hash.includes('access_token=') ||
      hash.includes('type=magiclink') ||
      hash.includes('type=recovery')
    ) {
      return 'client-portal';
    }
    return 'dashboard';
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [valdModalOpen, setValdModalOpen] = useState(false);
  const [valdStatus, setValdStatus] = useState({ connected: false, tenantId: '', clientIdHint: '' });
  const [dbErrorBanner, setDbErrorBanner] = useState('');

  useEffect(() => {
    if (isStaffAuthorized && !onStaffRoute) {
      checkValdConnectionStatus().then((status) => {
        if (status && typeof status === 'object') setValdStatus(status);
      });
    }
  }, [isStaffAuthorized, onStaffRoute]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash || '';
    if (isStaffInviteFlowActive() || onStaffRoute) {
      return;
    }
    if (params.get('portal') === 'client') {
      setCurrentView('client-portal');
      return;
    }
    if (role === 'patient') {
      setCurrentView('client-portal');
      return;
    }
    // Priorità assoluta Dashboard Operatore per Staff / ADMIN anche al rientro da Magic Link/OAuth
    if (isStaffAuthorized && (hash.includes('access_token=') || hash.includes('type=magiclink'))) {
      setCurrentView('dashboard');
    }
  }, [role, isStaffAuthorized, onStaffRoute]);

  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);

  const fetchPatientsFromCloud = async () => {
    const cloudData = await fetchCloudPatientsList();
    if (cloudData !== null) {
      setPatients(cloudData);
      setSelectedPatient(prevSelected => {
        if (cloudData.length === 0) return null;
        if (prevSelected?.id) {
          const found = cloudData.find(p => p.id === prevSelected.id);
          if (found) return found;
        }
        return cloudData[0];
      });
    }
  };

  useEffect(() => {
    if (isStaffAuthorized && !onStaffRoute && currentView !== 'client-portal') {
      fetchPatientsFromCloud();
    }
  }, [isStaffAuthorized, onStaffRoute, currentView]);

  useEffect(() => {
    if (!supabase || !isStaffAuthorized || onStaffRoute) return;
    const channel = supabase
      .channel('public:pazienti')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pazienti' },
        () => {
          fetchPatientsFromCloud();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isStaffAuthorized, onStaffRoute]);

  const [showNewPatientModal, setShowNewPatientModal] = useState(false);
  const [newPatientForm, setNewPatientForm] = useState({
    nome: '',
    cognome: '',
    data_nascita: '2000-01-01',
    sport: 'Calcio',
    ruolo_sportivo: 'Attaccante',
    livello: 'Amatoriale',
    lato_lesione: 'Dx',
    data_intervento: new Date().toISOString().split('T')[0],
    tipo_innesto: 'STG',
    chirurgo: 'Dr. Rossi',
    aclrsi_score_iniziale: 50.0,
    fase_riabilitativa: 'Early Phase'
  });

  const handleSelectPatient = (patient) => {
    setSelectedPatient(patient);
    setCurrentView('patient-detail');
  };

  const handleUpdatePatient = async (updatedPatient) => {
    if (!updatedPatient?.id) return;

    setDbErrorBanner('');
    setPatients(prev => prev.map(p => (p.id === updatedPatient.id ? { ...p, ...updatedPatient } : p)));
    setSelectedPatient(prev => (prev?.id === updatedPatient.id ? { ...prev, ...updatedPatient } : prev));

    const { success, error } = await updatePatientInCloud(updatedPatient);
    if (!success) {
      setDbErrorBanner(
        `Errore salvataggio Supabase (ID: ${updatedPatient.id}): ${
          error?.message || 'Verifica i permessi RLS (FOR UPDATE) sulla tabella pazienti.'
        }`
      );
      await fetchPatientsFromCloud();
      return;
    }

    await fetchPatientsFromCloud();
  };

  const handlePatientReportSaved = (patientId, reportPatch) => {
    if (!patientId || !reportPatch || typeof reportPatch !== 'object') return;
    setPatients(prev => prev.map(p => (String(p.id) === String(patientId) ? { ...p, ...reportPatch } : p)));
    setSelectedPatient(prev =>
      prev && String(prev.id) === String(patientId) ? { ...prev, ...reportPatch } : prev
    );
  };

  const handleAddPatientSubmit = async (e) => {
    e.preventDefault();
    setDbErrorBanner('');
    const created = {
      ...newPatientForm,
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `pat-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      tests: [],
      evaluations: [],
      note_operative: 'Nuovo paziente inserito in sistema.',
      esercizi_prescritti: 'Protocollo di valutazione iniziale.',
      alert_compenso: 'Seguire direttive cliniche fisio.'
    };

    setShowNewPatientModal(false);
    const saved = await savePatientToCloud(created, true);
    if (!saved) {
      setDbErrorBanner(
        'Errore creazione paziente su Supabase: verifica le Policy RLS (FOR INSERT) sulla tabella public.pazienti.'
      );
      return;
    }

    await fetchPatientsFromCloud();
    setSelectedPatient(created);

    setNewPatientForm({
      nome: '',
      cognome: '',
      data_nascita: '2000-01-01',
      sport: 'Calcio',
      ruolo_sportivo: 'Attaccante',
      livello: 'Amatoriale',
      lato_lesione: 'Dx',
      data_intervento: new Date().toISOString().split('T')[0],
      tipo_innesto: 'STG',
      chirurgo: 'Dr. Rossi',
      aclrsi_score_iniziale: 50.0,
      fase_riabilitativa: 'Early Phase'
    });
    setCurrentView('patient-detail');
  };

  const handleDeletePatientOnSupabase = async (patientId) => {
    if (!patientId) return;
    setDbErrorBanner('');

    setPatients(prev => prev.filter(p => p.id !== patientId));
    if (selectedPatient && selectedPatient.id === patientId) {
      const remaining = patients.filter(p => p.id !== patientId);
      setSelectedPatient(remaining.length > 0 ? remaining[0] : null);
    }

    const { success, error } = await deletePatientFromCloud(patientId);
    if (!success) {
      setDbErrorBanner(
        `Errore eliminazione Supabase (ID: ${patientId}): ${
          error?.message || 'Verifica i permessi RLS (FOR DELETE) sulla tabella pazienti.'
        }`
      );
      await fetchPatientsFromCloud();
      return;
    }

    await fetchPatientsFromCloud();
  };

  if (currentView === 'client-portal' || (role === 'patient' && !isStaffInviteFlowActive() && !onStaffRoute)) {
    const params = new URLSearchParams(window.location.search);
    const storedPortalAuth = getStoredClientPortalAuth();

    let tokenPatientId = null;
    const rawToken = params.get('token');
    if (rawToken) {
      try {
        const padded = rawToken + '='.repeat((4 - (rawToken.length % 4)) % 4);
        const decoded = decodeURIComponent(escape(atob(padded)));
        tokenPatientId = decoded.split(':')[0] || null;
      } catch (_) {
        tokenPatientId = rawToken.split(':')[0] || null;
      }
    }

    const urlPatientId =
      params.get('patientId') ||
      storedPortalAuth.patientId ||
      tokenPatientId ||
      user?.user_metadata?.patient_id ||
      null;

    const urlPatientName = params.get('name');
    const matchedPatient =
      patients.find(p => String(p.id) === String(urlPatientId)) ||
      patients.find(p => user?.email && p.email?.toLowerCase() === user.email.toLowerCase()) ||
      selectedPatient ||
      (urlPatientId ? { id: urlPatientId, nome: urlPatientName || 'Atleta', cognome: '' } : null);

    return (
      <ClientPortal
        patient={matchedPatient}
        isSimulation={isStaffAuthorized}
        onExitSimulation={isStaffAuthorized ? () => setCurrentView('dashboard') : undefined}
      />
    );
  }

  if (onStaffRoute) {
    return <StaffAccessView />;
  }

  if (authInitializing) {
    return (
      <div className="min-h-screen bg-[#faf9f6] flex items-center justify-center p-6 text-slate-700 text-xs font-extrabold">
        Verifica sessione Staff in corso...
      </div>
    );
  }

  if (!isStaffAuthorized) {
    return <StaffAccessView />;
  }

  return (
    <div className="min-h-screen bg-[#faf9f6] text-slate-900 flex flex-col">
      <Header
        onToggleMobileSidebar={() => setMobileOpen(!mobileOpen)}
        currentView={currentView}
        onSwitchToClientView={() => setCurrentView('client-portal')}
        valdConnected={Boolean(valdStatus?.connected)}
        onOpenValdModal={() => setValdModalOpen(true)}
      />

      {dbErrorBanner && (
        <div className="bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-900 flex items-center justify-between max-w-7xl w-full mx-auto mt-2 rounded-2xl shadow-sm print:hidden">
          <div className="flex items-center gap-2 font-extrabold">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <span>{dbErrorBanner}</span>
          </div>
          <button
            onClick={() => setDbErrorBanner('')}
            className="text-red-800 hover:text-red-950 font-black ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      <div className={`flex-1 flex w-full ${isPrintModalOpen ? 'app-shell-when-modal-print' : ''}`}>
        <Sidebar
          currentView={currentView}
          setCurrentView={setCurrentView}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
          onOpenPrintConfigurator={() => setIsPrintModalOpen(true)}
          onOpenSqlModal={() => setSqlModalOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto w-full">
            {currentView === 'dashboard' && (
              <Dashboard
                patients={patients.filter(p => !p.is_deleted)}
                onSelectPatient={handleSelectPatient}
                onNavigateToPatients={() => setCurrentView('patients')}
              />
            )}

            {currentView === 'patients' && (
              <PatientList
                patients={patients}
                onSelectPatient={handleSelectPatient}
                onAddNewPatient={() => setShowNewPatientModal(true)}
                onDeletePatient={handleDeletePatientOnSupabase}
                onRestorePatient={() => fetchPatientsFromCloud()}
                onPermanentDeletePatient={handleDeletePatientOnSupabase}
              />
            )}

            {currentView === 'patient-detail' && (
              <PatientDetail
                patient={selectedPatient}
                onBack={() => setCurrentView('patients')}
                onUpdatePatient={handleUpdatePatient}
                valdConnected={Boolean(valdStatus?.connected)}
              />
            )}

            {currentView === 'bibliografia' && <BibliografiaView />}
          </div>
        </main>
      </div>

      <SqlViewerModal
        isOpen={sqlModalOpen}
        onClose={() => setSqlModalOpen(false)}
      />

      <PrintConfiguratorModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        patient={selectedPatient}
        patients={patients}
        onPatientReportSaved={handlePatientReportSaved}
        valdConnected={Boolean(valdStatus?.connected)}
      />

      <ValdSettingsModal
        isOpen={valdModalOpen}
        onClose={() => setValdModalOpen(false)}
        initialStatus={valdStatus}
        onConnected={(nextStatus) => setValdStatus(nextStatus)}
      />

      {showNewPatientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs print:hidden">
          <div className="w-full max-w-lg bg-white border border-stone-200 rounded-3xl p-6 space-y-4 shadow-xl text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200">
              <h3 className="font-black text-slate-900 text-base">Inserimento Nuovo Paziente LCA</h3>
              <button
                onClick={() => setShowNewPatientModal(false)}
                className="text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddPatientSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Nome</label>
                  <input
                    type="text"
                    required
                    value={newPatientForm.nome}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, nome: e.target.value })}
                    className="w-full bg-[#faf9f6] border border-stone-200 rounded-xl p-2.5 text-slate-900 font-bold focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Cognome</label>
                  <input
                    type="text"
                    required
                    value={newPatientForm.cognome}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, cognome: e.target.value })}
                    className="w-full bg-[#faf9f6] border border-stone-200 rounded-xl p-2.5 text-slate-900 font-bold focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Sport</label>
                  <input
                    type="text"
                    required
                    value={newPatientForm.sport}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, sport: e.target.value })}
                    className="w-full bg-[#faf9f6] border border-stone-200 rounded-xl p-2.5 text-slate-900 font-bold focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Tipo Innesto</label>
                  <select
                    value={newPatientForm.tipo_innesto}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, tipo_innesto: e.target.value })}
                    className="w-full bg-[#faf9f6] border border-stone-200 rounded-xl p-2.5 text-slate-900 font-bold focus:border-blue-600 focus:outline-none"
                  >
                    <option value="STG">STG (Semitendinoso/Gracile)</option>
                    <option value="Rotuleo">Tendine Rotuleo</option>
                    <option value="Quadricipitale">Tendine Quadricipitale</option>
                    <option value="Allograft">Allograft</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Data Intervento</label>
                  <input
                    type="date"
                    required
                    value={newPatientForm.data_intervento}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, data_intervento: e.target.value })}
                    className="w-full bg-[#faf9f6] border border-stone-200 rounded-xl p-2.5 text-slate-900 font-mono font-bold focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Chirurgo Ortopedico</label>
                  <input
                    type="text"
                    value={newPatientForm.chirurgo}
                    onChange={(e) => setNewPatientForm({ ...newPatientForm, chirurgo: e.target.value })}
                    className="w-full bg-[#faf9f6] border border-stone-200 rounded-xl p-2.5 text-slate-900 font-bold focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewPatientModal(false)}
                  className="px-4 py-2.5 bg-[#faf9f6] hover:bg-stone-100 text-slate-800 border border-stone-200 rounded-2xl font-extrabold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Salva in Database</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
