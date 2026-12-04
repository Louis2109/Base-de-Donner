import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AuthModeInfo, EmployeeRecord } from '../types/kpms';

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let kpmsSessionToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (email: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (kpmsSessionToken) {
      return;
    }
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user.email || '');
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const fetchAuthMode = async (): Promise<AuthModeInfo> => {
  try {
    const res = await fetch('/api/auth/mode');
    if (!res.ok) {
      return { serviceAccountConfigured: false, serviceAccountEmail: null, adminClaimRequired: false };
    }
    return (await res.json()) as AuthModeInfo;
  } catch {
    return { serviceAccountConfigured: false, serviceAccountEmail: null, adminClaimRequired: false };
  }
};

export const passwordSignIn = async (
  email: string,
  password: string,
  spreadsheetId?: string | null,
  rootFolderId?: string | null
): Promise<{ user: EmployeeRecord; token: string }> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (spreadsheetId) headers['x-spreadsheet-id'] = spreadsheetId;
  if (rootFolderId) headers['x-root-folder-id'] = rootFolderId;

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email, password }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: EmployeeRecord;
    error?: string;
  };
  if (!res.ok || !payload.token || !payload.user) {
    throw new Error(payload.error || `Échec de connexion (${res.status}).`);
  }

  cachedAccessToken = null;
  kpmsSessionToken = payload.token;
  return { user: payload.user, token: payload.token };
};

export const claimAdminPassword = async (
  email: string,
  password: string,
  spreadsheetId?: string | null,
  rootFolderId?: string | null
): Promise<{ user: EmployeeRecord; token: string }> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (spreadsheetId) headers['x-spreadsheet-id'] = spreadsheetId;
  if (rootFolderId) headers['x-root-folder-id'] = rootFolderId;

  const res = await fetch('/api/auth/claim-admin', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email, password }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: EmployeeRecord;
    error?: string;
  };
  if (!res.ok || !payload.token || !payload.user) {
    throw new Error(payload.error || `Impossible de configurer le mot de passe (${res.status}).`);
  }

  cachedAccessToken = null;
  kpmsSessionToken = payload.token;
  return { user: payload.user, token: payload.token };
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Impossible d’obtenir le jeton d’accès Google.');
    }
    kpmsSessionToken = null;
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'ce domaine';
      throw new Error(
        `Domaine non autorisé (${host}). Ajoutez « ${host} » dans Firebase Console → Authentication → Settings → Domaines autorisés.`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'La fenêtre de connexion Google a été bloquée par le navigateur mobile. Autorisez les pop-ups pour ce site puis réessayez.'
      );
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Connexion Google annulée avant la fin.');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('Erreur réseau lors de la connexion Google. Vérifiez votre connexion Internet.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return kpmsSessionToken || cachedAccessToken;
};

export const logout = async (): Promise<void> => {
  kpmsSessionToken = null;
  cachedAccessToken = null;
  try {
    await auth.signOut();
  } catch {
    // ignore Firebase signOut errors when logged in via KPMS password
  }
};
