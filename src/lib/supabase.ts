import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isCloudConfigured, supabaseAnonKey, supabaseUrl } from './cloudConfig';

export { isCloudConfigured };

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isCloudConfigured) throw new Error('Supabase is not configured.');
  if (!client) {
    client = createClient(supabaseUrl as string, supabaseAnonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      realtime: { params: { eventsPerSecond: 8 } },
    });
  }
  return client;
}
