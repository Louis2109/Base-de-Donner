import { Building2, ChevronDown, Database, LogOut, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import { setWorkspaceOverride } from '../services/api';
import { BRANCH_DEFINITIONS } from '../types/kpms';
import { PWAInstallButton } from './ui/PWAInstallButton';

interface LoginViewProps {
  isLoggingIn: boolean;
  authError: string | null;
  unauthorizedEmail?: string | null;
  onGoogleLogin: () => void;
  onLogout: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  isLoggingIn,
  authError,
  unauthorizedEmail,
  onGoogleLogin,
  onLogout,
}) => {
  const [showSharedConfig, setShowSharedConfig] = useState(false);
  const [sharedSheetId, setSharedSheetId] = useState('');
  const [sharedRootId, setSharedRootId] = useState('');

  const handleLoginClick = () => {
    setWorkspaceOverride(sharedSheetId.trim() || null, sharedRootId.trim() || null);
    onGoogleLogin();
  };

  return (
    <div className="min-h-screen bg-[#F7F6F4] lg:grid lg:grid-cols-12 lg:items-stretch">
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:col-span-6 lg:px-16 lg:py-14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#75421F] text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-[#171717]">
              KEDIMAX IMMOBILIER
            </span>
          </div>
          <PWAInstallButton variant="card" />
        </div>

        <div className="mx-auto my-12 w-full max-w-md">
          <p className="text-xs font-semibold tracking-wider text-[#75421F] uppercase">
            Plateforme interne de gestion immobilière
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#171717] [text-wrap:balance] sm:text-4xl">
            Centralisez et pilotez l’ensemble du parc KEDIMAX
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#858585]">
            Connectez-vous avec votre compte Google professionnel pour accéder à la base maître Google Sheets,
            aux dossiers médias Google Drive et aux outils de gestion de votre branche.
          </p>

          {unauthorizedEmail ? (
            <div className="mt-8 rounded-xl border border-red-200 bg-white p-5">
              <p className="text-sm font-semibold text-red-800">Accès employé requis</p>
              <p className="mt-1.5 text-sm text-[#171717]">
                Le compte <span className="font-mono text-xs">{unauthorizedEmail}</span> est authentifié mais ne figure
                pas encore dans l’onglet <span className="font-mono text-xs">EMPLOYES</span> de la base KEDIMAX.
              </p>
              <p className="mt-2 text-xs text-[#858585]">
                Demandez à votre administrateur d’ajouter votre adresse e-mail, ou reconnectez-vous avec le compte
                propriétaire de la base.
              </p>
              <button
                type="button"
                onClick={onLogout}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-4 py-2 text-sm font-medium text-[#171717] transition-colors hover:bg-[#EDE4DA]"
              >
                <LogOut className="h-4 w-4" />
                <span>Changer de compte Google</span>
              </button>
            </div>
          ) : (
            <div className="mt-8 rounded-xl border border-[#EDE4DA] bg-white p-6">
              <button
                type="button"
                onClick={handleLoginClick}
                disabled={isLoggingIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isLoggingIn ? 'Connexion en cours...' : 'Se connecter avec Google'}
                  </span>
                </div>
              </button>

              {authError && (
                <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{authError}</p>
              )}

              <div className="mt-4 border-t border-[#EDE4DA] pt-3">
                <button
                  type="button"
                  onClick={() => setShowSharedConfig((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-medium text-[#75421F] hover:text-[#43230F]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Database className="h-3.5 w-3.5" />
                    <span>Connexion à une base partagée spécifique (optionnel)</span>
                  </span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showSharedConfig ? 'rotate-180' : ''}`} />
                </button>
                {showSharedConfig && (
                  <div className="mt-3 space-y-2.5">
                    <input
                      type="text"
                      value={sharedSheetId}
                      onChange={(e) => setSharedSheetId(e.target.value)}
                      placeholder="ID du tableur maître Google Sheets"
                      className="h-9 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 font-mono text-xs text-[#171717]"
                    />
                    <input
                      type="text"
                      value={sharedRootId}
                      onChange={(e) => setSharedRootId(e.target.value)}
                      placeholder="ID du dossier racine Google Drive (optionnel)"
                      className="h-9 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 font-mono text-xs text-[#171717]"
                    />
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-start gap-2.5 border-t border-[#EDE4DA] pt-4 text-xs text-[#858585]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#75421F]" />
                <span>
                  L’authentification vérifie votre identité Google et applique vos autorisations par branche côté
                  serveur avant tout accès aux données.
                </span>
              </div>
            </div>
          )}

          <div className="mt-8 grid grid-cols-2 gap-3 text-xs text-[#858585]">
            {BRANCH_DEFINITIONS.map((b) => (
              <div key={b.id} className="border-t border-[#EDE4DA] pt-2.5">
                <p className="font-semibold text-[#43230F]">{b.name}</p>
                <p className="mt-0.5 font-mono text-[11px]">Préfixe KDX-{b.code}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-[#858585]">
          © {new Date().getFullYear()} KEDIMAX Immobilier · Système de Gestion Immobilière (KPMS)
        </p>
      </div>

      <div className="relative hidden lg:col-span-6 lg:block">
        <img
          src="/src/assets/images/kedimax_hero_architecture_1796040769373.jpg"
          alt="Architecture immobilière KEDIMAX"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#171717]/80 via-[#171717]/25 to-transparent" />
        <div className="absolute right-10 bottom-10 left-10 text-white">
          <p className="text-xs font-medium tracking-wider text-[#EDE4DA] uppercase">
            Base de données Google Sheets &amp; Drive
          </p>
          <p className="mt-2 max-w-lg text-xl font-semibold leading-snug">
            Quatre branches d’expertise réunies dans un référentiel unique, fiable et audité.
          </p>
        </div>
      </div>
    </div>
  );
};
