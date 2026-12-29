import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { esRolUsuario } from "@/lib/auth/navigation";
import { resolverAccesoRuta } from "@/lib/auth/route-access";
import { obtenerConfigSupabasePublica } from "@/lib/supabase/config";
import type { RolUsuario } from "@/lib/types";

interface CookieRefrescada {
  name: string;
  value: string;
  options?: CookieOptions;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

export async function proxy(request: NextRequest) {
  const cookiesRefrescadas: CookieRefrescada[] = [];
  let headersRefrescados: Record<string, string> = {};

  function construirRespuesta(destino?: string): NextResponse {
    const respuesta = destino
      ? NextResponse.redirect(new URL(destino, request.url))
      : NextResponse.next({ request });

    for (const cookie of cookiesRefrescadas) {
      respuesta.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    for (const [clave, valor] of Object.entries(headersRefrescados)) {
      respuesta.headers.set(clave, valor);
    }
    return respuesta;
  }

  let config: { url: string; anonKey: string };
  try {
    config = obtenerConfigSupabasePublica();
  } catch {
    const pathnameSinConfig = request.nextUrl.pathname;
    return construirRespuesta(pathnameSinConfig === "/" ? undefined : "/");
  }

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesParaEstablecer, headers) {
        for (const cookie of cookiesParaEstablecer) {
          cookiesRefrescadas.push({
            name: cookie.name,
            value: cookie.value,
            options: cookie.options,
          });
          request.cookies.set(cookie.name, cookie.value);
        }
        headersRefrescados = headers;
      },
    },
  });

  let userId: string | null = null;
  let rol: RolUsuario | null = null;
  let esComite = false;

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userError ? null : userData?.user;
    userId = user?.id ?? null;

    if (userId) {
      const { data: perfilData, error: perfilError } = await supabase
        .from("perfiles")
        .select("rol, es_comite")
        .eq("id", userId)
        .maybeSingle();

      if (!perfilError && esObjeto(perfilData)) {
        const posibleRol: unknown = perfilData.rol;
        if (esRolUsuario(posibleRol)) {
          rol = posibleRol;
          esComite = perfilData.es_comite === true;
        }
      }
    }
  } catch {
    userId = null;
    rol = null;
    esComite = false;
  }

  const decision = resolverAccesoRuta({
    autenticado: Boolean(userId),
    rol,
    esComite,
    pathname: request.nextUrl.pathname,
  });

  if (decision.tipo === "redirigir") {
    return construirRespuesta(decision.destino);
  }
  return construirRespuesta();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
