import "server-only";

import { redirect } from "next/navigation";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { RolUsuario } from "@/lib/types";
import { esRolUsuario, puedeAccederRuta, obtenerRutaInicioPorRol } from "./navigation";

export interface SesionUsuario {
  userId: string;
  socioId: string;
  nombreCompleto: string;
  rol: RolUsuario;
  esComite: boolean;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

export async function obtenerSesionActual(): Promise<SesionUsuario | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userData?.user;

    if (userError || !user) {
      return null;
    }

    const { data: perfilData, error: perfilError } = await supabase
      .from("perfiles")
      .select("socio_id, rol, es_comite")
      .eq("id", user.id)
      .maybeSingle();

    if (perfilError || !esObjeto(perfilData)) {
      return null;
    }

    const socioId = perfilData.socio_id;
    const rol = perfilData.rol;
    const esComite = perfilData.es_comite === true;

    if (typeof socioId !== "string" || !esRolUsuario(rol)) {
      return null;
    }

    const { data: socioData } = await supabase
      .from("socios")
      .select("nombre_completo")
      .eq("id", socioId)
      .maybeSingle();

    const nombreCompleto =
      esObjeto(socioData) && typeof socioData.nombre_completo === "string"
        ? socioData.nombre_completo
        : "Usuario";

    return {
      userId: user.id,
      socioId,
      nombreCompleto,
      rol,
      esComite,
    };
  } catch {
    return null;
  }
}

export async function requerirSesion(): Promise<SesionUsuario> {
  const sesion = await obtenerSesionActual();
  if (!sesion) {
    redirect("/");
  }
  return sesion;
}

export async function requerirRolParaRuta(
  pathname: string,
): Promise<SesionUsuario> {
  const sesion = await requerirSesion();
  if (!puedeAccederRuta(sesion.rol, sesion.esComite, pathname)) {
    redirect(obtenerRutaInicioPorRol(sesion.rol, sesion.esComite));
  }
  return sesion;
}
