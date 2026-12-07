import {
  VALD_PROFILES_BASE,
  VALD_FORCEDECKS_BASE,
  sanitizeCredentials,
  formatDetailedFetchError,
  resolveValdCredentials,
  saveCredentialsToSupabase,
  setEncryptedCredentialsCookie,
  clearEncryptedCredentialsCookie,
  maskIdentifier,
  readRequestJsonBody,
  getValdAccessToken,
  valdApiFetch,
  verifyStaffBearerToken
} from '../_valdCore.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const auth = await verifyStaffBearerToken(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  if (req.method === 'GET') {
    try {
      const creds = await resolveValdCredentials(req);
      if (!creds) {
        return res.status(200).json({
          connected: false,
          hasCredentials: false,
          source: null,
          clientIdHint: '',
          tenantId: ''
        });
      }
      return res.status(200).json({
        connected: true,
        hasCredentials: true,
        source: creds.source,
        clientIdHint: maskIdentifier(creds.clientId),
        tenantId: creds.tenantId,
        updatedAt: creds.updatedAt || null
      });
    } catch (err) {
      return res.status(200).json({
        connected: false,
        hasCredentials: false,
        error: formatDetailedFetchError(err, 'Controllo stato VALD')
      });
    }
  }

  if (req.method === 'DELETE') {
    clearEncryptedCredentialsCookie(res);
    return res.status(200).json({ ok: true, connected: false });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const body = await readRequestJsonBody(req);
    const existingCreds = await resolveValdCredentials(req);

    const creds = sanitizeCredentials({
      clientId: body.clientId || existingCreds?.clientId || '',
      clientSecret: body.clientSecret || existingCreds?.clientSecret || '',
      tenantId: body.tenantId || existingCreds?.tenantId || ''
    });

    if (!creds.clientId || !creds.clientSecret || !creds.tenantId) {
      return res.status(400).json({
        ok: false,
        connected: false,
        error: 'Inserisci Client ID, Client Secret e Tenant ID (nessun campo può essere vuoto).'
      });
    }

    // 1. Autenticazione OAuth2 ufficiale su https://auth.prd.vald.com/oauth/token
    await getValdAccessToken(creds, true);

    // 2. Verifica Tenant ID sugli endpoint ufficiali VALD Europa (Profiles / ForceDecks)
    const tid = encodeURIComponent(creds.tenantId);
    const probeUrls = [
      `${VALD_PROFILES_BASE}/profiles?tenantId=${tid}`,
      `${VALD_FORCEDECKS_BASE}/tests?tenantId=${tid}`
    ];

    let tenantVerified = false;
    let lastStatus = null;
    let lastBody = '';
    const probeErrors = [];

    for (const probeUrl of probeUrls) {
      try {
        const probeResp = await valdApiFetch(probeUrl, creds);
        lastStatus = probeResp.status;
        if (probeResp.ok || probeResp.status === 204) {
          tenantVerified = true;
          break;
        }
        lastBody = await probeResp.text().catch(() => '');
        probeErrors.push(`${probeUrl} -> HTTP ${probeResp.status}`);
      } catch (probeErr) {
        probeErrors.push(formatDetailedFetchError(probeErr));
      }
    }

    if (!tenantVerified) {
      if (lastStatus === 401 || lastStatus === 403) {
        return res.status(lastStatus).json({
          ok: false,
          connected: false,
          error: `Token OAuth2 ottenuto, ma accesso al Tenant ID rifiutato (HTTP ${lastStatus})${
            lastBody ? `: ${lastBody.slice(0, 180)}` : ''
          }`
        });
      }
      if (probeErrors.length > 0 && lastStatus === null) {
        return res.status(502).json({
          ok: false,
          connected: false,
          error: probeErrors.join(' | ')
        });
      }
    }

    // 3. Salva credenziali lato server (Supabase + cookie HttpOnly cifrato AES-256-GCM) senza mai esporre clientSecret
    const persistedInDb = await saveCredentialsToSupabase(creds);
    setEncryptedCredentialsCookie(res, creds);

    return res.status(200).json({
      ok: true,
      connected: true,
      persistedInDb,
      clientIdHint: maskIdentifier(creds.clientId),
      tenantId: creds.tenantId,
      message: 'Connesso a VALD Hub ✓'
    });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      connected: false,
      error: formatDetailedFetchError(err, 'Errore connessione VALD Hub'),
      cause: err?.cause?.message || null,
      code: err?.cause?.code || null
    });
  }
}
