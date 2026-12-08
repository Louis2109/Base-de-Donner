import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { del, get, issueSignedToken, put } from '@vercel/blob';
import {
  generateClientTokenFromReadWriteToken,
  handleUploadPresigned,
  type HandleUploadPresignedBody,
} from '@vercel/blob/client';
import type {
  AvailabilityStatus,
  BuildingRecord,
  EmployeeRecord,
  PropertyRecord,
  PublicationStatus,
} from '../src/types/kpms.ts';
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
} from './workspaceService.ts';
import {
  getServiceAccountAccessToken,
  getServiceAccountEmail,
  isServiceAccountConfigured,
} from './serviceAccount.ts';
import {
  hashPassword,
  signKpmsSessionToken,
  verifyAdminEnvPasscode,
  verifyKpmsSessionToken,
  verifyPassword,
} from './sessionAuth.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthedRequest extends Request {
  accessToken?: string;
  googleUser?: VerifiedGoogleUser;
  authMethod?: 'kpms' | 'google';
  spreadsheetId?: string;
  rootFolderId?: string;
}

const KPMS_SESSION_COOKIE = 'kpms_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24;

function getCookieValue(req: Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const key = pair.slice(0, eqIdx).trim();
    if (key !== name) continue;
    const rawVal = pair.slice(eqIdx + 1).trim();
    if (!rawVal) return null;
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  return null;
}

function setSessionCookie(res: Response, token: string) {
  res.append(
    'Set-Cookie',
    `${KPMS_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response) {
  res.append(
    'Set-Cookie',
    `${KPMS_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function verifyCookieCsrf(req: Request) {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return;
  }
  if (req.headers['x-requested-with'] === 'KPMS-SPA') {
    return;
  }
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (expectedHost && originHeader) {
    try {
      if (new URL(originHeader).host.toLowerCase() === expectedHost) {
        return;
      }
    } catch {
      // fall through to rejection
    }
  }
  throw new HttpError(403, 'Requête refusée (vérification de sécurité).');
}

function extractRequestToken(req: Request): { token: string; source: 'bearer' | 'cookie' } {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (!token) {
      throw new HttpError(401, 'Jeton d’authentification vide.');
    }
    return { token, source: 'bearer' };
  }

  const cookieToken = getCookieValue(req, KPMS_SESSION_COOKIE);
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }

  throw new HttpError(401, 'Jeton d’authentification manquant.');
}

function attachWorkspaceIds(req: AuthedRequest) {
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
}

async function requireGoogleAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const { token, source } = extractRequestToken(req);

    if (source === 'cookie') {
      verifyCookieCsrf(req);
      if (!token.startsWith('kpms.')) {
        throw new HttpError(401, 'Session invalide. Veuillez vous reconnecter.');
      }
    }

    if (token.startsWith('kpms.')) {
      const session = verifyKpmsSessionToken(token);
      if (!session) {
        throw new HttpError(401, 'Session expirée ou invalide. Veuillez vous reconnecter.');
      }
      if (!isServiceAccountConfigured()) {
        throw new HttpError(503, 'Le compte de service Google n’est plus configuré sur le serveur.');
      }
      req.accessToken = await getServiceAccountAccessToken();
      req.googleUser = { email: session.email, name: session.name };
      req.authMethod = 'kpms';
    } else {
      const googleUser = await verifyGoogleAccessToken(token);
      req.accessToken = token;
      req.googleUser = googleUser;
      req.authMethod = 'google';
    }

    attachWorkspaceIds(req);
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

const ALLOWED_MEDIA_MIME_TYPES = new Set([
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

function getCategoryMaxBytes(category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS'): number {
  if (category === 'PHOTOS') return 10 * 1024 * 1024;
  if (category === 'VIDEOS') return 25 * 1024 * 1024;
  return 15 * 1024 * 1024;
}

function isBlobStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.BLOB_STORE_ID?.trim());
}

function getBlobUploadMethod(): 'client-token' | 'presigned' {
  return process.env.BLOB_READ_WRITE_TOKEN?.trim() ? 'client-token' : 'presigned';
}

function validateSafeBlobPathname(pathname: string): boolean {
  if (!pathname || pathname.length > 512) return false;
  if (!pathname.startsWith('kedimax/')) return false;
  if (/%|\\|\.\.|^https?:/i.test(pathname)) return false;
  try {
    return decodeURIComponent(new URL('https://blob.invalid/' + pathname).pathname) === '/' + pathname;
  } catch {
    return false;
  }
}

function canAccessBlobPathname(user: EmployeeRecord, pathname: string): boolean {
  if (user.ROLE === 'ADMINISTRATEUR' || user.ROLE === 'DIRECTION' || user.BRANCHE === 'TOUTES') {
    return true;
  }
  const branchCode = getBranchCode(user.BRANCHE);
  return pathname.startsWith(`kedimax/${branchCode}/`) || pathname.startsWith('kedimax/GEN/');
}

function buildSafeBlobPathname(
  branch: PropertyRecord['BRANCHE'] | undefined,
  propertyId: string | undefined,
  category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS',
  fileName: string
): string {
  const branchCode = branch ? getBranchCode(branch) : 'GEN';
  const propSegment = (propertyId || 'DRAFT').replace(/[^a-zA-Z0-9_-]/g, '') || 'DRAFT';
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.') || 'fichier';
  return `kedimax/${branchCode}/${propSegment}/${category}/${Date.now()}_${safeName}`;
}

export function createApiApp(): express.Express {
  const app = express();

  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'KEDIMAX KPMS API' });
  });

  // Public auth mode metadata (no secrets exposed)
  app.get('/api/auth/mode', async (req: Request, res: Response) => {
    const serviceAccountConfigured = isServiceAccountConfigured();
    const serviceAccountEmail = getServiceAccountEmail();
    let adminClaimRequired = false;

    if (serviceAccountConfigured && !process.env.KPMS_ADMIN_PASSCODE?.trim()) {
      try {
        const sheetId =
          (typeof req.headers['x-spreadsheet-id'] === 'string' &&
          /^[a-zA-Z0-9_-]{10,120}$/.test(req.headers['x-spreadsheet-id'])
            ? req.headers['x-spreadsheet-id']
            : process.env.KEDIMAX_SPREADSHEET_ID?.trim()) || undefined;
        if (sheetId) {
          const saToken = await getServiceAccountAccessToken();
          const metaRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?fields=sheets.properties.title`,
            { headers: { Authorization: `Bearer ${saToken}` } }
          );
          if (metaRes.ok) {
            const meta = (await metaRes.json()) as {
              sheets?: Array<{ properties?: { title?: string } }>;
            };
            const hasEmployeesTab = Boolean(
              meta.sheets?.some((s) => s.properties?.title === 'EMPLOYES')
            );
            if (!hasEmployeesTab) {
              adminClaimRequired = true;
            } else {
              const empRes = await fetch(
                `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent('EMPLOYES!A1:H500')}`,
                { headers: { Authorization: `Bearer ${saToken}` } }
              );
              if (empRes.ok) {
                const empData = (await empRes.json()) as { values?: string[][] };
                const rows = empData.values || [];
                const headers = rows[0] || [];
                const roleIdx = headers.indexOf('ROLE');
                const statusIdx = headers.indexOf('STATUT');
                const hashIdx = headers.indexOf('MOT_DE_PASSE_HASH');
                const hasAdminWithPassword = rows.slice(1).some((row) => {
                  const role = roleIdx >= 0 ? String(row[roleIdx] || '').trim() : '';
                  const status = statusIdx >= 0 ? String(row[statusIdx] || 'Actif').trim() : 'Actif';
                  const hash = hashIdx >= 0 ? String(row[hashIdx] || '').trim() : '';
                  return role === 'ADMINISTRATEUR' && status !== 'Inactif' && Boolean(hash);
                });
                adminClaimRequired = !hasAdminWithPassword;
              }
            }
          }
        }
      } catch {
        adminClaimRequired = false;
      }
    }

    const blobConfigured = isBlobStorageConfigured();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      serviceAccountConfigured,
      serviceAccountEmail,
      adminClaimRequired,
      mediaStorage: blobConfigured ? 'vercel-blob' : 'google-drive',
      blobUploadMethod: blobConfigured ? getBlobUploadMethod() : undefined,
    });
  });

  // Restore active cookie session on page reload without exposing tokens to localStorage
  app.get('/api/auth/session', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isServiceAccountConfigured()) {
      res.json({ authenticated: false, user: null });
      return;
    }

    const cookieToken = getCookieValue(req, KPMS_SESSION_COOKIE);
    const auth = req.headers.authorization || '';
    const bearerToken = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const token = bearerToken.startsWith('kpms.') ? bearerToken : cookieToken;

    if (!token || !token.startsWith('kpms.')) {
      res.json({ authenticated: false, user: null });
      return;
    }

    const session = verifyKpmsSessionToken(token);
    if (!session) {
      clearSessionCookie(res);
      res.json({ authenticated: false, user: null });
      return;
    }

    res.json({
      authenticated: true,
      user: {
        email: session.email,
        name: session.name,
        role: session.role,
      },
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response, next: NextFunction) => {
    try {
      if (getCookieValue(req, KPMS_SESSION_COOKIE)) {
        verifyCookieCsrf(req);
      }
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Simple employee login (Email + Password) backed by Google Sheets EMPLOYES + Service Account
  app.post('/api/auth/login', async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!isServiceAccountConfigured()) {
        throw new HttpError(
          503,
          'Connexion par mot de passe non activée : configurez GOOGLE_SERVICE_ACCOUNT_JSON sur le serveur.'
        );
      }

      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!rawEmail || !password) {
        throw new HttpError(400, 'Veuillez saisir votre adresse e-mail et votre mot de passe.');
      }

      attachWorkspaceIds(req);
      const saToken = await getServiceAccountAccessToken();
      const config = await ensureWorkspaceInitialized(
        saToken,
        { email: rawEmail, name: rawEmail.split('@')[0] },
        req.spreadsheetId,
        req.rootFolderId
      );
      const data = await readAllSheets(saToken, config.spreadsheetId);
      const emp = authorizeEmployee(data.employes, rawEmail);

      const storedHash = data.passwordHashes[emp.EMAIL];
      const envAdminMatch = emp.ROLE === 'ADMINISTRATEUR' && verifyAdminEnvPasscode(password);
      const hashMatch = verifyPassword(password, storedHash);

      if (!envAdminMatch && !hashMatch) {
        if (!storedHash) {
          throw new HttpError(
            401,
            'Aucun mot de passe n’est encore défini pour ce compte. Demandez à l’administrateur de définir votre mot de passe dans Employés.'
          );
        }
        throw new HttpError(401, 'Adresse e-mail ou mot de passe incorrect.');
      }

      const token = signKpmsSessionToken({
        email: emp.EMAIL,
        name: emp.NOM,
        role: emp.ROLE,
      });

      await appendLog(
        saToken,
        config.spreadsheetId,
        emp.EMAIL,
        'CONNEXION',
        'SYSTEME',
        emp.EMPLOYEE_ID,
        `Connexion simplifiée de ${emp.NOM} (${emp.ROLE}).`
      );

      setSessionCookie(res, token);
      res.json({ token, user: emp });
    } catch (err) {
      next(err);
    }
  });

  // First-run one-time admin password claim (locks itself once claimed or when KPMS_ADMIN_PASSCODE is set)
  app.post('/api/auth/claim-admin', async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!isServiceAccountConfigured()) {
        throw new HttpError(503, 'Compte de service Google non configuré.');
      }
      if (process.env.KPMS_ADMIN_PASSCODE?.trim()) {
        throw new HttpError(403, 'Le mot de passe administrateur est déjà défini via KPMS_ADMIN_PASSCODE.');
      }

      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        throw new HttpError(400, 'Adresse e-mail administrateur invalide.');
      }
      if (password.length < 6) {
        throw new HttpError(400, 'Le mot de passe doit contenir au moins 6 caractères.');
      }

      attachWorkspaceIds(req);
      const saToken = await getServiceAccountAccessToken();
      const config = await ensureWorkspaceInitialized(
        saToken,
        { email: rawEmail, name: rawEmail.split('@')[0] },
        req.spreadsheetId,
        req.rootFolderId
      );

      const claimed = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(saToken, config.spreadsheetId);
        const alreadyClaimed = fresh.employes.some(
          (e) => e.ROLE === 'ADMINISTRATEUR' && e.STATUT === 'Actif' && Boolean(fresh.passwordHashes[e.EMAIL])
        );
        if (alreadyClaimed) {
          throw new HttpError(403, 'Un mot de passe administrateur existe déjà. Connectez-vous normalement.');
        }

        const adminEmp = fresh.employes.find(
          (e) => e.EMAIL === rawEmail && e.ROLE === 'ADMINISTRATEUR' && e.STATUT === 'Actif'
        );
        if (!adminEmp) {
          throw new HttpError(
            403,
            `Le compte ${rawEmail} n’est pas un administrateur actif dans l’onglet EMPLOYES.`
          );
        }

        const rowIndex = await findRowIndexById(saToken, config.spreadsheetId, 'EMPLOYES', adminEmp.EMPLOYEE_ID);
        if (rowIndex === -1) {
          throw new HttpError(404, 'Ligne administrateur introuvable dans EMPLOYES.');
        }

        const pwHash = hashPassword(password);
        await updateSheetRow(saToken, config.spreadsheetId, 'EMPLOYES', rowIndex, [
          adminEmp.EMPLOYEE_ID,
          adminEmp.NOM,
          adminEmp.EMAIL,
          adminEmp.TELEPHONE,
          adminEmp.ROLE,
          adminEmp.BRANCHE,
          adminEmp.STATUT,
          pwHash,
        ]);
        await appendLog(
          saToken,
          config.spreadsheetId,
          adminEmp.EMAIL,
          'INITIALISATION_MDP',
          'EMPLOYES',
          adminEmp.EMPLOYEE_ID,
          'Définition initiale du mot de passe administrateur KPMS.'
        );
        return { ...adminEmp, HAS_PASSWORD: true };
      });

      const token = signKpmsSessionToken({
        email: claimed.EMAIL,
        name: claimed.NOM,
        role: claimed.ROLE,
      });

      setSessionCookie(res, token);
      res.json({ token, user: claimed });
    } catch (err) {
      next(err);
    }
  });

  // Change own password (for any logged-in employee)
  app.post('/api/auth/change-password', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (newPassword.length < 6) {
        throw new HttpError(400, 'Le nouveau mot de passe doit contenir au moins 6 caractères.');
      }

      await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existingHash = fresh.passwordHashes[currentUser.EMAIL];
        if (
          req.authMethod === 'kpms' &&
          existingHash &&
          !verifyPassword(currentPassword, existingHash) &&
          !(currentUser.ROLE === 'ADMINISTRATEUR' && verifyAdminEnvPasscode(currentPassword))
        ) {
          throw new HttpError(401, 'Mot de passe actuel incorrect.');
        }

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'EMPLOYES', currentUser.EMPLOYEE_ID);
        if (rowIndex === -1) {
          throw new HttpError(404, 'Fiche employé introuvable dans Google Sheets.');
        }

        const pwHash = hashPassword(newPassword);
        await updateSheetRow(accessToken, config.spreadsheetId, 'EMPLOYES', rowIndex, [
          currentUser.EMPLOYEE_ID,
          currentUser.NOM,
          currentUser.EMAIL,
          currentUser.TELEPHONE,
          currentUser.ROLE,
          currentUser.BRANCHE,
          currentUser.STATUT,
          pwHash,
        ]);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'MOT_DE_PASSE',
          'EMPLOYES',
          currentUser.EMPLOYEE_ID,
          'Mise à jour du mot de passe de connexion.'
        );
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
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

        const nextPub = input.STATUT_PUBLICATION ?? existing.STATUT_PUBLICATION;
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
          BRANCHE: existing.BRANCHE,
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
      const input = req.body as Partial<EmployeeRecord> & { PASSWORD?: string };
      if (!input.NOM || !input.EMAIL || !input.ROLE) {
        throw new HttpError(400, 'Nom, email et rôle sont obligatoires.');
      }

      const rawPassword = typeof input.PASSWORD === 'string' ? input.PASSWORD.trim() : '';
      if (rawPassword && rawPassword.length < 6) {
        throw new HttpError(400, 'Le mot de passe employé doit contenir au moins 6 caractères.');
      }
      const pwHash = rawPassword ? hashPassword(rawPassword) : '';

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
          HAS_PASSWORD: Boolean(pwHash),
        };
        await appendRows(accessToken, config.spreadsheetId, 'EMPLOYES', [
          [
            record.EMPLOYEE_ID,
            record.NOM,
            record.EMAIL,
            record.TELEPHONE,
            record.ROLE,
            record.BRANCHE,
            record.STATUT,
            pwHash,
          ],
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
      const input = req.body as Partial<EmployeeRecord> & { PASSWORD?: string };
      const rawPassword = typeof input.PASSWORD === 'string' ? input.PASSWORD.trim() : '';
      if (rawPassword && rawPassword.length < 6) {
        throw new HttpError(400, 'Le mot de passe employé doit contenir au moins 6 caractères.');
      }

      const updated = await withWorkspaceLock(`sheet:${config.spreadsheetId}`, async () => {
        const fresh = await readAllSheets(accessToken, config.spreadsheetId);
        const existing = fresh.employes.find((e) => e.EMPLOYEE_ID === empId);
        if (!existing) throw new HttpError(404, `Employé ${empId} introuvable.`);

        if (existing.EMAIL === currentUser.EMAIL && input.STATUT === 'Inactif') {
          throw new HttpError(400, 'Vous ne pouvez pas désactiver votre propre compte administrateur.');
        }

        const rowIndex = await findRowIndexById(accessToken, config.spreadsheetId, 'EMPLOYES', empId);
        if (rowIndex === -1) throw new HttpError(404, `Ligne ${empId} introuvable.`);

        const existingHash = fresh.passwordHashes[existing.EMAIL] || '';
        const nextHash = rawPassword ? hashPassword(rawPassword) : existingHash;

        const merged: EmployeeRecord = {
          EMPLOYEE_ID: existing.EMPLOYEE_ID,
          NOM: (input.NOM ?? existing.NOM).trim(),
          EMAIL: (input.EMAIL || existing.EMAIL).toLowerCase().trim(),
          TELEPHONE: (input.TELEPHONE ?? existing.TELEPHONE).trim(),
          ROLE: input.ROLE ?? existing.ROLE,
          BRANCHE: input.BRANCHE ?? existing.BRANCHE,
          STATUT: input.STATUT ?? existing.STATUT,
          HAS_PASSWORD: Boolean(nextHash),
        };

        await updateSheetRow(accessToken, config.spreadsheetId, 'EMPLOYES', rowIndex, [
          merged.EMPLOYEE_ID,
          merged.NOM,
          merged.EMAIL,
          merged.TELEPHONE,
          merged.ROLE,
          merged.BRANCHE,
          merged.STATUT,
          nextHash,
        ]);
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'MODIFICATION',
          'EMPLOYES',
          empId,
          `Mise à jour accès : ${merged.NOM} (${merged.ROLE} · ${merged.BRANCHE} · ${merged.STATUT})${rawPassword ? ' + mot de passe réinitialisé' : ''}.`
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

  // Vercel Blob: generate short-lived client upload token when BLOB_READ_WRITE_TOKEN is set
  app.post('/api/blob/client-token', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
        throw new HttpError(503, 'Jeton BLOB_READ_WRITE_TOKEN non configuré sur le serveur.');
      }
      const { currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Le rôle Communication ne peut pas téléverser de fichiers.');
      }

      const { fileName, mimeType, sizeBytes, category, branch, propertyId } = req.body as {
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
        category?: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS';
        branch?: PropertyRecord['BRANCHE'];
        propertyId?: string;
      };

      if (!fileName || !mimeType || !category || !['PHOTOS', 'VIDEOS', 'DOCUMENTS'].includes(category)) {
        throw new HttpError(400, 'Paramètres de téléversement invalides.');
      }
      if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
        throw new HttpError(400, `Type MIME non autorisé : ${mimeType}`);
      }
      const maxBytes = getCategoryMaxBytes(category);
      if (typeof sizeBytes === 'number' && sizeBytes > maxBytes) {
        throw new HttpError(400, `Fichier trop volumineux (${Math.round(sizeBytes / 1048576)} Mo).`);
      }
      if (
        (currentUser.ROLE === 'EMPLOYE' || currentUser.ROLE === 'CHEF_BRANCHE') &&
        currentUser.BRANCHE !== 'TOUTES' &&
        branch &&
        branch !== currentUser.BRANCHE
      ) {
        throw new HttpError(403, `Vous ne pouvez téléverser des fichiers que dans la branche ${currentUser.BRANCHE}.`);
      }

      const pathname = buildSafeBlobPathname(branch, propertyId, category, fileName);
      const clientToken = await generateClientTokenFromReadWriteToken({
        pathname,
        allowedContentTypes: [mimeType],
        maximumSizeInBytes: maxBytes,
        addRandomSuffix: true,
      });

      res.json({ token: clientToken, pathname });
    } catch (err) {
      next(err);
    }
  });

  // Vercel Blob (OIDC mode): issue short-lived presigned PUT/multipart URL via handleUploadPresigned
  app.post('/api/blob/presigned', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!isBlobStorageConfigured()) {
        throw new HttpError(503, 'Stockage Vercel Blob non configuré sur le serveur.');
      }
      if (!process.env.BLOB_WEBHOOK_PUBLIC_KEY?.trim()) {
        throw new HttpError(503, 'Variable BLOB_WEBHOOK_PUBLIC_KEY manquante pour le mode OIDC Vercel Blob.');
      }

      const { currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Le rôle Communication ne peut pas téléverser de fichiers.');
      }

      const body = req.body as HandleUploadPresignedBody | undefined;
      if (!body || body.type !== 'blob.generate-presigned-url' || !body.payload) {
        throw new HttpError(400, 'Requête de téléversement présigné invalide.');
      }

      const jsonResponse = await handleUploadPresigned({
        body,
        request: req,
        getSignedToken: async (pathname, clientPayload) => {
          let meta: {
            mimeType?: string;
            sizeBytes?: number;
            category?: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS';
            branch?: PropertyRecord['BRANCHE'];
          } = {};
          if (clientPayload) {
            try {
              meta = JSON.parse(clientPayload) as typeof meta;
            } catch {
              throw new HttpError(400, 'Métadonnées clientPayload invalides.');
            }
          }

          const category = meta.category;
          const mimeType = meta.mimeType;
          const sizeBytes = meta.sizeBytes;
          const branch = meta.branch;

          if (!mimeType || !category || !['PHOTOS', 'VIDEOS', 'DOCUMENTS'].includes(category)) {
            throw new HttpError(400, 'Paramètres de téléversement invalides.');
          }
          if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
            throw new HttpError(400, `Type MIME non autorisé : ${mimeType}`);
          }
          const maxBytes = getCategoryMaxBytes(category);
          if (typeof sizeBytes !== 'number' || !Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxBytes) {
            throw new HttpError(400, `Taille de fichier invalide ou supérieure à la limite (${Math.round(maxBytes / 1048576)} Mo).`);
          }
          if (
            (currentUser.ROLE === 'EMPLOYE' || currentUser.ROLE === 'CHEF_BRANCHE') &&
            currentUser.BRANCHE !== 'TOUTES' &&
            branch &&
            branch !== currentUser.BRANCHE
          ) {
            throw new HttpError(403, `Vous ne pouvez téléverser des fichiers que dans la branche ${currentUser.BRANCHE}.`);
          }

          const expectedBranchCode = branch ? getBranchCode(branch) : 'GEN';
          if (
            !validateSafeBlobPathname(pathname) ||
            !canAccessBlobPathname(currentUser, pathname) ||
            !pathname.startsWith(`kedimax/${expectedBranchCode}/`) ||
            !pathname.includes(`/${category}/`)
          ) {
            throw new HttpError(403, 'Chemin de stockage non autorisé.');
          }

          const validUntil = Date.now() + 5 * 60 * 1000;
          const token = await issueSignedToken({
            pathname,
            operations: ['put'],
            allowedContentTypes: [mimeType],
            maximumSizeInBytes: maxBytes,
            validUntil,
          });

          return {
            token,
            urlOptions: {
              addRandomSuffix: true,
              allowedContentTypes: [mimeType],
              maximumSizeInBytes: maxBytes,
              validUntil,
            },
          };
        },
      });

      res.json(jsonResponse);
    } catch (err) {
      next(err);
    }
  });

  // Vercel Blob: finalize uploaded media & write audit log
  app.post('/api/blob/complete', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Le rôle Communication ne peut pas téléverser de fichiers.');
      }

      const { pathname, fileName, mimeType, size, category, targetFolderId } = req.body as {
        pathname?: string;
        fileName?: string;
        mimeType?: string;
        size?: number;
        category?: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS';
        targetFolderId?: string;
      };

      if (!pathname || !validateSafeBlobPathname(pathname) || !fileName || !mimeType || !category) {
        throw new HttpError(400, 'Métadonnées du fichier téléversé invalides.');
      }
      if (!canAccessBlobPathname(currentUser, pathname)) {
        throw new HttpError(403, 'Accès refusé pour ce dossier.');
      }

      const id = `vblob:${pathname}`;
      const webViewLink = `/api/blob/view?pathname=${encodeURIComponent(pathname)}`;

      await appendLog(
        accessToken,
        config.spreadsheetId,
        currentUser.EMAIL,
        'TÉLÉVERSEMENT',
        'DRIVE',
        id,
        `Ajout du fichier « ${fileName} » (${category}) dans le stockage privé.`
      );

      res.status(201).json({
        file: {
          id,
          name: fileName.replace(/[/\\]/g, '_'),
          mimeType,
          webViewLink,
          size: typeof size === 'number' ? size : undefined,
          category,
        },
        folderId: targetFolderId || '',
      });
    } catch (err) {
      next(err);
    }
  });

  // Vercel Blob: authenticated private stream proxy
  app.get('/api/blob/view', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!isBlobStorageConfigured()) {
        throw new HttpError(503, 'Stockage Vercel Blob non configuré sur le serveur.');
      }
      const pathname = typeof req.query.pathname === 'string' ? req.query.pathname : '';
      if (!validateSafeBlobPathname(pathname)) {
        throw new HttpError(400, 'Chemin de fichier invalide.');
      }

      const { currentUser } = await getContext(req);
      if (!canAccessBlobPathname(currentUser, pathname)) {
        throw new HttpError(403, 'Accès refusé à ce fichier.');
      }

      const result = await get(pathname, { access: 'private' });
      if (!result || result.statusCode !== 200) {
        throw new HttpError(404, 'Fichier introuvable.');
      }

      const inlineTypes = /^((image|audio|video)\/[a-z0-9.-]+|text\/plain|application\/(json|pdf))$/i;
      let contentDisposition = result.blob.contentDisposition || 'inline';
      if (!inlineTypes.test(result.blob.contentType)) {
        contentDisposition = contentDisposition.replace(/^inline/i, 'attachment');
      }

      res.setHeader('Content-Type', result.blob.contentType);
      res.setHeader('Content-Disposition', contentDisposition);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');

      const nodeStream = Readable.fromWeb(result.stream as any);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch (err) {
      next(err);
    }
  });

  // Vercel Blob: authenticated delete
  app.delete('/api/blob/file', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!isBlobStorageConfigured()) {
        throw new HttpError(503, 'Stockage Vercel Blob non configuré sur le serveur.');
      }
      const { accessToken, config, currentUser } = await getContext(req);
      if (currentUser.ROLE === 'COMMUNICATION') {
        throw new HttpError(403, 'Suppression non autorisée pour ce rôle.');
      }
      const pathname = typeof req.query.pathname === 'string' ? req.query.pathname : '';
      if (!validateSafeBlobPathname(pathname)) {
        throw new HttpError(400, 'Chemin de fichier invalide.');
      }
      if (!canAccessBlobPathname(currentUser, pathname)) {
        throw new HttpError(403, 'Accès refusé pour supprimer ce fichier.');
      }

      await del(pathname);
      await appendLog(
        accessToken,
        config.spreadsheetId,
        currentUser.EMAIL,
        'SUPPRESSION_FICHIER',
        'DRIVE',
        `vblob:${pathname}`,
        `Suppression du fichier privé ${pathname}.`
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Media upload endpoint (uses Private Vercel Blob when configured, otherwise Google Drive)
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

      if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
        throw new HttpError(400, `Type MIME non autorisé : ${mimeType}`);
      }

      if (isBlobStorageConfigured()) {
        const fileBuffer = Buffer.from(base64Content, 'base64');
        const maxBytes = getCategoryMaxBytes(category);
        if (fileBuffer.byteLength > maxBytes) {
          throw new HttpError(400, `Fichier trop volumineux (${Math.round(fileBuffer.byteLength / 1048576)} Mo).`);
        }
        const pathname = buildSafeBlobPathname(branch, propertyId, category, fileName);
        const blob = await put(pathname, fileBuffer, {
          access: 'private',
          contentType: mimeType,
          addRandomSuffix: true,
        });
        const id = `vblob:${blob.pathname}`;
        const uploaded = {
          id,
          name: fileName.replace(/[/\\]/g, '_'),
          mimeType: blob.contentType || mimeType,
          webViewLink: `/api/blob/view?pathname=${encodeURIComponent(blob.pathname)}`,
          size: fileBuffer.byteLength,
          category,
        };
        await appendLog(
          accessToken,
          config.spreadsheetId,
          currentUser.EMAIL,
          'TÉLÉVERSEMENT',
          'DRIVE',
          id,
          `Ajout du fichier « ${uploaded.name} » (${category}) dans le stockage privé.`
        );
        res.status(201).json({ file: uploaded, folderId: targetFolderId || '' });
        return;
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

  // Authenticated Google Drive media stream proxy
  app.get('/api/drive/media/:fileId', requireGoogleAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const fileId = req.params.fileId;
      if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
        throw new HttpError(400, 'Identifiant de média invalide.');
      }
      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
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
    const candidates = [
      path.resolve(process.cwd(), 'google-apps-script', 'Code.gs'),
      path.resolve(__dirname, '..', 'google-apps-script', 'Code.gs'),
    ];
    const scriptPath = candidates.find((p) => fs.existsSync(p));
    const code = scriptPath ? fs.readFileSync(scriptPath, 'utf-8') : '';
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

  return app;
}
