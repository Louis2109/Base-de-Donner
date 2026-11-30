/**
 * KEDIMAX PROPERTY MANAGEMENT SYSTEM (KPMS) — Google Apps Script API Layer
 *
 * Déploiement recommandé :
 * 1. Copier ce fichier dans script.google.com (projet lié ou autonome).
 * 2. Exécuter `initKedimaxDatabase()` une première fois pour créer l'arborescence Drive
 *    et le tableur maître `KEDIMAX PROPERTY DATABASE`.
 * 3. Déployer en tant qu'Application Web (Web App) :
 *    - Exécuter en tant que : Moi (compte administrateur Google Workspace)
 *    - Qui a accès : Toute personne disposant d'un compte Google (ou utilisateurs de l'organisation)
 * 4. SÉCURITÉ : Les appels doivent transmettre un jeton OAuth Google (`accessToken`) vérifié
 *    côté serveur via `oauth2.googleapis.com/tokeninfo` afin d'identifier formellement
 *    l'employé dans l'onglet `EMPLOYES` avant toute lecture ou écriture.
 */

const ROOT_FOLDER_NAME = 'KEDIMAX PROPERTY DATABASE';
const SPREADSHEET_NAME = 'KEDIMAX PROPERTY DATABASE';

const BRANCH_MAP = {
  'KEDIMAX ESPACE COMMERCIAL': { code: 'COM', folder: '01_COMMERCIAL', id: 'BR-COM' },
  'KEDIMAX STAY': { code: 'STAY', folder: '02_STAY', id: 'BR-STAY' },
  'KEDIMAX PRESTIGE': { code: 'PRE', folder: '03_PRESTIGE', id: 'BR-PRE' },
  'KEDIMAX PATRIMOINE': { code: 'PAT', folder: '04_PATRIMOINE', id: 'BR-PAT' },
};

const TABS = {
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
    'LIEN_DOSSIER_DRIVE', 'COMMENTAIRES_INTERNES', 'CHAMPS_SPECIFIQUES'
  ],
  IMMEUBLES: [
    'BUILDING_ID', 'NOM_IMMEUBLE', 'VILLE', 'QUARTIER', 'ADRESSE',
    'PROPRIETAIRE', 'NOMBRE_ETAGES', 'NOMBRE_UNITES', 'DESCRIPTION',
    'STATUT', 'DOSSIER_DRIVE_ID', 'DATE_CREATION', 'PHOTOS', 'LIEN_DOSSIER_DRIVE'
  ],
  EMPLOYES: ['EMPLOYEE_ID', 'NOM', 'EMAIL', 'TELEPHONE', 'ROLE', 'BRANCHE', 'STATUT'],
  BRANCHES: ['BRANCH_ID', 'BRANCH_NAME', 'BRANCH_CODE', 'DESCRIPTION', 'STATUS'],
  HISTORIQUE: ['LOG_ID', 'USER_EMAIL', 'ACTION', 'TABLE_NAME', 'RECORD_ID', 'DATE_ACTION', 'DETAILS'],
  PARAMETRES: ['PARAM_KEY', 'PARAM_LABEL', 'PARAM_VALUES', 'UPDATED_AT']
};

function jsonResponse(payload, statusCode) {
  return ContentService
    .createTextOutput(JSON.stringify(Object.assign({ ok: statusCode < 400 }, payload)))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatDateFR_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone() || 'Africa/Douala', 'dd/MM/yyyy');
}

function formatDateTimeFR_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone() || 'Africa/Douala', 'dd/MM/yyyy HH:mm');
}

/**
 * Vérification stricte du jeton Google côté serveur.
 * Remplace la limitation de `Session.getActiveUser()` en déploiement Web App externe.
 */
function authenticateRequest_(accessToken) {
  if (!accessToken) {
    throw new Error('Authentification Google requise (jeton manquant).');
  }
  const resp = UrlFetchApp.fetch(
    'https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=' + encodeURIComponent(accessToken),
    { muteHttpExceptions: true }
  );
  if (resp.getResponseCode() !== 200) {
    throw new Error('Jeton Google invalide ou expiré.');
  }
  const info = JSON.parse(resp.getContentText());
  if (!info.email || info.email_verified !== 'true') {
    throw new Error('Adresse e-mail Google non vérifiée.');
  }
  return info.email.toLowerCase();
}

function getOrCreateFolder_(parent, name) {
  const iter = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function initKedimaxDatabase(adminEmail) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rootFolder = getOrCreateFolder_(null, ROOT_FOLDER_NAME);
    const subfolders = [
      '01_COMMERCIAL',
      '02_STAY',
      '03_PRESTIGE',
      '04_PATRIMOINE',
      '05_MASTER_DATABASE',
      '06_EMPLOYEES',
      '07_ARCHIVES',
    ];
    const folderIds = {};
    subfolders.forEach(function (name) {
      folderIds[name] = getOrCreateFolder_(rootFolder, name).getId();
    });

    const masterFolder = DriveApp.getFolderById(folderIds['05_MASTER_DATABASE']);
    const files = masterFolder.getFilesByName(SPREADSHEET_NAME);
    let ss;
    if (files.hasNext()) {
      ss = SpreadsheetApp.openById(files.next().getId());
    } else {
      ss = SpreadsheetApp.create(SPREADSHEET_NAME);
      const ssFile = DriveApp.getFileById(ss.getId());
      masterFolder.addFile(ssFile);
      DriveApp.getRootFolder().removeFile(ssFile);
    }

    Object.keys(TABS).forEach(function (tabName) {
      let sheet = ss.getSheetByName(tabName);
      if (!sheet) {
        sheet = ss.insertSheet(tabName);
      }
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(TABS[tabName]);
        sheet.setFrozenRows(1);
      }
    });

    const defaultSheet = ss.getSheetByName('Sheet1') || ss.getSheetByName('Feuille 1');
    if (defaultSheet && ss.getSheets().length > 1) {
      ss.deleteSheet(defaultSheet);
    }

    const branchSheet = ss.getSheetByName('BRANCHES');
    if (branchSheet.getLastRow() <= 1) {
      Object.keys(BRANCH_MAP).forEach(function (name) {
        const b = BRANCH_MAP[name];
        branchSheet.appendRow([b.id, name, b.code, 'Branche ' + name, 'Actif']);
      });
    }

    const empSheet = ss.getSheetByName('EMPLOYES');
    if (empSheet.getLastRow() <= 1 && adminEmail) {
      empSheet.appendRow(['EMP-0001', 'Administrateur Principal', adminEmail, '', 'ADMINISTRATEUR', 'TOUTES', 'Actif']);
    }

    PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
    PropertiesService.getScriptProperties().setProperty('ROOT_FOLDER_ID', rootFolder.getId());
    return { spreadsheetId: ss.getId(), rootFolderId: rootFolder.getId() };
  } finally {
    lock.releaseLock();
  }
}

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Base de données non initialisée.');
  return SpreadsheetApp.openById(id);
}

function readSheetObjects_(ss, tabName) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  return data.slice(1).map(function (row) {
    const obj = {};
    headers.forEach(function (h, i) { obj[h] = row[i]; });
    return obj;
  });
}

function getAuthorizedEmployee_(ss, email) {
  const employees = readSheetObjects_(ss, 'EMPLOYES');
  const match = employees.find(function (e) {
    return String(e.EMAIL || '').toLowerCase() === email && e.STATUT === 'Actif';
  });
  if (!match) {
    throw new Error('Accès refusé : utilisateur non enregistré ou inactif (' + email + ').');
  }
  return match;
}

function appendLog_(ss, userEmail, action, tableName, recordId, details) {
  const sheet = ss.getSheetByName('HISTORIQUE');
  const logId = 'LOG-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  sheet.appendRow([logId, userEmail, action, tableName, recordId, formatDateTimeFR_(new Date()), details]);
}

function doGet(e) {
  try {
    const token = e && e.parameter ? e.parameter.accessToken : '';
    const email = authenticateRequest_(token);
    const ss = getSpreadsheet_();
    const user = getAuthorizedEmployee_(ss, email);
    let biens = readSheetObjects_(ss, 'BIENS');

    // Filtrage serveur selon le rôle et la branche
    if (user.ROLE === 'CHEF_BRANCHE' || user.ROLE === 'EMPLOYE') {
      biens = biens.filter(function (b) { return b.BRANCHE === user.BRANCHE; });
    } else if (user.ROLE === 'COMMUNICATION') {
      biens = biens
        .filter(function (b) {
          const allowedBranch = user.BRANCHE === 'TOUTES' || b.BRANCHE === user.BRANCHE;
          return allowedBranch && (b.STATUT_PUBLICATION === 'Approuvé' || b.STATUT_PUBLICATION === 'Publié');
        })
        .map(function (b) {
          return Object.assign({}, b, {
            PROPRIETAIRE: 'Confidentiel',
            TELEPHONE_PROPRIETAIRE: 'Confidentiel',
            EMAIL_PROPRIETAIRE: 'Confidentiel',
            CONDITIONS_GESTION: 'Confidentiel',
            COMMISSION: '',
            CAUTION: '',
            AVANCE: ''
          });
        });
    }

    return jsonResponse({
      currentUser: user,
      biens: biens,
      immeubles: readSheetObjects_(ss, 'IMMEUBLES'),
      employes: user.ROLE === 'ADMINISTRATEUR' || user.ROLE === 'DIRECTION' ? readSheetObjects_(ss, 'EMPLOYES') : [user],
      branches: readSheetObjects_(ss, 'BRANCHES'),
      historique: readSheetObjects_(ss, 'HISTORIQUE'),
      parametres: readSheetObjects_(ss, 'PARAMETRES')
    }, 200);
  } catch (err) {
    return jsonResponse({ error: err.message }, 403);
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action;
    const email = authenticateRequest_(body.accessToken);

    if (action === 'initDatabase') {
      const result = initKedimaxDatabase(email);
      return jsonResponse(result, 200);
    }

    const ss = getSpreadsheet_();
    const user = getAuthorizedEmployee_(ss, email);

    if (action === 'createProperty') {
      if (user.ROLE === 'COMMUNICATION') throw new Error('Le rôle Communication ne peut pas créer de biens.');
      const payload = body.data || {};
      if ((user.ROLE === 'EMPLOYE' || user.ROLE === 'CHEF_BRANCHE') && payload.BRANCHE !== user.BRANCHE) {
        throw new Error('Vous ne pouvez enregistrer des biens que dans votre branche assignée.');
      }
      const branchInfo = BRANCH_MAP[payload.BRANCHE];
      if (!branchInfo) throw new Error('Branche invalide.');

      const existing = readSheetObjects_(ss, 'BIENS').filter(function (b) {
        return String(b.ID_BIEN || '').indexOf('KDX-' + branchInfo.code + '-') === 0;
      });
      let maxNum = 0;
      existing.forEach(function (b) {
        const parts = String(b.ID_BIEN).split('-');
        const num = parseInt(parts[2], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      });
      const idBien = 'KDX-' + branchInfo.code + '-' + String(maxNum + 1).padStart(4, '0');

      const rootId = PropertiesService.getScriptProperties().getProperty('ROOT_FOLDER_ID');
      const rootFolder = DriveApp.getFolderById(rootId);
      const branchFolder = getOrCreateFolder_(rootFolder, branchInfo.folder);
      const propFolder = getOrCreateFolder_(branchFolder, idBien);
      getOrCreateFolder_(propFolder, 'PHOTOS');
      getOrCreateFolder_(propFolder, 'VIDEOS');
      getOrCreateFolder_(propFolder, 'DOCUMENTS');

      const now = formatDateFR_(new Date());
      const rowValues = TABS.BIENS.map(function (col) {
        if (col === 'ID_BIEN') return idBien;
        if (col === 'REFERENCE') return payload.REFERENCE || idBien;
        if (col === 'DOSSIER_DRIVE_ID') return propFolder.getId();
        if (col === 'LIEN_DOSSIER_DRIVE') return propFolder.getUrl();
        if (col === 'DATE_CREATION') return now;
        if (col === 'DERNIERE_MODIFICATION') return now;
        if (col === 'RESPONSABLE') return payload.RESPONSABLE || user.NOM;
        const v = payload[col];
        return Array.isArray(v) || (v && typeof v === 'object') ? JSON.stringify(v) : (v !== undefined && v !== null ? v : '');
      });

      ss.getSheetByName('BIENS').appendRow(rowValues);
      appendLog_(ss, email, 'CREATION', 'BIENS', idBien, 'Création du bien ' + (payload.NOM_BIEN || idBien));
      return jsonResponse({ ID_BIEN: idBien, DOSSIER_DRIVE_ID: propFolder.getId() }, 200);
    }

    if (action === 'uploadMedia') {
      const folder = DriveApp.getFolderById(body.propertyFolderId);
      const targetSub = getOrCreateFolder_(folder, body.category || 'PHOTOS');
      const decoded = Utilities.base64Decode(body.base64Content);
      const blob = Utilities.newBlob(decoded, body.mimeType, body.fileName);
      const file = targetSub.createFile(blob);
      return jsonResponse({
        id: file.getId(),
        name: file.getName(),
        mimeType: file.getMimeType(),
        webViewLink: file.getUrl()
      }, 200);
    }

    throw new Error('Action non reconnue : ' + action);
  } catch (err) {
    return jsonResponse({ error: err.message }, 400);
  } finally {
    lock.releaseLock();
  }
}
