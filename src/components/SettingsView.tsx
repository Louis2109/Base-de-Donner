import {
  Check,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FolderTree,
  RefreshCw,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { kpmsApi, setWorkspaceOverride } from '../services/api';
import type {
  EmployeeRecord,
  SystemParameterRecord,
  WorkspaceConfig,
} from '../types/kpms';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { PWAInstallButton } from './ui/PWAInstallButton';

interface SettingsViewProps {
  config: WorkspaceConfig;
  parametres: SystemParameterRecord[];
  currentUser: EmployeeRecord;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  config,
  parametres,
  currentUser,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentUser.ROLE === 'ADMINISTRATEUR';
  const [sheetInput, setSheetInput] = useState(config.spreadsheetId);
  const [rootInput, setRootInput] = useState(config.rootFolderId);
  const [appsScriptUrl, setAppsScriptUrl] = useState(config.appsScriptUrl || '');
  const [appsScriptCode, setAppsScriptCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [editingParam, setEditingParam] = useState<{
    key: string;
    label: string;
    text: string;
  } | null>(null);
  const [confirmInit, setConfirmInit] = useState(false);
  const [confirmParamSave, setConfirmParamSave] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSheetInput(config.spreadsheetId);
    setRootInput(config.rootFolderId);
  }, [config.spreadsheetId, config.rootFolderId]);

  const loadCodeGs = async () => {
    try {
      const res = await kpmsApi.getAppsScriptCode();
      setAppsScriptCode(res.code);
      setShowCode(true);
    } catch (e: any) {
      onNotify('error', 'Impossible de charger Code.gs', e.message);
    }
  };

  const handleCopyCode = async () => {
    if (!appsScriptCode) return;
    await navigator.clipboard.writeText(appsScriptCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleDownloadCode = () => {
    const blob = new Blob([appsScriptCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerifyInit = async () => {
    setBusy(true);
    try {
      setWorkspaceOverride(sheetInput.trim() || null, rootInput.trim() || null);
      await kpmsApi.initDatabase(sheetInput.trim() || undefined, rootInput.trim() || undefined);
      setConfirmInit(false);
      onNotify('success', 'Structure Google Sheets et Drive vérifiée');
      await onRefresh();
    } catch (e: any) {
      onNotify('error', 'Erreur d’initialisation', e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveParameter = async () => {
    if (!editingParam) return;
    setBusy(true);
    try {
      const values = editingParam.text
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await kpmsApi.updateParameter(editingParam.key, editingParam.label, values);
      setConfirmParamSave(false);
      setEditingParam(null);
      onNotify('success', 'Paramètre mis à jour');
      await onRefresh();
    } catch (e: any) {
      onNotify('error', 'Erreur de sauvegarde', e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleTestAppsScript = async () => {
    setBusy(true);
    try {
      const res = await kpmsApi.testAppsScriptUrl(appsScriptUrl);
      if (res.ok) {
        onNotify('success', 'Connexion Apps Script réussie', `Statut HTTP ${res.status}`);
      } else {
        onNotify('error', `Réponse Apps Script (${res.status})`, res.preview);
      }
    } catch (e: any) {
      onNotify('error', 'Échec du test Apps Script', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Multi-user & Mobile PWA Setup */}
      <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[#75421F]" />
            <h2 className="text-base font-semibold text-[#171717]">
              Application mobile (PWA) &amp; Accès multi-utilisateurs
            </h2>
          </div>
          <PWAInstallButton variant="card" />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#858585]">
          Pour que toute l’équipe KEDIMAX (11 à 20 employés) se connecte depuis son téléphone sur cette même base
          Google Sheets et ce même dossier Drive, partagez le dossier racine dans Google Drive avec leurs comptes
          Google, ajoutez-les dans l’onglet <strong>Employés</strong>, et renseignez ces deux variables d’environnement
          dans la configuration du serveur :
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold text-[#43230F]">KEDIMAX_SPREADSHEET_ID</p>
              <p className="truncate font-mono text-xs text-[#171717]">{config.spreadsheetId}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(config.spreadsheetId);
                onNotify('success', 'ID tableur copié');
              }}
              className="rounded-md border border-[#EDE4DA] bg-white px-2.5 py-1 text-xs font-medium text-[#171717] hover:bg-[#EDE4DA]/50 shrink-0"
            >
              Copier
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold text-[#43230F]">KEDIMAX_ROOT_FOLDER_ID</p>
              <p className="truncate font-mono text-xs text-[#171717]">{config.rootFolderId}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(config.rootFolderId);
                onNotify('success', 'ID dossier copié');
              }}
              className="rounded-md border border-[#EDE4DA] bg-white px-2.5 py-1 text-xs font-medium text-[#171717] hover:bg-[#EDE4DA]/50 shrink-0"
            >
              Copier
            </button>
          </div>
        </div>
      </div>

      {/* Connected Google Sheets & Drive */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#75421F]" />
              <h2 className="text-base font-semibold text-[#171717]">Base maître Google Sheets</h2>
            </div>
            <a
              href={config.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#75421F] hover:text-[#43230F]"
            >
              <span>Ouvrir dans Sheets</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#43230F]">
                ID du tableur maître
              </label>
              <input
                value={sheetInput}
                disabled={!isAdmin}
                onChange={(e) => setSheetInput(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 font-mono text-xs text-[#171717] disabled:opacity-70"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#43230F]">
                ID du dossier racine Google Drive
              </label>
              <input
                value={rootInput}
                disabled={!isAdmin}
                onChange={(e) => setRootInput(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 font-mono text-xs text-[#171717] disabled:opacity-70"
              />
            </div>

            {isAdmin && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmInit(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Vérifier / réparer les onglets &amp; dossiers</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-[#75421F]" />
              <h2 className="text-base font-semibold text-[#171717]">Arborescence Google Drive</h2>
            </div>
            <a
              href={config.rootFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#75421F] hover:text-[#43230F]"
            >
              <span>Ouvrir le dossier</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="mt-4 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-4 font-mono text-xs text-[#43230F]">
            <p className="font-semibold">KEDIMAX PROPERTY DATABASE/</p>
            <div className="mt-1.5 space-y-1 pl-4 text-[#171717]">
              <p>├── 01_COMMERCIAL/</p>
              <p>├── 02_STAY/</p>
              <p>├── 03_PRESTIGE/</p>
              <p>├── 04_PATRIMOINE/</p>
              <p>├── 05_MASTER_DATABASE/</p>
              <p>├── 06_EMPLOYEES/</p>
              <p>└── 07_ARCHIVES/</p>
            </div>
          </div>
        </div>
      </div>

      {/* Standardized Dropdown Parameters */}
      <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
        <h2 className="text-base font-semibold text-[#171717]">
          Listes de référence (Onglet PARAMETRES)
        </h2>
        <p className="mt-0.5 text-xs text-[#858585]">
          Valeurs standardisées utilisées dans les formulaires et filtres.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {parametres.map((p) => (
            <div key={p.PARAM_KEY} className="rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#43230F]">{p.PARAM_LABEL}</p>
                  <p className="font-mono text-[11px] text-[#858585]">{p.PARAM_KEY}</p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingParam({
                        key: p.PARAM_KEY,
                        label: p.PARAM_LABEL,
                        text: p.PARAM_VALUES.join('\n'),
                      })
                    }
                    className="rounded-md border border-[#EDE4DA] bg-white px-2.5 py-1 text-xs font-medium text-[#171717] hover:bg-[#EDE4DA]/50"
                  >
                    Modifier
                  </button>
                )}
              </div>
              <p className="mt-2 text-xs text-[#171717]">
                {p.PARAM_VALUES.join(' · ') || 'Aucune valeur'}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Google Apps Script Code.gs & Security Notes */}
      <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-[#75421F]" />
            <h2 className="text-base font-semibold text-[#171717]">
              API Google Apps Script (<span className="font-mono text-sm">Code.gs</span>)
            </h2>
          </div>

          <button
            type="button"
            onClick={loadCodeGs}
            className="rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#EDE4DA]"
          >
            {showCode ? 'Actualiser Code.gs' : 'Afficher le code Apps Script'}
          </button>
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-4 text-xs text-[#171717]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#75421F]" />
          <div className="space-y-1 leading-relaxed text-[#858585]">
            <p className="font-semibold text-[#171717]">Architecture de sécurité et limite native d’Apps Script</p>
            <p>
              Lorsqu’un script Google Apps Script est déployé en « Exécuter en tant que : Moi » avec accès externe,
              <span className="font-mono text-[#171717]"> Session.getActiveUser().getEmail() </span>
              renvoie une chaîne vide pour les utilisateurs externes. Pour garantir un vrai contrôle d’accès côté
              serveur, notre serveur applicatif et le script <span className="font-mono text-[#171717]">Code.gs</span> inclus
              vérifient formellement le jeton OAuth Google auprès de Google avant de consulter l’onglet{' '}
              <span className="font-mono text-[#171717]">EMPLOYES</span>.
            </p>
          </div>
        </div>

        {isAdmin && (
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[260px] flex-1">
              <label className="mb-1 block text-xs font-semibold text-[#43230F]">
                URL de déploiement Web App Apps Script (optionnel)
              </label>
              <input
                value={appsScriptUrl}
                onChange={(e) => setAppsScriptUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 font-mono text-xs"
              />
            </div>
            <button
              type="button"
              disabled={!appsScriptUrl.trim() || busy}
              onClick={handleTestAppsScript}
              className="h-10 rounded-lg border border-[#EDE4DA] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4] disabled:opacity-50"
            >
              Tester l’endpoint Apps Script
            </button>
          </div>
        )}

        {showCode && appsScriptCode && (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#EDE4DA] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4]"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? 'Copié' : 'Copier Code.gs'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCode}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#75421F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#43230F]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Télécharger Code.gs</span>
              </button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-lg border border-[#EDE4DA] bg-[#171717] p-4 font-mono text-xs text-[#EDE4DA]">
              {appsScriptCode}
            </pre>
          </div>
        )}
      </div>

      {/* Edit Parameter Modal */}
      {editingParam && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#171717]/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#EDE4DA] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#171717]">{editingParam.label}</h3>
            <p className="mt-1 text-xs text-[#858585]">Une valeur par ligne.</p>
            <textarea
              rows={8}
              value={editingParam.text}
              onChange={(e) => setEditingParam({ ...editingParam, text: e.target.value })}
              className="mt-3 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-3 text-sm"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingParam(null)}
                className="rounded-lg border border-[#EDE4DA] px-4 py-2 text-xs font-medium text-[#171717]"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => setConfirmParamSave(true)}
                className="rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmInit}
        title="Vérifier et synchroniser la base maître ?"
        description="Cette opération vérifie l’existence des 6 onglets Google Sheets et des 7 dossiers Google Drive KEDIMAX et crée les éléments manquants sans effacer vos données."
        loading={busy}
        onConfirm={handleVerifyInit}
        onCancel={() => setConfirmInit(false)}
      />

      <ConfirmDialog
        open={confirmParamSave}
        title="Mettre à jour la liste de référence ?"
        description={`Enregistrer les nouvelles valeurs pour « ${editingParam?.label} » dans l’onglet PARAMETRES ?`}
        loading={busy}
        onConfirm={handleSaveParameter}
        onCancel={() => setConfirmParamSave(false)}
      />
    </div>
  );
};
