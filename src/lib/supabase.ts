import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let browserClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabaseUrl) {
    throw new Error(
      "Konfigurasi Supabase belum lengkap: NEXT_PUBLIC_SUPABASE_URL tidak ditemukan. Tambahkan variabel tersebut di file .env.local."
    );
  }

  if (!supabaseAnonKey) {
    throw new Error(
      "Konfigurasi Supabase belum lengkap: NEXT_PUBLIC_SUPABASE_ANON_KEY tidak ditemukan. Tambahkan variabel tersebut di file .env.local."
    );
  }

  if (!browserClient) {
    browserClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }

  return browserClient;
}

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, property) {
    const client = getSupabaseClient();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
