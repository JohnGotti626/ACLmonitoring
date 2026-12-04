import crypto from 'crypto';

export const VALD_TOKEN_URL = 'https://security.valdperformance.com/connect/token';
export const VALD_TOKEN_FALLBACK_URL = 'https://auth.prd.vald.com/oauth/token';
export const VALD_FORCEDECKS_BASE = 'https://prd-euw-api-extforcedecks.valdperformance.com';
export const VALD_DYNAMO_BASE = 'https://prd-euw-api-extdynamo.valdperformance.com';
export const VALD_PROFILES_BASE = 'https://prd-euw-api-externalprofile.valdperformance.com';
export const VALD_TENANTS_BASE = 'https://prd-euw-api-externaltenants.valdperformance.com';

const COOKIE_NAME = 'vald_cfg';

// Cache OAuth2 token e ResultDefinitions in memoria (riutilizzata su istanze serverless warm)
const tokenCache = new Map();
const resultDefsCache = new Map();
let memoryCredentialsBackup = null;

function getEncryptionKey() {
  const rawSecret =
    process.env.VALD_COOKIE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    'acl-rts-monitor-vald-cookie-secret-v1';
  return crypto.createHash('sha256').update(String(rawSecret)).digest();
}

function encryptPayload(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const json = JSON.stringify(obj);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted);
  } catch (_) {
    return null;
  }
}

function parseCookies(req) {
  const header = req?.headers?.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) out[key] = val;
  });
  return out;
}

export function setEncryptedCredentialsCookie(res, creds) {
  const sealed = encryptPayload({
    clientId: creds.clientId,
    clientSecret: creds.clientSecret,
    tenantId: creds.tenantId,
    updatedAt: new Date().toISOString()
  });
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(sealed)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=31536000'
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearEncryptedCredentialsCookie(res) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getSupabaseServerConfig() {
  const url =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';
  return { url: url.replace(/\/+$/, ''), key };
}

async function readCredentialsFromSupabase() {
  const { url, key } = getSupabaseServerConfig();
  if (!url || !key) return null;
  try {
    const resp = await fetch(`${url}/rest/v1/vald_integrations?id=eq.default&select=client_id,client_secret,tenant_id,updated_at`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json'
      }
    });
    if (!resp.ok) return null;
    const rows = await resp.json();
    if (Array.isArray(rows) && rows[0]?.client_id && rows[0]?.client_secret && rows[0]?.tenant_id) {
      return {
        clientId: String(rows[0].client_id).trim(),
        clientSecret: String(rows[0].client_secret).trim(),
        tenantId: String(rows[0].tenant_id).trim(),
        updatedAt: rows[0].updated_at || null,
        source: 'database'
      };
    }
  } catch (_) {}
  return null;
}

export async function saveCredentialsToSupabase(creds) {
  memoryCredentialsBackup = {
    clientId: creds.clientId,
    clientSecret: creds.clientSecret,
    tenantId: creds.tenantId,
    updatedAt: new Date().toISOString(),
    source: 'memory'
  };
  const { url, key } = getSupabaseServerConfig();
  if (!url || !key) return false;
  try {
    const resp = await fetch(`${url}/rest/v1/vald_integrations`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify({
        id: 'default',
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        tenant_id: creds.tenantId,
        updated_at: new Date().toISOString()
      })
    });
    return resp.ok;
  } catch (_) {
    return false;
  }
}

export async function resolveValdCredentials(req) {
  const dbCreds = await readCredentialsFromSupabase();
  if (dbCreds) return dbCreds;

  const cookies = parseCookies(req);
  if (cookies[COOKIE_NAME]) {
    const decoded = decryptPayload(cookies[COOKIE_NAME]);
    if (decoded?.clientId && decoded?.clientSecret && decoded?.tenantId) {
      return {
        clientId: String(decoded.clientId).trim(),
        clientSecret: String(decoded.clientSecret).trim(),
        tenantId: String(decoded.tenantId).trim(),
        updatedAt: decoded.updatedAt || null,
        source: 'cookie'
      };
    }
  }

  if (
    process.env.VALD_CLIENT_ID &&
    process.env.VALD_CLIENT_SECRET &&
    process.env.VALD_TENANT_ID
  ) {
    return {
      clientId: String(process.env.VALD_CLIENT_ID).trim(),
      clientSecret: String(process.env.VALD_CLIENT_SECRET).trim(),
      tenantId: String(process.env.VALD_TENANT_ID).trim(),
      updatedAt: null,
      source: 'env'
    };
  }

  if (memoryCredentialsBackup?.clientId && memoryCredentialsBackup?.clientSecret) {
    return memoryCredentialsBackup;
  }

  return null;
}

export function maskIdentifier(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 6) return `${s.slice(0, 2)}***`;
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

export async function readRequestJsonBody(req) {
  if (req?.body && typeof req.body === 'object') return req.body;
  if (typeof req?.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (_) {
      return {};
    }
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (_) {
    return {};
  }
}

/**
 * Richiede e mette in cache il token OAuth2 Client Credentials verso VALD Hub
 */
export async function getValdAccessToken(creds, forceRefresh = false) {
  if (!creds?.clientId || !creds?.clientSecret) {
    throw new Error('Credenziali VALD mancanti (Client ID / Client Secret).');
  }

  const cacheKey = `${creds.clientId}::${creds.tenantId || ''}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.accessToken;
  }

  const formParams = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: creds.clientId,
    client_secret: creds.clientSecret
  });

  let tokenResp = await fetch(VALD_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formParams.toString()
  });

  if (!tokenResp.ok) {
    const primaryErrText = await tokenResp.text().catch(() => '');
    const authParams = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      audience: 'vald-api-external'
    });
    const fallbackResp = await fetch(VALD_TOKEN_FALLBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: authParams.toString()
    });
    if (!fallbackResp.ok) {
      const fbErr = await fallbackResp.text().catch(() => '');
      throw new Error(
        `Autenticazione VALD rifiutata (${tokenResp.status}): ${primaryErrText || fbErr || 'Verifica Client ID e Client Secret'}`
      );
    }
    tokenResp = fallbackResp;
  }

  const tokenData = await tokenResp.json();
  if (!tokenData?.access_token) {
    throw new Error('Risposta OAuth2 VALD priva di access_token.');
  }

  const expiresInSec = Number(tokenData.expires_in) || 3600;
  tokenCache.set(cacheKey, {
    accessToken: tokenData.access_token,
    expiresAt: Date.now() + expiresInSec * 1000
  });
  return tokenData.access_token;
}

export async function valdApiFetch(url, creds, options = {}) {
  let token = await getValdAccessToken(creds, false);
  const doFetch = (bearer) =>
    fetch(url, {
      method: options.method || 'GET',
      headers: {
        Authorization: `Bearer ${bearer}`,
        TenantId: creds.tenantId,
        Accept: 'application/json',
        ...(options.headers || {})
      }
    });

  let resp = await doFetch(token);
  if (resp.status === 401) {
    token = await getValdAccessToken(creds, true);
    resp = await doFetch(token);
  }
  return resp;
}

export async function fetchForceDecksResultDefinitions(creds) {
  const cacheKey = `${creds.tenantId || 'default'}`;
  const cached = resultDefsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.byId;
  }

  const byId = new Map();
  const candidateUrls = [
    `${VALD_FORCEDECKS_BASE}/resultdefinitions`,
    `${VALD_FORCEDECKS_BASE}/v2019q3/resultdefinitions`
  ];

  for (const url of candidateUrls) {
    try {
      const resp = await valdApiFetch(url, creds);
      if (!resp.ok) continue;
      const payload = await resp.json();
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.resultDefinitions)
        ? payload.resultDefinitions
        : Array.isArray(payload?.items)
        ? payload.items
        : [];
      if (list.length > 0) {
        list.forEach((def) => {
          const id = def.resultId ?? def.id;
          if (id !== undefined && id !== null) {
            byId.set(String(id), def);
          }
          if (def.resultIdString) {
            byId.set(String(def.resultIdString).toUpperCase(), def);
          }
        });
        resultDefsCache.set(cacheKey, {
          byId,
          expiresAt: Date.now() + 3600_000
        });
        break;
      }
    } catch (_) {}
  }
  return byId;
}
