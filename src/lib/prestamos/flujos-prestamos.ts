import { calcularInteresMensual } from "@/lib/calculations";
import { formatearCOP } from "@/lib/aportes/formato";
import { etiquetaEstadoPrestamo } from "./formato";
import type {
  PersonaPorCedulaDatos,
  PrestamoRegistro,
  ResultadoMutacion,
  ResultadoVotoPrestamoDatos,
  SolicitarPrestamoFormularioDatos,
} from "./tipos";
import {
  crearPrestamoRequestSchema,
  crearYDesembolsarPrestamoSchema,
  overridePrestamoSchema,
  votarPrestamoSchema,
  type CrearPrestamoRequestDatos,
  type CrearYDesembolsarPrestamoDatos,
} from "@/lib/validations/prestamos";
import { registrarPagoPrestamoSchema, type RegistrarPagoPrestamoDatos } from "@/lib/validations/pagos";
import type { EstadoPrestamo, VotoComite } from "@/lib/types";

export type ResultadoAccionPrestamo<T> =
  | { tipo: "cancelado" }
  | { tipo: "registrado"; mensaje: string; datos: T }
  | { tipo: "error"; error: string };

const MENSAJE_ERROR_RED =
  "No pudimos comunicarnos con el servidor en este momento. Revisa tu conexión e inténtalo nuevamente.";

function primerError(validacion: { success: false; error: { issues: Array<{ message?: string }> } }, fallback: string): string {
  return validacion.error.issues[0]?.message ?? fallback;
}

export async function ejecutarSolicitudPrestamo(opciones: {
  payload: unknown;
  nombreSolicitante: string;
  confirmar: (mensaje: string) => boolean;
  solicitar: (
    datos: CrearPrestamoRequestDatos | SolicitarPrestamoFormularioDatos,
  ) => Promise<ResultadoMutacion<PrestamoRegistro>>;
}): Promise<ResultadoAccionPrestamo<PrestamoRegistro>> {
  const validacion = crearPrestamoRequestSchema.safeParse(opciones.payload);
  if (!validacion.success) {
    return { tipo: "error", error: primerError(validacion, "Revisa los datos de la solicitud de préstamo.") };
  }
  const datos = validacion.data;
  const mensajeConfirmacion = `¿Confirmas registrar la solicitud de préstamo de ${opciones.nombreSolicitante} por ${formatearCOP(datos.monto_solicitado)}?`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };
  try {
    const resultado = await opciones.solicitar(datos);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return { tipo: "registrado", mensaje: resultado.mensaje, datos: resultado.data };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function ejecutarVotoComite(opciones: {
  prestamoId: string;
  voto: VotoComite;
  comentario?: string | null;
  nombreSolicitante: string;
  monto: number;
  confirmar: (mensaje: string) => boolean;
  votar: (
    prestamoId: string,
    voto: VotoComite,
    comentario?: string | null,
  ) => Promise<ResultadoMutacion<ResultadoVotoPrestamoDatos>>;
}): Promise<ResultadoAccionPrestamo<ResultadoVotoPrestamoDatos>> {
  const validacion = votarPrestamoSchema.safeParse({
    prestamo_id: opciones.prestamoId,
    voto: opciones.voto,
    comentario: opciones.comentario ?? null,
  });
  if (!validacion.success) {
    return { tipo: "error", error: primerError(validacion, "Revisa los datos del voto.") };
  }
  const etiquetaVoto = opciones.voto === "APROBADO" ? "aprobar" : "rechazar";
  const mensajeConfirmacion = `¿Confirmas ${etiquetaVoto} la solicitud de ${opciones.nombreSolicitante} por ${formatearCOP(opciones.monto)}? Esta acción registrará tu voto del comité.`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };
  try {
    const resultado = await opciones.votar(opciones.prestamoId, validacion.data.voto, validacion.data.comentario ?? null);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return { tipo: "registrado", mensaje: resultado.mensaje, datos: resultado.data };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function ejecutarOverridePrestamo(opciones: {
  prestamoId: string;
  motivoExcepcion?: string | null;
  nombreSolicitante: string;
  monto: number;
  confirmar: (mensaje: string) => boolean;
  override: (
    prestamoId: string,
    motivoExcepcion?: string | null,
  ) => Promise<ResultadoMutacion<PrestamoRegistro>>;
}): Promise<ResultadoAccionPrestamo<PrestamoRegistro>> {
  const validacion = overridePrestamoSchema.safeParse({
    prestamo_id: opciones.prestamoId,
    motivo_excepcion: opciones.motivoExcepcion ?? null,
  });
  if (!validacion.success) {
    return { tipo: "error", error: primerError(validacion, "Revisa el motivo de la excepción.") };
  }
  const mensajeConfirmacion = `¿Confirmas autorizar por excepción la solicitud rechazada de ${opciones.nombreSolicitante} por ${formatearCOP(opciones.monto)}? Esta acción dejará el préstamo aprobado para desembolso.`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };
  try {
    const resultado = await opciones.override(opciones.prestamoId, validacion.data.motivo_excepcion ?? null);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return { tipo: "registrado", mensaje: resultado.mensaje, datos: resultado.data };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function ejecutarDesembolsoPrestamo(opciones: {
  prestamoId: string;
  tasaInteresMensual: number | string;
  fechaDesembolso?: string | null;
  nombreSolicitante: string;
  monto: number;
  confirmar: (mensaje: string) => boolean;
  desembolsar: (
    prestamoId: string,
    tasaInteresMensual?: number | string,
    fechaDesembolso?: string,
  ) => Promise<ResultadoMutacion<PrestamoRegistro>>;
}): Promise<ResultadoAccionPrestamo<PrestamoRegistro>> {
  const tasaNumero = typeof opciones.tasaInteresMensual === "string"
    ? Number(opciones.tasaInteresMensual.replace(",", "."))
    : opciones.tasaInteresMensual;
  if (!Number.isFinite(tasaNumero) || tasaNumero <= 0 || tasaNumero > 999.99) {
    return { tipo: "error", error: "La tasa de interés mensual debe ser un número entre 0.01 y 999.99." };
  }
  const mensajeConfirmacion = `¿Confirmas desembolsar el préstamo de ${opciones.nombreSolicitante} por ${formatearCOP(opciones.monto)} con tasa mensual de ${tasaNumero}%?`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };
  try {
    const resultado = await opciones.desembolsar(
      opciones.prestamoId,
      opciones.tasaInteresMensual,
      opciones.fechaDesembolso ?? undefined,
    );
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return { tipo: "registrado", mensaje: resultado.mensaje, datos: resultado.data };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function ejecutarRegistroPagoPrestamo(opciones: {
  payload: unknown;
  nombreSolicitante: string;
  confirmar: (mensaje: string) => boolean;
  registrar: (
    datos: RegistrarPagoPrestamoDatos,
  ) => Promise<ResultadoMutacion<PrestamoRegistro>>;
}): Promise<ResultadoAccionPrestamo<PrestamoRegistro>> {
  const validacion = registrarPagoPrestamoSchema.safeParse(opciones.payload);
  if (!validacion.success) {
    return { tipo: "error", error: primerError(validacion, "Revisa los datos del pago.") };
  }
  const datos = validacion.data;
  const total = datos.abono_capital + datos.pago_intereses;
  const mensajeConfirmacion = `¿Confirmas registrar un pago de ${formatearCOP(total)} para ${opciones.nombreSolicitante} (abono capital ${formatearCOP(datos.abono_capital)}, intereses ${formatearCOP(datos.pago_intereses)})?`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };
  try {
    const resultado = await opciones.registrar(datos);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return { tipo: "registrado", mensaje: resultado.mensaje, datos: resultado.data };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function ejecutarMarcarEnMora(opciones: {
  prestamoId: string;
  nombreSolicitante: string;
  confirmar: (mensaje: string) => boolean;
  marcar: (prestamoId: string) => Promise<ResultadoMutacion<PrestamoRegistro>>;
}): Promise<ResultadoAccionPrestamo<PrestamoRegistro>> {
  const mensajeConfirmacion = `¿Confirmas marcar en mora el préstamo activo de ${opciones.nombreSolicitante}?`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };
  try {
    const resultado = await opciones.marcar(opciones.prestamoId);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return { tipo: "registrado", mensaje: resultado.mensaje, datos: resultado.data };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function ejecutarCreacionDirectaPrestamo(opciones: {
  payload: unknown;
  confirmar: (mensaje: string) => boolean;
  crear: (
    datos: CrearYDesembolsarPrestamoDatos,
  ) => Promise<ResultadoMutacion<PrestamoRegistro>>;
}): Promise<ResultadoAccionPrestamo<PrestamoRegistro>> {
  const validacion = crearYDesembolsarPrestamoSchema.safeParse(opciones.payload);
  if (!validacion.success) {
    return { tipo: "error", error: primerError(validacion, "Revisa los datos del préstamo.") };
  }
  const datos = validacion.data;
  const nombre = datos.nombre_completo?.trim() || `la cédula ${datos.identificacion}`;
  const mensajeConfirmacion = `¿Confirmas crear y desembolsar un préstamo para ${nombre} por ${formatearCOP(datos.monto_solicitado)} con tasa mensual de ${datos.tasa_interes_mensual}%?`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };
  try {
    const resultado = await opciones.crear(datos);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return { tipo: "registrado", mensaje: resultado.mensaje, datos: resultado.data };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export function filtrarPrestamosPorEstado<T extends { estado: EstadoPrestamo }>(
  prestamos: readonly T[],
  estado: EstadoPrestamo | "TODOS",
): T[] {
  if (estado === "TODOS") return [...prestamos];
  return prestamos.filter((prestamo) => prestamo.estado === estado);
}

export function calcularInteresSugeridoPago(
  saldoCapital: number,
  tasaInteresMensual: number | string,
): number {
  return calcularInteresMensual(saldoCapital, tasaInteresMensual);
}

export function etiquetaEstadoParaFiltro(estado: EstadoPrestamo | "TODOS"): string {
  return estado === "TODOS" ? "Todos los estados" : etiquetaEstadoPrestamo(estado);
}

export function resumenPersonaEncontrada(persona: PersonaPorCedulaDatos): string {
  if (!persona.found) return "No se encontró una persona registrada con esa cédula.";
  const nombre = persona.nombre_completo ?? "Sin nombre";
  return `Persona encontrada: ${nombre} (${persona.identificacion}).`;
}
