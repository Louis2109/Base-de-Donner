import { put as putVercelBlob, uploadPresigned } from '@vercel/blob/client';
import type {
  AvailabilityStatus,
  BootstrapPayload,
  BranchName,
  BuildingRecord,
  DriveMediaItem,
  EmployeeRecord,
  PropertyRecord,
  PublicationStatus,
} from '../types/kpms';
import {
  clearCookieSessionFlag,
  getAccessToken,
  getBlobUploadMethod,
  getMediaStorageMode,
  hasCookieSessionActive,
} from './auth';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let customSpreadsheetId: string | null = null;
let customRootFolderId: string | null = null;

export function setWorkspaceOverride(spreadsheetId: string | null, rootFolderId: string | null) {
  customSpreadsheetId = spreadsheetId;
  customRootFolderId = rootFolderId;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const hasCookie = hasCookieSessionActive();
  if (!token && !hasCookie) {
    throw new ApiError(401, 'Session expirée. Veuillez vous reconnecter.', 'NO_TOKEN');
  }

  const headers: Record<string, string> = {
    'X-Requested-With': 'KPMS-SPA',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  if (customSpreadsheetId) headers['x-spreadsheet-id'] = customSpreadsheetId;
  if (customRootFolderId) headers['x-root-folder-id'] = customRootFolderId;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25_000);

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      signal: init?.signal ?? controller.signal,
      headers: {
        ...headers,
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(504, 'Le serveur met trop de temps à répondre. Réessayez dans un instant.', 'TIMEOUT');
    }
    throw new ApiError(0, 'Impossible de joindre le serveur KPMS. Vérifiez votre connexion Internet.', 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }

  const rawText = await res.text();
  let payload: Record<string, unknown> = {};
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  }

  if (!res.ok) {
    if (res.status === 401) {
      clearCookieSessionFlag();
    }
    const serverError = typeof payload.error === 'string' ? payload.error : '';
    const serverCode = typeof payload.code === 'string' ? payload.code : undefined;
    if (serverError) {
      throw new ApiError(res.status, serverError, serverCode);
    }
    if (res.status === 404) {
      throw new ApiError(404, `Route API introuvable (${url}). Vérifiez que le backend est bien déployé sur Vercel.`, serverCode);
    }
    if (res.status === 504) {
      throw new ApiError(504, 'Délai dépassé côté serveur (504) lors de la connexion à Google Sheets/Drive.', serverCode);
    }
    throw new ApiError(res.status, `Erreur serveur (${res.status}).`, serverCode);
  }
  return payload as T;
}

const mediaBlobCache = new Map<string, string>();

export function clearMediaBlobCache() {
  for (const url of mediaBlobCache.values()) {
    URL.revokeObjectURL(url);
  }
  mediaBlobCache.clear();
}

export async function fetchDriveMediaObjectUrl(fileId: string): Promise<string> {
  const cached = mediaBlobCache.get(fileId);
  if (cached) return cached;

  const token = await getAccessToken();
  const hasCookie = hasCookieSessionActive();
  if (!token && !hasCookie) throw new ApiError(401, 'Non authentifié');

  const mediaUrl = fileId.startsWith('vblob:')
    ? `/api/blob/view?pathname=${encodeURIComponent(fileId.slice(6))}`
    : `/api/drive/media/${encodeURIComponent(fileId)}`;

  const res = await fetch(mediaUrl, {
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'KPMS-SPA',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    throw new Error('Impossible de charger le média');
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  mediaBlobCache.set(fileId, objUrl);
  return objUrl;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Erreur de lecture du fichier ${file.name}`));
    reader.readAsDataURL(file);
  });
}

const BRANCH_CODE_MAP: Record<BranchName, string> = {
  'KEDIMAX ESPACE COMMERCIAL': 'COM',
  'KEDIMAX STAY': 'STAY',
  'KEDIMAX PRESTIGE': 'PRE',
  'KEDIMAX PATRIMOINE': 'PAT',
};

function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  return map[ext] || 'application/octet-stream';
}

function buildClientBlobPathname(
  branch: BranchName | undefined,
  propertyId: string | undefined,
  category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS',
  fileName: string
): string {
  const branchCode = branch ? BRANCH_CODE_MAP[branch] || 'GEN' : 'GEN';
  const propSegment = (propertyId || 'DRAFT').replace(/[^a-zA-Z0-9_-]/g, '') || 'DRAFT';
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.') || 'fichier';
  return `kedimax/${branchCode}/${propSegment}/${category}/${Date.now()}_${safeName}`;
}

export const kpmsApi = {
  bootstrap: () => apiFetch<BootstrapPayload>('/api/workspace/bootstrap'),

  initDatabase: (spreadsheetId?: string, rootFolderId?: string) =>
    apiFetch<BootstrapPayload>('/api/system/init', {
      method: 'POST',
      body: JSON.stringify({ spreadsheetId, rootFolderId }),
    }),

  createProperty: (data: Partial<PropertyRecord>) =>
    apiFetch<PropertyRecord>('/api/properties', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateProperty: (id: string, data: Partial<PropertyRecord>) =>
    apiFetch<PropertyRecord>(`/api/properties/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  updatePropertyStatus: (
    id: string,
    payload: { STATUT?: AvailabilityStatus; STATUT_PUBLICATION?: PublicationStatus }
  ) =>
    apiFetch<PropertyRecord>(`/api/properties/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteProperty: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/properties/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createBuilding: (data: Partial<BuildingRecord>) =>
    apiFetch<BuildingRecord>('/api/buildings', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateBuilding: (id: string, data: Partial<BuildingRecord>) =>
    apiFetch<BuildingRecord>(`/api/buildings/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteBuilding: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/buildings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createEmployee: (data: Partial<EmployeeRecord> & { PASSWORD?: string }) =>
    apiFetch<EmployeeRecord>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateEmployee: (id: string, data: Partial<EmployeeRecord> & { PASSWORD?: string }) =>
    apiFetch<EmployeeRecord>(`/api/employees/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  updateParameter: (key: string, label: string, values: string[]) =>
    apiFetch<{ ok: boolean }>(`/api/parameters/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ label, values }),
    }),

  uploadDriveMedia: async (params: {
    file: File;
    category: 'PHOTOS' | 'VIDEOS' | 'DOCUMENTS';
    targetFolderId?: string;
    branch?: BranchName;
    propertyId?: string;
  }): Promise<{ file: DriveMediaItem; folderId: string }> => {
    const mimeType = inferMimeType(params.file);

    if (getMediaStorageMode() === 'vercel-blob') {
      let blobPathname: string;
      let blobContentType: string | undefined;

      if (getBlobUploadMethod() === 'client-token') {
        const { token, pathname } = await apiFetch<{ token: string; pathname: string }>(
          '/api/blob/client-token',
          {
            method: 'POST',
            body: JSON.stringify({
              fileName: params.file.name,
              mimeType,
              sizeBytes: params.file.size,
              category: params.category,
              branch: params.branch,
              propertyId: params.propertyId,
            }),
          }
        );

        const blob = await putVercelBlob(pathname, params.file, {
          access: 'private',
          token,
          contentType: mimeType,
          multipart: params.file.size > 4 * 1024 * 1024,
        });
        blobPathname = blob.pathname;
        blobContentType = blob.contentType;
      } else {
        const token = await getAccessToken();
        const hasCookie = hasCookieSessionActive();
        if (!token && !hasCookie) {
          throw new ApiError(401, 'Session expirée. Veuillez vous reconnecter.', 'NO_TOKEN');
        }

        const pathname = buildClientBlobPathname(
          params.branch,
          params.propertyId,
          params.category,
          params.file.name
        );

        const reqHeaders: Record<string, string> = {
          'X-Requested-With': 'KPMS-SPA',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(customSpreadsheetId ? { 'x-spreadsheet-id': customSpreadsheetId } : {}),
          ...(customRootFolderId ? { 'x-root-folder-id': customRootFolderId } : {}),
        };

        const blob = await uploadPresigned(pathname, params.file, {
          access: 'private',
          handleUploadUrl: '/api/blob/presigned',
          headers: reqHeaders,
          contentType: mimeType,
          multipart: params.file.size > 4 * 1024 * 1024,
          clientPayload: JSON.stringify({
            mimeType,
            sizeBytes: params.file.size,
            category: params.category,
            branch: params.branch,
          }),
        });
        blobPathname = blob.pathname;
        blobContentType = blob.contentType;
      }

      return apiFetch<{ file: DriveMediaItem; folderId: string }>('/api/blob/complete', {
        method: 'POST',
        body: JSON.stringify({
          pathname: blobPathname,
          fileName: params.file.name,
          mimeType: blobContentType || mimeType,
          size: params.file.size,
          category: params.category,
          targetFolderId: params.targetFolderId,
        }),
      });
    }

    const base64Content = await fileToBase64(params.file);
    return apiFetch<{ file: DriveMediaItem; folderId: string }>('/api/drive/upload', {
      method: 'POST',
      body: JSON.stringify({
        targetFolderId: params.targetFolderId,
        branch: params.branch,
        propertyId: params.propertyId,
        category: params.category,
        fileName: params.file.name,
        mimeType,
        base64Content,
      }),
    });
  },

  deleteDriveFile: (fileId: string) =>
    fileId.startsWith('vblob:')
      ? apiFetch<{ ok: boolean }>(`/api/blob/file?pathname=${encodeURIComponent(fileId.slice(6))}`, {
          method: 'DELETE',
        })
      : apiFetch<{ ok: boolean }>(`/api/drive/file/${encodeURIComponent(fileId)}`, {
          method: 'DELETE',
        }),

  getAppsScriptCode: () => apiFetch<{ code: string }>('/api/apps-script/code'),

  testAppsScriptUrl: (url: string) =>
    apiFetch<{ ok: boolean; status: number; preview: string }>('/api/apps-script/test', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
};
