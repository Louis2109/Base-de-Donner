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
import { getAccessToken } from './auth';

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
  if (!token) {
    throw new ApiError(401, 'Session expirée. Veuillez vous reconnecter avec Google.', 'NO_TOKEN');
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  if (customSpreadsheetId) headers['x-spreadsheet-id'] = customSpreadsheetId;
  if (customRootFolderId) headers['x-root-folder-id'] = customRootFolderId;

  const res = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, payload.error || `Erreur serveur (${res.status})`, payload.code);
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
  if (!token) throw new ApiError(401, 'Non authentifié');

  const res = await fetch(`/api/drive/media/${encodeURIComponent(fileId)}`, {
    headers: { Authorization: `Bearer ${token}` },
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

  createEmployee: (data: Partial<EmployeeRecord>) =>
    apiFetch<EmployeeRecord>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateEmployee: (id: string, data: Partial<EmployeeRecord>) =>
    apiFetch<EmployeeRecord>(`/api/employees/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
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
    const base64Content = await fileToBase64(params.file);
    return apiFetch<{ file: DriveMediaItem; folderId: string }>('/api/drive/upload', {
      method: 'POST',
      body: JSON.stringify({
        targetFolderId: params.targetFolderId,
        branch: params.branch,
        propertyId: params.propertyId,
        category: params.category,
        fileName: params.file.name,
        mimeType: params.file.type,
        base64Content,
      }),
    });
  },

  deleteDriveFile: (fileId: string) =>
    apiFetch<{ ok: boolean }>(`/api/drive/file/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    }),

  getAppsScriptCode: () => apiFetch<{ code: string }>('/api/apps-script/code'),

  testAppsScriptUrl: (url: string) =>
    apiFetch<{ ok: boolean; status: number; preview: string }>('/api/apps-script/test', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
};
