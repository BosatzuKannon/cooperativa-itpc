import type { CheckCedulaResult } from "./types";

export type DecisionInicioCedula =
  | { accion: "mostrar_error"; mensaje: string }
  | { accion: "solicitar_pin" }
  | { accion: "iniciar_sesion_directo" };

const MENSAJE_CEDULA_NO_REGISTRADA =
  "No encontramos una cuenta registrada con esa cédula. Verifica el número e inténtalo de nuevo.";

export function interpretarResultadoCedula(
  resultado: CheckCedulaResult,
): DecisionInicioCedula {
  if (resultado.error && resultado.error.trim() !== "") {
    return { accion: "mostrar_error", mensaje: resultado.error };
  }
  if (resultado.exists && resultado.requiresPin) {
    return { accion: "solicitar_pin" };
  }
  if (resultado.exists) {
    return { accion: "iniciar_sesion_directo" };
  }
  return { accion: "mostrar_error", mensaje: MENSAJE_CEDULA_NO_REGISTRADA };
}

export function esPinValidoIngreso(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}
