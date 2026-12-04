import { Building2, Eye, EyeOff, KeyRound, Lock, LogOut, Mail } from 'lucide-react';
import React, { useState } from 'react';
import type { AuthModeInfo } from '../types/kpms';
import { PWAInstallButton } from './ui/PWAInstallButton';

interface LoginViewProps {
  isLoggingIn: boolean;
  authError: string | null;
  unauthorizedEmail?: string | null;
  authMode: AuthModeInfo;
  onPasswordLogin: (email: string, password: string) => void;
  onClaimAdmin: (email: string, password: string) => void;
  onGoogleLogin: () => void;
  onLogout: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  isLoggingIn,
  authError,
  unauthorizedEmail,
  authMode,
  onPasswordLogin,
  onClaimAdmin,
  onGoogleLogin,
  onLogout,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const isFirstRunClaim = authMode.serviceAccountConfigured && authMode.adminClaimRequired;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isFirstRunClaim) {
      onClaimAdmin(email.trim(), password);
    } else {
      onPasswordLogin(email.trim(), password);
    }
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
            Espace collaborateur
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#171717] [text-wrap:balance] sm:text-4xl">
            Gestion du parc immobilier KEDIMAX
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#858585]">
            Connectez-vous pour accéder aux biens, immeubles et dossiers de votre branche.
          </p>

          {unauthorizedEmail ? (
            <div className="mt-8 rounded-xl border border-red-200 bg-white p-5">
              <p className="text-sm font-semibold text-red-800">Accès non autorisé</p>
              <p className="mt-1.5 text-sm text-[#171717]">
                Le compte <span className="font-mono text-xs">{unauthorizedEmail}</span> n’est pas encore enregistré
                dans l’espace KEDIMAX.
              </p>
              <p className="mt-2 text-xs text-[#858585]">
                Contactez votre administrateur pour activer votre accès.
              </p>
              <button
                type="button"
                onClick={onLogout}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-4 py-2 text-sm font-medium text-[#171717] transition-colors hover:bg-[#EDE4DA]"
              >
                <LogOut className="h-4 w-4" />
                <span>Changer de compte</span>
              </button>
            </div>
          ) : (
            <div className="mt-8 rounded-xl border border-[#EDE4DA] bg-white p-6">
              {authMode.serviceAccountConfigured ? (
                <>
                  <form onSubmit={handleFormSubmit} className="space-y-4">
                    {isFirstRunClaim && (
                      <div className="rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-3 text-xs text-[#43230F]">
                        <p className="font-semibold">Configuration du mot de passe Administrateur</p>
                        <p className="mt-0.5 text-[#858585]">
                          Saisissez votre e-mail administrateur et choisissez un mot de passe (min. 6 caractères).
                        </p>
                      </div>
                    )}

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#43230F]">
                        Adresse e-mail
                      </label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#858585]" />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="prenom@kedimax.com"
                          className="h-11 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] pr-3 pl-9 text-sm text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#43230F]">
                        {isFirstRunClaim ? 'Nouveau mot de passe' : 'Mot de passe'}
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#858585]" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={isFirstRunClaim ? 6 : 1}
                          autoComplete={isFirstRunClaim ? 'new-password' : 'current-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="h-11 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] pr-10 pl-9 text-sm text-[#171717] focus:border-[#75421F] focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute top-1/2 right-3 -translate-y-1/2 text-[#858585] hover:text-[#171717]"
                          aria-label={showPassword ? 'Masquer' : 'Afficher'}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isLoggingIn}
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#75421F] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#43230F] disabled:opacity-60"
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>
                        {isLoggingIn
                          ? 'Connexion en cours...'
                          : isFirstRunClaim
                            ? 'Activer mon accès'
                            : 'Se connecter'}
                      </span>
                    </button>
                  </form>

                  <div className="my-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-[#EDE4DA]" />
                    <span className="text-[11px] font-medium text-[#858585] uppercase">ou</span>
                    <div className="h-px flex-1 bg-[#EDE4DA]" />
                  </div>

                  <button
                    type="button"
                    onClick={onGoogleLogin}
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
                      <span className="gsi-material-button-contents">Se connecter avec Google</span>
                    </div>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onGoogleLogin}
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
              )}

              {authError && (
                <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{authError}</p>
              )}
            </div>
          )}
        </div>

        <p className="text-xs text-[#858585]">
          © {new Date().getFullYear()} KEDIMAX Immobilier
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
          <p className="max-w-lg text-xl font-semibold leading-snug">
            L’ensemble du portefeuille immobilier KEDIMAX réuni dans un seul outil.
          </p>
        </div>
      </div>
    </div>
  );
};
