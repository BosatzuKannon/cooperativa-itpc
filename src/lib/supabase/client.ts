import { createBrowserClient } from "@supabase/ssr";

import { obtenerConfigSupabasePublica } from "./config";

export function createBrowserSupabaseClient() {
  const { url, anonKey } = obtenerConfigSupabasePublica();
  return createBrowserClient(url, anonKey);
}
