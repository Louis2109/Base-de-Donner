import {
  Building2,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusSquare,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { kpmsApi } from '../services/api';
import { ROLE_LABELS, type EmployeeRecord, type NavSection } from '../types/kpms';
import { PWAInstallButton } from './ui/PWAInstallButton';

interface LayoutShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  currentUser: EmployeeRecord;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onPasswordUpdated?: () => Promise<void>;
  pageTitle: string;
  children: React.ReactNode;
}

const MANAGEMENT_ROLES: EmployeeRecord['ROLE'][] = ['ADMINISTRATEUR', 'DIRECTION', 'CHEF_BRANCHE'];

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles?: EmployeeRecord['ROLE'][];
}> = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'properties', label: 'Tous les biens', icon: Building2 },
  { id: 'branches', label: 'Branches', icon: GitBranch },
  { id: 'employees', label: 'Employés', icon: Users, allowedRoles: MANAGEMENT_ROLES },
  { id: 'settings', label: 'Paramètres', icon: Settings, allowedRoles: MANAGEMENT_ROLES },
];

export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeSection,
  onNavigate,
  currentUser,
  globalSearch,
  onGlobalSearchChange,
  onRefresh,
  isRefreshing,
  onLogout,
  onNotify,
  onPasswordUpdated,
  pageTitle,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.allowedRoles || item.allowedRoles.includes(currentUser.ROLE)
  );

  const handleNavClick = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && activeSection !== 'properties') {
      onNavigate('properties');
    }
  };

  const openPasswordModal = () => {
    setCurrentPwd('');
    setNewPwd('');
    setConfirmPwd('');
    setPasswordModalOpen(true);
    setMobileMenuOpen(false);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNew = newPwd.trim();
    if (trimmedNew.length < 6) {
      onNotify('error', 'Mot de passe trop court', 'Minimum 6 caractères requis.');
      return;
    }
    if (trimmedNew !== confirmPwd.trim()) {
      onNotify('error', 'Confirmation invalide', 'Les deux mots de passe ne correspondent pas.');
      return;
    }
    setSavingPwd(true);
    try {
      await kpmsApi.changePassword(currentPwd, trimmedNew);
      setPasswordModalOpen(false);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      onNotify('success', 'Mot de passe mis à jour', 'Votre nouveau mot de passe est actif.');
      await onPasswordUpdated?.();
    } catch (err: any) {
      onNotify('error', 'Erreur mot de passe', err?.message || 'Impossible de modifier le mot de passe.');
    } finally {
      setSavingPwd(false);
    }
  };

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#43230F] text-white">
      <div>
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="flex items-center gap-3 text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#75421F] text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">KEDIMAX</p>
              <p className="truncate text-[11px] text-[#EDE4DA]/75">Gestion Immobilière</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-[#EDE4DA] hover:bg-white/10 lg:hidden"
            aria-label="Fermer le menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="mt-4 space-y-1 px-3" aria-label="Navigation principale">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#75421F] text-white'
                    : 'text-[#EDE4DA]/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 p-4">
        <div className="rounded-lg bg-white/5 p-3">
          <p className="truncate text-sm font-semibold text-white">{currentUser.NOM}</p>
          <p className="mt-0.5 truncate text-xs text-[#EDE4DA]/80">
            {ROLE_LABELS[currentUser.ROLE]}
          </p>
          <p className="mt-1 truncate text-[11px] text-[#EDE4DA]/65">
            {currentUser.BRANCHE === 'TOUTES' ? 'Toutes les branches' : currentUser.BRANCHE}
          </p>
        </div>

        <div className="mt-3 space-y-2">
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={openPasswordModal}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#EDE4DA] transition-colors hover:bg-white/10 hover:text-white"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Changer mon mot de passe</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#EDE4DA] transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F6F4] text-[#171717] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[260px] shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#171717]/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw]">{SidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#EDE4DA] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[#EDE4DA] p-2 text-[#171717] hover:bg-[#F7F6F4] lg:hidden"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-[#171717] sm:text-lg">
                {pageTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative hidden sm:block sm:w-64 md:w-80">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#858585]" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => {
                  onGlobalSearchChange(e.target.value);
                  if (activeSection !== 'properties' && e.target.value.trim().length > 1) {
                    onNavigate('properties');
                  }
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Rechercher référence, nom, quartier..."
                className="h-9 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] pr-3 pl-9 text-sm text-[#171717] placeholder:text-[#858585] focus:border-[#75421F] focus:bg-white focus:outline-none"
              />
            </div>

            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              title="Synchroniser avec Google Sheets"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#EDE4DA] bg-white px-3 text-xs font-medium text-[#171717] transition-colors hover:bg-[#F7F6F4] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Actualiser</span>
            </button>

            {currentUser.ROLE !== 'COMMUNICATION' && (
              <button
                type="button"
                onClick={() => onNavigate('add-property')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#75421F] px-3 text-xs font-medium text-white transition-colors hover:bg-[#43230F] whitespace-nowrap shrink-0 sm:px-3.5"
              >
                <PlusSquare className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Ajouter un bien</span>
                <span className="sm:hidden">Ajouter</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      {/* Personal Password Modal */}
      {passwordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/45 p-4">
          <form
            onSubmit={handleSavePassword}
            className="w-full max-w-md rounded-xl border border-[#EDE4DA] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#75421F]" />
                <h3 className="text-base font-semibold text-[#171717]">Changer mon mot de passe</h3>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="rounded-lg p-1 text-[#858585] hover:bg-[#F7F6F4] hover:text-[#171717]"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#858585]">
              {currentUser.HAS_PASSWORD
                ? 'Modifiez votre mot de passe de connexion KPMS.'
                : 'Définissez votre mot de passe personnel pour vous connecter.'}
            </p>

            <div className="mt-4 space-y-3.5">
              {currentUser.HAS_PASSWORD && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#43230F]">
                    Mot de passe actuel
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">
                  Nouveau mot de passe (min. 6 caractères)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">
                  Confirmer le nouveau mot de passe
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="rounded-lg border border-[#EDE4DA] px-4 py-2 text-xs font-medium text-[#171717]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingPwd || newPwd.trim().length < 6}
                className="rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F] disabled:opacity-50"
              >
                {savingPwd ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
