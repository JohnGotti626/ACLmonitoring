import { createClient } from '@supabase/supabase-js';

// Estrazione URL e ANON KEY esclusivamente dalle variabili di ambiente Vite
const supabaseUrl = String(import.meta.env?.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = String(import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    '❌ ERRORE SUPABASE CONFIG: definisci VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nelle variabili d’ambiente.'
  );
}

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-supabase-project-url')
);

// Inizializzazione del client Supabase Cloud con sessione persistente reale
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

/**
 * Registra un evento di audit log su Supabase
 */
export async function createAuditLog({ userId, userEmail, role, event, details = {} }) {
  const timestamp = new Date().toISOString();
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: new Error('Supabase non configurato') };
  }

  try {
    const { data, error } = await supabase.from('audit_logs').insert([
      {
        user_id: userId || null,
        user_email: userEmail,
        ruolo_utente: role,
        evento: event,
        dettagli: details,
        created_at: timestamp
      }
    ]);

    if (error) {
      console.warn('Errore salvataggio audit_log su Supabase:', error.message);
      return { success: false, error };
    }
    return { success: true, data };
  } catch (err) {
    console.error('Eccezione audit log:', err);
    return { success: false, error: err };
  }
}
