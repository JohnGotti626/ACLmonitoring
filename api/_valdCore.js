import crypto from 'crypto';

export const VALD_TOKEN_URL = 'https://auth.prd.vald.com/oauth/token';
export const VALD_PROFILES_BASE = 'https://prd-euw-api-externalprofile.valdperformance.com';
export const VALD_FORCEDECKS_BASE = 'https://prd-euw-api-extforcedecks.valdperformance.com';
export const VALD_DYNAMO_BASE = 'https://prd-euw-api-extdynamo.valdperformance.com';

const COOKIE_NAME = 'vald_cfg';

// Cache OAuth2 token e ResultDefinitions in memoria (istanze warm)
const tokenCache = new Map();
const resultDefsCache = new Map();
let memoryCredentialsBackup = null;

export function formatDetailedFetchError(err, context = '') {
  if (!err) return context ? `${context}: Errore sconosciuto` : 'Errore sconosciuto';
  const baseMsg = err.message || String(err);
  const causeMsg = err.cause?.message || '';
  const causeCode = err.cause?.code || err.code || '';
  const host = err.cause?.hostname ? ` [${err.cause.hostname}]` : '';
  const causeParts = [causeCode, causeMsg].filter(Boolean).join(' — ');
  const full = causeParts ? `${baseMsg} (${causeParts}${host})` : baseMsg;
  return context ? `${context}: ${full}` : full;
}

export function sanitizeCredentials(raw = {}) {
  const clientId = String(raw.clientId || '').trim();
  const clientSecret = String(raw.clientSecret || '').trim();
  const tenantId = String(raw.tenantId || '').trim();
  return { clientId, clientSecret, tenantId };
}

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
  const clean = sanitizeCredentials(creds);
  const sealed = encryptPayload({
    clientId: clean.clientId,
    clientSecret: clean.clientSecret,
    tenantId: clean.tenantId,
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

export function getSupabaseAdminConfig() {
  const url = String(
    process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      ''
  ).trim();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = String(
    process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
  ).trim();
  const effectiveKey = serviceRoleKey || anonKey;
  return {
    url: url && url.startsWith('http') ? url.replace(/\/+$/, '') : '',
    serviceRoleKey,
    anonKey,
    effectiveKey
  };
}

function getSupabaseServerConfig() {
  const { url, effectiveKey } = getSupabaseAdminConfig();
  if (!url || !effectiveKey) return { url: '', key: '' };
  return { url, key: effectiveKey };
}

export async function supabaseServiceFetch(restPath, options = {}) {
  const { url, serviceRoleKey, effectiveKey } = getSupabaseAdminConfig();
  const apiKey = options.requireServiceRole ? serviceRoleKey : effectiveKey;
  if (!url || !apiKey) {
    throw new Error(
      options.requireServiceRole
        ? 'Configurazione server incompleta: SUPABASE_SERVICE_ROLE_KEY mancante.'
        : 'Configurazione Supabase lato server mancante.'
    );
  }
  const cleanPath = String(restPath || '').replace(/^\/+/, '');
  return fetch(`${url}/${cleanPath}`, {
    method: options.method || 'GET',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${options.bearerToken || apiKey}`,
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    ...(options.body !== undefined
      ? { body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body) }
      : {}),
    signal: AbortSignal.timeout(options.timeoutMs || 10000)
  });
}

export async function verifyStaffBearerToken(req) {
  const authHeader = String(req?.headers?.authorization || req?.headers?.Authorization || '').trim();
  const token = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Autenticazione Staff richiesta (token JWT mancante).'
    };
  }

  const { url, serviceRoleKey, anonKey } = getSupabaseAdminConfig();
  const verifyApiKey = anonKey || serviceRoleKey;
  if (!url || !verifyApiKey) {
    return {
      ok: false,
      status: 500,
      error: 'Configurazione Supabase server incompleta per la verifica JWT.'
    };
  }

  try {
    const userResp = await fetch(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: verifyApiKey,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(8000)
    });

    if (!userResp.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Sessione Staff non valida o scaduta. Effettua nuovamente il login.'
      };
    }

    const authUser = await userResp.json().catch(() => null);
    const email = String(authUser?.email || '').trim().toLowerCase();
    if (!email) {
      return {
        ok: false,
        status: 401,
        error: 'Token utente privo di indirizzo email verificato.'
      };
    }

    // Controlla appartenenza reale su public.staff_users (usa service_role se presente, altrimenti il JWT stesso)
    const dbKey = serviceRoleKey || verifyApiKey;
    const dbAuthBearer = serviceRoleKey || token;
    const staffResp = await fetch(
      `${url}/rest/v1/staff_users?email=ilike.${encodeURIComponent(email)}&select=email,role,user_id`,
      {
        method: 'GET',
        headers: {
          apikey: dbKey,
          Authorization: `Bearer ${dbAuthBearer}`,
          Accept: 'application/json'
        },
        signal: AbortSignal.timeout(8000)
      }
    );

    if (!staffResp.ok) {
      return {
        ok: false,
        status: 403,
        error: 'Impossibile verificare i privilegi Staff su public.staff_users.'
      };
    }

    const rows = await staffResp.json().catch(() => []);
    const matched = Array.isArray(rows)
      ? rows.find((r) => String(r?.email || '').trim().toLowerCase() === email)
      : null;

    if (!matched) {
      return {
        ok: false,
        status: 403,
        error: 'Accesso negato: questo account non appartiene al team Staff autorizzato.'
      };
    }

    return { ok: true, user: authUser, email, staffRecord: matched, token };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: formatDetailedFetchError(err, 'Errore verifica sessione Staff')
    };
  }
}

async function readCredentialsFromSupabase() {
  const { url, key } = getSupabaseServerConfig();
  if (!url || !key) return null;
  try {
    const resp = await fetch(
      `${url}/rest/v1/vald_integrations?id=eq.default&select=client_id,client_secret,tenant_id,updated_at`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Accept: 'application/json'
        },
        signal: AbortSignal.timeout(8000)
      }
    );
    if (!resp.ok) return null;
    const rows = await resp.json();
    if (Array.isArray(rows) && rows[0]?.client_id && rows[0]?.client_secret && rows[0]?.tenant_id) {
      return {
        ...sanitizeCredentials({
          clientId: rows[0].client_id,
          clientSecret: rows[0].client_secret,
          tenantId: rows[0].tenant_id
        }),
        updatedAt: rows[0].updated_at || null,
        source: 'database'
      };
    }
  } catch (_) {}
  return null;
}

export async function saveCredentialsToSupabase(creds) {
  const clean = sanitizeCredentials(creds);
  memoryCredentialsBackup = {
    ...clean,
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
        client_id: clean.clientId,
        client_secret: clean.clientSecret,
        tenant_id: clean.tenantId,
        updated_at: new Date().toISOString()
      }),
      signal: AbortSignal.timeout(8000)
    });
    return resp.ok;
  } catch (_) {
    return false;
  }
}

export async function resolveValdCredentials(req) {
  const dbCreds = await readCredentialsFromSupabase();
  if (dbCreds?.clientId && dbCreds?.clientSecret && dbCreds?.tenantId) return dbCreds;

  const cookies = parseCookies(req);
  if (cookies[COOKIE_NAME]) {
    const decoded = decryptPayload(cookies[COOKIE_NAME]);
    if (decoded?.clientId && decoded?.clientSecret && decoded?.tenantId) {
      return {
        ...sanitizeCredentials(decoded),
        updatedAt: decoded.updatedAt || null,
        source: 'cookie'
      };
    }
  }

  const envCreds = sanitizeCredentials({
    clientId: process.env.VALD_CLIENT_ID,
    clientSecret: process.env.VALD_CLIENT_SECRET,
    tenantId: process.env.VALD_TENANT_ID
  });
  if (envCreds.clientId && envCreds.clientSecret && envCreds.tenantId) {
    return {
      ...envCreds,
      updatedAt: null,
      source: 'env'
    };
  }

  if (
    memoryCredentialsBackup?.clientId &&
    memoryCredentialsBackup?.clientSecret &&
    memoryCredentialsBackup?.tenantId
  ) {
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
 * Richiede e mette in cache il token OAuth2 Client Credentials verso Auth0 VALD:
 * POST https://auth.prd.vald.com/oauth/token (JSON body con audience: "vald-api-external")
 */
export async function getValdAccessToken(credsInput, forceRefresh = false) {
  const creds = sanitizeCredentials(credsInput);
  if (!creds.clientId || !creds.clientSecret) {
    throw new Error('Credenziali VALD mancanti: verifica Client ID e Client Secret.');
  }

  const cacheKey = `${creds.clientId}::${creds.tenantId}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.accessToken;
  }

  const jsonBody = JSON.stringify({
    grant_type: 'client_credentials',
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    audience: 'vald-api-external'
  });

  let tokenResp;
  try {
    tokenResp = await fetch(VALD_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: jsonBody,
      signal: AbortSignal.timeout(15000)
    });
  } catch (networkErr) {
    throw new Error(
      formatDetailedFetchError(networkErr, `Connessione a ${VALD_TOKEN_URL} fallita`)
    );
  }

  if (!tokenResp.ok) {
    const errText = await tokenResp.text().catch(() => '');
    throw new Error(
      `OAuth2 VALD rifiutato (HTTP ${tokenResp.status})${errText ? `: ${errText.slice(0, 220)}` : ''}`
    );
  }

  const tokenData = await tokenResp.json().catch(() => null);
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

export async function valdApiFetch(url, credsInput, options = {}) {
  const creds = sanitizeCredentials(credsInput);
  if (!creds.tenantId) {
    throw new Error('Tenant ID VALD mancante.');
  }
  if (!url || url.includes('undefined') || url.includes('null')) {
    throw new Error(`URL endpoint VALD non valido: ${url}`);
  }

  let token = await getValdAccessToken(creds, false);
  const doFetch = async (bearer) => {
    try {
      return await fetch(url, {
        method: options.method || 'GET',
        headers: {
          Authorization: `Bearer ${bearer}`,
          TenantId: creds.tenantId,
          Accept: 'application/json',
          ...(options.headers || {})
        },
        signal: AbortSignal.timeout(20000)
      });
    } catch (networkErr) {
      throw new Error(formatDetailedFetchError(networkErr, `Chiamata VALD (${url}) fallita`));
    }
  };

  let resp = await doFetch(token);
  if (resp.status === 401) {
    token = await getValdAccessToken(creds, true);
    resp = await doFetch(token);
  }
  return resp;
}

export async function fetchForceDecksResultDefinitions(credsInput) {
  const creds = sanitizeCredentials(credsInput);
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
          if (id !== undefined && id !== null) byId.set(String(id), def);
          if (def.resultIdString) byId.set(String(def.resultIdString).toUpperCase(), def);
        });
        resultDefsCache.set(cacheKey, { byId, expiresAt: Date.now() + 3600_000 });
        break;
      }
    } catch (_) {}
  }
  return byId;
}
