import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  Check,
  FileText,
  Film,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { kpmsApi } from '../services/api';
import {
  AVAILABILITY_STATUSES,
  BRANCH_DEFINITIONS,
  PUBLICATION_STATUSES,
  TRANSACTION_TYPES,
  type BranchName,
  type BuildingRecord,
  type DriveMediaItem,
  type EmployeeRecord,
  type PropertyCategory,
  type PropertyRecord,
  type SystemParameterRecord,
} from '../types/kpms';
import { ALLOWED_MEDIA_LIMITS, getCategoryKind, validateUploadFile } from '../utils/format';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { DriveImage } from './ui/DriveImage';

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().nonnegative('Doit être positif').nullable()
);

const propertySchema = z.object({
  NOM_BIEN: z.string().min(2, 'Le nom du bien est requis (min. 2 caractères).'),
  REFERENCE: z.string().optional(),
  BRANCHE: z.string().min(1, 'La branche est requise.'),
  CATEGORIE: z.string().min(1, 'La catégorie est requise.'),
  TYPE_TRANSACTION: z.string().min(1, 'Le type de transaction est requis.'),
  PAYS: z.string().min(1, 'Le pays est requis.'),
  VILLE: z.string().min(1, 'La ville est requise.'),
  QUARTIER: z.string().optional(),
  ADRESSE: z.string().optional(),
  COORDONNEES_GPS: z.string().optional(),
  PRIX_VENTE: optionalNumber,
  LOYER_MENSUEL: optionalNumber,
  PRIX_JOURNALIER: optionalNumber,
  CAUTION: optionalNumber,
  AVANCE: optionalNumber,
  COMMISSION: optionalNumber,
  SUPERFICIE: optionalNumber,
  CHAMBRES: optionalNumber,
  SALLES_BAIN: optionalNumber,
  ETAGES: optionalNumber,
  CUISINES: optionalNumber,
  MEUBLE: z.enum(['Oui', 'Non']),
  PARKING: z.enum(['Oui', 'Non']),
  DESCRIPTION: z.string().optional(),
  PROPRIETAIRE: z.string().optional(),
  TELEPHONE_PROPRIETAIRE: z.string().optional(),
  EMAIL_PROPRIETAIRE: z.string().email('E-mail invalide').or(z.literal('')).optional(),
  TYPE_PROPRIETE: z.enum(['Propriété Kedimax', 'Mandat de gestion']),
  CONDITIONS_GESTION: z.string().optional(),
  BUILDING_ID: z.string().optional(),
  STATUT: z.string().min(1),
  STATUT_PUBLICATION: z.string().min(1),
  RESPONSABLE: z.string().optional(),
  COMMENTAIRES_INTERNES: z.string().optional(),
  // Dynamic category fields
  surfaceCommerciale: optionalNumber,
  usageCommercial: z.string().optional(),
  vitrineRue: z.boolean().optional(),
  detailsAmeublement: z.string().optional(),
  equipementCuisine: z.string().optional(),
  titreFoncier: z.string().optional(),
  viabilise: z.boolean().optional(),
  zonage: z.string().optional(),
});

type PropertyFormValues = z.infer<typeof propertySchema>;

interface PropertyFormViewProps {
  existingProperty?: PropertyRecord | null;
  buildings: BuildingRecord[];
  parametres: SystemParameterRecord[];
  currentUser: EmployeeRecord;
  onSaved: (saved: PropertyRecord, isNew: boolean) => void;
  onCancel: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const PropertyFormView: React.FC<PropertyFormViewProps> = ({
  existingProperty,
  buildings,
  parametres,
  currentUser,
  onSaved,
  onCancel,
  onNotify,
}) => {
  const isEditing = Boolean(existingProperty);
  const lockedBranch =
    (currentUser.ROLE === 'EMPLOYE' || currentUser.ROLE === 'CHEF_BRANCHE') &&
    currentUser.BRANCHE !== 'TOUTES'
      ? currentUser.BRANCHE
      : null;

  const initialBranch = (existingProperty?.BRANCHE || lockedBranch || 'KEDIMAX ESPACE COMMERCIAL') as BranchName;
  const initialBranchDef = BRANCH_DEFINITIONS.find((b) => b.name === initialBranch) || BRANCH_DEFINITIONS[0];

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<PropertyFormValues>({
    resolver: zodResolver(propertySchema) as any,
    defaultValues: {
      NOM_BIEN: existingProperty?.NOM_BIEN || '',
      REFERENCE: existingProperty?.REFERENCE || '',
      BRANCHE: initialBranch,
      CATEGORIE: existingProperty?.CATEGORIE || initialBranchDef.categories[0],
      TYPE_TRANSACTION: existingProperty?.TYPE_TRANSACTION || 'Location mensuelle',
      PAYS: existingProperty?.PAYS || 'Cameroun',
      VILLE: existingProperty?.VILLE || 'Douala',
      QUARTIER: existingProperty?.QUARTIER || '',
      ADRESSE: existingProperty?.ADRESSE || '',
      COORDONNEES_GPS: existingProperty?.COORDONNEES_GPS || '',
      PRIX_VENTE: existingProperty?.PRIX_VENTE ?? null,
      LOYER_MENSUEL: existingProperty?.LOYER_MENSUEL ?? null,
      PRIX_JOURNALIER: existingProperty?.PRIX_JOURNALIER ?? null,
      CAUTION: existingProperty?.CAUTION ?? null,
      AVANCE: existingProperty?.AVANCE ?? null,
      COMMISSION: existingProperty?.COMMISSION ?? null,
      SUPERFICIE: existingProperty?.SUPERFICIE ?? null,
      CHAMBRES: existingProperty?.CHAMBRES ?? null,
      SALLES_BAIN: existingProperty?.SALLES_BAIN ?? null,
      ETAGES: existingProperty?.ETAGES ?? null,
      CUISINES: existingProperty?.CUISINES ?? null,
      MEUBLE: existingProperty?.MEUBLE || 'Non',
      PARKING: existingProperty?.PARKING || 'Non',
      DESCRIPTION: existingProperty?.DESCRIPTION || '',
      PROPRIETAIRE: existingProperty?.PROPRIETAIRE || '',
      TELEPHONE_PROPRIETAIRE: existingProperty?.TELEPHONE_PROPRIETAIRE || '',
      EMAIL_PROPRIETAIRE: existingProperty?.EMAIL_PROPRIETAIRE || '',
      TYPE_PROPRIETE: existingProperty?.TYPE_PROPRIETE || 'Mandat de gestion',
      CONDITIONS_GESTION: existingProperty?.CONDITIONS_GESTION || '',
      BUILDING_ID: existingProperty?.BUILDING_ID || '',
      STATUT: existingProperty?.STATUT || 'Disponible',
      STATUT_PUBLICATION: existingProperty?.STATUT_PUBLICATION || 'Brouillon',
      RESPONSABLE: existingProperty?.RESPONSABLE || currentUser.NOM,
      COMMENTAIRES_INTERNES: existingProperty?.COMMENTAIRES_INTERNES || '',
      surfaceCommerciale: existingProperty?.CHAMPS_SPECIFIQUES?.surfaceCommerciale ?? null,
      usageCommercial: existingProperty?.CHAMPS_SPECIFIQUES?.usageCommercial || '',
      vitrineRue: existingProperty?.CHAMPS_SPECIFIQUES?.vitrineRue ?? false,
      detailsAmeublement: existingProperty?.CHAMPS_SPECIFIQUES?.detailsAmeublement || '',
      equipementCuisine: existingProperty?.CHAMPS_SPECIFIQUES?.equipementCuisine || '',
      titreFoncier: existingProperty?.CHAMPS_SPECIFIQUES?.titreFoncier || '',
      viabilise: existingProperty?.CHAMPS_SPECIFIQUES?.viabilise ?? false,
      zonage: existingProperty?.CHAMPS_SPECIFIQUES?.zonage || '',
    },
  });

  const selectedBranch = watch('BRANCHE') as BranchName;
  const selectedCategory = watch('CATEGORIE') as PropertyCategory;
  const categoryKind = getCategoryKind(selectedCategory);

  const branchDef = useMemo(
    () => BRANCH_DEFINITIONS.find((b) => b.name === selectedBranch) || BRANCH_DEFINITIONS[0],
    [selectedBranch]
  );

  const defaultEquipments = useMemo(() => {
    const param = parametres.find((p) => p.PARAM_KEY === 'EQUIPEMENTS');
    return param?.PARAM_VALUES?.length
      ? param.PARAM_VALUES
      : [
          'Climatisation',
          'Wi-Fi Fibre',
          'Groupe électrogène',
          'Forage / Château d’eau',
          'Sécurité 24h/24',
          'Ascenseur',
          'Piscine',
          'Jardin',
          'Terrasse',
          'Cuisine équipée',
        ];
  }, [parametres]);

  const citiesList = useMemo(() => {
    return parametres.find((p) => p.PARAM_KEY === 'VILLES')?.PARAM_VALUES || ['Douala', 'Yaoundé', 'Kribi'];
  }, [parametres]);

  const [equipements, setEquipements] = useState<string[]>(existingProperty?.EQUIPEMENTS || []);
  const [photos, setPhotos] = useState<DriveMediaItem[]>(existingProperty?.GALERIE_PHOTOS || []);
  const [videos, setVideos] = useState<DriveMediaItem[]>(existingProperty?.VIDEOS || []);
  const [documents, setDocuments] = useState<DriveMediaItem[]>(existingProperty?.DOCUMENTS || []);
  const [mainImageId, setMainImageId] = useState<string>(existingProperty?.IMAGE_PRINCIPALE || '');
  const [uploadingKind, setUploadingKind] = useState<'PHOTOS' | 'VIDEOS' | 'DOCUMENTS' | null>(null);
  const [driveTempFolderId, setDriveTempFolderId] = useState<string | undefined>(
    existingProperty?.DOSSIER_DRIVE_ID || undefined
  );

  const [pendingValues, setPendingValues] = useState<PropertyFormValues | null>(null);
  const [saving, setSaving] = useState(false);

  const handleBranchChange = (nextBranch: BranchName) => {
    setValue('BRANCHE', nextBranch);
    const def = BRANCH_DEFINITIONS.find((b) => b.name === nextBranch);
    if (def && !def.categories.includes(selectedCategory)) {
      setValue('CATEGORIE', def.categories[0]);
      if (nextBranch === 'KEDIMAX STAY') {
        setValue('MEUBLE', 'Oui');
      }
    }
  };

  const toggleEquipment = (eq: string) => {
    setEquipements((prev) => (prev.includes(eq) ? prev.filter((item) => item !== eq) : [...prev, eq]));
  };

  const handleMediaUpload = async (
    files: FileList | null,
    category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS'
  ) => {
    if (!files || files.length === 0) return;
    setUploadingKind(category);
    let workingFolderId = driveTempFolderId;

    try {
      for (const file of Array.from(files)) {
        const err = validateUploadFile(file, category);
        if (err) {
          onNotify('error', 'Fichier refusé', err);
          continue;
        }
        const res = await kpmsApi.uploadDriveMedia({
          file,
          category,
          targetFolderId: workingFolderId,
          branch: selectedBranch,
          propertyId: existingProperty?.ID_BIEN,
        });
        workingFolderId = res.folderId;
        setDriveTempFolderId(res.folderId);

        if (category === 'PHOTOS') {
          setPhotos((prev) => [...prev, res.file]);
          setMainImageId((curr) => curr || res.file.id);
        } else if (category === 'VIDEOS') {
          setVideos((prev) => [...prev, res.file]);
        } else {
          setDocuments((prev) => [...prev, res.file]);
        }
      }
      onNotify('success', 'Téléversement Google Drive terminé');
    } catch (e: any) {
      onNotify('error', 'Échec du téléversement', e.message);
    } finally {
      setUploadingKind(null);
    }
  };

  const handleRemoveMedia = async (item: DriveMediaItem) => {
    try {
      await kpmsApi.deleteDriveFile(item.id);
      if (item.category === 'PHOTOS') {
        const next = photos.filter((p) => p.id !== item.id);
        setPhotos(next);
        if (mainImageId === item.id) {
          setMainImageId(next[0]?.id || '');
        }
      } else if (item.category === 'VIDEOS') {
        setVideos((prev) => prev.filter((v) => v.id !== item.id));
      } else {
        setDocuments((prev) => prev.filter((d) => d.id !== item.id));
      }
      onNotify('info', 'Fichier retiré de Google Drive');
    } catch (e: any) {
      onNotify('error', 'Erreur lors de la suppression', e.message);
    }
  };

  const onValidSubmit = (values: PropertyFormValues) => {
    setPendingValues(values);
  };

  const executeSave = async () => {
    if (!pendingValues) return;
    setSaving(true);
    try {
      const payload: Partial<PropertyRecord> = {
        NOM_BIEN: pendingValues.NOM_BIEN,
        REFERENCE: pendingValues.REFERENCE,
        BRANCHE: pendingValues.BRANCHE as BranchName,
        CATEGORIE: pendingValues.CATEGORIE as PropertyCategory,
        TYPE_TRANSACTION: pendingValues.TYPE_TRANSACTION as PropertyRecord['TYPE_TRANSACTION'],
        PAYS: pendingValues.PAYS,
        VILLE: pendingValues.VILLE,
        QUARTIER: pendingValues.QUARTIER || '',
        ADRESSE: pendingValues.ADRESSE || '',
        COORDONNEES_GPS: pendingValues.COORDONNEES_GPS || '',
        PRIX_VENTE: pendingValues.PRIX_VENTE,
        LOYER_MENSUEL: pendingValues.LOYER_MENSUEL,
        PRIX_JOURNALIER: pendingValues.PRIX_JOURNALIER,
        CAUTION: pendingValues.CAUTION,
        AVANCE: pendingValues.AVANCE,
        COMMISSION: pendingValues.COMMISSION,
        DEVISE: 'FCFA',
        SUPERFICIE: pendingValues.SUPERFICIE,
        CHAMBRES: categoryKind === 'land' || categoryKind === 'commercial' ? null : pendingValues.CHAMBRES,
        SALLES_BAIN: categoryKind === 'land' ? null : pendingValues.SALLES_BAIN,
        ETAGES: categoryKind === 'land' ? null : pendingValues.ETAGES,
        CUISINES: categoryKind === 'land' || categoryKind === 'commercial' ? null : pendingValues.CUISINES,
        MEUBLE: categoryKind === 'land' ? 'Non' : pendingValues.MEUBLE,
        PARKING: pendingValues.PARKING,
        EQUIPEMENTS: equipements,
        DESCRIPTION: pendingValues.DESCRIPTION || '',
        PROPRIETAIRE: pendingValues.PROPRIETAIRE || '',
        TELEPHONE_PROPRIETAIRE: pendingValues.TELEPHONE_PROPRIETAIRE || '',
        EMAIL_PROPRIETAIRE: pendingValues.EMAIL_PROPRIETAIRE || '',
        TYPE_PROPRIETE: pendingValues.TYPE_PROPRIETE,
        CONDITIONS_GESTION: pendingValues.CONDITIONS_GESTION || '',
        BUILDING_ID: pendingValues.BUILDING_ID || '',
        STATUT: pendingValues.STATUT as PropertyRecord['STATUT'],
        STATUT_PUBLICATION: pendingValues.STATUT_PUBLICATION as PropertyRecord['STATUT_PUBLICATION'],
        RESPONSABLE: pendingValues.RESPONSABLE || currentUser.NOM,
        IMAGE_PRINCIPALE: mainImageId || photos[0]?.id || '',
        GALERIE_PHOTOS: photos,
        VIDEOS: videos,
        DOCUMENTS: documents,
        COMMENTAIRES_INTERNES: pendingValues.COMMENTAIRES_INTERNES || '',
        CHAMPS_SPECIFIQUES: {
          surfaceCommerciale: pendingValues.surfaceCommerciale ?? undefined,
          usageCommercial: pendingValues.usageCommercial || undefined,
          vitrineRue: pendingValues.vitrineRue,
          detailsAmeublement: pendingValues.detailsAmeublement || undefined,
          equipementCuisine: pendingValues.equipementCuisine || undefined,
          titreFoncier: pendingValues.titreFoncier || undefined,
          viabilise: pendingValues.viabilise,
          zonage: pendingValues.zonage || undefined,
        },
      };

      const saved = isEditing && existingProperty
        ? await kpmsApi.updateProperty(existingProperty.ID_BIEN, payload)
        : await kpmsApi.createProperty(payload);

      setPendingValues(null);
      onSaved(saved, !isEditing);
    } catch (e: any) {
      onNotify('error', 'Erreur d’enregistrement', e.message);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'h-10 w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 text-sm text-[#171717] placeholder:text-[#858585] focus:border-[#75421F] focus:bg-white focus:outline-none';
  const labelClass = 'mb-1.5 block text-xs font-semibold text-[#43230F]';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#75421F] hover:text-[#43230F]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Retour</span>
        </button>
        <div className="text-right">
          <p className="font-mono text-xs text-[#75421F]">
            {isEditing ? existingProperty?.ID_BIEN : `Nouvel ID auto : KDX-${branchDef.code}-XXXX`}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onValidSubmit)} className="space-y-6">
        {/* A. Identification */}
        <section className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <h2 className="text-base font-semibold text-[#171717]">A. Identification du bien</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className={labelClass}>Nom du bien *</label>
              <input
                {...register('NOM_BIEN')}
                placeholder="Ex. Villa Les Cocotiers / Bureau Plateau Prestige"
                className={inputClass}
              />
              {errors.NOM_BIEN && <p className="mt-1 text-xs text-red-700">{errors.NOM_BIEN.message}</p>}
            </div>

            <div>
              <label className={labelClass}>Référence interne (optionnel)</label>
              <input
                {...register('REFERENCE')}
                placeholder={`Auto : KDX-${branchDef.code}-...`}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className={labelClass}>Branche KEDIMAX *</label>
              <select
                value={selectedBranch}
                disabled={isEditing || Boolean(lockedBranch)}
                onChange={(e) => handleBranchChange(e.target.value as BranchName)}
                className={`${inputClass} disabled:opacity-65`}
              >
                {BRANCH_DEFINITIONS.map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Catégorie *</label>
              <select {...register('CATEGORIE')} className={inputClass}>
                {branchDef.categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Type de transaction *</label>
              <select {...register('TYPE_TRANSACTION')} className={inputClass}>
                {TRANSACTION_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* B. Localisation */}
        <section className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <h2 className="text-base font-semibold text-[#171717]">B. Localisation</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass}>Pays *</label>
              <input {...register('PAYS')} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Ville *</label>
              <input list="kedimax-cities-list" {...register('VILLE')} className={inputClass} />
              <datalist id="kedimax-cities-list">
                {citiesList.map((city) => (
                  <option key={city} value={city} />
                ))}
              </datalist>
              {errors.VILLE && <p className="mt-1 text-xs text-red-700">{errors.VILLE.message}</p>}
            </div>
            <div>
              <label className={labelClass}>Quartier</label>
              <input {...register('QUARTIER')} placeholder="Ex. Bonapriso, Bastos..." className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Adresse complète</label>
              <input {...register('ADRESSE')} placeholder="Rue, repère, numéro de lot..." className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Coordonnées GPS (optionnel)</label>
              <input {...register('COORDONNEES_GPS')} placeholder="4.0511, 9.7679" className={`${inputClass} font-mono`} />
            </div>
          </div>
        </section>

        {/* C. Informations financières */}
        <section className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#171717]">C. Informations financières (FCFA)</h2>
            <span className="font-mono text-xs text-[#858585]">Devise : FCFA</span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass}>Prix de vente (FCFA)</label>
              <input type="number" min={0} {...register('PRIX_VENTE')} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Loyer mensuel (FCFA)</label>
              <input type="number" min={0} {...register('LOYER_MENSUEL')} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Prix journalier (FCFA)</label>
              <input type="number" min={0} {...register('PRIX_JOURNALIER')} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Caution (FCFA)</label>
              <input type="number" min={0} {...register('CAUTION')} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Avance (FCFA)</label>
              <input type="number" min={0} {...register('AVANCE')} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label className={labelClass}>Commission (FCFA)</label>
              <input type="number" min={0} {...register('COMMISSION')} className={`${inputClass} font-mono`} />
            </div>
          </div>
        </section>

        {/* D. Caractéristiques (Dynamiques selon la catégorie) */}
        <section className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#171717]">D. Caractéristiques du bien</h2>
            <span className="text-xs text-[#75421F]">
              Formulaire adapté à : {selectedCategory}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className={labelClass}>Superficie (m²)</label>
              <input type="number" min={0} {...register('SUPERFICIE')} className={`${inputClass} font-mono`} />
            </div>

            {categoryKind !== 'land' && categoryKind !== 'commercial' && (
              <>
                <div>
                  <label className={labelClass}>Nombre de chambres</label>
                  <input type="number" min={0} {...register('CHAMBRES')} className={`${inputClass} font-mono`} />
                </div>
                <div>
                  <label className={labelClass}>Nombre de cuisines</label>
                  <input type="number" min={0} {...register('CUISINES')} className={`${inputClass} font-mono`} />
                </div>
              </>
            )}

            {categoryKind !== 'land' && (
              <>
                <div>
                  <label className={labelClass}>Salles de bain / sanitaires</label>
                  <input type="number" min={0} {...register('SALLES_BAIN')} className={`${inputClass} font-mono`} />
                </div>
                <div>
                  <label className={labelClass}>Nombre d’étages / niveau</label>
                  <input type="number" min={0} {...register('ETAGES')} className={`${inputClass} font-mono`} />
                </div>
                <div>
                  <label className={labelClass}>Meublé</label>
                  <select {...register('MEUBLE')} className={inputClass}>
                    <option value="Non">Non</option>
                    <option value="Oui">Oui</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label className={labelClass}>Parking</label>
              <select {...register('PARKING')} className={inputClass}>
                <option value="Non">Non</option>
                <option value="Oui">Oui</option>
              </select>
            </div>

            {/* Dynamic Commercial Fields */}
            {categoryKind === 'commercial' && (
              <>
                <div>
                  <label className={labelClass}>Surface commerciale utile (m²)</label>
                  <input type="number" min={0} {...register('surfaceCommerciale')} className={`${inputClass} font-mono`} />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Usage commercial autorisé</label>
                  <input
                    {...register('usageCommercial')}
                    placeholder="Ex. Boutique, Bureaux, Show-room, Restauration..."
                    className={inputClass}
                  />
                </div>
                <label className="flex items-center gap-2 pt-6 text-sm text-[#171717]">
                  <input type="checkbox" {...register('vitrineRue')} className="h-4 w-4 accent-[#75421F]" />
                  <span>Vitrine / accès direct sur rue</span>
                </label>
              </>
            )}

            {/* Dynamic Furnished Stay Fields */}
            {categoryKind === 'furnished' && (
              <>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Détails de l’ameublement</label>
                  <input
                    {...register('detailsAmeublement')}
                    placeholder="Ex. Literie king size, salon 5 places, Smart TV, linge fourni..."
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Équipement cuisine</label>
                  <input
                    {...register('equipementCuisine')}
                    placeholder="Ex. Réfrigérateur, plaques induction, micro-ondes, vaisselle..."
                    className={inputClass}
                  />
                </div>
              </>
            )}

            {/* Dynamic Land Fields */}
            {categoryKind === 'land' && (
              <>
                <div>
                  <label className={labelClass}>Référence Titre Foncier</label>
                  <input {...register('titreFoncier')} placeholder="Ex. TF N° 12456/Wouri" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Zonage / Affectation</label>
                  <input {...register('zonage')} placeholder="Ex. Résidentiel, Commercial, Industriel" className={inputClass} />
                </div>
                <label className="flex items-center gap-2 pt-6 text-sm text-[#171717]">
                  <input type="checkbox" {...register('viabilise')} className="h-4 w-4 accent-[#75421F]" />
                  <span>Terrain viabilisé (eau &amp; électricité)</span>
                </label>
              </>
            )}
          </div>

          <div className="mt-5">
            <label className={labelClass}>Équipements</label>
            <div className="flex flex-wrap gap-2">
              {defaultEquipments.map((eq) => {
                const selected = equipements.includes(eq);
                return (
                  <button
                    key={eq}
                    type="button"
                    onClick={() => toggleEquipment(eq)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[#75421F] bg-[#75421F] text-white'
                        : 'border-[#EDE4DA] bg-[#F7F6F4] text-[#171717] hover:bg-[#EDE4DA]'
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                    <span>{eq}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <label className={labelClass}>Description détaillée</label>
            <textarea
              rows={4}
              {...register('DESCRIPTION')}
              placeholder="Décrivez les atouts, l’environnement, les finitions et les conditions particulières..."
              className="w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-3 text-sm text-[#171717] placeholder:text-[#858585] focus:border-[#75421F] focus:bg-white focus:outline-none"
            />
          </div>
        </section>

        {/* E. Propriétaire */}
        <section className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <h2 className="text-base font-semibold text-[#171717]">E. Propriétaire et mandat</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass}>Nom du propriétaire</label>
              <input {...register('PROPRIETAIRE')} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Téléphone</label>
              <input {...register('TELEPHONE_PROPRIETAIRE')} placeholder="+237 6XX XXX XXX" className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>E-mail</label>
              <input type="email" {...register('EMAIL_PROPRIETAIRE')} className={inputClass} />
              {errors.EMAIL_PROPRIETAIRE && (
                <p className="mt-1 text-xs text-red-700">{errors.EMAIL_PROPRIETAIRE.message}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Type de propriété</label>
              <select {...register('TYPE_PROPRIETE')} className={inputClass}>
                <option value="Mandat de gestion">Mandat de gestion</option>
                <option value="Propriété Kedimax">Propriété Kedimax</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Conditions de gestion</label>
              <input {...register('CONDITIONS_GESTION')} placeholder="Durée de mandat, taux de gestion..." className={inputClass} />
            </div>
          </div>
        </section>

        {/* F. Médias Google Drive */}
        <section className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#171717]">F. Médias &amp; Documents (Google Drive)</h2>
              <p className="mt-0.5 text-xs text-[#858585]">
                Les fichiers sont stockés directement dans Google Drive (sous-dossiers PHOTOS, VIDEOS, DOCUMENTS).
              </p>
            </div>
            {uploadingKind && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#75421F]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Téléversement {uploadingKind} en cours...</span>
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Photos */}
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#75421F]/40 bg-[#F7F6F4] p-5 text-center transition-colors hover:bg-[#EDE4DA]/50">
              <ImagePlus className="h-6 w-6 text-[#75421F]" />
              <span className="mt-2 text-xs font-semibold text-[#171717]">Ajouter des photos</span>
              <span className="mt-0.5 text-[11px] text-[#858585]">{ALLOWED_MEDIA_LIMITS.PHOTOS.label}</span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={uploadingKind !== null}
                onChange={(e) => handleMediaUpload(e.target.files, 'PHOTOS')}
              />
            </label>

            {/* Vidéos */}
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#EDE4DA] bg-[#F7F6F4] p-5 text-center transition-colors hover:bg-[#EDE4DA]/50">
              <Film className="h-6 w-6 text-[#43230F]" />
              <span className="mt-2 text-xs font-semibold text-[#171717]">Ajouter des vidéos</span>
              <span className="mt-0.5 text-[11px] text-[#858585]">{ALLOWED_MEDIA_LIMITS.VIDEOS.label}</span>
              <input
                type="file"
                multiple
                accept="video/mp4,video/quicktime,video/webm"
                className="hidden"
                disabled={uploadingKind !== null}
                onChange={(e) => handleMediaUpload(e.target.files, 'VIDEOS')}
              />
            </label>

            {/* Documents */}
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#EDE4DA] bg-[#F7F6F4] p-5 text-center transition-colors hover:bg-[#EDE4DA]/50">
              <Upload className="h-6 w-6 text-[#43230F]" />
              <span className="mt-2 text-xs font-semibold text-[#171717]">Ajouter des documents</span>
              <span className="mt-0.5 text-[11px] text-[#858585]">{ALLOWED_MEDIA_LIMITS.DOCUMENTS.label}</span>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,image/jpeg,image/png"
                className="hidden"
                disabled={uploadingKind !== null}
                onChange={(e) => handleMediaUpload(e.target.files, 'DOCUMENTS')}
              />
            </label>
          </div>

          {photos.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold text-[#43230F]">
                Galerie photos ({photos.length}) — Sélectionnez l’image principale
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {photos.map((photo) => {
                  const isMain = mainImageId === photo.id;
                  return (
                    <div
                      key={photo.id}
                      className={`overflow-hidden rounded-lg border ${
                        isMain ? 'border-[#75421F] ring-2 ring-[#75421F]/25' : 'border-[#EDE4DA]'
                      }`}
                    >
                      <div className="aspect-[4/3] bg-[#F7F6F4]">
                        <DriveImage src={photo.id} alt={photo.name} />
                      </div>
                      <div className="flex items-center justify-between gap-1 bg-white px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() => setMainImageId(photo.id)}
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            isMain ? 'text-[#75421F]' : 'text-[#858585] hover:text-[#171717]'
                          }`}
                        >
                          <Star className={`h-3 w-3 ${isMain ? 'fill-[#75421F]' : ''}`} />
                          <span>{isMain ? 'Principale' : 'Définir'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveMedia(photo)}
                          className="text-[#858585] hover:text-red-700"
                          title="Supprimer de Drive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(videos.length > 0 || documents.length > 0) && (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {videos.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Film className="h-4 w-4 shrink-0 text-[#75421F]" />
                    <span className="truncate font-medium text-[#171717]">{v.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveMedia(v)}
                    className="ml-2 text-[#858585] hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-[#75421F]" />
                    <span className="truncate font-medium text-[#171717]">{doc.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveMedia(doc)}
                    className="ml-2 text-[#858585] hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* G. Gestion & Rattachement Immeuble */}
        <section className="rounded-xl border border-[#EDE4DA] bg-white p-6">
          <h2 className="text-base font-semibold text-[#171717]">G. Gestion &amp; Rattachement</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className={labelClass}>Statut de disponibilité</label>
              <select {...register('STATUT')} className={inputClass}>
                {AVAILABILITY_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Statut de publication</label>
              <select {...register('STATUT_PUBLICATION')} className={inputClass}>
                {PUBLICATION_STATUSES.map((s) => (
                  <option
                    key={s}
                    value={s}
                    disabled={
                      currentUser.ROLE === 'EMPLOYE' && (s === 'Approuvé' || s === 'Publié')
                    }
                  >
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Immeuble associé (optionnel)</label>
              <select {...register('BUILDING_ID')} className={inputClass}>
                <option value="">Aucun immeuble</option>
                {buildings.map((b) => (
                  <option key={b.BUILDING_ID} value={b.BUILDING_ID}>
                    {b.BUILDING_ID} · {b.NOM_IMMEUBLE}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Employé responsable</label>
              <input {...register('RESPONSABLE')} className={inputClass} />
            </div>
          </div>
          <div className="mt-4">
            <label className={labelClass}>Commentaires internes</label>
            <textarea
              rows={2}
              {...register('COMMENTAIRES_INTERNES')}
              placeholder="Notes internes pour l’équipe KEDIMAX..."
              className="w-full rounded-lg border border-[#EDE4DA] bg-[#F7F6F4] p-3 text-sm text-[#171717] placeholder:text-[#858585] focus:border-[#75421F] focus:bg-white focus:outline-none"
            />
          </div>
        </section>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#EDE4DA] bg-white px-5 py-2.5 text-sm font-medium text-[#171717] hover:bg-[#F7F6F4]"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={uploadingKind !== null}
            className="rounded-lg bg-[#75421F] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#43230F] disabled:opacity-50"
          >
            {isEditing ? 'Enregistrer les modifications' : 'Créer le bien dans Google Sheets'}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(pendingValues)}
        title={isEditing ? 'Confirmer la mise à jour du bien' : 'Confirmer la création du bien'}
        description={
          isEditing
            ? `Les informations de « ${pendingValues?.NOM_BIEN} » (${existingProperty?.ID_BIEN}) seront mises à jour dans Google Sheets.`
            : `Un nouvel identifiant unique (préfixe KDX-${branchDef.code}) et l’arborescence Google Drive dédiée seront créés pour « ${pendingValues?.NOM_BIEN} ».`
        }
        confirmLabel={isEditing ? 'Mettre à jour' : 'Créer le bien'}
        loading={saving}
        onConfirm={executeSave}
        onCancel={() => setPendingValues(null)}
      />
    </div>
  );
};
