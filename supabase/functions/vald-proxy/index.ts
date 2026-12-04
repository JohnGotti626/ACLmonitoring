// Supabase Edge Function fallback (`vald-proxy`) per ambienti senza Vercel /api routes
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const VALD_TOKEN_URL = 'https://security.valdperformance.com/connect/token';
const VALD_PROFILES_BASE = 'https://prd-euw-api-externalprofile.valdperformance.com';
const VALD_FORCEDECKS_BASE = 'https://prd-euw-api-extforcedecks.valdperformance.com';
const VALD_DYNAMO_BASE = 'https://prd-euw-api-extdynamo.valdperformance.com';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function formatErr(err: unknown, context = '') {
  const e = err as { message?: string; cause?: { message?: string; code?: string } };
  const msg = e?.message || String(err);
  const cause = [e?.cause?.code, e?.cause?.message].filter(Boolean).join(' — ');
  const full = cause ? `${msg} (${cause})` : msg;
  return context ? `${context}: ${full}` : full;
}

function cleanCreds(raw: Record<string, unknown>) {
  return {
    clientId: String(raw?.clientId || '').trim(),
    clientSecret: String(raw?.clientSecret || '').trim(),
    tenantId: String(raw?.tenantId || '').trim()
  };
}

async function getOAuthToken(creds: { clientId: string; clientSecret: string }) {
  const form = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: creds.clientId,
    client_secret: creds.clientSecret
  });
  let resp: Response;
  try {
    resp = await fetch(VALD_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString()
    });
  } catch (err) {
    throw new Error(formatErr(err, `Connessione a ${VALD_TOKEN_URL} fallita`));
  }
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`OAuth2 VALD rifiutato (HTTP ${resp.status})${txt ? `: ${txt.slice(0, 200)}` : ''}`);
  }
  const data = await resp.json();
  if (!data?.access_token) throw new Error('Risposta OAuth2 VALD priva di access_token.');
  return data.access_token as string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get('action') || 'test-connection';
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

    const sbUrl = Deno.env.get('SUPABASE_URL') || '';
    const sbKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
    const sb = sbUrl && sbKey ? createClient(sbUrl, sbKey) : null;

    let savedCreds: { clientId: string; clientSecret: string; tenantId: string } | null = null;
    if (sb) {
      const { data } = await sb
        .from('vald_integrations')
        .select('client_id, client_secret, tenant_id')
        .eq('id', 'default')
        .maybeSingle();
      if (data?.client_id && data?.client_secret && data?.tenant_id) {
        savedCreds = cleanCreds({
          clientId: data.client_id,
          clientSecret: data.client_secret,
          tenantId: data.tenant_id
        });
      }
    }
    if (!savedCreds) {
      const envCreds = cleanCreds({
        clientId: Deno.env.get('VALD_CLIENT_ID') || '',
        clientSecret: Deno.env.get('VALD_CLIENT_SECRET') || '',
        tenantId: Deno.env.get('VALD_TENANT_ID') || ''
      });
      if (envCreds.clientId && envCreds.clientSecret && envCreds.tenantId) {
        savedCreds = envCreds;
      }
    }

    if (action === 'test-connection' && req.method === 'GET') {
      return jsonResponse({
        connected: Boolean(savedCreds),
        hasCredentials: Boolean(savedCreds),
        tenantId: savedCreds?.tenantId || '',
        clientIdHint: savedCreds?.clientId ? `${savedCreds.clientId.slice(0, 4)}…` : ''
      });
    }

    const creds = cleanCreds({
      clientId: body.clientId || savedCreds?.clientId || '',
      clientSecret: body.clientSecret || savedCreds?.clientSecret || '',
      tenantId: body.tenantId || savedCreds?.tenantId || ''
    });

    if (!creds.clientId || !creds.clientSecret || !creds.tenantId) {
      return jsonResponse({ ok: false, error: 'Inserisci Client ID, Client Secret e Tenant ID.' }, 400);
    }

    const token = await getOAuthToken(creds);
    const tid = encodeURIComponent(creds.tenantId);

    if (action === 'test-connection') {
      const probeResp = await fetch(`${VALD_PROFILES_BASE}/profiles?tenantId=${tid}`, {
        headers: { Authorization: `Bearer ${token}`, TenantId: creds.tenantId, Accept: 'application/json' }
      });
      if (probeResp.status === 401 || probeResp.status === 403) {
        return jsonResponse({ ok: false, connected: false, error: `Tenant ID non autorizzato (HTTP ${probeResp.status}).` }, probeResp.status);
      }
      if (sb) {
        await sb.from('vald_integrations').upsert({
          id: 'default',
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
          tenant_id: creds.tenantId,
          updated_at: new Date().toISOString()
        });
      }
      return jsonResponse({
        ok: true,
        connected: true,
        tenantId: creds.tenantId,
        message: 'Connesso a VALD Hub ✓'
      });
    }

    if (action === 'profiles') {
      const pResp = await fetch(`${VALD_PROFILES_BASE}/profiles?tenantId=${tid}`, {
        headers: { Authorization: `Bearer ${token}`, TenantId: creds.tenantId, Accept: 'application/json' }
      });
      if (!pResp.ok) {
        return jsonResponse({ ok: false, error: `VALD Profiles HTTP ${pResp.status}` }, pResp.status);
      }
      const pJson = await pResp.json().catch(() => []);
      const rawArr = Array.isArray(pJson) ? pJson : pJson?.profiles || pJson?.items || [];
      const profiles = rawArr
        .map((r: Record<string, unknown>) => ({
          profileId: String(r.profileId || r.athleteId || r.id || '').trim(),
          givenName: String(r.givenName || r.firstName || '').trim(),
          familyName: String(r.familyName || r.lastName || '').trim(),
          fullName: `${r.givenName || ''} ${r.familyName || ''}`.trim() || String(r.fullName || r.name || '').trim(),
          dateOfBirth: r.dateOfBirth || null
        }))
        .filter((p: { profileId: string; fullName: string }) => p.profileId && p.fullName);
      return jsonResponse({ ok: true, profiles });
    }

    // Minimal sync probe if called via Edge fallback
    const [fdR, dyR] = await Promise.all([
      fetch(`${VALD_FORCEDECKS_BASE}/tests?tenantId=${tid}`, {
        headers: { Authorization: `Bearer ${token}`, TenantId: creds.tenantId, Accept: 'application/json' }
      }).catch(() => null),
      fetch(`${VALD_DYNAMO_BASE}/tests?tenantId=${tid}`, {
        headers: { Authorization: `Bearer ${token}`, TenantId: creds.tenantId, Accept: 'application/json' }
      }).catch(() => null)
    ]);

    return jsonResponse({
      ok: true,
      importedCount: 0,
      records: [],
      warnings: [
        fdR && !fdR.ok ? `ForceDecks HTTP ${fdR.status}` : '',
        dyR && !dyR.ok ? `DynaMo HTTP ${dyR.status}` : ''
      ].filter(Boolean)
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: formatErr(err, 'Errore VALD Edge Proxy') }, 500);
  }
});
