import crypto from 'node:crypto';
import type {
  AuditLogRecord,
  AvailabilityStatus,
  BootstrapPayload,
  BranchCode,
  BranchName,
  BranchSheetRecord,
  BuildingRecord,
  DriveMediaItem,
  EmployeeRecord,
  EmployeeRole,
  PropertyRecord,
  PublicationStatus,
  SystemParameterRecord,
  WorkspaceConfig,
} from '../src/types/kpms.ts';

const ROOT_FOLDER_NAME = 'KEDIMAX PROPERTY DATABASE';
const SPREADSHEET_NAME = 'KEDIMAX PROPERTY DATABASE';

const SUBFOLDERS = [
  '01_COMMERCIAL',
  '02_STAY',
  '03_PRESTIGE',
  '04_PATRIMOINE',
  '05_MASTER_DATABASE',
  '06_EMPLOYEES',
  '07_ARCHIVES',
] as const;

const BRANCH_CONFIG: Record<BranchName, { id: string; code: BranchCode; folder: string; description: string }> = {
  'KEDIMAX ESPACE COMMERCIAL': {
    id: 'BR-COM',
    code: 'COM',
    folder: '01_COMMERCIAL',
    description: 'Boutiques, bureaux professionnels, immeubles commerciaux, entrepôts logistiques et espaces de restauration.',
  },
  'KEDIMAX STAY': {
    id: 'BR-STAY',
    code: 'STAY',
    folder: '02_STAY',
    description: 'Studios et appartements meublés, résidences avec services et hébergements courte ou moyenne durée.',
  },
  'KEDIMAX PRESTIGE': {
    id: 'BR-PRE',
    code: 'PRE',
    folder: '03_PRESTIGE',
    description: 'Villas d’exception, duplex contemporains, appartements haut standing et résidences de luxe.',
  },
  'KEDIMAX PATRIMOINE': {
    id: 'BR-PAT',
    code: 'PAT',
    folder: '04_PATRIMOINE',
    description: 'Terrains titrés, immeubles de rapport, portefeuilles locatifs et gestion patrimoniale immobilière.',
  },
};

export const TAB_HEADERS = {
  BIENS: [
    'ID_BIEN', 'REFERENCE', 'NOM_BIEN', 'BRANCHE', 'CATEGORIE', 'TYPE_TRANSACTION',
    'PAYS', 'VILLE', 'QUARTIER', 'ADRESSE', 'PRIX_VENTE', 'LOYER_MENSUEL',
    'PRIX_JOURNALIER', 'SUPERFICIE', 'CHAMBRES', 'SALLES_BAIN', 'MEUBLE',
    'EQUIPEMENTS', 'DESCRIPTION', 'PROPRIETAIRE', 'TELEPHONE_PROPRIETAIRE',
    'BUILDING_ID', 'STATUT', 'STATUT_PUBLICATION', 'RESPONSABLE',
    'IMAGE_PRINCIPALE', 'DOSSIER_DRIVE_ID', 'DATE_CREATION', 'DERNIERE_MODIFICATION',
    'COORDONNEES_GPS', 'CAUTION', 'AVANCE', 'COMMISSION', 'DEVISE',
    'ETAGES', 'CUISINES', 'PARKING', 'EMAIL_PROPRIETAIRE', 'TYPE_PROPRIETE',
    'CONDITIONS_GESTION', 'GALERIE_PHOTOS', 'VIDEOS', 'DOCUMENTS',
    'LIEN_DOSSIER_DRIVE', 'COMMENTAIRES_INTERNES', 'CHAMPS_SPECIFIQUES',
  ],
  IMMEUBLES: [
    'BUILDING_ID', 'NOM_IMMEUBLE', 'VILLE', 'QUARTIER', 'ADRESSE',
    'PROPRIETAIRE', 'NOMBRE_ETAGES', 'NOMBRE_UNITES', 'DESCRIPTION',
    'STATUT', 'DOSSIER_DRIVE_ID', 'DATE_CREATION', 'PHOTOS', 'LIEN_DOSSIER_DRIVE',
  ],
  EMPLOYES: ['EMPLOYEE_ID', 'NOM', 'EMAIL', 'TELEPHONE', 'ROLE', 'BRANCHE', 'STATUT', 'MOT_DE_PASSE_HASH'],
  BRANCHES: ['BRANCH_ID', 'BRANCH_NAME', 'BRANCH_CODE', 'DESCRIPTION', 'STATUS'],
  HISTORIQUE: ['LOG_ID', 'USER_EMAIL', 'ACTION', 'TABLE_NAME', 'RECORD_ID', 'DATE_ACTION', 'DETAILS'],
  PARAMETRES: ['PARAM_KEY', 'PARAM_LABEL', 'PARAM_VALUES', 'UPDATED_AT'],
} as const;

export interface VerifiedGoogleUser {
  email: string;
  name: string;
}

const tokenCache = new Map<string, { user: VerifiedGoogleUser; expiresAt: number }>();
const locks = new Map<string, Promise<unknown>>();

export async function withWorkspaceLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  locks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === chained) {
      locks.delete(key);
    }
  }
}

export async function verifyGoogleAccessToken(accessToken: string): Promise<VerifiedGoogleUser> {
  const hash = crypto.createHash('sha256').update(accessToken).digest('hex');
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw new HttpError(401, 'Session Google expirée ou invalide. Veuillez vous reconnecter.');
  }

  const data = (await res.json()) as { email?: string; email_verified?: boolean; name?: string };
  if (!data.email || data.email_verified === false) {
    throw new HttpError(401, 'Adresse e-mail Google introuvable ou non vérifiée.');
  }

  const user: VerifiedGoogleUser = {
    email: data.email.toLowerCase().trim(),
    name: data.name || data.email.split('@')[0],
  };

  tokenCache.set(hash, { user, expiresAt: Date.now() + 60_000 });
  return user;
}

export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function formatDateFR(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatDateTimeFR(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

async function googleFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    let msg = `Erreur Google API (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      msg = parsed.error?.message || msg;
    } catch {
      // keep fallback
    }
    throw new HttpError(res.status === 401 ? 401 : 502, msg);
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

async function findDriveItem(
  accessToken: string,
  name: string,
  mimeType: string,
  parentId?: string
): Promise<{ id: string; webViewLink?: string } | null> {
  const escaped = name.replace(/'/g, "\\'");
  const clauses = [
    `name = '${escaped}'`,
    `mimeType = '${mimeType}'`,
    'trashed = false',
  ];
  if (parentId) {
    clauses.push(`'${parentId}' in parents`);
  }
  const q = encodeURIComponent(clauses.join(' and '));
  const data = await googleFetch<{ files?: Array<{ id: string; webViewLink?: string }> }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&pageSize=5&orderBy=createdTime&corpora=allDrives&includeItemsFromAllDrives=true&supportsAllDrives=true`,
    accessToken
  );
  return data.files?.[0] || null;
}

async function createDriveFolder(accessToken: string, name: string, parentId?: string): Promise<{ id: string; webViewLink: string }> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }
  const created = await googleFetch<{ id: string; webViewLink?: string }>(
    'https://www.googleapis.com/drive/v3/files?fields=id,webViewLink&supportsAllDrives=true',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    }
  );
  return {
    id: created.id,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

async function ensureFolder(accessToken: string, name: string, parentId?: string): Promise<{ id: string; webViewLink: string }> {
  const existing = await findDriveItem(accessToken, name, 'application/vnd.google-apps.folder', parentId);
  if (existing) {
    return {
      id: existing.id,
      webViewLink: existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
    };
  }
  return createDriveFolder(accessToken, name, parentId);
}

export async function ensurePropertyDriveFolders(
  accessToken: string,
  branchFolderId: string,
  propertyId: string,
  existingFolderId?: string
): Promise<{ folderId: string; folderUrl: string }> {
  let folderId = existingFolderId;
  let folderUrl = folderId ? `https://drive.google.com/drive/folders/${folderId}` : '';

  if (!folderId) {
    const folder = await ensureFolder(accessToken, propertyId, branchFolderId);
    folderId = folder.id;
    folderUrl = folder.webViewLink;
  }

  await Promise.all([
    ensureFolder(accessToken, 'PHOTOS', folderId),
    ensureFolder(accessToken, 'VIDEOS', folderId),
    ensureFolder(accessToken, 'DOCUMENTS', folderId),
  ]);

  return { folderId, folderUrl };
}

export async function ensureWorkspaceInitialized(
  accessToken: string,
  user: VerifiedGoogleUser,
  preferredSpreadsheetId?: string,
  preferredRootFolderId?: string
): Promise<WorkspaceConfig> {
  // 1. Ensure root folder & 7 subfolders
  let rootFolderId = preferredRootFolderId;
  let rootFolderUrl = rootFolderId ? `https://drive.google.com/drive/folders/${rootFolderId}` : '';

  if (rootFolderId) {
    try {
      const folderMeta = await googleFetch<{ id: string; webViewLink?: string }>(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(rootFolderId)}?fields=id,webViewLink&supportsAllDrives=true`,
        accessToken
      );
      if (folderMeta.webViewLink) rootFolderUrl = folderMeta.webViewLink;
    } catch {
      throw new HttpError(
        403,
        `Dossier Google Drive partagé introuvable ou inaccessible pour ${user.email}. Vérifiez que l'administrateur a bien partagé le dossier KEDIMAX PROPERTY DATABASE en mode Éditeur avec ce compte.`
      );
    }
  } else {
    const rootFolder = await ensureFolder(accessToken, ROOT_FOLDER_NAME);
    rootFolderId = rootFolder.id;
    rootFolderUrl = rootFolder.webViewLink;
  }

  const subfolderMap: Record<string, string> = {};
  const subResults = await Promise.all(
    SUBFOLDERS.map(async (name) => {
      const f = await ensureFolder(accessToken, name, rootFolderId);
      return { name, id: f.id };
    })
  );
  for (const item of subResults) {
    subfolderMap[item.name] = item.id;
  }

  const branchFolderIds: Record<BranchCode, string> = {
    COM: subfolderMap['01_COMMERCIAL'],
    STAY: subfolderMap['02_STAY'],
    PRE: subfolderMap['03_PRESTIGE'],
    PAT: subfolderMap['04_PATRIMOINE'],
  };

  // 2. Find or create master spreadsheet inside 05_MASTER_DATABASE
  let spreadsheetId = preferredSpreadsheetId;
  let spreadsheetUrl = spreadsheetId ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}` : '';

  if (!spreadsheetId) {
    const inMaster = await findDriveItem(
      accessToken,
      SPREADSHEET_NAME,
      'application/vnd.google-apps.spreadsheet',
      subfolderMap['05_MASTER_DATABASE']
    );
    const anywhere = inMaster || (await findDriveItem(accessToken, SPREADSHEET_NAME, 'application/vnd.google-apps.spreadsheet'));
    if (anywhere) {
      spreadsheetId = anywhere.id;
      spreadsheetUrl = anywhere.webViewLink || `https://docs.google.com/spreadsheets/d/${anywhere.id}`;
    } else {
      const created = await googleFetch<{ spreadsheetId: string; spreadsheetUrl: string }>(
        'https://sheets.googleapis.com/v4/spreadsheets',
        accessToken,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            properties: { title: SPREADSHEET_NAME, locale: 'fr_FR' },
            sheets: Object.keys(TAB_HEADERS).map((title) => ({
              properties: { title, gridProperties: { frozenRowCount: 1 } },
            })),
          }),
        }
      );
      spreadsheetId = created.spreadsheetId;
      spreadsheetUrl = created.spreadsheetUrl;

      // Move spreadsheet into 05_MASTER_DATABASE
      const fileMeta = await googleFetch<{ parents?: string[] }>(
        `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?fields=parents&supportsAllDrives=true`,
        accessToken
      );
      const previousParents = (fileMeta.parents || []).join(',');
      await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?addParents=${subfolderMap['05_MASTER_DATABASE']}${previousParents ? `&removeParents=${previousParents}` : ''}&supportsAllDrives=true`,
        accessToken,
        { method: 'PATCH' }
      );
    }
  }

  // 3. Verify all 6 tabs and headers exist
  let meta: {
    spreadsheetUrl?: string;
    sheets: Array<{ properties: { sheetId: number; title: string } }>;
  };
  try {
    meta = await googleFetch<{
      spreadsheetUrl?: string;
      sheets: Array<{ properties: { sheetId: number; title: string } }>;
    }>(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetUrl,sheets.properties`, accessToken);
  } catch (err) {
    if (preferredSpreadsheetId) {
      throw new HttpError(
        403,
        `Tableur Google Sheets partagé introuvable ou inaccessible pour ${user.email}. Vérifiez que l'administrateur a bien partagé le fichier Google Sheets en mode Éditeur avec ce compte.`
      );
    }
    throw err;
  }

  if (meta.spreadsheetUrl) spreadsheetUrl = meta.spreadsheetUrl;
  const existingTitles = new Set(meta.sheets.map((s) => s.properties.title));
  const missingTabs = (Object.keys(TAB_HEADERS) as Array<keyof typeof TAB_HEADERS>).filter(
    (t) => !existingTitles.has(t)
  );

  if (missingTabs.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
          })),
        }),
      }
    );
  }

  // Ensure headers on row 1 of every tab
  const rangeQuery = (Object.keys(TAB_HEADERS) as Array<keyof typeof TAB_HEADERS>)
    .map((t) => `ranges=${encodeURIComponent(`${t}!A1:AZ1`)}`)
    .join('&');
  const headerBatch = await googleFetch<{
    valueRanges: Array<{ range: string; values?: string[][] }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${rangeQuery}`, accessToken);

  const updates: Array<{ range: string; values: string[][] }> = [];
  (Object.keys(TAB_HEADERS) as Array<keyof typeof TAB_HEADERS>).forEach((tab, idx) => {
    const existingRow = headerBatch.valueRanges[idx]?.values?.[0] || [];
    if (existingRow.length === 0 || (tab === 'EMPLOYES' && existingRow.length < TAB_HEADERS.EMPLOYES.length)) {
      updates.push({ range: `${tab}!A1`, values: [[...TAB_HEADERS[tab]]] });
    }
  });

  if (updates.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data: updates }),
      }
    );
  }

  // Seed default BRANCHES, PARAMETRES, and first ADMINISTRATEUR if empty
  const seedCheck = await googleFetch<{
    valueRanges: Array<{ values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?ranges=${encodeURIComponent('BRANCHES!A2:E10')}&ranges=${encodeURIComponent('EMPLOYES!A2:G10')}&ranges=${encodeURIComponent('PARAMETRES!A2:D20')}`,
    accessToken
  );

  const branchesRows = seedCheck.valueRanges[0]?.values || [];
  const employeesRows = seedCheck.valueRanges[1]?.values || [];
  const paramsRows = seedCheck.valueRanges[2]?.values || [];

  if (branchesRows.length === 0) {
    const rows = (Object.keys(BRANCH_CONFIG) as BranchName[]).map((name) => {
      const b = BRANCH_CONFIG[name];
      return [b.id, name, b.code, b.description, 'Actif'];
    });
    await appendRows(accessToken, spreadsheetId, 'BRANCHES', rows);
  }

  if (employeesRows.length === 0) {
    await appendRows(accessToken, spreadsheetId, 'EMPLOYES', [
      ['EMP-0001', user.name, user.email, '', 'ADMINISTRATEUR', 'TOUTES', 'Actif'],
    ]);
    await appendLog(accessToken, spreadsheetId, user.email, 'INITIALISATION', 'SYSTEME', spreadsheetId, 'Création de la base maître et du compte Administrateur principal.');
  }

  if (paramsRows.length === 0) {
    const today = formatDateFR();
    await appendRows(accessToken, spreadsheetId, 'PARAMETRES', [
      ['VILLES', 'Villes desservies', JSON.stringify(['Douala', 'Yaoundé', 'Kribi', 'Bafoussam', 'Limbé', 'Abidjan', 'Dakar']), today],
      ['PAYS', 'Pays d’opération', JSON.stringify(['Cameroun', 'Côte d’Ivoire', 'Sénégal', 'Gabon']), today],
      ['EQUIPEMENTS', 'Équipements standards', JSON.stringify(['Climatisation', 'Wi-Fi Fibre', 'Groupe électrogène', 'Forage / Château d’eau', 'Sécurité 24h/24', 'Ascenseur', 'Piscine', 'Jardin', 'Terrasse', 'Caméras de surveillance', 'Cuisine équipée', 'Parking couvert']), today],
      ['DEVISES', 'Devises', JSON.stringify(['FCFA']), today],
    ]);
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    rootFolderId,
    rootFolderUrl,
    branchFolderIds,
  };
}

export async function appendRows(
  accessToken: string,
  spreadsheetId: string,
  tab: keyof typeof TAB_HEADERS,
  rows: Array<Array<string | number>>
): Promise<void> {
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${tab}!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: rows }),
    }
  );
}

export async function appendLog(
  accessToken: string,
  spreadsheetId: string,
  userEmail: string,
  action: string,
  tableName: AuditLogRecord['TABLE_NAME'],
  recordId: string,
  details: string
): Promise<void> {
  const logId = `LOG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  await appendRows(accessToken, spreadsheetId, 'HISTORIQUE', [
    [logId, userEmail, action, tableName, recordId, formatDateTimeFR(), details],
  ]);
}

function parseJsonSafe<T>(val: string | undefined, fallback: T): T {
  if (!val) return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

function toNumberOrNull(val: string | undefined): number | null {
  if (val === undefined || val === null || val === '') return null;
  const cleaned = String(val).replace(/\s/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function mapRowsToObjects<T extends Record<string, string>>(values: string[][] | undefined): T[] {
  if (!values || values.length <= 1) return [];
  const headers = values[0];
  return values.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = row[i] !== undefined ? String(row[i]) : '';
    });
    return obj as T;
  });
}

export async function readAllSheets(accessToken: string, spreadsheetId: string) {
  const tabs: Array<keyof typeof TAB_HEADERS> = [
    'BIENS',
    'IMMEUBLES',
    'EMPLOYES',
    'BRANCHES',
    'HISTORIQUE',
    'PARAMETRES',
  ];
  const ranges = tabs.map((t) => `ranges=${encodeURIComponent(`${t}!A1:AZ5000`)}`).join('&');
  const res = await googleFetch<{
    valueRanges: Array<{ values?: string[][] }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${ranges}`, accessToken);

  const rawBiens = mapRowsToObjects(res.valueRanges[0]?.values);
  const rawImmeubles = mapRowsToObjects(res.valueRanges[1]?.values);
  const rawEmployes = mapRowsToObjects(res.valueRanges[2]?.values);
  const rawBranches = mapRowsToObjects(res.valueRanges[3]?.values);
  const rawHistorique = mapRowsToObjects(res.valueRanges[4]?.values);
  const rawParametres = mapRowsToObjects(res.valueRanges[5]?.values);

  const biens: PropertyRecord[] = rawBiens
    .filter((r) => r.ID_BIEN)
    .map((r) => ({
      ID_BIEN: r.ID_BIEN,
      REFERENCE: r.REFERENCE || r.ID_BIEN,
      NOM_BIEN: r.NOM_BIEN,
      BRANCHE: r.BRANCHE as BranchName,
      CATEGORIE: r.CATEGORIE as PropertyRecord['CATEGORIE'],
      TYPE_TRANSACTION: r.TYPE_TRANSACTION as PropertyRecord['TYPE_TRANSACTION'],
      PAYS: r.PAYS || 'Cameroun',
      VILLE: r.VILLE,
      QUARTIER: r.QUARTIER,
      ADRESSE: r.ADRESSE,
      COORDONNEES_GPS: r.COORDONNEES_GPS || '',
      PRIX_VENTE: toNumberOrNull(r.PRIX_VENTE),
      LOYER_MENSUEL: toNumberOrNull(r.LOYER_MENSUEL),
      PRIX_JOURNALIER: toNumberOrNull(r.PRIX_JOURNALIER),
      CAUTION: toNumberOrNull(r.CAUTION),
      AVANCE: toNumberOrNull(r.AVANCE),
      COMMISSION: toNumberOrNull(r.COMMISSION),
      DEVISE: r.DEVISE || 'FCFA',
      SUPERFICIE: toNumberOrNull(r.SUPERFICIE),
      CHAMBRES: toNumberOrNull(r.CHAMBRES),
      SALLES_BAIN: toNumberOrNull(r.SALLES_BAIN),
      ETAGES: toNumberOrNull(r.ETAGES),
      CUISINES: toNumberOrNull(r.CUISINES),
      MEUBLE: r.MEUBLE === 'Oui' ? 'Oui' : 'Non',
      PARKING: r.PARKING === 'Oui' ? 'Oui' : 'Non',
      EQUIPEMENTS: parseJsonSafe<string[]>(r.EQUIPEMENTS, r.EQUIPEMENTS ? r.EQUIPEMENTS.split(',').map((s) => s.trim()).filter(Boolean) : []),
      DESCRIPTION: r.DESCRIPTION,
      PROPRIETAIRE: r.PROPRIETAIRE,
      TELEPHONE_PROPRIETAIRE: r.TELEPHONE_PROPRIETAIRE,
      EMAIL_PROPRIETAIRE: r.EMAIL_PROPRIETAIRE || '',
      TYPE_PROPRIETE: (r.TYPE_PROPRIETE as PropertyRecord['TYPE_PROPRIETE']) || 'Mandat de gestion',
      CONDITIONS_GESTION: r.CONDITIONS_GESTION || '',
      BUILDING_ID: r.BUILDING_ID || '',
      STATUT: (r.STATUT as AvailabilityStatus) || 'Disponible',
      STATUT_PUBLICATION: (r.STATUT_PUBLICATION as PublicationStatus) || 'Brouillon',
      RESPONSABLE: r.RESPONSABLE,
      IMAGE_PRINCIPALE: r.IMAGE_PRINCIPALE || '',
      GALERIE_PHOTOS: parseJsonSafe<DriveMediaItem[]>(r.GALERIE_PHOTOS, []),
      VIDEOS: parseJsonSafe<DriveMediaItem[]>(r.VIDEOS, []),
      DOCUMENTS: parseJsonSafe<DriveMediaItem[]>(r.DOCUMENTS, []),
      DOSSIER_DRIVE_ID: r.DOSSIER_DRIVE_ID,
      LIEN_DOSSIER_DRIVE: r.LIEN_DOSSIER_DRIVE || (r.DOSSIER_DRIVE_ID ? `https://drive.google.com/drive/folders/${r.DOSSIER_DRIVE_ID}` : ''),
      DATE_CREATION: r.DATE_CREATION,
      DERNIERE_MODIFICATION: r.DERNIERE_MODIFICATION,
      COMMENTAIRES_INTERNES: r.COMMENTAIRES_INTERNES || '',
      CHAMPS_SPECIFIQUES: parseJsonSafe(r.CHAMPS_SPECIFIQUES, {}),
    }));

  const immeubles: BuildingRecord[] = rawImmeubles
    .filter((r) => r.BUILDING_ID)
    .map((r) => ({
      BUILDING_ID: r.BUILDING_ID,
      NOM_IMMEUBLE: r.NOM_IMMEUBLE,
      VILLE: r.VILLE,
      QUARTIER: r.QUARTIER,
      ADRESSE: r.ADRESSE,
      PROPRIETAIRE: r.PROPRIETAIRE,
      NOMBRE_ETAGES: Number(r.NOMBRE_ETAGES || 0),
      NOMBRE_UNITES: Number(r.NOMBRE_UNITES || 0),
      DESCRIPTION: r.DESCRIPTION,
      STATUT: (r.STATUT as BuildingRecord['STATUT']) || 'Actif',
      DOSSIER_DRIVE_ID: r.DOSSIER_DRIVE_ID,
      LIEN_DOSSIER_DRIVE: r.LIEN_DOSSIER_DRIVE || (r.DOSSIER_DRIVE_ID ? `https://drive.google.com/drive/folders/${r.DOSSIER_DRIVE_ID}` : ''),
      PHOTOS: parseJsonSafe<DriveMediaItem[]>(r.PHOTOS, []),
      DATE_CREATION: r.DATE_CREATION,
    }));

  const passwordHashes: Record<string, string> = {};
  const employes: EmployeeRecord[] = rawEmployes
    .filter((r) => r.EMPLOYEE_ID && r.EMAIL)
    .map((r) => {
      const email = r.EMAIL.toLowerCase().trim();
      const hash = (r.MOT_DE_PASSE_HASH || '').trim();
      if (hash) {
        passwordHashes[email] = hash;
      }
      return {
        EMPLOYEE_ID: r.EMPLOYEE_ID,
        NOM: r.NOM,
        EMAIL: email,
        TELEPHONE: r.TELEPHONE,
        ROLE: r.ROLE as EmployeeRole,
        BRANCHE: (r.BRANCHE || 'TOUTES') as EmployeeRecord['BRANCHE'],
        STATUT: (r.STATUT as EmployeeRecord['STATUT']) || 'Actif',
        HAS_PASSWORD: Boolean(hash),
      };
    });

  const branches: BranchSheetRecord[] = rawBranches
    .filter((r) => r.BRANCH_ID)
    .map((r) => ({
      BRANCH_ID: r.BRANCH_ID,
      BRANCH_NAME: r.BRANCH_NAME as BranchName,
      BRANCH_CODE: r.BRANCH_CODE as BranchCode,
      DESCRIPTION: r.DESCRIPTION,
      STATUS: (r.STATUS as 'Actif' | 'Inactif') || 'Actif',
    }));

  const historique: AuditLogRecord[] = rawHistorique
    .filter((r) => r.LOG_ID)
    .map((r) => ({
      LOG_ID: r.LOG_ID,
      USER_EMAIL: r.USER_EMAIL,
      ACTION: r.ACTION,
      TABLE_NAME: r.TABLE_NAME as AuditLogRecord['TABLE_NAME'],
      RECORD_ID: r.RECORD_ID,
      DATE_ACTION: r.DATE_ACTION,
      DETAILS: r.DETAILS,
    }))
    .reverse();

  const parametres: SystemParameterRecord[] = rawParametres
    .filter((r) => r.PARAM_KEY)
    .map((r) => ({
      PARAM_KEY: r.PARAM_KEY,
      PARAM_LABEL: r.PARAM_LABEL,
      PARAM_VALUES: parseJsonSafe<string[]>(r.PARAM_VALUES, []),
      UPDATED_AT: r.UPDATED_AT,
    }));

  return { biens, immeubles, employes, branches, historique, parametres, passwordHashes };
}

export function authorizeEmployee(employes: EmployeeRecord[], email: string): EmployeeRecord {
  const emp = employes.find((e) => e.EMAIL.toLowerCase() === email.toLowerCase());
  if (!emp) {
    throw new HttpError(
      403,
      `Le compte ${email} n'est pas enregistré dans l'onglet EMPLOYES. Demandez à un administrateur KEDIMAX de vous ajouter.`,
      'EMPLOYEE_NOT_FOUND'
    );
  }
  if (emp.STATUT !== 'Actif') {
    throw new HttpError(403, `Le compte ${email} est actuellement inactif.`, 'EMPLOYEE_INACTIVE');
  }
  return emp;
}

export function filterDataForRole(
  user: EmployeeRecord,
  data: Awaited<ReturnType<typeof readAllSheets>>,
  config: WorkspaceConfig
): BootstrapPayload {
  let biens = data.biens;
  let immeubles = data.immeubles;
  let employes = data.employes;
  let historique = data.historique;

  if (user.ROLE === 'CHEF_BRANCHE') {
    if (user.BRANCHE !== 'TOUTES') {
      biens = biens.filter((b) => b.BRANCHE === user.BRANCHE);
      historique = historique.filter(
        (h) => h.USER_EMAIL.toLowerCase() === user.EMAIL.toLowerCase() || biens.some((b) => b.ID_BIEN === h.RECORD_ID)
      );
      employes = employes.filter((e) => e.EMAIL === user.EMAIL || e.BRANCHE === user.BRANCHE);
    }
  } else if (user.ROLE === 'EMPLOYE') {
    if (user.BRANCHE !== 'TOUTES') {
      biens = biens.filter((b) => b.BRANCHE === user.BRANCHE);
      historique = historique.filter(
        (h) => h.USER_EMAIL.toLowerCase() === user.EMAIL.toLowerCase() || biens.some((b) => b.ID_BIEN === h.RECORD_ID)
      );
    }
    employes = [user];
  } else if (user.ROLE === 'COMMUNICATION') {
    biens = biens
      .filter((b) => {
        const branchOk = user.BRANCHE === 'TOUTES' || b.BRANCHE === user.BRANCHE;
        const pubOk = b.STATUT_PUBLICATION === 'Approuvé' || b.STATUT_PUBLICATION === 'Publié';
        return branchOk && pubOk;
      })
      .map((b) => ({
        ...b,
        PROPRIETAIRE: 'Confidentiel (accès restreint)',
        TELEPHONE_PROPRIETAIRE: 'Confidentiel',
        EMAIL_PROPRIETAIRE: 'Confidentiel',
        CONDITIONS_GESTION: 'Confidentiel',
        COMMISSION: null,
        CAUTION: null,
        AVANCE: null,
        COMMENTAIRES_INTERNES: '',
        _redactedSensitive: true,
      }));
    employes = [user];
    historique = historique.filter((h) => h.TABLE_NAME === 'BIENS' && biens.some((b) => b.ID_BIEN === h.RECORD_ID));
  }

  return {
    currentUser: user,
    config,
    biens,
    immeubles,
    employes,
    branches: data.branches,
    historique,
    parametres: data.parametres,
  };
}

export function serializePropertyRow(p: PropertyRecord): Array<string | number> {
  return [
    p.ID_BIEN,
    p.REFERENCE,
    p.NOM_BIEN,
    p.BRANCHE,
    p.CATEGORIE,
    p.TYPE_TRANSACTION,
    p.PAYS,
    p.VILLE,
    p.QUARTIER,
    p.ADRESSE,
    p.PRIX_VENTE ?? '',
    p.LOYER_MENSUEL ?? '',
    p.PRIX_JOURNALIER ?? '',
    p.SUPERFICIE ?? '',
    p.CHAMBRES ?? '',
    p.SALLES_BAIN ?? '',
    p.MEUBLE,
    JSON.stringify(p.EQUIPEMENTS || []),
    p.DESCRIPTION,
    p.PROPRIETAIRE,
    p.TELEPHONE_PROPRIETAIRE,
    p.BUILDING_ID || '',
    p.STATUT,
    p.STATUT_PUBLICATION,
    p.RESPONSABLE,
    p.IMAGE_PRINCIPALE || '',
    p.DOSSIER_DRIVE_ID,
    p.DATE_CREATION,
    p.DERNIERE_MODIFICATION,
    p.COORDONNEES_GPS || '',
    p.CAUTION ?? '',
    p.AVANCE ?? '',
    p.COMMISSION ?? '',
    p.DEVISE || 'FCFA',
    p.ETAGES ?? '',
    p.CUISINES ?? '',
    p.PARKING || 'Non',
    p.EMAIL_PROPRIETAIRE || '',
    p.TYPE_PROPRIETE || 'Mandat de gestion',
    p.CONDITIONS_GESTION || '',
    JSON.stringify(p.GALERIE_PHOTOS || []),
    JSON.stringify(p.VIDEOS || []),
    JSON.stringify(p.DOCUMENTS || []),
    p.LIEN_DOSSIER_DRIVE || '',
    p.COMMENTAIRES_INTERNES || '',
    JSON.stringify(p.CHAMPS_SPECIFIQUES || {}),
  ];
}

export function serializeBuildingRow(b: BuildingRecord): Array<string | number> {
  return [
    b.BUILDING_ID,
    b.NOM_IMMEUBLE,
    b.VILLE,
    b.QUARTIER,
    b.ADRESSE,
    b.PROPRIETAIRE,
    b.NOMBRE_ETAGES,
    b.NOMBRE_UNITES,
    b.DESCRIPTION,
    b.STATUT,
    b.DOSSIER_DRIVE_ID,
    b.DATE_CREATION,
    JSON.stringify(b.PHOTOS || []),
    b.LIEN_DOSSIER_DRIVE || '',
  ];
}

export async function findRowIndexById(
  accessToken: string,
  spreadsheetId: string,
  tab: keyof typeof TAB_HEADERS,
  recordId: string
): Promise<number> {
  const res = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${tab}!A1:A5000`)}`,
    accessToken
  );
  const col = res.values || [];
  for (let i = 1; i < col.length; i++) {
    if (col[i]?.[0] === recordId) {
      return i + 1; // 1-indexed sheet row
    }
  }
  return -1;
}

export async function updateSheetRow(
  accessToken: string,
  spreadsheetId: string,
  tab: keyof typeof TAB_HEADERS,
  rowIndex1Based: number,
  values: Array<string | number>
): Promise<void> {
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${tab}!A${rowIndex1Based}`)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [values] }),
    }
  );
}

export async function deleteSheetRow(
  accessToken: string,
  spreadsheetId: string,
  tab: keyof typeof TAB_HEADERS,
  rowIndex1Based: number
): Promise<void> {
  const meta = await googleFetch<{
    sheets: Array<{ properties: { sheetId: number; title: string } }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`, accessToken);

  const sheet = meta.sheets.find((s) => s.properties.title === tab);
  if (!sheet) throw new HttpError(404, `Onglet ${tab} introuvable.`);

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheet.properties.sheetId,
                dimension: 'ROWS',
                startIndex: rowIndex1Based - 1,
                endIndex: rowIndex1Based,
              },
            },
          },
        ],
      }),
    }
  );
}

export async function uploadFileToDriveFolder(
  accessToken: string,
  parentFolderId: string,
  category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS',
  fileName: string,
  mimeType: string,
  base64Content: string
): Promise<DriveMediaItem> {
  const subFolder = await ensureFolder(accessToken, category, parentFolderId);
  const boundary = `kedimax_${crypto.randomBytes(8).toString('hex')}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [subFolder.id],
  });

  const fileBuffer = Buffer.from(base64Content, 'base64');
  const maxBytes =
    category === 'PHOTOS'
      ? 10 * 1024 * 1024
      : category === 'VIDEOS'
      ? 25 * 1024 * 1024
      : 15 * 1024 * 1024;
  if (fileBuffer.byteLength > maxBytes) {
    throw new HttpError(400, `Fichier trop volumineux (${Math.round(fileBuffer.byteLength / 1048576)} Mo).`);
  }

  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf-8'
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf-8');
  const multipartBody = Buffer.concat([preamble, fileBuffer, epilogue]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,thumbnailLink,size&supportsAllDrives=true',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    if (errText.includes('storageQuotaExceeded')) {
      throw new HttpError(
        403,
        "Quota Drive du compte de service insuffisant (0 Go sur « Mon Drive »). Placez le dossier racine KEDIMAX dans un « Drive partagé » (Shared Drive) Google Workspace et ajoutez le compte de service comme Gestionnaire de contenu."
      );
    }
    throw new HttpError(502, `Échec du téléversement vers Google Drive : ${errText}`);
  }

  const uploaded = (await res.json()) as {
    id: string;
    name: string;
    mimeType: string;
    webViewLink?: string;
    thumbnailLink?: string;
    size?: string;
  };

  return {
    id: uploaded.id,
    name: uploaded.name,
    mimeType: uploaded.mimeType,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    thumbnailLink: uploaded.thumbnailLink,
    size: uploaded.size ? Number(uploaded.size) : fileBuffer.byteLength,
    category,
  };
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  await googleFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

export function getBranchCode(branch: BranchName): BranchCode {
  const cfg = BRANCH_CONFIG[branch];
  if (!cfg) throw new HttpError(400, `Branche inconnue : ${branch}`);
  return cfg.code;
}

export function getBranchFolderId(config: WorkspaceConfig, branch: BranchName): string {
  const code = getBranchCode(branch);
  return config.branchFolderIds[code];
}

export function formatTodayFR(): string {
  return formatDateFR();
}

export function formatNowFR(): string {
  return formatDateTimeFR();
}
