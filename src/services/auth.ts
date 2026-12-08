import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AuthModeInfo, EmployeeRecord } from '../types/kpms';

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

let auth: Auth;
try {
  auth = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
      inMemoryPersistence,
    ],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch {
  auth = getAuth(app);
}

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let inFlightGoogleSignIn: Promise<{ user: User; accessToken: string }> | null = null;
let cachedAccessToken: string | null = null;
let kpmsSessionToken: string | null = null;
let hasCookieSession = false;
let currentMediaStorage: 'vercel-blob' | 'google-drive' = 'google-drive';
let currentBlobUploadMethod: 'client-token' | 'presigned' = 'presigned';

export const hasCookieSessionActive = (): boolean => hasCookieSession;
export const clearCookieSessionFlag = (): void => {
  hasCookieSession = false;
};
export const getMediaStorageMode = (): 'vercel-blob' | 'google-drive' => currentMediaStorage;
export const getBlobUploadMethod = (): 'client-token' | 'presigned' => currentBlobUploadMethod;

if (typeof window !== 'undefined') {
  const flagKey = '__kpmsFirebasePopupGuardAttached';
  const win = window as unknown as Record<string, boolean>;
  if (!win[flagKey]) {
    win[flagKey] = true;
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      const msg = reason instanceof Error ? reason.message : String(reason || '');
      if (msg.includes('INTERNAL ASSERTION FAILED: Pending promise was never set')) {
        event.preventDefault();
        isSigningIn = false;
        inFlightGoogleSignIn = null;
      }
    });
  }
}

export const initAuth = (
  onAuthSuccess?: (email: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (kpmsSessionToken || hasCookieSession) {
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
    const res = await fetch('/api/auth/mode', {
      credentials: 'same-origin',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) {
      return {
        serviceAccountConfigured: false,
        serviceAccountEmail: null,
        adminClaimRequired: false,
        mediaStorage: 'google-drive',
      };
    }
    const info = (await res.json()) as AuthModeInfo;
    currentMediaStorage = info.mediaStorage === 'vercel-blob' ? 'vercel-blob' : 'google-drive';
    currentBlobUploadMethod = info.blobUploadMethod === 'client-token' ? 'client-token' : 'presigned';
    return info;
  } catch {
    return {
      serviceAccountConfigured: false,
      serviceAccountEmail: null,
      adminClaimRequired: false,
      mediaStorage: 'google-drive',
    };
  }
};

export const restoreSession = async (): Promise<{
  authenticated: boolean;
  user: { email: string; name: string; role: string } | null;
}> => {
  try {
    const res = await fetch('/api/auth/session', {
      credentials: 'same-origin',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) {
      hasCookieSession = false;
      return { authenticated: false, user: null };
    }
    const payload = (await res.json()) as {
      authenticated?: boolean;
      user?: { email: string; name: string; role: string } | null;
    };
    if (payload.authenticated && payload.user?.email) {
      hasCookieSession = true;
      return { authenticated: true, user: payload.user };
    }
    hasCookieSession = false;
    return { authenticated: false, user: null };
  } catch {
    hasCookieSession = false;
    return { authenticated: false, user: null };
  }
};

export const passwordSignIn = async (
  email: string,
  password: string,
  spreadsheetId?: string | null,
  rootFolderId?: string | null
): Promise<{ user: EmployeeRecord; token: string }> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'KPMS-SPA',
  };
  if (spreadsheetId) headers['x-spreadsheet-id'] = spreadsheetId;
  if (rootFolderId) headers['x-root-folder-id'] = rootFolderId;

  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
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
  hasCookieSession = true;
  return { user: payload.user, token: payload.token };
};

export const claimAdminPassword = async (
  email: string,
  password: string,
  spreadsheetId?: string | null,
  rootFolderId?: string | null
): Promise<{ user: EmployeeRecord; token: string }> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'KPMS-SPA',
  };
  if (spreadsheetId) headers['x-spreadsheet-id'] = spreadsheetId;
  if (rootFolderId) headers['x-root-folder-id'] = rootFolderId;

  const res = await fetch('/api/auth/claim-admin', {
    method: 'POST',
    credentials: 'same-origin',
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
  hasCookieSession = true;
  return { user: payload.user, token: payload.token };
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  if (inFlightGoogleSignIn) {
    return inFlightGoogleSignIn;
  }

  inFlightGoogleSignIn = (async () => {
    try {
      isSigningIn = true;
      const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Impossible d’obtenir le jeton d’accès Google.');
      }
      kpmsSessionToken = null;
      cachedAccessToken = credential.accessToken;
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      const message = err instanceof Error ? err.message : '';

      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'ce domaine';
        throw new Error(
          `Domaine non autorisé (${host}). Ajoutez « ${host} » dans Firebase Console → Authentication → Settings → Domaines autorisés.`
        );
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'La fenêtre de connexion Google a été bloquée par le navigateur. Autorisez les pop-ups pour ce site puis réessayez.'
        );
      }
      if (code === 'auth/popup-closed-by-user') {
        throw new Error('Connexion Google annulée avant la fin.');
      }
      if (code === 'auth/cancelled-popup-request') {
        throw new Error('La fenêtre de connexion Google a été annulée. Veuillez réessayer.');
      }
      if (code === 'auth/web-storage-unsupported') {
        throw new Error(
          'Le stockage du navigateur est bloqué dans cet aperçu. Ouvrez l’application dans un nouvel onglet ou utilisez la connexion par mot de passe.'
        );
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Erreur réseau lors de la connexion Google. Vérifiez votre connexion Internet.');
      }
      if (code === 'auth/internal-error' || message.includes('INTERNAL ASSERTION FAILED')) {
        throw new Error('La connexion Google a été interrompue avant la fin. Veuillez réessayer.');
      }
      throw err;
    } finally {
      isSigningIn = false;
      inFlightGoogleSignIn = null;
    }
  })();

  return inFlightGoogleSignIn;
};

export const getAccessToken = async (): Promise<string | null> => {
  return kpmsSessionToken || cachedAccessToken;
};

export const logout = async (): Promise<void> => {
  kpmsSessionToken = null;
  cachedAccessToken = null;
  hasCookieSession = false;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'KPMS-SPA' },
    });
  } catch {
    // ignore network errors on cookie logout
  }
  try {
    await auth.signOut();
  } catch {
    // ignore Firebase signOut errors when logged in via KPMS password
  }
};
