import {
  esRutaPublica,
  obtenerRutaInicioPorRol,
  puedeAccederRuta,
} from "./navigation";
import type { RolUsuario } from "@/lib/types";

export interface ContextoAccesoRuta {
  autenticado: boolean;
  rol: RolUsuario | null;
  esComite: boolean;
  pathname: string;
}

export type DecisionAccesoRuta =
  | { tipo: "permitir" }
  | { tipo: "redirigir"; destino: string };

export function resolverAccesoRuta(
  contexto: ContextoAccesoRuta,
): DecisionAccesoRuta {
  const { autenticado, rol, esComite, pathname } = contexto;

  if (esRutaPublica(pathname)) {
    if (autenticado && rol) {
      return {
        tipo: "redirigir",
        destino: obtenerRutaInicioPorRol(rol, esComite),
      };
    }
    return { tipo: "permitir" };
  }

  if (!autenticado || !rol) {
    return { tipo: "redirigir", destino: "/" };
  }

  if (!puedeAccederRuta(rol, esComite, pathname)) {
    return {
      tipo: "redirigir",
      destino: obtenerRutaInicioPorRol(rol, esComite),
    };
  }

  return { tipo: "permitir" };
}
