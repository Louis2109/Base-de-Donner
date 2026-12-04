import crypto from 'node:crypto';

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
];

let cachedToken: { token: string; expiresAt: number } | null = null;
let lastParsedRaw: string | undefined;
let lastParsedCreds: ServiceAccountCredentials | null = null;

function parseServiceAccountCredentials(): ServiceAccountCredentials | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;

  if (raw === lastParsedRaw && lastParsedCreds) {
    return lastParsedCreds;
  }

  let jsonText = raw;
  if (!jsonText.startsWith('{')) {
    try {
      jsonText = Buffer.from(raw, 'base64').toString('utf-8').trim();
    } catch {
      return null;
    }
  }

  try {
    const parsed = JSON.parse(jsonText) as Partial<ServiceAccountCredentials>;
    if (!parsed.client_email || !parsed.private_key) {
      return null;
    }
    const creds: ServiceAccountCredentials = {
      client_email: parsed.client_email.trim(),
      private_key: parsed.private_key.replace(/\\n/g, '\n'),
      token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
    };
    lastParsedRaw = raw;
    lastParsedCreds = creds;
    return creds;
  } catch {
    return null;
  }
}

export function isServiceAccountConfigured(): boolean {
  return Boolean(parseServiceAccountCredentials());
}

export function getServiceAccountEmail(): string | null {
  return parseServiceAccountCredentials()?.client_email || null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function getServiceAccountAccessToken(): Promise<string> {
  const creds = parseServiceAccountCredentials();
  if (!creds) {
    throw new Error('Compte de service Google non configuré côté serveur (GOOGLE_SERVICE_ACCOUNT_JSON).');
  }

  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: SCOPES.join(' '),
      aud: creds.token_uri || 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetch(creds.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(`Échec d’authentification du compte de service Google (${tokenRes.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Jeton Google Service Account introuvable dans la réponse OAuth2.');
  }

  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return cachedToken.token;
}
