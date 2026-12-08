export type BranchCode = 'COM' | 'STAY' | 'PRE' | 'PAT';

export type BranchName =
  | 'KEDIMAX ESPACE COMMERCIAL'
  | 'KEDIMAX STAY'
  | 'KEDIMAX PRESTIGE'
  | 'KEDIMAX PATRIMOINE';

export type AvailabilityStatus =
  | 'Disponible'
  | 'Réservé'
  | 'Loué'
  | 'Vendu'
  | 'Indisponible'
  | 'En maintenance';

export type PublicationStatus =
  | 'Brouillon'
  | 'En préparation'
  | 'En attente de validation'
  | 'Approuvé'
  | 'Publié'
  | 'Archivé';

export type TransactionType =
  | 'Vente'
  | 'Location mensuelle'
  | 'Location courte durée'
  | 'Location & Vente';

export type OwnershipType = 'Propriété Kedimax' | 'Mandat de gestion';

export type EmployeeRole =
  | 'ADMINISTRATEUR'
  | 'DIRECTION'
  | 'CHEF_BRANCHE'
  | 'EMPLOYE'
  | 'COMMUNICATION';

export type EmployeeStatus = 'Actif' | 'Inactif';

export type PropertyCategory =
  | 'Boutique / Magasin'
  | 'Bureau'
  | 'Immeuble commercial'
  | 'Entrepôt'
  | 'Restaurant / Espace commercial'
  | 'Studio meublé'
  | 'Appartement meublé'
  | 'Hébergement courte durée'
  | 'Hébergement moyenne durée'
  | 'Appartement avec services'
  | 'Villa de luxe'
  | 'Duplex'
  | 'Appartement haut standing'
  | 'Résidence haut de gamme'
  | 'Terrain'
  | 'Immeuble de rapport'
  | 'Portefeuille locatif';

export interface BranchDefinition {
  id: string;
  code: BranchCode;
  name: BranchName;
  driveFolderName: string;
  description: string;
  categories: PropertyCategory[];
  coverImage: string;
}

export const BRANCH_DEFINITIONS: BranchDefinition[] = [
  {
    id: 'BR-COM',
    code: 'COM',
    name: 'KEDIMAX ESPACE COMMERCIAL',
    driveFolderName: '01_COMMERCIAL',
    description: 'Boutiques, bureaux professionnels, immeubles commerciaux, entrepôts logistiques et espaces de restauration.',
    categories: [
      'Boutique / Magasin',
      'Bureau',
      'Immeuble commercial',
      'Entrepôt',
      'Restaurant / Espace commercial',
    ],
    coverImage: '/src/assets/images/branch_commercial_1796040770094.jpg',
  },
  {
    id: 'BR-STAY',
    code: 'STAY',
    name: 'KEDIMAX STAY',
    driveFolderName: '02_STAY',
    description: 'Studios et appartements meublés, résidences avec services et hébergements courte ou moyenne durée.',
    categories: [
      'Studio meublé',
      'Appartement meublé',
      'Hébergement courte durée',
      'Hébergement moyenne durée',
      'Appartement avec services',
    ],
    coverImage: '/src/assets/images/branch_stay_1796040770338.jpg',
  },
  {
    id: 'BR-PRE',
    code: 'PRE',
    name: 'KEDIMAX PRESTIGE',
    driveFolderName: '03_PRESTIGE',
    description: 'Villas d’exception, duplex contemporains, appartements haut standing et résidences de luxe à louer ou vendre.',
    categories: [
      'Villa de luxe',
      'Duplex',
      'Appartement haut standing',
      'Résidence haut de gamme',
    ],
    coverImage: '/src/assets/images/branch_prestige_1796040770584.jpg',
  },
  {
    id: 'BR-PAT',
    code: 'PAT',
    name: 'KEDIMAX PATRIMOINE',
    driveFolderName: '04_PATRIMOINE',
    description: 'Terrains titrés, immeubles de rapport, portefeuilles locatifs et gestion patrimoniale immobilière.',
    categories: [
      'Terrain',
      'Immeuble de rapport',
      'Portefeuille locatif',
    ],
    coverImage: '/src/assets/images/branch_patrimoine_1796040770913.jpg',
  },
];

export const AVAILABILITY_STATUSES: AvailabilityStatus[] = [
  'Disponible',
  'Réservé',
  'Loué',
  'Vendu',
  'Indisponible',
  'En maintenance',
];

export const PUBLICATION_STATUSES: PublicationStatus[] = [
  'Brouillon',
  'En préparation',
  'En attente de validation',
  'Approuvé',
  'Publié',
  'Archivé',
];

export const TRANSACTION_TYPES: TransactionType[] = [
  'Vente',
  'Location mensuelle',
  'Location courte durée',
  'Location & Vente',
];

export const ROLE_LABELS: Record<EmployeeRole, string> = {
  ADMINISTRATEUR: 'Administrateur',
  DIRECTION: 'Direction générale',
  CHEF_BRANCHE: 'Chef de branche',
  EMPLOYE: 'Employé',
  COMMUNICATION: 'Communication',
};

export interface DriveMediaItem {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  thumbnailLink?: string;
  size?: number;
  category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS';
}

export interface CategorySpecificFields {
  surfaceCommerciale?: number;
  usageCommercial?: string;
  vitrineRue?: boolean;
  detailsAmeublement?: string;
  equipementCuisine?: string;
  titreFoncier?: string;
  viabilise?: boolean;
  zonage?: string;
}

export interface PropertyRecord {
  ID_BIEN: string;
  REFERENCE: string;
  NOM_BIEN: string;
  BRANCHE: BranchName;
  CATEGORIE: PropertyCategory;
  TYPE_TRANSACTION: TransactionType;
  PAYS: string;
  VILLE: string;
  QUARTIER: string;
  ADRESSE: string;
  COORDONNEES_GPS?: string;
  PRIX_VENTE: number | null;
  LOYER_MENSUEL: number | null;
  PRIX_JOURNALIER: number | null;
  CAUTION?: number | null;
  AVANCE?: number | null;
  COMMISSION?: number | null;
  DEVISE: string;
  SUPERFICIE: number | null;
  CHAMBRES: number | null;
  SALLES_BAIN: number | null;
  ETAGES?: number | null;
  CUISINES?: number | null;
  MEUBLE: 'Oui' | 'Non';
  PARKING: 'Oui' | 'Non';
  EQUIPEMENTS: string[];
  DESCRIPTION: string;
  PROPRIETAIRE: string;
  TELEPHONE_PROPRIETAIRE: string;
  EMAIL_PROPRIETAIRE?: string;
  TYPE_PROPRIETE?: OwnershipType;
  CONDITIONS_GESTION?: string;
  BUILDING_ID?: string;
  STATUT: AvailabilityStatus;
  STATUT_PUBLICATION: PublicationStatus;
  RESPONSABLE: string;
  IMAGE_PRINCIPALE: string;
  GALERIE_PHOTOS?: DriveMediaItem[];
  VIDEOS?: DriveMediaItem[];
  DOCUMENTS?: DriveMediaItem[];
  DOSSIER_DRIVE_ID: string;
  LIEN_DOSSIER_DRIVE?: string;
  DATE_CREATION: string;
  DERNIERE_MODIFICATION: string;
  COMMENTAIRES_INTERNES?: string;
  CHAMPS_SPECIFIQUES?: CategorySpecificFields;
  _redactedSensitive?: boolean;
}

export interface BuildingRecord {
  BUILDING_ID: string;
  NOM_IMMEUBLE: string;
  VILLE: string;
  QUARTIER: string;
  ADRESSE: string;
  PROPRIETAIRE: string;
  NOMBRE_ETAGES: number;
  NOMBRE_UNITES: number;
  DESCRIPTION: string;
  STATUT: 'Actif' | 'En construction' | 'En rénovation' | 'Archivé';
  DOSSIER_DRIVE_ID: string;
  LIEN_DOSSIER_DRIVE?: string;
  PHOTOS?: DriveMediaItem[];
  DATE_CREATION: string;
}

export interface EmployeeRecord {
  EMPLOYEE_ID: string;
  NOM: string;
  EMAIL: string;
  TELEPHONE: string;
  ROLE: EmployeeRole;
  BRANCHE: BranchName | 'TOUTES';
  STATUT: EmployeeStatus;
  HAS_PASSWORD?: boolean;
}

export interface AuthModeInfo {
  serviceAccountConfigured: boolean;
  serviceAccountEmail: string | null;
  adminClaimRequired: boolean;
  mediaStorage?: 'vercel-blob' | 'google-drive';
  blobUploadMethod?: 'client-token' | 'presigned';
}

export interface BranchSheetRecord {
  BRANCH_ID: string;
  BRANCH_NAME: BranchName;
  BRANCH_CODE: BranchCode;
  DESCRIPTION: string;
  STATUS: 'Actif' | 'Inactif';
}

export interface AuditLogRecord {
  LOG_ID: string;
  USER_EMAIL: string;
  ACTION: string;
  TABLE_NAME: 'BIENS' | 'IMMEUBLES' | 'EMPLOYES' | 'BRANCHES' | 'PARAMETRES' | 'DRIVE' | 'SYSTEME';
  RECORD_ID: string;
  DATE_ACTION: string;
  DETAILS: string;
}

export interface SystemParameterRecord {
  PARAM_KEY: string;
  PARAM_LABEL: string;
  PARAM_VALUES: string[];
  UPDATED_AT: string;
}

export interface WorkspaceConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  rootFolderId: string;
  rootFolderUrl: string;
  branchFolderIds: Record<BranchCode, string>;
  appsScriptUrl?: string;
}

export interface BootstrapPayload {
  currentUser: EmployeeRecord;
  config: WorkspaceConfig;
  biens: PropertyRecord[];
  immeubles: BuildingRecord[];
  employes: EmployeeRecord[];
  branches: BranchSheetRecord[];
  historique: AuditLogRecord[];
  parametres: SystemParameterRecord[];
}

export type NavSection =
  | 'dashboard'
  | 'properties'
  | 'add-property'
  | 'branches'
  | 'employees'
  | 'settings';
