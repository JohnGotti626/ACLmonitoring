import {
  VALD_PROFILES_BASE,
  VALD_FORCEDECKS_BASE,
  VALD_DYNAMO_BASE,
  formatDetailedFetchError,
  resolveValdCredentials,
  valdApiFetch,
  verifyStaffBearerToken
} from '../_valdCore.js';

function normalizeProfileRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const profileId = String(raw.profileId || raw.athleteId || raw.id || '').trim();
  if (!profileId) return null;
  const givenName = String(raw.givenName || raw.firstName || raw.nome || '').trim();
  const familyName = String(raw.familyName || raw.lastName || raw.cognome || '').trim();
  const combined =
    `${givenName} ${familyName}`.trim() ||
    String(raw.fullName || raw.name || raw.displayName || '').trim();
  if (!combined) return null;
  return {
    profileId,
    givenName,
    familyName,
    fullName: combined,
    dateOfBirth: raw.dateOfBirth || raw.dob || null,
    email: raw.email || null,
    externalId: raw.externalId || raw.syncId || null
  };
}

function extractArrayFromPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  for (const k of ['profiles', 'athletes', 'items', 'data', 'results']) {
    if (Array.isArray(payload[k])) return payload[k];
  }
  return [];
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const auth = await verifyStaffBearerToken(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  try {
    const creds = await resolveValdCredentials(req);
    if (!creds?.clientId || !creds?.clientSecret || !creds?.tenantId) {
      return res.status(401).json({
        ok: false,
        error: 'VALD Hub non configurato. Inserisci Client ID, Client Secret e Tenant ID.'
      });
    }

    const tid = encodeURIComponent(creds.tenantId);
    const candidateEndpoints = [
      `${VALD_PROFILES_BASE}/profiles?tenantId=${tid}`,
      `${VALD_FORCEDECKS_BASE}/v2019q3/teams/${tid}/athletes`,
      `${VALD_DYNAMO_BASE}/v2022q2/teams/${tid}/athletes`
    ];

    const byId = new Map();
    const errors = [];

    for (const url of candidateEndpoints) {
      try {
        const resp = await valdApiFetch(url, creds);
        if (!resp.ok) {
          const errTxt = await resp.text().catch(() => '');
          errors.push(`${url} -> HTTP ${resp.status}${errTxt ? ` (${errTxt.slice(0, 120)})` : ''}`);
          continue;
        }
        if (resp.status === 204) continue;
        const json = await resp.json().catch(() => null);
        const rows = extractArrayFromPayload(json);
        rows.forEach((raw) => {
          const norm = normalizeProfileRecord(raw);
          if (!norm) return;
          const prev = byId.get(norm.profileId);
          byId.set(norm.profileId, {
            ...(prev || {}),
            ...norm,
            givenName: norm.givenName || prev?.givenName || '',
            familyName: norm.familyName || prev?.familyName || '',
            fullName: norm.fullName || prev?.fullName || ''
          });
        });
        if (byId.size > 0 && url.startsWith(VALD_PROFILES_BASE)) {
          break;
        }
      } catch (e) {
        errors.push(formatDetailedFetchError(e));
      }
    }

    const profiles = Array.from(byId.values()).sort((a, b) =>
      a.fullName.localeCompare(b.fullName, 'it', { sensitivity: 'base' })
    );

    return res.status(200).json({
      ok: true,
      profiles,
      count: profiles.length,
      warnings: profiles.length === 0 ? errors : []
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: formatDetailedFetchError(err, 'Errore caricamento profili VALD Hub'),
      cause: err?.cause?.message || null,
      code: err?.cause?.code || null
    });
  }
}
