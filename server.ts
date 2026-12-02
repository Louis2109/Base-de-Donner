import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import type {
  AvailabilityStatus,
  BuildingRecord,
  EmployeeRecord,
  PropertyRecord,
  PublicationStatus,
} from './src/types/kpms.ts';
import {
  appendLog,
  appendRows,
  authorizeEmployee,
  deleteSheetRow,
  ensurePropertyDriveFolders,
  ensureWorkspaceInitialized,
  filterDataForRole,
  findRowIndexById,
  formatTodayFR,
  getBranchCode,
  getBranchFolderId,
  HttpError,
  readAllSheets,
  serializeBuildingRow,
  serializePropertyRow,
  trashDriveFile,
  updateSheetRow,
  uploadFileToDriveFolder,
  verifyGoogleAccessToken,
  withWorkspaceLock,
  type VerifiedGoogleUser,
} from './server/workspaceService.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthedRequest extends Request {
  accessToken?: string;
  googleUser?: VerifiedGoogleUser;
  spreadsheetId?: string;
  rootFolderId?: string;
}

function getBearerToken(req: Request): string {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    throw new HttpError(401, 'Jeton d’authentification Google manquant.');
  }
  const token = auth.slice(7).trim();
  if (!token) {
    throw new HttpError(401, 'Jeton d’authentification Google vide.');
  }
  return token;
}

async function requireGoogleAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const token = getBearerToken(req);
    const googleUser = await verifyGoogleAccessToken(token);
    req.accessToken = token;
    req.googleUser = googleUser;
    const sheetHeader = req.headers['x-spreadsheet-id'];
    const rootHeader = req.headers['x-root-folder-id'];
    const envSheetId = process.env.KEDIMAX_SPREADSHEET_ID?.trim();
    const envRootId = process.env.KEDIMAX_ROOT_FOLDER_ID?.trim();

    if (typeof sheetHeader === 'string' && /^[a-zA-Z0-9_-]{10,120}$/.test(sheetHeader)) {
      req.spreadsheetId = sheetHeader;
    } else if (envSheetId && /^[a-zA-Z0-9_-]{10,120}$/.test(envSheetId)) {
      req.spreadsheetId = envSheetId;
    }

    if (typeof rootHeader === 'string' && /^[a-zA-Z0-9_-]{10,120}$/.test(rootHeader)) {
      req.rootFolderId = rootHeader;
    } else if (envRootId && /^[a-zA-Z0-9_-]{10,120}$/.test(envRootId)) {
      req.rootFolderId = envRootId;
    }
    next();
  } catch (err) {
    next(err);
  }
}

async function getContext(req: AuthedRequest) {
  const accessToken = req.accessToken!;
  const googleUser = req.googleUser!;
  const config = await ensureWorkspaceInitialized(
    accessToken,
    googleUser,
    req.spreadsheetId,
    req.rootFolderId
  );
  const data = await readAllSheets(accessToken, config.spreadsheetId);
  const currentUser = authorizeEmployee(data.employes, googleUser.email);
  return { accessToken, googleUser, config, data, currentUser };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'KEDIMAX KPMS API' });
  });

  // Bootstrap: initialize/discover Sheet & Drive hierarchy, verify employee role, return filtered data
  app.get('/api/workspace/bootstrap', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { config, data, currentUser } = await withWorkspaceLock(
        `init:${req.googleUser!.email}`,
        () => getContext(req)
      );
      res.json(filterDataForRole(currentUser, data, config));
    } catch (err) {
      next(err);
    }
  });

  // Force verify/repair workspace tabs & Drive folders (Admin or initial setup)
  app.post('/api/system/init', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, googleUser } = req;
      const bodySheetId = typeof req.body?.spreadsheetId === 'string' ? req.body.spreadsheetId.trim() : undefined;
      const bodyRootId = typeof req.body?.rootFolderId === 'string' ? req.body.rootFolderId.trim() : undefined;

      if (bodySheetId && !/^[a-zA-Z0-9_-]{10,120}$/.test(bodySheetId)) {
        throw new HttpError(400, 'Identifiant de feuille Google Sheets invalide.');
      }
      if (bodyRootId && !/^[a-zA-Z0-9_-]{10,120}$/.test(bodyRootId)) {
        throw new HttpError(400, 'Identifiant de dossier Google Drive invalide.');
      }

      const config = await withWorkspaceLock(`init:${googleUser!.email}`, () =>
        ensureWorkspaceInitialized(accessToken!, googleUser!, bodySheetId || req.spreadsheetId, bodyRootId || req.rootFolderId)
      );
      const data = await readAllSheets(accessToken!, config.spreadsheetId);
      const currentUser = authorizeEmployee(data.employes, googleUser!.email);

      if (currentUser.ROLE !== 'ADMINISTRATEUR') {
        throw new HttpError(403, 'Seul un administrateur peut reconfigurer la base système.');
      }

      await appendLog(
        accessToken!,
        config.spreadsheetId,
        currentUser.EMAIL,
        'SYNCHRONISATION',
        'SYSTEME',
        config.spreadsheetId,
        'Vérification de la structure Google Sheets et des dossiers Google Drive.'
      );

      res.json(filterDataForRole(currentUser, data, config));
    } catch (err) {
      next(err);
    }
  });

  // Create property with atomic LockService-style ID generation & Drive folder creation
  app.post('/api/properties', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Le rôle Communication ne dispose pas des droits de création de biens.');
      }

      const input = req.body as Partial<PropertyRecord>;
      if (!input.NOM_BIEN || !input.BRANCHE || !input.CATEGORIE || !input.TYPE_TRANSACTION || !input.VILLE) {
        throw new HttpError(400, 'Champs obligatoires manquants (Nom, Branche, Catégorie, Transaction, Ville).');
      }

      if (
        (currentUser.ROLE === 'EMPLOYE' || currentUser.ROLE === 'CHEF_BRANCHE') &&
        currentUser.BRANCHE !== 'TOUTES' &&
        input.BRANCHE !== currentUser.BRANCHE
      ) {
        throw new HttpError(403, `Accès refusé : vous ne pouvez créer des biens que dans la branche ${currentUser.BRANCHE}.`);
      }

      // Employees cannot directly publish without approval
      let pubStatus: PublicationStatus = input.STATUT_PUBLICATION || 'Brouillon';
      if (currentUser.ROLE === 'EMPLOYE' && (pubStatus === 'Approuvé' || pubStatus === 'Publié')) {
        pubStatus = 'En attente de validation';
      }

      const created = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const branchCode = getBranchCode(input.BRANCHE!);
        const prefix = `KDX-${branchCode}-`;

        let maxSeq = 0;
        for (const b of fresh.biens) {
          if (b.ID_BIEN.startsWith(prefix)) {
            const n = Number.parseInt(b.ID_BIEN.slice(prefix.length), 10);
            if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
          }
        }
        const idBien = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
        const branchFolderId = getBranchFolderId(config, input.BRANCHE!);
        const driveFolder = await ensurePropertyDriveFolders(accessToken, branchFolderId, idBien);
        const today = formatTodayFR();

        const record: PropertyRecord = {
          ID_BIEN: idBien,
          REFERENCE: input.REFERENCE?.trim() || idBien,
          NOM_BIEN: input.NOM_BIEN!.trim(),
          BRANCHE: input.BRANCHE!,
          CATEGORIE: input.CATEGORIE!,
          TYPE_TRANSACTION: input.TYPE_TRANSACTION!,
          PAYS: input.PAYS?.trim() || 'Cameroun',
          VILLE: input.VILLE!.trim(),
          QUARTIER: input.QUARTIER?.trim() || '',
          ADRESSE: input.ADRESSE?.trim() || '',
          COORDONNEES_GPS: input.COORDONNEES_GPS?.trim() || '',
          PRIX_VENTE: input.PRIX_VENTE ?? null,
          LOYER_MENSUEL: input.LOYER_MENSUEL ?? null,
          PRIX_JOURNALIER: input.PRIX_JOURNALIER ?? null,
          CAUTION: input.CAUTION ?? null,
          AVANCE: input.AVANCE ?? null,
          COMMISSION: input.COMMISSION ?? null,
          DEVISE: 'FCFA',
          SUPERFICIE: input.SUPERFICIE ?? null,
          CHAMBRES: input.CHAMBRES ?? null,
          SALLES_BAIN: input.SALLES_BAIN ?? null,
          ETAGES: input.ETAGES ?? null,
          CUISINES: input.CUISINES ?? null,
          MEUBLE: input.MEUBLE === 'Oui' ? 'Oui' : 'Non',
          PARKING: input.PARKING === 'Oui' ? 'Oui' : 'Non',
          EQUIPEMENTS: Array.isArray(input.EQUIPEMENTS) ? input.EQUIPEMENTS : [],
          DESCRIPTION: input.DESCRIPTION?.trim() || '',
          PROPRIETAIRE: input.PROPRIETAIRE?.trim() || '',
          TELEPHONE_PROPRIETAIRE: input.TELEPHONE_PROPRIETAIRE?.trim() || '',
          EMAIL_PROPRIETAIRE: input.EMAIL_PROPRIETAIRE?.trim() || '',
          TYPE_PROPRIETE: input.TYPE_PROPRIETE || 'Mandat de gestion',
          CONDITIONS_GESTION: input.CONDITIONS_GESTION?.trim() || '',
          BUILDING_ID: input.BUILDING_ID || '',
          STATUT: input.STATUT || 'Disponible',
          STATUT_PUBLICATION: pubStatus,
          RESPONSABLE: input.RESPONSABLE?.trim() || currentUser.NOM,
          IMAGE_PRINCIPALE: input.IMAGE_PRINCIPALE || '',
          GALERIE_PHOTOS: input.GALERIE_PHOTOS || [],
          VIDEOS: input.VIDEOS || [],
          DOCUMENTS: input.DOCUMENTS || [],
          DOSSIER_DRIVE_ID: driveFolder.folderId,
          LIEN_DOSSIER_DRIVE: driveFolder.folderUrl,
          DATE_CREATION: today,
          DERNIERE_MODIFICATION: today,
          COMMENTAIRES_INTERNES: input.COMMENTAIRES_INTERNES?.trim() || '',
          CHAMPS_SPECIFIQUES: input.CHAMPS_SPECIFIQUES || {},
        };

        await appendRows(accessToken, config.spreadsheetId, 'BIENS', [serializePropertyRow(record)]);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'CRÉATION',
          'BIENS',
          record.ID_BIEN,
          `Création du bien « ${record.NOM_BIEN} » (${record.BRANCHE}) à ${record.VILLE}.`
        );
        return record;
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  // Update property
  app.put('/api/properties/:id', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Le rôle Communication ne peut pas modifier les fiches biens.');
      }

      const idBien = req.params.id;
      const input = req.body as Partial<PropertyRecord>;

      const updated = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.biens.find((b) => b.ID_BIEN === idBien);
        if (!existing) throw new HttpError(404, `Bien ${idBien} introuvable.`);

        if (
          (currentUser.ROLE === 'EMPLOYE' || currentUser.ROLE === 'CHEF_BRANCHE') &&
          currentUser.BRANCHE !== 'TOUTES' &&
          existing.BRANCHE !== currentUser.BRANCHE
        ) {
          throw new HttpError(403, 'Accès refusé pour un bien hors de votre branche.');
        }

        let nextPub = input.STATUT_PUBLICATION ?? existing.STATUT_PUBLICATION;
        if (
          currentUser.ROLE === 'EMPLOYE' &&
          (nextPub === 'Approuvé' || nextPub === 'Publié') &&
          existing.STATUT_PUBLICATION !== nextPub
        ) {
          throw new HttpError(403, 'Seuls la Direction, le Chef de branche ou un Administrateur peuvent approuver/publier.');
        }

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'BIENS', idBien);
        if (rowIndex === -1) throw new HttpError(404, `Ligne ${idBien} introuvable dans Google Sheets.`);

        const merged: PropertyRecord = {
          ...existing,
          ...input,
          ID_BIEN: existing.ID_BIEN,
          BRANCHE: existing.BRANCHE, // immutable prefix integrity
          DOSSIER_DRIVE_ID: existing.DOSSIER_DRIVE_ID,
          LIEN_DOSSIER_DRIVE: existing.LIEN_DOSSIER_DRIVE,
          DATE_CREATION: existing.DATE_CREATION,
          STATUT_PUBLICATION: nextPub,
          DERNIERE_MODIFICATION: formatTodayFR(),
        };

        await updateSheetRow(accessToken, config.spreadsheetId, 'BIENS', rowIndex, serializePropertyRow(merged));
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'MODIFICATION',
          'BIENS',
          idBien,
          `Mise à jour du bien « ${merged.NOM_BIEN} » (${merged.STATUT} · ${merged.STATUT_PUBLICATION}).`
        );
        return merged;
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Quick status change
  app.patch('/api/properties/:id/status', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Le rôle Communication ne peut pas modifier les statuts.');
      }

      const idBien = req.params.id;
      const { STATUT, STATUT_PUBLICATION } = req.body as {
        STATUT?: AvailabilityStatus;
        STATUT_PUBLICATION?: PublicationStatus;
      };

      const updated = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.biens.find((b) => b.ID_BIEN === idBien);
        if (!existing) throw new HttpError(404, `Bien ${idBien} introuvable.`);

        if (
          (currentUser.ROLE === 'EMPLOYE' || currentUser.ROLE === 'CHEF_BRANCHE') &&
          currentUser.BRANCHE !== 'TOUTES' &&
          existing.BRANCHE !== currentUser.BRANCHE
        ) {
          throw new HttpError(403, 'Accès refusé pour un bien hors de votre branche.');
        }

        if (
          STATUT_PUBLICATION &&
          (STATUT_PUBLICATION === 'Approuvé' || STATUT_PUBLICATION === 'Publié') &&
          currentUser.ROLE === 'EMPLOYE'
        ) {
          throw new HttpError(403, 'Approbation requise par un Chef de branche, la Direction ou un Administrateur.');
        }

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'BIENS', idBien);
        if (rowIndex === -1) throw new HttpError(404, `Ligne ${idBien} introuvable.`);

        const merged: PropertyRecord = {
          ...existing,
          STATUT: STATUT || existing.STATUT,
          STATUT_PUBLICATION: STATUT_PUBLICATION || existing.STATUT_PUBLICATION,
          DERNIERE_MODIFICATION: formatTodayFR(),
        };

        await updateSheetRow(accessToken, config.spreadsheetId, 'BIENS', rowIndex, serializePropertyRow(merged));
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'CHANGEMENT_STATUT',
          'BIENS',
          idBien,
          `Statut mis à jour : ${merged.STATUT} · Publication : ${merged.STATUT_PUBLICATION}.`
        );
        return merged;
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Delete property
  app.delete('/api/properties/:id', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE !== 'ADMINISTRATEUR' && currentUser.ROLE !== 'DIRECTION' && currentUser.ROLE !== 'CHEF_BRANCHE') {
        throw new HttpError(403, 'Vous n’avez pas l’autorisation de supprimer un bien.');
      }

      const idBien = req.params.id;
      await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.biens.find((b) => b.ID_BIEN === idBien);
        if (!existing) throw new HttpError(404, `Bien ${idBien} introuvable.`);

        if (currentUser.ROLE === 'CHEF_BRANCHE' && currentUser.BRANCHE !== 'TOUTES' && existing.BRANCHE !== currentUser.BRANCHE) {
          throw new HttpError(403, 'Un chef de branche ne peut supprimer que les biens de sa branche.');
        }

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'BIENS', idBien);
        if (rowIndex === -1) throw new HttpError(404, `Ligne ${idBien} introuvable.`);

        await deleteSheetRow(accessToken, config.spreadsheetId, 'BIENS', rowIndex);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'SUPPRESSION',
          'BIENS',
          idBien,
          `Suppression du bien « ${existing.NOM_BIEN} ».`
        );
      });

      res.json({ ok: true, id: idBien });
    } catch (err) {
      next(err);
    }
  });

  // Buildings CRUD
  app.post('/api/buildings', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Action non autorisée pour le rôle Communication.');
      }
      const input = req.body as Partial<BuildingRecord>;
      if (!input.NOM_IMMEUBLE || !input.VILLE) {
        throw new HttpError(400, 'Le nom de l’immeuble et la ville sont requis.');
      }

      const created = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        let maxSeq = 0;
        for (const im of fresh.immeubles) {
          const m = /^KDX-IMM-(\d+)$/.exec(im.BUILDING_ID);
          if (m) maxSeq = Math.max(maxSeq, Number.parseInt(m[1], 10));
        }
        const buildingId = `KDX-IMM-${String(maxSeq + 1).padStart(4, '0')}`;
        const driveFolder = await ensurePropertyDriveFolders(
          accessToken,
          config.branchFolderIds.PAT,
          buildingId
        );

        const record: BuildingRecord = {
          BUILDING_ID: buildingId,
          NOM_IMMEUBLE: input.NOM_IMMEUBLE!.trim(),
          VILLE: input.VILLE!.trim(),
          QUARTIER: input.QUARTIER?.trim() || '',
          ADRESSE: input.ADRESSE?.trim() || '',
          PROPRIETAIRE: input.PROPRIETAIRE?.trim() || '',
          NOMBRE_ETAGES: Number(input.NOMBRE_ETAGES || 1),
          NOMBRE_UNITES: Number(input.NOMBRE_UNITES || 1),
          DESCRIPTION: input.DESCRIPTION?.trim() || '',
          STATUT: input.STATUT || 'Actif',
          DOSSIER_DRIVE_ID: driveFolder.folderId,
          LIEN_DOSSIER_DRIVE: driveFolder.folderUrl,
          PHOTOS: input.PHOTOS || [],
          DATE_CREATION: formatTodayFR(),
        };

        await appendRows(accessToken, config.spreadsheetId, 'IMMEUBLES', [serializeBuildingRow(record)]);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'CRÉATION',
          'IMMEUBLES',
          buildingId,
          `Enregistrement de l’immeuble « ${record.NOM_IMMEUBLE} » (${record.VILLE}).`
        );
        return record;
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/buildings/:id', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Action non autorisée pour le rôle Communication.');
      }
      const buildingId = req.params.id;
      const input = req.body as Partial<BuildingRecord>;

      const updated = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.immeubles.find((b) => b.BUILDING_ID === buildingId);
        if (!existing) throw new HttpError(404, `Immeuble ${buildingId} introuvable.`);

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'IMMEUBLES', buildingId);
        if (rowIndex === -1) throw new HttpError(404, `Ligne ${buildingId} introuvable.`);

        const merged: BuildingRecord = {
          ...existing,
          ...input,
          BUILDING_ID: existing.BUILDING_ID,
          DOSSIER_DRIVE_ID: existing.DOSSIER_DRIVE_ID,
          LIEN_DOSSIER_DRIVE: existing.LIEN_DOSSIER_DRIVE,
          DATE_CREATION: existing.DATE_CREATION,
        };

        await updateSheetRow(accessToken, config.spreadsheetId, 'IMMEUBLES', rowIndex, serializeBuildingRow(merged));
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'MODIFICATION',
          'IMMEUBLES',
          buildingId,
          `Mise à jour de l’immeuble « ${merged.NOM_IMMEUBLE} ».`
        );
        return merged;
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/buildings/:id', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE !== 'ADMINISTRATEUR' && currentUser.ROLE !== 'DIRECTION') {
        throw new HttpError(403, 'Seuls un Administrateur ou la Direction peuvent supprimer un immeuble.');
      }
      const buildingId = req.params.id;

      await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.immeubles.find((b) => b.BUILDING_ID === buildingId);
        if (!existing) throw new HttpError(404, `Immeuble ${buildingId} introuvable.`);

        const linkedUnits = fresh.biens.filter((p) => p.BUILDING_ID === buildingId);
        if (linkedUnits.length > 0) {
          throw new HttpError(
            409,
            `Impossible de supprimer cet immeuble : ${linkedUnits.length} bien(s) y sont encore rattachés.`
          );
        }

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'IMMEUBLES', buildingId);
        if (rowIndex === -1) throw new HttpError(404, `Ligne ${buildingId} introuvable.`);

        await deleteSheetRow(accessToken, config.spreadsheetId, 'IMMEUBLES', rowIndex);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'SUPPRESSION',
          'IMMEUBLES',
          buildingId,
          `Suppression de l’immeuble « ${existing.NOM_IMMEUBLE} ».`
        );
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Employees CRUD (Admin only for writes)
  app.post('/api/employees', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE !== 'ADMINISTRATEUR') {
        throw new HttpError(403, 'Seul un administrateur peut ajouter des employés.');
      }
      const input = req.body as Partial<EmployeeRecord>;
      if (!input.NOM || !input.EMAIL || !input.ROLE) {
        throw new HttpError(400, 'Nom, email Google et rôle sont obligatoires.');
      }

      const created = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const normalizedEmail = input.EMAIL!.toLowerCase().trim();
        if (fresh.employes.some((e) => e.EMAIL.toLowerCase() === normalizedEmail)) {
          throw new HttpError(409, `Un employé avec l’adresse ${normalizedEmail} existe déjà.`);
        }
        let maxSeq = 0;
        for (const e of fresh.employes) {
          const m = /^EMP-(\d+)$/.exec(e.EMPLOYEE_ID);
          if (m) maxSeq = Math.max(maxSeq, Number.parseInt(m[1], 10));
        }
        const empId = `EMP-${String(maxSeq + 1).padStart(4, '0')}`;
        const record: EmployeeRecord = {
          EMPLOYEE_ID: empId,
          NOM: input.NOM!.trim(),
          EMAIL: normalizedEmail,
          TELEPHONE: input.TELEPHONE?.trim() || '',
          ROLE: input.ROLE!,
          BRANCHE: input.BRANCHE || 'TOUTES',
          STATUT: input.STATUT || 'Actif',
        };
        await appendRows(accessToken, config.spreadsheetId, 'EMPLOYES', [
          [record.EMPLOYEE_ID, record.NOM, record.EMAIL, record.TELEPHONE, record.ROLE, record.BRANCHE, record.STATUT],
        ]);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'CRÉATION',
          'EMPLOYES',
          empId,
          `Ajout de ${record.NOM} (${record.EMAIL}) — Rôle : ${record.ROLE}.`
        );
        return record;
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/employees/:id', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE !== 'ADMINISTRATEUR') {
        throw new HttpError(403, 'Seul un administrateur peut modifier les accès employés.');
      }
      const empId = req.params.id;
      const input = req.body as Partial<EmployeeRecord>;

      const updated = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.employes.find((e) => e.EMPLOYEE_ID === empId);
        if (!existing) throw new HttpError(404, `Employé ${empId} introuvable.`);

        if (existing.EMAIL === currentUser.EMAIL && input.STATUT === 'Inactif') {
          throw new HttpError(400, 'Vous ne pouvez pas désactiver votre propre compte administrateur.');
        }

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'EMPLOYES', empId);
        if (rowIndex === -1) throw new HttpError(404, `Ligne ${empId} introuvable.`);

        const merged: EmployeeRecord = {
          ...existing,
          ...input,
          EMPLOYEE_ID: existing.EMPLOYEE_ID,
          EMAIL: (input.EMAIL || existing.EMAIL).toLowerCase().trim(),
        };

        await updateSheetRow(accessToken, config.spreadsheetId, 'EMPLOYES', rowIndex, [
          merged.EMPLOYEE_ID,
          merged.NOM,
          merged.EMAIL,
          merged.TELEPHONE,
          merged.ROLE,
          merged.BRANCHE,
          merged.STATUT,
        ]);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'MODIFICATION',
          'EMPLOYES',
          empId,
          `Mise à jour accès : ${merged.NOM} (${merged.ROLE} · ${merged.BRANCHE} · ${merged.STATUT}).`
        );
        return merged;
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Update system dropdown parameters
  app.put('/api/parameters/:key', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE !== 'ADMINISTRATEUR') {
        throw new HttpError(403, 'Seul un administrateur peut modifier les paramètres système.');
      }
      const key = req.params.key;
      const { values, label } = req.body as { values?: string[]; label?: string };
      if (!Array.isArray(values)) {
        throw new HttpError(400, 'Liste de valeurs invalide.');
      }

      await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.parametres.find((p) => p.PARAM_KEY === key);
        const rowValues = [key, label || existing?.PARAM_LABEL || key, JSON.stringify(values), formatTodayFR()];

        if (existing) {
          const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'PARAMETRES', key);
          await updateSheetRow(accessToken, config.spreadsheetId, 'PARAMETRES', rowIndex, rowValues);
        } else {
          await appendRows(accessToken, config.spreadsheetId, 'PARAMETRES', [rowValues]);
        }
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'PARAMÉTRAGE',
          'PARAMETRES',
          key,
          `Mise à jour des valeurs de référence pour ${key}.`
        );
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Google Drive upload endpoint
  app.post('/api/drive/upload', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Le rôle Communication ne peut pas téléverser de fichiers.');
      }

      const {
        targetFolderId,
        branch,
        propertyId,
        category,
        fileName,
        mimeType,
        base64Content,
      } = req.body as {
        targetFolderId?: string;
        branch?: PropertyRecord['BRANCHE'];
        propertyId?: string;
        category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS';
        fileName: string;
        mimeType: string;
        base64Content: string;
      };

      if (!fileName || !mimeType || !base64Content || !category) {
        throw new HttpError(400, 'Paramètres de téléversement incomplets.');
      }

      const allowedTypes = new Set([
        'image/jpeg',
        'image/png',
        'image/webp',
        'video/mp4',
        'video/quicktime',
        'video/webm',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ]);
      if (!allowedTypes.has(mimeType)) {
        throw new HttpError(400, `Type MIME non autorisé : ${mimeType}`);
      }

      let parentFolderId = targetFolderId;
      if (!parentFolderId) {
        if (!branch) {
          throw new HttpError(400, 'Dossier cible ou branche manquant pour le téléversement Drive.');
        }
        const branchFolderId = getBranchFolderId(config, branch);
        const folderName = propertyId || `TEMP-${Date.now()}`;
        const ensured = await ensurePropertyDriveFolders(accessToken, branchFolderId, folderName);
        parentFolderId = ensured.folderId;
      }

      const uploaded = await uploadFileToDriveFolder(
        accessToken,
        parentFolderId,
        category,
        fileName.replace(/[/\\]/g, '_'),
        mimeType,
        base64Content
      );

      await appendLog(
        accessToken,
        config.spreadsheetId,
        currentUser.EMAIL,
        'TÉLÉVERSEMENT',
        'DRIVE',
        uploaded.id,
        `Ajout du fichier « ${uploaded.name} » (${category}) dans Google Drive.`
      );

      res.status(201).json({ file: uploaded, folderId: parentFolderId });
    } catch (err) {
      next(err);
    }
  });

  // Delete Drive file
  app.delete('/api/drive/file/:fileId', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Suppression non autorisée pour ce rôle.');
      }
      const fileId = req.params.fileId;
      if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
        throw new HttpError(400, 'Identifiant Drive invalide.');
      }
      await trashDriveFile(accessToken, fileId);
      await appendLog(
        accessToken,
        config.spreadsheetId,
        currentUser.EMAIL,
        'SUPPRESSION_FICHIER',
        'DRIVE',
        fileId,
        `Mise à la corbeille du fichier Drive ${fileId}.`
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Authenticated Google Drive media stream proxy (keeps private company Drive photos working in UI)
  app.get('/api/drive/media/:fileId', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const fileId = req.params.fileId;
      if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
        throw new HttpError(400, 'Identifiant de média invalide.');
      }
      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${req.accessToken!}` },
        }
      );
      if (!driveRes.ok) {
        throw new HttpError(driveRes.status === 404 ? 404 : 502, 'Impossible de charger le média Google Drive.');
      }
      const contentType = driveRes.headers.get('content-type') || 'application/octet-stream';
      const arrayBuf = await driveRes.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      next(err);
    }
  });

  // Return Apps Script source code so admin can copy/download Code.gs from Paramètres
  app.get('/api/apps-script/code', requireGoogleAuth, (_req, res) => {
    const scriptPath = path.resolve(__dirname, 'google-apps-script', 'Code.gs');
    const code = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf-8') : '';
    res.json({ code });
  });

  // Test optional deployed Google Apps Script Web App URL (strictly validated host to prevent SSRF)
  app.post('/api/apps-script/test', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new HttpError(400, 'URL Apps Script invalide.');
      }
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'script.google.com') {
        throw new HttpError(400, 'Seules les URL officielles https://script.google.com/... sont autorisées.');
      }

      const testRes = await fetch(`${parsed.toString()}?accessToken=${encodeURIComponent(req.accessToken!)}`, {
        method: 'GET',
      });
      const text = await testRes.text();
      res.json({ ok: testRes.ok, status: testRes.status, preview: text.slice(0, 400) });
    } catch (err) {
      next(err);
    }
  });

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur.';
    res.status(500).json({ error: message });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`KPMS server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
