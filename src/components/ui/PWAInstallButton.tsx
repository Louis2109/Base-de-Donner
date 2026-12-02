import { Download, Share, Smartphone, X } from 'lucide-react';
import React, { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card' | 'sidebar';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClasses =
    variant === 'sidebar'
      ? 'flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap'
      : variant === 'card'
      ? 'inline-flex items-center justify-center gap-2 rounded-lg border border-[#75421F]/30 bg-[#EDE4DA]/50 px-4 py-2 text-xs font-semibold text-[#43230F] transition-colors hover:bg-[#EDE4DA] whitespace-nowrap shrink-0'
      : 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#EDE4DA] bg-white px-3 text-xs font-medium text-[#43230F] transition-colors hover:bg-[#EDE4DA]/50 whitespace-nowrap shrink-0';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  // Only show button when natively installable, on iOS, or inside card/sidebar
  if (!isInstallable && !isIOS && variant === 'header') {
    return null;
  }

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClasses}>
        {isInstallable ? (
          <Download className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>
          {isInstallable
            ? 'Installer l’app'
            : isIOS
            ? 'Installer sur iPhone'
            : 'Installer sur mobile'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-[#EDE4DA] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#171717]">
                  Installer KEDIMAX sur mobile
                </h3>
                <p className="mt-1 text-xs text-[#858585]">
                  Accès plein écran depuis l’écran d’accueil
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-[#858585] hover:bg-[#F7F6F4] hover:text-[#171717]"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#171717]">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#75421F]">1.</span>
                  <span>
                    Ouvrez cette page dans <strong>Safari</strong> puis touchez le bouton{' '}
                    <span className="inline-flex items-center gap-1 font-semibold">
                      Partager <Share className="h-3.5 w-3.5 text-[#75421F]" />
                    </span>{' '}
                    en bas de l’écran.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#75421F]">2.</span>
                  <span>
                    Faites défiler et sélectionnez <strong>Sur l’écran d’accueil</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#75421F]">3.</span>
                  <span>
                    Touchez <strong>Ajouter</strong> en haut à droite.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#171717]">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#75421F]">1.</span>
                  <span>
                    Ouvrez cette adresse dans <strong>Google Chrome</strong> (Android) ou{' '}
                    <strong>Safari</strong> (iPhone).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#75421F]">2.</span>
                  <span>
                    Dans le menu du navigateur, choisissez <strong>Installer l’application</strong> ou{' '}
                    <strong>Ajouter à l’écran d’accueil</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#75421F] py-2.5 text-xs font-medium text-white hover:bg-[#43230F]"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
