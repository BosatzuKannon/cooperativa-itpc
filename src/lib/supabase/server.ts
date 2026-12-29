import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { obtenerConfigSupabasePublica } from "./config";

export async function createServerSupabaseClient() {
  const { url, anonKey } = obtenerConfigSupabasePublica();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // En Server Components el almacén de cookies es de solo lectura;
          // src/proxy.ts se encarga de persistir las renovaciones de sesión.
        }
      },
    },
  });
}
