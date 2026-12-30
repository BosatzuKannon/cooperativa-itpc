import type { EstadoPrestamo } from "@/lib/types";

export function etiquetaEstadoPrestamo(estado: EstadoPrestamo): string {
  switch (estado) {
    case "PENDIENTE_APROBACION":
      return "Pendiente de aprobación";
    case "APROBADO":
      return "Aprobado";
    case "RECHAZADO":
      return "Rechazado";
    case "ACTIVO":
      return "Activo";
    case "EN_MORA":
      return "En mora";
    case "CANCELADO":
      return "Cancelado";
  }
}

export function clasesBadgeEstadoPrestamo(estado: EstadoPrestamo): string {
  const base =
    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset";
  switch (estado) {
    case "PENDIENTE_APROBACION":
      return `${base} bg-amber-50 text-amber-800 ring-amber-600/20`;
    case "APROBADO":
      return `${base} bg-sky-50 text-sky-800 ring-sky-600/20`;
    case "RECHAZADO":
      return `${base} bg-red-50 text-red-700 ring-red-600/20`;
    case "ACTIVO":
      return `${base} bg-emerald-50 text-emerald-700 ring-emerald-600/20`;
    case "EN_MORA":
      return `${base} bg-orange-50 text-orange-800 ring-orange-600/20`;
    case "CANCELADO":
      return `${base} bg-slate-100 text-slate-700 ring-slate-500/20`;
  }
}

export function formatearTasaInteres(tasa: number | string): string {
  const numero = typeof tasa === "string" ? Number(tasa.trim()) : tasa;
  if (!Number.isFinite(numero)) return "0%";
  const centesimas = Math.round(numero * 100);
  const signo = centesimas < 0 ? "-" : "";
  const absoluto = Math.abs(centesimas);
  const entero = Math.floor(absoluto / 100);
  const resto = absoluto % 100;
  if (resto === 0) return `${signo}${entero}%`;
  if (resto % 10 === 0) return `${signo}${entero},${Math.floor(resto / 10)}%`;
  return `${signo}${entero},${String(resto).padStart(2, "0")}%`;
}

export function obtenerFechaHoyColombia(fecha: Date = new Date()): string {
  return new Date(fecha.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function formatearPeriodoInteres(anio: number, mes: number): string {
  return `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}`;
}
