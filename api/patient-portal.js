import crypto from 'crypto';
import {
  getSupabaseAdminConfig,
  supabaseServiceFetch,
  verifyStaffBearerToken,
  readRequestJsonBody,
  formatDetailedFetchError
} from './_valdCore.js';

const SAFE_PATIENT_SELECT =
  'id,nome,cognome,fase_riabilitativa,fase_attuale,direttive_terapista,esercizi_prescritti,exercises_list,prossimo_controllo';

export function computePatientPortalSignature(patientId, serviceRoleKey) {
  return crypto
    .createHmac('sha256', String(serviceRoleKey))
    .update(String(patientId))
    .digest('hex')
    .slice(0, 24);
}

export function verifyPatientPortalSignature(patientId, providedSig, serviceRoleKey) {
  const pid = String(patientId || '').trim();
  const sig = String(providedSig || '').trim();
  if (!pid || !sig || !serviceRoleKey) return false;
  const expected = computePatientPortalSignature(pid, serviceRoleKey);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(sig, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function resolveRequestOrigin(req, bodyOrigin = '') {
  const explicit = String(bodyOrigin || '').trim().replace(/\/+$/, '');
  if (explicit && /^https?:\/\//i.test(explicit)) return explicit;
  const headerOrigin = String(req?.headers?.origin || '').trim().replace(/\/+$/, '');
  if (headerOrigin && /^https?:\/\//i.test(headerOrigin)) return headerOrigin;
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').trim();
  const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
  return host ? `${proto}://${host}` : 'https://acl-monitoring.vercel.app';
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const { url: supabaseUrl, serviceRoleKey } = getSupabaseAdminConfig();
  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      ok: false,
      error: 'Configurazione server incompleta: SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY mancante.'
    });
  }

  try {
    // -------------------------------------------------------------------------
    // GET: Caricamento dati sicuri paziente + storico workout_logs / cardio_logs
    // -------------------------------------------------------------------------
    if (req.method === 'GET') {
      const action = String(req.query?.action || 'load').trim();
      if (action !== 'load') {
        return res.status(400).json({ ok: false, error: 'Azione GET non supportata.' });
      }

      const patientId = String(req.query?.patientId || '').trim();
      const sig = String(req.query?.sig || '').trim();
      if (!verifyPatientPortalSignature(patientId, sig, serviceRoleKey)) {
        return res.status(403).json({
          ok: false,
          error: 'Link portale paziente non valido o firma scaduta/alterata.'
        });
      }

      const pidEnc = encodeURIComponent(patientId);
      const [patResp, workoutResp, cardioResp] = await Promise.all([
        supabaseServiceFetch(
          `rest/v1/pazienti?id=eq.${pidEnc}&select=${SAFE_PATIENT_SELECT}`,
          { requireServiceRole: true }
        ),
        supabaseServiceFetch(
          `rest/v1/workout_logs?patient_id=eq.${pidEnc}&order=created_at.desc`,
          { requireServiceRole: true }
        ),
        supabaseServiceFetch(
          `rest/v1/cardio_logs?patient_id=eq.${pidEnc}&order=session_date.desc,block_order.asc`,
          { requireServiceRole: true }
        ).catch(() => null)
      ]);

      if (!patResp.ok) {
        const errTxt = await patResp.text().catch(() => '');
        return res.status(patResp.status).json({
          ok: false,
          error: `Errore lettura profilo atleta (${patResp.status})${errTxt ? `: ${errTxt.slice(0, 140)}` : ''}`
        });
      }

      const patRows = await patResp.json().catch(() => []);
      const safePatient = Array.isArray(patRows) && patRows[0] ? patRows[0] : null;
      if (!safePatient) {
        return res.status(404).json({ ok: false, error: 'Atleta non trovato.' });
      }

      const workoutLogs = workoutResp.ok ? await workoutResp.json().catch(() => []) : [];
      const cardioLogs =
        cardioResp && cardioResp.ok ? await cardioResp.json().catch(() => []) : [];

      return res.status(200).json({
        ok: true,
        patient: safePatient,
        workout_logs: Array.isArray(workoutLogs) ? workoutLogs : [],
        cardio_logs: Array.isArray(cardioLogs) ? cardioLogs : []
      });
    }

    const body = await readRequestJsonBody(req);
    const action = String(body.action || req.query?.action || '').trim();

    // -------------------------------------------------------------------------
    // POST action='generate-link': Generazione URL WhatsApp firmato (SOLO STAFF)
    // -------------------------------------------------------------------------
    if (req.method === 'POST' && action === 'generate-link') {
      const auth = await verifyStaffBearerToken(req);
      if (!auth.ok) {
        return res.status(auth.status).json({ ok: false, error: auth.error });
      }

      const patientId = String(body.patientId || '').trim();
      if (!patientId) {
        return res.status(400).json({ ok: false, error: 'patientId mancante.' });
      }

      // Verifica esistenza e recupero nome sicuro paziente
      const patResp = await supabaseServiceFetch(
        `rest/v1/pazienti?id=eq.${encodeURIComponent(patientId)}&select=id,nome,cognome`,
        { requireServiceRole: true }
      );
      const patRows = patResp.ok ? await patResp.json().catch(() => []) : [];
      const pat = Array.isArray(patRows) && patRows[0] ? patRows[0] : null;
      const athleteName = pat
        ? `${pat.nome || ''} ${pat.cognome || ''}`.trim()
        : String(body.patientName || '').trim();

      const sig = computePatientPortalSignature(patientId, serviceRoleKey);
      const origin = resolveRequestOrigin(req, body.origin);
      const url = `${origin}/?portal=client&patientId=${encodeURIComponent(patientId)}&sig=${encodeURIComponent(sig)}`;
      const greeting = athleteName ? `Ciao ${athleteName}, ` : 'Ciao, ';
      const waMessage = `${greeting}ecco il tuo accesso personale al Diario Riabilitazione & Carichi LCA (puoi aggiungerlo alla schermata Home del telefono):\n${url}`;
      const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(waMessage)}`;

      return res.status(200).json({
        ok: true,
        patientId,
        sig,
        url,
        whatsappUrl
      });
    }

    // Tutti i salvataggi/modifiche/eliminazioni cliente richiedono `patientId` e firma `sig` valida
    const patientId = String(body.patientId || req.query?.patientId || '').trim();
    const sig = String(body.sig || req.query?.sig || '').trim();
    if (!verifyPatientPortalSignature(patientId, sig, serviceRoleKey)) {
      return res.status(403).json({
        ok: false,
        error: 'Firma portale paziente non valida o assente.'
      });
    }

    // -------------------------------------------------------------------------
    // POST: Inserimento workout_logs e/o cardio_logs vincolati a patientId
    // -------------------------------------------------------------------------
    if (req.method === 'POST') {
      const rawWorkoutRows = Array.isArray(body.workoutRows)
        ? body.workoutRows
        : body.row
        ? [body.row]
        : [];
      const rawCardioRows = Array.isArray(body.cardioRows) ? body.cardioRows : [];

      const safeWorkoutRows = rawWorkoutRows.map((r) => ({
        ...(r.id ? { id: r.id } : {}),
        patient_id: String(patientId),
        patient_email: r.patient_email || null,
        exercise_name: String(r.exercise_name || 'Esercizio').trim(),
        sets: Number(r.sets) || 1,
        reps: Number(r.reps) || 1,
        weight_kg: Number(r.weight_kg) || 0,
        tempo_speed: r.tempo_speed || '',
        notes: r.notes || '',
        created_at: r.created_at || new Date().toISOString()
      }));

      const safeCardioRows = rawCardioRows.map((c) => ({
        session_id: c.session_id || null,
        patient_id: String(patientId),
        patient_email: c.patient_email || null,
        session_date: c.session_date || new Date().toISOString().slice(0, 10),
        block_order: Number(c.block_order) || 1,
        modality: c.modality === 'ripetute' ? 'ripetute' : 'continuo',
        exercise_note: c.exercise_note || null,
        duration_min: c.duration_min ?? null,
        distance_km: c.distance_km ?? null,
        calculated_pace: c.calculated_pace || null,
        calculated_speed_kmh: c.calculated_speed_kmh ?? null,
        sets: c.sets ?? null,
        work_per_set: c.work_per_set || null,
        rest_time: c.rest_time || null
      }));

      let insertedCardio = [];
      if (safeCardioRows.length > 0) {
        try {
          const cResp = await supabaseServiceFetch('rest/v1/cardio_logs', {
            method: 'POST',
            requireServiceRole: true,
            headers: { Prefer: 'return=representation' },
            body: safeCardioRows
          });
          if (cResp.ok) {
            insertedCardio = await cResp.json().catch(() => []);
          }
        } catch (_) {}
      }

      let insertedWorkouts = [];
      if (safeWorkoutRows.length > 0) {
        const wResp = await supabaseServiceFetch('rest/v1/workout_logs', {
          method: 'POST',
          requireServiceRole: true,
          headers: { Prefer: 'return=representation' },
          body: safeWorkoutRows
        });
        if (!wResp.ok) {
          const errTxt = await wResp.text().catch(() => '');
          return res.status(wResp.status).json({
            ok: false,
            error: `Errore salvataggio allenamento (${wResp.status})${errTxt ? `: ${errTxt.slice(0, 140)}` : ''}`
          });
        }
        insertedWorkouts = await wResp.json().catch(() => []);
      }

      return res.status(200).json({
        ok: true,
        workout_logs: Array.isArray(insertedWorkouts) ? insertedWorkouts : [],
        cardio_logs: Array.isArray(insertedCardio) ? insertedCardio : []
      });
    }

    // -------------------------------------------------------------------------
    // PUT: Modifica riga su workout_logs / cardio_logs vincolata a patientId
    // -------------------------------------------------------------------------
    if (req.method === 'PUT') {
      const targetTable = body.table === 'cardio_logs' ? 'cardio_logs' : 'workout_logs';
      const row = body.row && typeof body.row === 'object' ? body.row : body;
      const logId = String(row.id || body.logId || req.query?.logId || '').trim();
      if (!logId) {
        return res.status(400).json({ ok: false, error: 'ID riga da modificare mancante.' });
      }

      const patchPayload =
        targetTable === 'cardio_logs'
          ? {
              session_date: row.session_date,
              block_order: row.block_order,
              modality: row.modality,
              exercise_note: row.exercise_note ?? null,
              duration_min: row.duration_min ?? null,
              distance_km: row.distance_km ?? null,
              calculated_pace: row.calculated_pace ?? null,
              calculated_speed_kmh: row.calculated_speed_kmh ?? null,
              sets: row.sets ?? null,
              work_per_set: row.work_per_set ?? null,
              rest_time: row.rest_time ?? null
            }
          : {
              exercise_name: String(row.exercise_name || 'Esercizio').trim(),
              sets: Number(row.sets) || 1,
              reps: Number(row.reps) || 1,
              weight_kg: Number(row.weight_kg) || 0,
              tempo_speed: row.tempo_speed ?? '',
              notes: row.notes ?? '',
              created_at: row.created_at || new Date().toISOString()
            };

      const updResp = await supabaseServiceFetch(
        `rest/v1/${targetTable}?id=eq.${encodeURIComponent(logId)}&patient_id=eq.${encodeURIComponent(patientId)}`,
        {
          method: 'PATCH',
          requireServiceRole: true,
          headers: { Prefer: 'return=representation' },
          body: patchPayload
        }
      );

      if (!updResp.ok) {
        const errTxt = await updResp.text().catch(() => '');
        return res.status(updResp.status).json({
          ok: false,
          error: `Errore aggiornamento riga (${updResp.status})${errTxt ? `: ${errTxt.slice(0, 140)}` : ''}`
        });
      }

      const updated = await updResp.json().catch(() => []);
      return res.status(200).json({
        ok: true,
        row: Array.isArray(updated) && updated[0] ? updated[0] : null
      });
    }

    // -------------------------------------------------------------------------
    // DELETE: Eliminazione riga su workout_logs / cardio_logs vincolata a patientId
    // -------------------------------------------------------------------------
    if (req.method === 'DELETE') {
      const targetTable =
        (body.table || req.query?.table) === 'cardio_logs' ? 'cardio_logs' : 'workout_logs';
      const logId = String(body.logId || body.id || req.query?.logId || req.query?.id || '').trim();
      if (!logId) {
        return res.status(400).json({ ok: false, error: 'ID riga da eliminare mancante.' });
      }

      const delResp = await supabaseServiceFetch(
        `rest/v1/${targetTable}?id=eq.${encodeURIComponent(logId)}&patient_id=eq.${encodeURIComponent(patientId)}`,
        {
          method: 'DELETE',
          requireServiceRole: true
        }
      );

      if (!delResp.ok) {
        const errTxt = await delResp.text().catch(() => '');
        return res.status(delResp.status).json({
          ok: false,
          error: `Errore eliminazione riga (${delResp.status})${errTxt ? `: ${errTxt.slice(0, 140)}` : ''}`
        });
      }

      return res.status(200).json({ ok: true, deletedId: logId });
    }

    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: formatDetailedFetchError(err, 'Errore endpoint patient-portal')
    });
  }
}
