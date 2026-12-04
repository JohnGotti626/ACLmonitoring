import {
  VALD_FORCEDECKS_BASE,
  VALD_PROFILES_BASE,
  resolveValdCredentials,
  saveCredentialsToSupabase,
  setEncryptedCredentialsCookie,
  clearEncryptedCredentialsCookie,
  maskIdentifier,
  readRequestJsonBody,
  getValdAccessToken,
  valdApiFetch
} from '../_valdCore.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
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

    const clientId = String(body.clientId || existingCreds?.clientId || '').trim();
    const clientSecret = String(body.clientSecret || existingCreds?.clientSecret || '').trim();
    const tenantId = String(body.tenantId || existingCreds?.tenantId || '').trim();

    if (!clientId || !clientSecret || !tenantId) {
      return res.status(400).json({
        ok: false,
        connected: false,
        error: 'Inserisci Client ID, Client Secret e Tenant ID.'
      });
    }

    const creds = { clientId, clientSecret, tenantId };

    // 1. Verifica OAuth2 verso security.valdperformance.com/connect/token
    await getValdAccessToken(creds, true);

    // 2. Verifica TenantId su endpoint EUW (ForceDecks / External Profiles)
    let tenantVerified = false;
    const probeUrls = [
      `${VALD_FORCEDECKS_BASE}/tests?tenantId=${encodeURIComponent(tenantId)}&modifiedFromUtc=${encodeURIComponent(
        new Date(Date.now() - 86400_000).toISOString()
      )}`,
      `${VALD_PROFILES_BASE}/profiles?tenantId=${encodeURIComponent(tenantId)}`
    ];

    let lastProbeStatus = null;
    for (const probeUrl of probeUrls) {
      try {
        const probeResp = await valdApiFetch(probeUrl, creds);
        lastProbeStatus = probeResp.status;
        if (probeResp.ok || probeResp.status === 204) {
          tenantVerified = true;
          break;
        }
      } catch (_) {}
    }

    if (!tenantVerified && (lastProbeStatus === 401 || lastProbeStatus === 403)) {
      return res.status(403).json({
        ok: false,
        connected: false,
        error: `Token ottenuto, ma il Tenant ID (${maskIdentifier(tenantId)}) non risulta autorizzato (HTTP ${lastProbeStatus}).`
      });
    }

    // 3. Salva credenziali lato server (Supabase + cookie HttpOnly cifrato AES-256-GCM) senza mai esporre clientSecret al frontend
    const persistedInDb = await saveCredentialsToSupabase(creds);
    setEncryptedCredentialsCookie(res, creds);

    return res.status(200).json({
      ok: true,
      connected: true,
      persistedInDb,
      clientIdHint: maskIdentifier(clientId),
      tenantId,
      message: 'Connesso a VALD Hub ✓'
    });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      connected: false,
      error: err?.message || 'Impossibile connettersi a VALD Hub.'
    });
  }
}
