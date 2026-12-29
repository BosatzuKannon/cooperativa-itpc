import { ErrorDominio } from "../errors";
import type { TipoAporte, TipoMovimientoReserva } from "../types";

export const NOMBRES_MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

const DESFASE_COLOMBIA_MS = 5 * 60 * 60 * 1000;

export function formatearCOP(monto: number): string {
  if (!Number.isSafeInteger(monto)) {
    throw new ErrorDominio(
      "El valor monetario a formatear debe ser un número entero válido en pesos colombianos.",
    );
  }
  const signo = monto < 0 ? "-$" : "$";
  const digitos = Math.abs(monto)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${signo}${digitos}`;
}

export function obtenerNombreMes(mes: number): string {
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    throw new ErrorDominio("El mes debe ser un número entero entre 1 y 12.");
  }
  const nombre = NOMBRES_MESES[mes - 1];
  if (!nombre) {
    throw new ErrorDominio("El mes debe ser un número entero entre 1 y 12.");
  }
  return nombre;
}

export function etiquetaTipoAporte(tipo: TipoAporte): string {
  switch (tipo) {
    case "MENSUAL":
      return "Mensual";
    case "IGUALACION":
      return "Igualación";
    case "LIQUIDACION":
      return "Liquidación";
    default:
      throw new ErrorDominio("El tipo de aporte indicado no es válido.");
  }
}

export function etiquetaTipoMovimientoReserva(
  tipo: TipoMovimientoReserva,
): string {
  switch (tipo) {
    case "APORTE":
      return "Aporte al fondo";
    case "USO":
      return "Uso del fondo";
    case "AJUSTE":
      return "Ajuste de saldo";
    default:
      throw new ErrorDominio(
        "El tipo de movimiento del fondo de reserva indicado no es válido.",
      );
  }
}

export function formatearFechaISO(fechaIso: string): string {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaIso);
  if (!coincidencia) return fechaIso;
  return `${coincidencia[3]}/${coincidencia[2]}/${coincidencia[1]}`;
}

export function obtenerPeriodoActualColombia(
  fecha: Date = new Date(),
): { anio: number; mes: number } {
  const horaColombia = new Date(fecha.getTime() - DESFASE_COLOMBIA_MS);
  return {
    anio: horaColombia.getUTCFullYear(),
    mes: horaColombia.getUTCMonth() + 1,
  };
}
