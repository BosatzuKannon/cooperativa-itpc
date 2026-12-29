import "server-only";

import { createClient } from "@supabase/supabase-js";

import { obtenerConfigSupabasePublica } from "./config";

export function createAdminSupabaseClient() {
  const { url } = obtenerConfigSupabasePublica();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!serviceRoleKey) {
    throw new Error(
      "Falta configurar la variable de entorno SUPABASE_SERVICE_ROLE_KEY en el servidor.",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
