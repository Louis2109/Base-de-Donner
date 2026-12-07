import { Building2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BranchesView } from './components/BranchesView';
import { BuildingsView } from './components/BuildingsView';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { HistoryView } from './components/HistoryView';
import { LayoutShell } from './components/LayoutShell';
import { LoginView } from './components/LoginView';
import { PropertiesView } from './components/PropertiesView';
import { PropertyDetailView } from './components/PropertyDetailView';
import { PropertyFormView } from './components/PropertyFormView';
import { SettingsView } from './components/SettingsView';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { ToastContainer, type ToastItem } from './components/ui/ToastContainer';
import { ApiError, clearMediaBlobCache, kpmsApi } from './services/api';
import {
  claimAdminPassword,
  clearCookieSessionFlag,
  fetchAuthMode,
  googleSignIn,
  initAuth,
  logout,
  passwordSignIn,
  restoreSession,
} from './services/auth';
import type {
  AuthModeInfo,
  BootstrapPayload,
  BranchName,
  NavSection,
  PropertyRecord,
} from './types/kpms';

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Tableau de bord exécutif',
  properties: 'Tous les biens immobiliers',
  buildings: 'Immeubles & Résidences',
  'add-property': 'Enregistrer un nouveau bien',
  branches: 'Branches KEDIMAX Immobilier',
  employees: 'Employés & Droits d’accès',
  history: 'Journal d’activité',
  settings: 'Paramètres & Intégrations Google',
};

export default function App() {
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<AuthModeInfo>({
    serviceAccountConfigured: false,
    serviceAccountEmail: null,
    adminClaimRequired: false,
  });

  const [workspace, setWorkspace] = useState<BootstrapPayload | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [branchFilterJump, setBranchFilterJump] = useState<BranchName | ''>('');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [editingProperty, setEditingProperty] = useState<PropertyRecord | null>(null);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const googleLoginLockRef = useRef(false);

  const notify = useCallback(
    (type: ToastItem['type'], title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const loadWorkspace = useCallback(async (userEmailHint?: string) => {
    setLoadingWorkspace(true);
    setAuthError(null);
    setUnauthorizedEmail(null);
    try {
      const data = await kpmsApi.bootstrap();
      setWorkspace(data);
      setNeedsAuth(false);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMPLOYEE_NOT_FOUND' || err.code === 'EMPLOYEE_INACTIVE') {
          setUnauthorizedEmail(userEmailHint || 'compte Google connecté');
          setNeedsAuth(true);
        } else if (err.status === 401 || err.code === 'NO_TOKEN') {
          clearCookieSessionFlag();
          setNeedsAuth(true);
        } else {
          setAuthError(err.message);
          setNeedsAuth(true);
          notify('error', 'Erreur de chargement', err.message);
        }
      } else {
        const message = err instanceof Error ? err.message : 'Erreur inattendue';
        setAuthError(message);
        setNeedsAuth(true);
        notify('error', 'Erreur de chargement', message);
      }
    } finally {
      setLoadingWorkspace(false);
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      const [mode, session] = await Promise.all([fetchAuthMode(), restoreSession()]);
      if (!active) return;
      setAuthMode(mode);

      if (session.authenticated && session.user?.email) {
        setNeedsAuth(false);
        setIsCheckingSession(false);
        await loadWorkspace(session.user.email);
        return;
      }

      if (mode.serviceAccountConfigured) {
        setNeedsAuth(true);
        setIsCheckingSession(false);
        return;
      }

      unsubscribe = initAuth(
        (email) => {
          setNeedsAuth(false);
          loadWorkspace(email || undefined);
        },
        () => {
          setNeedsAuth(true);
          setWorkspace(null);
        }
      );
      setIsCheckingSession(false);
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [loadWorkspace]);

  const handlePasswordLogin = async (email: string, password: string) => {
    setIsLoggingIn(true);
    setAuthError(null);
    setUnauthorizedEmail(null);
    try {
      const res = await passwordSignIn(email, password);
      setNeedsAuth(false);
      await loadWorkspace(res.user.EMAIL);
    } catch (err: any) {
      setNeedsAuth(true);
      setAuthError(err?.message || 'Identifiants incorrects.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleClaimAdmin = async (email: string, password: string) => {
    setIsLoggingIn(true);
    setAuthError(null);
    setUnauthorizedEmail(null);
    try {
      const res = await claimAdminPassword(email, password);
      setAuthMode((prev) => ({ ...prev, adminClaimRequired: false }));
      setNeedsAuth(false);
      await loadWorkspace(res.user.EMAIL);
    } catch (err: any) {
      setNeedsAuth(true);
      setAuthError(err?.message || 'Impossible d’activer le mot de passe administrateur.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (googleLoginLockRef.current) return;
    googleLoginLockRef.current = true;
    setIsLoggingIn(true);
    setAuthError(null);
    setUnauthorizedEmail(null);
    try {
      const res = await googleSignIn();
      setNeedsAuth(false);
      await loadWorkspace(res.user.email || undefined);
    } catch (err: any) {
      setNeedsAuth(true);
      setAuthError(err?.message || 'Connexion Google annulée ou refusée.');
    } finally {
      googleLoginLockRef.current = false;
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    clearMediaBlobCache();
    await logout();
    setWorkspace(null);
    setUnauthorizedEmail(null);
    setNeedsAuth(true);
    setSelectedPropertyId(null);
    setEditingProperty(null);
    setSelectedBuildingId(null);
    setActiveSection('dashboard');
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const data = await kpmsApi.bootstrap();
      setWorkspace(data);
      notify('success', 'Synchronisé avec Google Sheets');
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) {
        setNeedsAuth(true);
      } else {
        notify('error', 'Synchronisation impossible', err.message);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleNavigate = (section: NavSection) => {
    setActiveSection(section);
    setSelectedPropertyId(null);
    setEditingProperty(null);
    if (section !== 'buildings') {
      setSelectedBuildingId(null);
    }
    if (section !== 'properties') {
      setBranchFilterJump('');
    }
  };

  if (isCheckingSession) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F6F4] px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#75421F] text-white shadow-sm">
          <Building2 className="h-6 w-6 animate-pulse" />
        </div>
        <p className="mt-4 text-sm font-semibold text-[#171717]">KEDIMAX IMMOBILIER</p>
        <p className="mt-1 text-xs text-[#858585]">Vérification de votre session...</p>
      </div>
    );
  }

  if (needsAuth || unauthorizedEmail) {
    return (
      <>
        <LoginView
          isLoggingIn={isLoggingIn || loadingWorkspace}
          authError={authError}
          unauthorizedEmail={unauthorizedEmail}
          authMode={authMode}
          onPasswordLogin={handlePasswordLogin}
          onClaimAdmin={handleClaimAdmin}
          onGoogleLogin={handleGoogleLogin}
          onLogout={handleLogout}
        />
        <OfflineIndicator />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  if (!workspace || loadingWorkspace) {
    return (
      <div className="min-h-screen bg-[#F7F6F4] p-6 lg:flex lg:p-0">
        <div className="hidden w-[260px] shrink-0 bg-[#43230F] p-5 lg:block">
          <div className="h-8 w-36 animate-pulse rounded-lg bg-white/15" />
          <div className="mt-8 space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-9 w-full animate-pulse rounded-lg bg-white/10" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDE4DA] pb-4">
            <div>
              <div className="h-6 w-56 animate-pulse rounded bg-[#EDE4DA]" />
              <p className="mt-2 text-xs text-[#858585]">
                Initialisation de la base Google Sheets &amp; des dossiers Google Drive KEDIMAX...
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-[#EDE4DA] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#EDE4DA]/50"
            >
              Annuler / Changer de compte
            </button>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl border border-[#EDE4DA] bg-white" />
            ))}
          </div>
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="h-72 animate-pulse rounded-xl border border-[#EDE4DA] bg-white" />
            <div className="h-72 animate-pulse rounded-xl border border-[#EDE4DA] bg-white" />
          </div>
        </div>
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </div>
    );
  }

  const selectedProperty = selectedPropertyId
    ? workspace.biens.find((b) => b.ID_BIEN === selectedPropertyId) || null
    : null;

  let pageTitle = SECTION_TITLES[activeSection];
  if (editingProperty) {
    pageTitle = `Modifier · ${editingProperty.REFERENCE}`;
  } else if (selectedProperty) {
    pageTitle = `${selectedProperty.REFERENCE} · ${selectedProperty.NOM_BIEN}`;
  }

  return (
    <>
      <LayoutShell
        activeSection={activeSection}
        onNavigate={handleNavigate}
        currentUser={workspace.currentUser}
        globalSearch={globalSearch}
        onGlobalSearchChange={setGlobalSearch}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        onLogout={handleLogout}
        pageTitle={pageTitle}
      >
        {editingProperty ? (
          <PropertyFormView
            existingProperty={editingProperty}
            buildings={workspace.immeubles}
            parametres={workspace.parametres}
            currentUser={workspace.currentUser}
            onSaved={async (saved) => {
              setEditingProperty(null);
              setSelectedPropertyId(saved.ID_BIEN);
              notify('success', 'Bien mis à jour', saved.REFERENCE);
              await handleRefresh();
            }}
            onCancel={() => setEditingProperty(null)}
            onNotify={notify}
          />
        ) : selectedProperty ? (
          <PropertyDetailView
            property={selectedProperty}
            buildings={workspace.immeubles}
            historique={workspace.historique}
            currentUser={workspace.currentUser}
            onBack={() => setSelectedPropertyId(null)}
            onEdit={(prop) => setEditingProperty(prop)}
            onUpdated={async () => {
              await handleRefresh();
            }}
            onDeleted={async () => {
              setSelectedPropertyId(null);
              notify('info', 'Bien supprimé de Google Sheets');
              await handleRefresh();
            }}
            onSelectBuilding={(buildingId) => {
              setSelectedPropertyId(null);
              setSelectedBuildingId(buildingId);
              setActiveSection('buildings');
            }}
            onNotify={notify}
          />
        ) : activeSection === 'dashboard' ? (
          <DashboardView
            biens={workspace.biens}
            immeubles={workspace.immeubles}
            historique={workspace.historique}
            currentUser={workspace.currentUser}
            onNavigate={handleNavigate}
            onSelectProperty={(id) => {
              setSelectedPropertyId(id);
              setActiveSection('properties');
            }}
          />
        ) : activeSection === 'properties' ? (
          <PropertiesView
            biens={workspace.biens}
            currentUser={workspace.currentUser}
            searchQuery={globalSearch}
            onSearchChange={setGlobalSearch}
            initialBranchFilter={branchFilterJump}
            onSelectProperty={(id) => setSelectedPropertyId(id)}
            onAddProperty={() => handleNavigate('add-property')}
          />
        ) : activeSection === 'buildings' ? (
          <BuildingsView
            buildings={workspace.immeubles}
            biens={workspace.biens}
            currentUser={workspace.currentUser}
            selectedBuildingId={selectedBuildingId}
            onSelectBuilding={setSelectedBuildingId}
            onSelectProperty={(id) => {
              setSelectedPropertyId(id);
              setActiveSection('properties');
            }}
            onRefresh={handleRefresh}
            onNotify={notify}
          />
        ) : activeSection === 'add-property' ? (
          <PropertyFormView
            buildings={workspace.immeubles}
            parametres={workspace.parametres}
            currentUser={workspace.currentUser}
            onSaved={async (saved) => {
              notify('success', 'Bien créé avec succès', `${saved.ID_BIEN} enregistré dans Google Sheets`);
              setActiveSection('properties');
              setSelectedPropertyId(saved.ID_BIEN);
              await handleRefresh();
            }}
            onCancel={() => handleNavigate('properties')}
            onNotify={notify}
          />
        ) : activeSection === 'branches' ? (
          <BranchesView
            biens={workspace.biens}
            onFilterByBranch={(branch) => {
              setBranchFilterJump(branch);
              setActiveSection('properties');
            }}
          />
        ) : activeSection === 'employees' ? (
          <EmployeesView
            employes={workspace.employes}
            currentUser={workspace.currentUser}
            onRefresh={handleRefresh}
            onNotify={notify}
          />
        ) : activeSection === 'history' ? (
          <HistoryView historique={workspace.historique} />
        ) : (
          <SettingsView
            config={workspace.config}
            parametres={workspace.parametres}
            currentUser={workspace.currentUser}
            authMode={authMode}
            onRefresh={handleRefresh}
            onNotify={notify}
          />
        )}
      </LayoutShell>

      <OfflineIndicator />
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
