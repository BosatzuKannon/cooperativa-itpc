import {
  etiquetaTipoAporte,
  etiquetaTipoMovimientoReserva,
  formatearCOP,
  obtenerNombreMes,
} from "./formato";
import type {
  ChecklistAportesDatos,
  DatosRegistroAporteIndividual,
  DatosRegistroAporteMensual,
  DatosRegistroMovimientoReserva,
  ItemChecklistAportes,
  ResultadoMutacion,
} from "./tipos";
import {
  registrarAporteIndividualSchema,
  registrarMovimientoReservaSchema,
  type RegistrarAporteIndividualDatos,
  type RegistrarMovimientoReservaDatos,
} from "@/lib/validations/aportes";

export type ResultadoAccionChecklist =
  | { tipo: "cancelado" }
  | {
      tipo: "actualizado";
      mensaje: string;
      socioIdsRegistrados: string[];
      montoRegistrado: number;
    }
  | { tipo: "error"; error: string };

export type ResultadoFormularioAccion<T> =
  | { tipo: "cancelado" }
  | { tipo: "registrado"; mensaje: string; datos: T }
  | { tipo: "error"; error: string };

const MENSAJE_ERROR_RED =
  "No pudimos comunicarnos con el servidor en este momento. Revisa tu conexión e inténtalo nuevamente.";

export async function marcarSocioPagadoChecklist(opciones: {
  socio: ItemChecklistAportes;
  anio: number;
  mes: number;
  cuotaSugerida: number;
  confirmar: (mensaje: string) => boolean;
  registrar: (
    anio: number,
    mes: number,
    socioIds: string[],
  ) => Promise<ResultadoMutacion<DatosRegistroAporteMensual>>;
}): Promise<ResultadoAccionChecklist> {
  const { socio, anio, mes, cuotaSugerida, confirmar, registrar } = opciones;
  if (socio.pagado) return { tipo: "cancelado" };

  const mensajeConfirmacion = `¿Confirmas registrar el aporte mensual de ${socio.nombre_completo} por valor de ${formatearCOP(cuotaSugerida)} correspondiente a ${obtenerNombreMes(mes)} de ${anio}?`;
  if (!confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };

  try {
    const resultado = await registrar(anio, mes, [socio.socio_id]);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return {
      tipo: "actualizado",
      mensaje: resultado.mensaje,
      socioIdsRegistrados: [socio.socio_id],
      montoRegistrado: resultado.data.monto,
    };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function registrarPendientesLoteChecklist(opciones: {
  checklist: ChecklistAportesDatos;
  confirmar: (mensaje: string) => boolean;
  registrar: (
    anio: number,
    mes: number,
    socioIds: string[],
  ) => Promise<ResultadoMutacion<DatosRegistroAporteMensual>>;
}): Promise<ResultadoAccionChecklist> {
  const { checklist, confirmar, registrar } = opciones;
  const pendientes = checklist.socios.filter((s) => !s.pagado);
  if (pendientes.length === 0) {
    return {
      tipo: "error",
      error: `Todos los socios activos ya tienen registrado el aporte mensual de ${obtenerNombreMes(checklist.mes)} de ${checklist.anio}.`,
    };
  }

  const idsPendientes = pendientes.map((s) => s.socio_id);
  const mensajeConfirmacion = `¿Confirmas registrar ${pendientes.length} aporte(s) mensual(es) pendiente(s) por valor de ${formatearCOP(checklist.cuota_sugerida)} cada uno correspondientes a ${obtenerNombreMes(checklist.mes)} de ${checklist.anio}?`;
  if (!confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };

  try {
    const resultado = await registrar(
      checklist.anio,
      checklist.mes,
      idsPendientes,
    );
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return {
      tipo: "actualizado",
      mensaje: resultado.mensaje,
      socioIdsRegistrados: idsPendientes,
      montoRegistrado: resultado.data.monto,
    };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export function aplicarPagoEnChecklist(
  checklist: ChecklistAportesDatos,
  socioIdsPagados: readonly string[],
  montoRegistrado?: number,
): ChecklistAportesDatos {
  const idsPagados = new Set(socioIdsPagados);
  const socios = checklist.socios.map((item) => {
    if (!idsPagados.has(item.socio_id)) return item;
    return {
      ...item,
      pagado: true,
      monto: item.monto ?? montoRegistrado ?? checklist.cuota_sugerida,
    };
  });
  const totalPagados = socios.filter((s) => s.pagado).length;
  return {
    ...checklist,
    socios,
    total_pagados: totalPagados,
    total_pendientes: socios.length - totalPagados,
  };
}

export async function ejecutarRegistroAporteIndividual(opciones: {
  payload: unknown;
  nombreSocio: string;
  confirmar: (mensaje: string) => boolean;
  registrar: (
    datos: RegistrarAporteIndividualDatos,
  ) => Promise<ResultadoMutacion<DatosRegistroAporteIndividual>>;
}): Promise<ResultadoFormularioAccion<DatosRegistroAporteIndividual>> {
  const validacion = registrarAporteIndividualSchema.safeParse(opciones.payload);
  if (!validacion.success) {
    return {
      tipo: "error",
      error:
        validacion.error.issues[0]?.message ??
        "Revisa los datos del aporte individual.",
    };
  }
  const datos = validacion.data;

  const mensajeConfirmacion = `¿Confirmas registrar un aporte de tipo ${etiquetaTipoAporte(datos.tipo)} para ${opciones.nombreSocio} por valor de ${formatearCOP(datos.monto)} correspondiente a ${obtenerNombreMes(datos.mes)} de ${datos.anio}?`;
  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };

  try {
    const resultado = await opciones.registrar(datos);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return {
      tipo: "registrado",
      mensaje: resultado.mensaje,
      datos: resultado.data,
    };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}

export async function ejecutarRegistroMovimientoReserva(opciones: {
  payload: unknown;
  confirmar: (mensaje: string) => boolean;
  registrar: (
    datos: RegistrarMovimientoReservaDatos,
  ) => Promise<ResultadoMutacion<DatosRegistroMovimientoReserva>>;
}): Promise<ResultadoFormularioAccion<DatosRegistroMovimientoReserva>> {
  const validacion = registrarMovimientoReservaSchema.safeParse(opciones.payload);
  if (!validacion.success) {
    return {
      tipo: "error",
      error:
        validacion.error.issues[0]?.message ??
        "Revisa los datos del movimiento del fondo de reserva.",
    };
  }
  const datos = validacion.data;

  const valorAbsoluto = formatearCOP(Math.abs(datos.monto));
  const mensajeConfirmacion =
    datos.tipo_movimiento === "AJUSTE"
      ? `¿Confirmas registrar un ajuste al fondo de reserva que ${datos.monto < 0 ? "disminuye" : "aumenta"} el saldo en ${valorAbsoluto} para el año ${datos.anio}?`
      : `¿Confirmas registrar un movimiento de ${etiquetaTipoMovimientoReserva(datos.tipo_movimiento).toLowerCase()} en el fondo de reserva por valor de ${valorAbsoluto} para el año ${datos.anio}?`;

  if (!opciones.confirmar(mensajeConfirmacion)) return { tipo: "cancelado" };

  try {
    const resultado = await opciones.registrar(datos);
    if (!resultado.ok) return { tipo: "error", error: resultado.error };
    return {
      tipo: "registrado",
      mensaje: resultado.mensaje,
      datos: resultado.data,
    };
  } catch {
    return { tipo: "error", error: MENSAJE_ERROR_RED };
  }
}
