import {
  ArrowLeft,
  Building,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Lock,
  MapPin,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { kpmsApi } from '../services/api';
import {
  AVAILABILITY_STATUSES,
  PUBLICATION_STATUSES,
  type AuditLogRecord,
  type AvailabilityStatus,
  type BuildingRecord,
  type EmployeeRecord,
  type PropertyRecord,
  type PublicationStatus,
} from '../types/kpms';
import { formatDateFR, formatFCFA, getCategoryKind, getPrimaryPriceDisplay } from '../utils/format';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { DriveImage } from './ui/DriveImage';
import { AvailabilityBadge, PublicationText } from './ui/StatusIndicator';

interface PropertyDetailViewProps {
  property: PropertyRecord;
  buildings: BuildingRecord[];
  historique: AuditLogRecord[];
  currentUser: EmployeeRecord;
  onBack: () => void;
  onEdit: (property: PropertyRecord) => void;
  onUpdated: (updated: PropertyRecord) => void;
  onDeleted: (id: string) => void;
  onSelectBuilding: (buildingId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const PropertyDetailView: React.FC<PropertyDetailViewProps> = ({
  property,
  buildings,
  historique,
  currentUser,
  onBack,
  onEdit,
  onUpdated,
  onDeleted,
  onSelectBuilding,
  onNotify,
}) => {
  const galleryIds = useMemo(() => {
    const ids = new Set<string>();
    if (property.IMAGE_PRINCIPALE) ids.add(property.IMAGE_PRINCIPALE);
    (property.GALERIE_PHOTOS || []).forEach((p) => ids.add(p.id));
    return Array.from(ids);
  }, [property]);

  const [activePhotoId, setActivePhotoId] = useState<string>(galleryIds[0] || '');
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [nextAvailability, setNextAvailability] = useState<AvailabilityStatus>(property.STATUT);
  const [nextPublication, setNextPublication] = useState<PublicationStatus>(property.STATUT_PUBLICATION);
  const [confirmStatusChange, setConfirmStatusChange] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const linkedBuilding = buildings.find((b) => b.BUILDING_ID === property.BUILDING_ID);
  const propertyLogs = useMemo(
    () => historique.filter((h) => h.RECORD_ID === property.ID_BIEN),
    [historique, property.ID_BIEN]
  );

  const canModify = currentUser.ROLE !== 'COMMUNICATION';
  const canDelete =
    currentUser.ROLE === 'ADMINISTRATEUR' ||
    currentUser.ROLE === 'DIRECTION' ||
    currentUser.ROLE === 'CHEF_BRANCHE';

  const price = getPrimaryPriceDisplay(property);
  const kind = getCategoryKind(property.CATEGORIE);

  const handleCopyReference = async () => {
    try {
      await navigator.clipboard.writeText(property.REFERENCE);
      onNotify('success', 'Référence copiée', property.REFERENCE);
    } catch {
      onNotify('info', 'Référence', property.REFERENCE);
    }
  };

  const handleConfirmStatusUpdate = async () => {
    setSubmitting(true);
    try {
      const updated = await kpmsApi.updatePropertyStatus(property.ID_BIEN, {
        STATUT: nextAvailability,
        STATUT_PUBLICATION: nextPublication,
      });
      setConfirmStatusChange(false);
      setShowStatusModal(false);
      onUpdated(updated);
      onNotify('success', 'Statut mis à jour dans Google Sheets');
    } catch (e: any) {
      onNotify('error', 'Mise à jour impossible', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    setSubmitting(true);
    try {
      await kpmsApi.deleteProperty(property.ID_BIEN);
      setConfirmDelete(false);
      onDeleted(property.ID_BIEN);
    } catch (e: any) {
      onNotify('error', 'Suppression impossible', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#75421F] hover:text-[#43230F]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Retour à la liste</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyReference}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#EDE4DA] bg-white px-3 py-2 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copier la référence</span>
          </button>

          {property.LIEN_DOSSIER_DRIVE && (
            <a
              href={property.LIEN_DOSSIER_DRIVE}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EDE4DA] bg-white px-3 py-2 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4]"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#75421F]" />
              <span>Ouvrir le dossier Google Drive</span>
              <ExternalLink className="h-3 w-3 text-[#858585]" />
            </a>
          )}

          {canModify && (
            <>
              <button
                type="button"
                onClick={() => {
                  setNextAvailability(property.STATUT);
                  setNextPublication(property.STATUT_PUBLICATION);
                  setShowStatusModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#EDE4DA] bg-white px-3 py-2 text-xs font-medium text-[#171717] hover:bg-[#F7F6F4]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Changer le statut</span>
              </button>

              <button
                type="button"
                onClick={() => onEdit(property)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#75421F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Modifier</span>
              </button>
            </>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Supprimer</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Gallery & Description & History */}
        <div className="space-y-6 lg:col-span-8">
          <div className="overflow-hidden rounded-xl border border-[#EDE4DA] bg-white">
            <div className="aspect-[16/10] w-full bg-[#F7F6F4]">
              <DriveImage
                src={activePhotoId || property.IMAGE_PRINCIPALE}
                alt={property.NOM_BIEN}
                fallbackLabel={property.CATEGORIE}
              />
            </div>

            {galleryIds.length > 1 && (
              <div className="flex gap-2 overflow-x-auto border-t border-[#EDE4DA] p-3">
                {galleryIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActivePhotoId(id)}
                    className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border transition-all ${
                      activePhotoId === id ? 'border-[#75421F] ring-2 ring-[#75421F]/30' : 'border-[#EDE4DA] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <DriveImage src={id} alt={property.NOM_BIEN} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* General & Characteristics */}
          <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EDE4DA] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#858585]">
                  <span className="font-mono font-semibold text-[#75421F]">{property.REFERENCE}</span>
                  <span aria-hidden="true">·</span>
                  <span>{property.BRANCHE}</span>
                  <span aria-hidden="true">·</span>
                  <span>{property.CATEGORIE}</span>
                </div>
                <h1 className="mt-1.5 text-2xl font-semibold text-[#171717]">{property.NOM_BIEN}</h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-[#858585]">
                  <MapPin className="h-4 w-4 text-[#75421F]" />
                  <span>
                    {property.ADRESSE ? `${property.ADRESSE}, ` : ''}
                    {property.QUARTIER ? `${property.QUARTIER}, ` : ''}
                    {property.VILLE}, {property.PAYS}
                  </span>
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <AvailabilityBadge status={property.STATUT} />
                <PublicationText status={property.STATUT_PUBLICATION} />
              </div>
            </div>

            <div className="mt-5">
              <h2 className="text-sm font-semibold text-[#171717]">Description</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#171717]/85">
                {property.DESCRIPTION || 'Aucune description détaillée renseignée.'}
              </p>
            </div>

            <div className="mt-6 border-t border-[#EDE4DA] pt-5">
              <h2 className="text-sm font-semibold text-[#171717]">Caractéristiques techniques</h2>
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-[#858585]">Superficie</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {property.SUPERFICIE ? `${property.SUPERFICIE} m²` : '—'}
                  </p>
                </div>
                {kind !== 'land' && kind !== 'commercial' && (
                  <>
                    <div>
                      <p className="text-xs text-[#858585]">Chambres</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {property.CHAMBRES ?? '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#858585]">Cuisines</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {property.CUISINES ?? '—'}
                      </p>
                    </div>
                  </>
                )}
                {kind !== 'land' && (
                  <>
                    <div>
                      <p className="text-xs text-[#858585]">Salles de bain</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {property.SALLES_BAIN ?? '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#858585]">Étages</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {property.ETAGES ?? '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#858585]">Meublé</p>
                      <p className="mt-0.5 text-sm font-medium">{property.MEUBLE}</p>
                    </div>
                  </>
                )}
                <div>
                  <p className="text-xs text-[#858585]">Parking</p>
                  <p className="mt-0.5 text-sm font-medium">{property.PARKING}</p>
                </div>
              </div>

              {property.CHAMPS_SPECIFIQUES && Object.keys(property.CHAMPS_SPECIFIQUES).length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#EDE4DA] pt-4 text-xs sm:grid-cols-2">
                  {property.CHAMPS_SPECIFIQUES.surfaceCommerciale && (
                    <div>
                      <span className="text-[#858585]">Surface commerciale : </span>
                      <span className="font-mono font-medium">{property.CHAMPS_SPECIFIQUES.surfaceCommerciale} m²</span>
                    </div>
                  )}
                  {property.CHAMPS_SPECIFIQUES.usageCommercial && (
                    <div>
                      <span className="text-[#858585]">Usage : </span>
                      <span className="font-medium">{property.CHAMPS_SPECIFIQUES.usageCommercial}</span>
                    </div>
                  )}
                  {property.CHAMPS_SPECIFIQUES.detailsAmeublement && (
                    <div className="sm:col-span-2">
                      <span className="text-[#858585]">Ameublement : </span>
                      <span className="font-medium">{property.CHAMPS_SPECIFIQUES.detailsAmeublement}</span>
                    </div>
                  )}
                  {property.CHAMPS_SPECIFIQUES.titreFoncier && (
                    <div>
                      <span className="text-[#858585]">Titre foncier : </span>
                      <span className="font-mono font-medium">{property.CHAMPS_SPECIFIQUES.titreFoncier}</span>
                    </div>
                  )}
                  {property.CHAMPS_SPECIFIQUES.zonage && (
                    <div>
                      <span className="text-[#858585]">Zonage : </span>
                      <span className="font-medium">{property.CHAMPS_SPECIFIQUES.zonage}</span>
                    </div>
                  )}
                </div>
              )}

              {property.EQUIPEMENTS.length > 0 && (
                <div className="mt-5 border-t border-[#EDE4DA] pt-4">
                  <p className="text-xs font-semibold text-[#43230F]">Équipements</p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#171717]">
                    {property.EQUIPEMENTS.map((eq) => (
                      <span key={eq} className="inline-flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-[#75421F]" />
                        <span>{eq}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Documents & Videos */}
          {((property.DOCUMENTS && property.DOCUMENTS.length > 0) ||
            (property.VIDEOS && property.VIDEOS.length > 0)) && (
            <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
              <h2 className="text-sm font-semibold text-[#171717]">Documents &amp; Vidéos Google Drive</h2>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(property.DOCUMENTS || []).map((doc) => (
                  <a
                    key={doc.id}
                    href={doc.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3.5 py-2.5 text-xs transition-colors hover:bg-[#EDE4DA]/60"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-[#75421F]" />
                      <span className="truncate font-medium text-[#171717]">{doc.name}</span>
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#858585]" />
                  </a>
                ))}
                {(property.VIDEOS || []).map((vid) => (
                  <a
                    key={vid.id}
                    href={vid.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3.5 py-2.5 text-xs transition-colors hover:bg-[#EDE4DA]/60"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Film className="h-4 w-4 shrink-0 text-[#75421F]" />
                      <span className="truncate font-medium text-[#171717]">{vid.name}</span>
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#858585]" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Property Audit History */}
          <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
            <h2 className="text-sm font-semibold text-[#171717]">Historique des mises à jour</h2>
            {propertyLogs.length === 0 ? (
              <p className="mt-3 text-xs text-[#858585]">Aucun événement consigné pour ce bien.</p>
            ) : (
              <div className="mt-3 divide-y divide-[#EDE4DA]">
                {propertyLogs.map((log) => (
                  <div key={log.LOG_ID} className="flex items-start justify-between gap-4 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#43230F]">{log.ACTION}</p>
                      <p className="mt-0.5 text-[#171717]">{log.DETAILS}</p>
                      <p className="text-[#858585]">{log.USER_EMAIL}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[#858585] tabular-nums">{log.DATE_ACTION}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Financial, Ownership, Management */}
        <div className="space-y-6 lg:col-span-4">
          <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
            <p className="text-xs font-medium text-[#858585]">{property.TYPE_TRANSACTION}</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#75421F] tabular-nums">
              {price.value}
            </p>

            <div className="mt-5 space-y-2.5 border-t border-[#EDE4DA] pt-4 text-xs">
              <div className="flex justify-between">
                <span className="text-[#858585]">Prix de vente</span>
                <span className="font-mono font-medium tabular-nums">{formatFCFA(property.PRIX_VENTE)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858585]">Loyer mensuel</span>
                <span className="font-mono font-medium tabular-nums">{formatFCFA(property.LOYER_MENSUEL)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#858585]">Prix journalier</span>
                <span className="font-mono font-medium tabular-nums">{formatFCFA(property.PRIX_JOURNALIER)}</span>
              </div>
              {!property._redactedSensitive && (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#858585]">Caution</span>
                    <span className="font-mono font-medium tabular-nums">{formatFCFA(property.CAUTION)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#858585]">Avance</span>
                    <span className="font-mono font-medium tabular-nums">{formatFCFA(property.AVANCE)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#858585]">Commission</span>
                    <span className="font-mono font-medium tabular-nums">{formatFCFA(property.COMMISSION)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Ownership */}
          <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
            <h2 className="text-sm font-semibold text-[#171717]">Propriété &amp; Mandat</h2>
            {property._redactedSensitive ? (
              <div className="mt-3 flex items-start gap-2.5 rounded-lg bg-[#F7F6F4] p-3 text-xs text-[#858585]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#75421F]" />
                <span>
                  Les coordonnées du propriétaire et données financières sensibles sont masquées côté serveur pour
                  le rôle Communication.
                </span>
              </div>
            ) : (
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#858585]">Type</span>
                  <span className="font-medium text-[#171717]">{property.TYPE_PROPRIETE || 'Mandat de gestion'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#858585]">Propriétaire</span>
                  <span className="font-medium text-[#171717]">{property.PROPRIETAIRE || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#858585]">Téléphone</span>
                  <span className="font-mono text-[#171717]">{property.TELEPHONE_PROPRIETAIRE || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#858585]">E-mail</span>
                  <span className="text-[#171717]">{property.EMAIL_PROPRIETAIRE || '—'}</span>
                </div>
                {property.CONDITIONS_GESTION && (
                  <div className="border-t border-[#EDE4DA] pt-2">
                    <p className="text-[#858585]">Conditions de gestion</p>
                    <p className="mt-0.5 text-[#171717]">{property.CONDITIONS_GESTION}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Linked Building & Metadata */}
          <div className="rounded-xl border border-[#EDE4DA] bg-white p-6">
            <h2 className="text-sm font-semibold text-[#171717]">Gestion &amp; Traçabilité</h2>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#858585]">Identifiant</span>
                <span className="font-mono font-medium text-[#171717]">{property.ID_BIEN}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#858585]">Responsable</span>
                <span className="font-medium text-[#171717]">{property.RESPONSABLE}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#858585]">Enregistrement</span>
                <span className="font-mono tabular-nums">{formatDateFR(property.DATE_CREATION)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#858585]">Dernière modification</span>
                <span className="font-mono tabular-nums">{formatDateFR(property.DERNIERE_MODIFICATION)}</span>
              </div>
              {property.COORDONNEES_GPS && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#858585]">GPS</span>
                  <span className="font-mono text-[#75421F]">{property.COORDONNEES_GPS}</span>
                </div>
              )}
              {linkedBuilding && (
                <button
                  type="button"
                  onClick={() => onSelectBuilding(linkedBuilding.BUILDING_ID)}
                  className="mt-2 flex w-full items-center justify-between rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-3 text-left transition-colors hover:bg-[#EDE4DA]/60"
                >
                  <div className="flex items-center gap-2">
                    <Building className="h-4 w-4 text-[#75421F]" />
                    <div>
                      <p className="font-semibold text-[#171717]">{linkedBuilding.NOM_IMMEUBLE}</p>
                      <p className="font-mono text-[11px] text-[#858585]">{linkedBuilding.BUILDING_ID}</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-[#75421F]">Voir l’immeuble</span>
                </button>
              )}
              {!property._redactedSensitive && property.COMMENTAIRES_INTERNES && (
                <div className="border-t border-[#EDE4DA] pt-2.5">
                  <p className="text-[#858585]">Commentaires internes</p>
                  <p className="mt-1 text-[#171717]">{property.COMMENTAIRES_INTERNES}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Status Modal */}
      {showStatusModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#171717]/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#EDE4DA] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#171717]">Changer le statut du bien</h3>
            <p className="mt-1 text-xs text-[#858585]">{property.REFERENCE} · {property.NOM_BIEN}</p>
            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Disponibilité</label>
                <select
                  value={nextAvailability}
                  onChange={(e) => setNextAvailability(e.target.value as AvailabilityStatus)}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                >
                  {AVAILABILITY_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#43230F]">Statut de publication</label>
                <select
                  value={nextPublication}
                  onChange={(e) => setNextPublication(e.target.value as PublicationStatus)}
                  className="h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm"
                >
                  {PUBLICATION_STATUSES.map((s) => (
                    <option
                      key={s}
                      value={s}
                      disabled={currentUser.ROLE === 'EMPLOYE' && (s === 'Approuvé' || s === 'Publié')}
                    >
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="rounded-lg border border-[#EDE4DA] px-4 py-2 text-xs font-medium text-[#171717]"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => setConfirmStatusChange(true)}
                className="rounded-lg bg-[#75421F] px-4 py-2 text-xs font-medium text-white hover:bg-[#43230F]"
              >
                Appliquer
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmStatusChange}
        title="Confirmer le changement de statut"
        description={`Modifier le statut de « ${property.NOM_BIEN} » vers « ${nextAvailability} » (${nextPublication}) dans Google Sheets ?`}
        confirmLabel="Confirmer la mise à jour"
        loading={submitting}
        onConfirm={handleConfirmStatusUpdate}
        onCancel={() => setConfirmStatusChange(false)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer définitivement ce bien ?"
        description={`La ligne ${property.ID_BIEN} (« ${property.NOM_BIEN} ») sera supprimée de l’onglet BIENS dans Google Sheets. Cette action est journalisée et irréversible.`}
        confirmLabel="Supprimer le bien"
        variant="danger"
        loading={submitting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
};
