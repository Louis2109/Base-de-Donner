import { Edit3, Shield, UserPlus } from 'lucide-react';
import React, { useState } from 'react';
import { kpmsApi } from '../services/api';
import {
  BRANCH_DEFINITIONS,
  ROLE_LABELS,
  type AuditLogRecord,
  type BranchName,
  type EmployeeRecord,
  type EmployeeRole,
  type EmployeeStatus,
} from '../types/kpms';
import { HistoryView } from './HistoryView';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface EmployeesViewProps {
  employes: EmployeeRecord[];
  historique: AuditLogRecord[];
  currentUser: EmployeeRecord;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const ROLES: EmployeeRole[] = ['ADMINISTRATEUR', 'DIRECTION', 'CHEF_BRANCHE', 'EMPLOYE', 'COMMUNICATION'];

const ROLE_DESCRIPTIONS: Record<EmployeeRole, string> = {
  ADMINISTRATEUR: 'Accès complet, toutes branches, gestion des utilisateurs, biens et configuration système.',
  DIRECTION: 'Vue consolidée toutes branches, rapports globaux, approbation des fiches et suivi d’activité.',
  CHEF_BRANCHE: 'Gestion et validation des biens de sa branche assignée.',
  EMPLOYE: 'Enregistrement, mise à jour et téléversement photos dans sa branche assignée.',
  COMMUNICATION: 'Consultation des biens approuvés/publiés uniquement. Coordonnées propriétaires et marges masquées côté serveur.',
};

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  employes,
  historique,
  currentUser,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentUser.ROLE === 'ADMINISTRATEUR';
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRecord | null>(null);

  const [formState, setFormState] = useState<{
    NOM: string;
    EMAIL: string;
    TELEPHONE: string;
    ROLE: EmployeeRole;
    BRANCHE: BranchName | 'TOUTES';
    STATUT: EmployeeStatus;
    PASSWORD: string;
  }>({
    NOM: '',
    EMAIL: '',
    TELEPHONE: '',
    ROLE: 'EMPLOYE',
    BRANCHE: 'KEDIMAX ESPACE COMMERCIAL',
    STATUT: 'Actif',
    PASSWORD: '',
  });

  const [confirmSave, setConfirmSave] = useState(false);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setFormState({
      NOM: '',
      EMAIL: '',
      TELEPHONE: '',
      ROLE: 'EMPLOYE',
      BRANCHE: 'KEDIMAX ESPACE COMMERCIAL',
      STATUT: 'Actif',
      PASSWORD: '',
    });
    setModalOpen(true);
  };

  const openEdit = (emp: EmployeeRecord) => {
    setEditing(emp);
    setFormState({
      NOM: emp.NOM,
      EMAIL: emp.EMAIL,
      TELEPHONE: emp.TELEPHONE,
      ROLE: emp.ROLE,
      BRANCHE: emp.BRANCHE,
      STATUT: emp.STATUT,
      PASSWORD: '',
    });
    setModalOpen(true);
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    try {
      const payload = {
        NOM: formState.NOM,
        EMAIL: formState.EMAIL,
        TELEPHONE: formState.TELEPHONE,
        ROLE: formState.ROLE,
        BRANCHE: formState.BRANCHE,
        STATUT: formState.STATUT,
        ...(formState.PASSWORD.trim() ? { PASSWORD: formState.PASSWORD.trim() } : {}),
      };
      if (editing) {
        await kpmsApi.updateEmployee(editing.EMPLOYEE_ID, payload);
        onNotify('success', 'Accès employé mis à jour');
      } else {
        await kpmsApi.createEmployee(payload);
        onNotify('success', 'Employé ajouté dans Google Sheets');
      }
      setConfirmSave(false);
      setModalOpen(false);
      await onRefresh();
    } catch (e: any) {
      onNotify('error', 'Erreur d’enregistrement', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#858585]">
          Les autorisations par rôle et par branche sont vérifiées côté serveur à chaque requête API.
        </p>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
          >
            <UserPlus className="h-4 w-4" />
            <span>Ajouter un employé</span>
          </button>
        )}
      </div>

      {/* Employees Table */}
      <div className="overflow-hidden rounded-xl border border-[#EDE4DA] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#EDE4DA] bg-[#F7F6F4] text-xs font-semibold text-[#43230F]">
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Nom complet</th>
                <th className="px-4 py-3">E-mail de connexion</th>
                <th className="px-4 py-3">Téléphone</th>
                <th className="px-4 py-3">Rôle</th>
                <th className="px-4 py-3">Branche assignée</th>
                <th className="px-4 py-3">Mot de passe</th>
                <th className="px-4 py-3">Statut</th>
                {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDE4DA]">
              {employes.map((emp) => (
                <tr key={emp.EMPLOYEE_ID} className="hover:bg-[#F7F6F4]/60">
                  <td className="px-4 py-3 font-mono text-xs text-[#75421F]">{emp.EMPLOYEE_ID}</td>
                  <td className="px-4 py-3 font-medium text-[#171717]">{emp.NOM}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#858585]">{emp.EMAIL}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#171717]">{emp.TELEPHONE || '—'}</td>
                  <td className="px-4 py-3 text-xs font-semibold text-[#43230F]">
                    {ROLE_LABELS[emp.ROLE]}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#171717]">
                    {emp.BRANCHE === 'TOUTES' ? 'Toutes les branches' : emp.BRANCHE}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-medium ${
                        emp.HAS_PASSWORD ? 'text-emerald-700' : 'text-[#858585]'
                      }`}
                    >
                      {emp.HAS_PASSWORD ? 'Défini' : 'À définir'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-medium ${
                        emp.STATUT === 'Actif' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {emp.STATUT}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(emp)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#EDE4DA] px-2.5 py-1 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4]"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Gérer</span>
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Activity History Table immediately after the user list */}
      <HistoryView historique={historique} />

      {/* Role Permissions Matrix */}
      <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#75421F]" />
          <h2 className="text-sm font-semibold text-[#171717]">Matrice des rôles et sécurité serveur</h2>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((r) => (
            <div key={r} className="rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-4">
              <p className="text-xs font-semibold text-[#43230F]">{ROLE_LABELS[r]}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#858585]">{ROLE_DESCRIPTIONS[r]}</p>
            </div>
          ))}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#171717]/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#EDE4DA] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#171717]">
              {editing ? `Modifier ${editing.NOM}` : 'Ajouter un employé'}
            </h3>
            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Nom complet *</label>
                <input
                  value={formState.NOM}
                  onChange={(e) => setFormState({ ...formState, NOM: e.target.value })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Adresse Google (Gmail / Workspace) *</label>
                <input
                  type="email"
                  value={formState.EMAIL}
                  disabled={Boolean(editing)}
                  onChange={(e) => setFormState({ ...formState, EMAIL: e.target.value })}
                  placeholder="collaborateur@gmail.com"
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Téléphone</label>
                <input
                  value={formState.TELEPHONE}
                  onChange={(e) => setFormState({ ...formState, TELEPHONE: e.target.value })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Rôle</label>
                <select
                  value={formState.ROLE}
                  onChange={(e) => {
                    const nextRole = e.target.value as EmployeeRole;
                    setFormState({
                      ...formState,
                      ROLE: nextRole,
                      BRANCHE:
                        nextRole === 'ADMINISTRATEUR' || nextRole === 'DIRECTION'
                          ? 'TOUTES'
                          : formState.BRANCHE,
                    });
                  }}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Branche assignée</label>
                <select
                  value={formState.BRANCHE}
                  onChange={(e) =>
                    setFormState({ ...formState, BRANCHE: e.target.value as BranchName | 'TOUTES' })
                  }
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                >
                  <option value="TOUTES">Toutes les branches</option>
                  {BRANCH_DEFINITIONS.map((b) => (
                    <option key={b.id} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Statut</label>
                <select
                  value={formState.STATUT}
                  onChange={(e) => setFormState({ ...formState, STATUT: e.target.value as EmployeeStatus })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                >
                  <option value="Actif">Actif</option>
                  <option value="Inactif">Inactif</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">
                  {editing ? 'Nouveau mot de passe (optionnel)' : 'Mot de passe de connexion (min. 6 car.)'}
                </label>
                <input
                  type="password"
                  value={formState.PASSWORD}
                  onChange={(e) => setFormState({ ...formState, PASSWORD: e.target.value })}
                  placeholder={editing ? 'Laisser vide pour conserver l’actuel' : 'Définir le mot de passe initial'}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-[#EDE4DA] px-4 py-2 text-xs font-medium text-[#171717]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={
                  !formState.NOM.trim() ||
                  !formState.EMAIL.trim() ||
                  (formState.PASSWORD.trim().length > 0 && formState.PASSWORD.trim().length < 6)
                }
                onClick={() => setConfirmSave(true)}
                className="rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F] disabled:opacity-50"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Confirmer la mise à jour des droits' : 'Confirmer l’ajout de l’employé'}
        description={`Enregistrer ${formState.NOM} (${formState.EMAIL}) avec le rôle ${ROLE_LABELS[formState.ROLE]} dans l’onglet EMPLOYES ?`}
        loading={saving}
        onConfirm={handleConfirmSave}
        onCancel={() => setConfirmSave(false)}
      />
    </div>
  );
};
