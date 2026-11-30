import {
  ArrowLeft,
  Building,
  Edit3,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  MapPin,
  PlusSquare,
  Trash2,
} from 'lucide-react';
import React, { useState } from 'react';
import { kpmsApi } from '../services/api';
import type {
  BuildingRecord,
  DriveMediaItem,
  EmployeeRecord,
  PropertyRecord,
} from '../types/kpms';
import { formatDateFR, getPrimaryPriceDisplay, validateUploadFile } from '../utils/format';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { DriveImage } from './ui/DriveImage';
import { AvailabilityBadge } from './ui/StatusIndicator';

interface BuildingsViewProps {
  buildings: BuildingRecord[];
  biens: PropertyRecord[];
  currentUser: EmployeeRecord;
  selectedBuildingId: string | null;
  onSelectBuilding: (id: string | null) => void;
  onSelectProperty: (id: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const BuildingsView: React.FC<BuildingsViewProps> = ({
  buildings,
  biens,
  currentUser,
  selectedBuildingId,
  onSelectBuilding,
  onSelectProperty,
  onRefresh,
  onNotify,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BuildingRecord | null>(null);
  const [formState, setFormState] = useState<{
    NOM_IMMEUBLE: string;
    VILLE: string;
    QUARTIER: string;
    ADRESSE: string;
    PROPRIETAIRE: string;
    NOMBRE_ETAGES: number;
    NOMBRE_UNITES: number;
    DESCRIPTION: string;
    STATUT: BuildingRecord['STATUT'];
    PHOTOS: DriveMediaItem[];
  }>({
    NOM_IMMEUBLE: '',
    VILLE: 'Douala',
    QUARTIER: '',
    ADRESSE: '',
    PROPRIETAIRE: '',
    NOMBRE_ETAGES: 2,
    NOMBRE_UNITES: 4,
    DESCRIPTION: '',
    STATUT: 'Actif',
    PHOTOS: [],
  });

  const [uploading, setUploading] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canModify = currentUser.ROLE !== 'COMMUNICATION';
  const canDelete = currentUser.ROLE === 'ADMINISTRATEUR' || currentUser.ROLE === 'DIRECTION';

  const openCreateModal = () => {
    setEditing(null);
    setFormState({
      NOM_IMMEUBLE: '',
      VILLE: 'Douala',
      QUARTIER: '',
      ADRESSE: '',
      PROPRIETAIRE: '',
      NOMBRE_ETAGES: 2,
      NOMBRE_UNITES: 4,
      DESCRIPTION: '',
      STATUT: 'Actif',
      PHOTOS: [],
    });
    setModalOpen(true);
  };

  const openEditModal = (b: BuildingRecord) => {
    setEditing(b);
    setFormState({
      NOM_IMMEUBLE: b.NOM_IMMEUBLE,
      VILLE: b.VILLE,
      QUARTIER: b.QUARTIER,
      ADRESSE: b.ADRESSE,
      PROPRIETAIRE: b.PROPRIETAIRE,
      NOMBRE_ETAGES: b.NOMBRE_ETAGES,
      NOMBRE_UNITES: b.NOMBRE_UNITES,
      DESCRIPTION: b.DESCRIPTION,
      STATUT: b.STATUT,
      PHOTOS: b.PHOTOS || [],
    });
    setModalOpen(true);
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const err = validateUploadFile(file, 'PHOTOS');
        if (err) {
          onNotify('error', 'Fichier refusé', err);
          continue;
        }
        const res = await kpmsApi.uploadDriveMedia({
          file,
          category: 'PHOTOS',
          targetFolderId: editing?.DOSSIER_DRIVE_ID,
          branch: 'KEDIMAX PATRIMOINE',
          propertyId: editing?.BUILDING_ID,
        });
        setFormState((prev) => ({ ...prev, PHOTOS: [...prev.PHOTOS, res.file] }));
      }
      onNotify('success', 'Photo immeuble téléversée');
    } catch (e: any) {
      onNotify('error', 'Erreur téléversement', e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmSave = async () => {
    setSubmitting(true);
    try {
      if (editing) {
        await kpmsApi.updateBuilding(editing.BUILDING_ID, formState);
        onNotify('success', 'Immeuble mis à jour');
      } else {
        await kpmsApi.createBuilding(formState);
        onNotify('success', 'Immeuble créé dans Google Sheets');
      }
      setConfirmSave(false);
      setModalOpen(false);
      await onRefresh();
    } catch (e: any) {
      onNotify('error', 'Erreur', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId) return;
    setSubmitting(true);
    try {
      await kpmsApi.deleteBuilding(confirmDeleteId);
      setConfirmDeleteId(null);
      if (selectedBuildingId === confirmDeleteId) onSelectBuilding(null);
      onNotify('info', 'Immeuble supprimé');
      await onRefresh();
    } catch (e: any) {
      onNotify('error', 'Suppression refusée', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedBuilding = buildings.find((b) => b.BUILDING_ID === selectedBuildingId);

  if (selectedBuilding) {
    const units = biens.filter((p) => p.BUILDING_ID === selectedBuilding.BUILDING_ID);
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectBuilding(null)}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#75421F] hover:text-[#43230F]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Tous les immeubles</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {selectedBuilding.LIEN_DOSSIER_DRIVE && (
              <a
                href={selectedBuilding.LIEN_DOSSIER_DRIVE}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#EDE4DA] bg-white px-3 py-2 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#75421F]" />
                <span>Dossier Google Drive</span>
                <ExternalLink className="h-3 w-3 text-[#858585]" />
              </a>
            )}
            {canModify && (
              <button
                type="button"
                onClick={() => openEditModal(selectedBuilding)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#75421F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Modifier l’immeuble</span>
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedBuilding.BUILDING_ID)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Supprimer</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="overflow-hidden rounded-xl border border-[#EDE4DA] bg-white lg:col-span-5">
            <div className="aspect-[16/10] bg-[#F7F6F4]">
              <DriveImage
                src={selectedBuilding.PHOTOS?.[0]?.id}
                alt={selectedBuilding.NOM_IMMEUBLE}
                fallbackLabel={selectedBuilding.NOM_IMMEUBLE}
              />
            </div>
            <div className="p-6">
              <p className="font-mono text-xs font-semibold text-[#75421F]">{selectedBuilding.BUILDING_ID}</p>
              <h1 className="mt-1 text-xl font-semibold text-[#171717]">{selectedBuilding.NOM_IMMEUBLE}</h1>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[#858585]">
                <MapPin className="h-3.5 w-3.5 text-[#75421F]" />
                <span>
                  {selectedBuilding.ADRESSE ? `${selectedBuilding.ADRESSE}, ` : ''}
                  {selectedBuilding.QUARTIER ? `${selectedBuilding.QUARTIER}, ` : ''}
                  {selectedBuilding.VILLE}
                </span>
              </p>

              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-[#EDE4DA] pt-4 text-xs">
                <div>
                  <p className="text-[#858585]">Étages</p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
                    {selectedBuilding.NOMBRE_ETAGES}
                  </p>
                </div>
                <div>
                  <p className="text-[#858585]">Unités prévues</p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
                    {selectedBuilding.NOMBRE_UNITES}
                  </p>
                </div>
                <div>
                  <p className="text-[#858585]">Liées</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-[#75421F] tabular-nums">
                    {units.length}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-2 border-t border-[#EDE4DA] pt-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#858585]">Statut</span>
                  <span className="font-medium text-[#171717]">{selectedBuilding.STATUT}</span>
                </div>
                {currentUser.ROLE !== 'COMMUNICATION' && (
                  <div className="flex justify-between">
                    <span className="text-[#858585]">Propriétaire</span>
                    <span className="font-medium text-[#171717]">{selectedBuilding.PROPRIETAIRE || '—'}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#858585]">Enregistré le</span>
                  <span className="font-mono tabular-nums">{formatDateFR(selectedBuilding.DATE_CREATION)}</span>
                </div>
              </div>

              {selectedBuilding.DESCRIPTION && (
                <p className="mt-4 border-t border-[#EDE4DA] pt-4 text-xs leading-relaxed text-[#858585]">
                  {selectedBuilding.DESCRIPTION}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#EDE4DA] bg-white p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#171717]">
                  Unités rattachées à cet immeuble
                </h2>
                <p className="text-xs text-[#858585]">
                  Propriétés liées par <span className="font-mono">{selectedBuilding.BUILDING_ID}</span>
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#75421F] tabular-nums">
                {units.length} unité(s)
              </span>
            </div>

            {units.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#EDE4DA] bg-[#F7F6F4] p-10 text-center text-xs text-[#858585]">
                Aucune unité n’est encore rattachée à cet immeuble. Lors de la création ou modification d’un bien,
                sélectionnez « {selectedBuilding.NOM_IMMEUBLE} » dans le champ Immeuble associé.
              </div>
            ) : (
              <div className="divide-y divide-[#EDE4DA]">
                {units.map((unit) => {
                  const price = getPrimaryPriceDisplay(unit);
                  return (
                    <button
                      key={unit.ID_BIEN}
                      type="button"
                      onClick={() => onSelectProperty(unit.ID_BIEN)}
                      className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-[#F7F6F4]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-[#EDE4DA]">
                          <DriveImage src={unit.IMAGE_PRINCIPALE} alt={unit.NOM_BIEN} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-[#75421F]">{unit.REFERENCE}</p>
                          <p className="truncate text-sm font-medium text-[#171717]">{unit.NOM_BIEN}</p>
                          <p className="text-xs text-[#858585]">
                            {unit.CATEGORIE} · {unit.SUPERFICIE ? `${unit.SUPERFICIE} m²` : 'Surface N/C'}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="font-mono text-xs font-semibold text-[#171717] tabular-nums">
                          {price.value}
                        </span>
                        <AvailabilityBadge status={unit.STATUT} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <ConfirmDialog
          open={Boolean(confirmDeleteId)}
          title="Supprimer cet immeuble ?"
          description="L’immeuble sera supprimé de l’onglet IMMEUBLES s’il ne contient plus aucune unité rattachée."
          confirmLabel="Supprimer"
          variant="danger"
          loading={submitting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmDeleteId(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-[#858585]">
            Regroupez vos résidences et tours commerciales sans dupliquer les informations sur chaque lot.
          </p>
        </div>
        {canModify && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
          >
            <PlusSquare className="h-4 w-4" />
            <span>Nouvel immeuble</span>
          </button>
        )}
      </div>

      {buildings.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#EDE4DA] bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EDE4DA]/60 text-[#75421F]">
            <Building className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#171717]">Aucun immeuble enregistré</h3>
          <p className="mt-1.5 max-w-md text-sm text-[#858585]">
            Créez votre premier immeuble pour y rattacher plusieurs studios, bureaux ou appartements.
          </p>
          {canModify && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
            >
              <PlusSquare className="h-3.5 w-3.5" />
              <span>Ajouter un immeuble</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {buildings.map((b) => {
            const linkedCount = biens.filter((p) => p.BUILDING_ID === b.BUILDING_ID).length;
            return (
              <button
                key={b.BUILDING_ID}
                type="button"
                onClick={() => onSelectBuilding(b.BUILDING_ID)}
                className="group overflow-hidden rounded-xl border border-[#EDE4DA] bg-white text-left transition-all hover:border-[#75421F]/45"
              >
                <div className="aspect-[16/10] w-full overflow-hidden border-b border-[#EDE4DA] bg-[#F7F6F4]">
                  <DriveImage
                    src={b.PHOTOS?.[0]?.id}
                    alt={b.NOM_IMMEUBLE}
                    fallbackLabel={b.NOM_IMMEUBLE}
                  />
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-[#75421F]">{b.BUILDING_ID}</span>
                    <span className="text-[#858585]">{b.STATUT}</span>
                  </div>
                  <h3 className="mt-1.5 truncate text-base font-semibold text-[#171717] group-hover:text-[#75421F]">
                    {b.NOM_IMMEUBLE}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-[#858585]">
                    {b.VILLE}
                    {b.QUARTIER ? ` · ${b.QUARTIER}` : ''}
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-[#EDE4DA] pt-3 text-xs text-[#858585] tabular-nums">
                    <span>{b.NOMBRE_ETAGES} étage(s)</span>
                    <span>
                      {linkedCount} / {b.NOMBRE_UNITES} unité(s)
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Building Form Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#171717]/45 p-4">
          <div className="w-full max-w-xl rounded-xl border border-[#EDE4DA] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#171717]">
              {editing ? `Modifier ${editing.NOM_IMMEUBLE}` : 'Enregistrer un immeuble'}
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Nom de l’immeuble *</label>
                <input
                  value={formState.NOM_IMMEUBLE}
                  onChange={(e) => setFormState({ ...formState, NOM_IMMEUBLE: e.target.value })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Ville *</label>
                <input
                  value={formState.VILLE}
                  onChange={(e) => setFormState({ ...formState, VILLE: e.target.value })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Quartier</label>
                <input
                  value={formState.QUARTIER}
                  onChange={(e) => setFormState({ ...formState, QUARTIER: e.target.value })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Adresse</label>
                <input
                  value={formState.ADRESSE}
                  onChange={(e) => setFormState({ ...formState, ADRESSE: e.target.value })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Propriétaire</label>
                <input
                  value={formState.PROPRIETAIRE}
                  onChange={(e) => setFormState({ ...formState, PROPRIETAIRE: e.target.value })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Statut</label>
                <select
                  value={formState.STATUT}
                  onChange={(e) =>
                    setFormState({ ...formState, STATUT: e.target.value as BuildingRecord['STATUT'] })
                  }
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                >
                  <option value="Actif">Actif</option>
                  <option value="En construction">En construction</option>
                  <option value="En rénovation">En rénovation</option>
                  <option value="Archivé">Archivé</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Nombre d’étages</label>
                <input
                  type="number"
                  min={1}
                  value={formState.NOMBRE_ETAGES}
                  onChange={(e) => setFormState({ ...formState, NOMBRE_ETAGES: Number(e.target.value) })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Nombre total d’unités</label>
                <input
                  type="number"
                  min={1}
                  value={formState.NOMBRE_UNITES}
                  onChange={(e) => setFormState({ ...formState, NOMBRE_UNITES: Number(e.target.value) })}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Description</label>
                <textarea
                  rows={2}
                  value={formState.DESCRIPTION}
                  onChange={(e) => setFormState({ ...formState, DESCRIPTION: e.target.value })}
                  className="w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#75421F]/40 bg-[#F7F6F4] p-3 text-xs font-medium text-[#171717]">
                  <ImagePlus className="h-4 w-4 text-[#75421F]" />
                  <span>{uploading ? 'Téléversement...' : 'Ajouter une photo (Google Drive)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => handlePhotoUpload(e.target.files)}
                  />
                </label>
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
                disabled={!formState.NOM_IMMEUBLE.trim() || !formState.VILLE.trim() || uploading}
                onClick={() => setConfirmSave(true)}
                className="rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F] disabled:opacity-50"
              >
                {editing ? 'Mettre à jour' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Confirmer la modification de l’immeuble' : 'Confirmer la création de l’immeuble'}
        description={`Enregistrer « ${formState.NOM_IMMEUBLE} » dans l’onglet IMMEUBLES de Google Sheets ?`}
        loading={submitting}
        onConfirm={handleConfirmSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Supprimer cet immeuble ?"
        description="L’immeuble sera supprimé de l’onglet IMMEUBLES s’il ne contient plus aucune unité rattachée."
        confirmLabel="Supprimer"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  );
};
