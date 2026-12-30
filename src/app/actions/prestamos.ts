"use server";

import { revalidatePath } from "next/cache";

import { formatearCOP } from "@/lib/aportes/formato";
import { esRolUsuario } from "@/lib/auth/navigation";
import { obtenerSesionActual, type SesionUsuario } from "@/lib/auth/session";
import {
  TASA_INTERES_MENSUAL_DEFECTO,
  aplicarPagoPrestamo,
  calcularProgresoVotos,
  evaluarVotoComite,
  marcarPrestamoEnMora,
  overridePrestamoRechazado,
  puedeVotarPrestamo,
  prepararDesembolsoPrestamo,
} from "@/lib/calculations";
import { ErrorDominio } from "@/lib/errors";
import type {
  FiltrosHistoricoPrestamos,
  HistoricoPrestamoItem,
  HistoricoSolicitudesDatos,
  MisPrestamosDatos,
  PagoPrestamoRegistro,
  PersonaPorCedulaDatos,
  PrestamoConDetalle,
  PrestamoRegistro,
  ResultadoConsulta,
  ResultadoMutacion,
  ResultadoVotoPrestamoDatos,
  VotoPendienteItem,
  VotosPendientesDatos,
} from "@/lib/prestamos/tipos";
import { obtenerFechaHoyColombia } from "@/lib/prestamos/formato";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  ESTADOS_PRESTAMO,
  ESTADOS_SOCIO,
  type EstadoPrestamo,
  type EstadoSocio,
  type MiembroComite,
  type RolUsuario,
  type VotoComite,
  type VotoEmitido,
} from "@/lib/types";
import { registrarPagoPrestamoSchema } from "@/lib/validations/pagos";
import {
  crearPrestamoRequestSchema,
  crearYDesembolsarPrestamoSchema,
  overridePrestamoSchema,
  votarPrestamoSchema,
} from "@/lib/validations/prestamos";
import {
  cedulaSchema,
  fechaIsoOpcionalSchema,
  tasaInteresMensualSchema,
  uuidSchema,
} from "@/lib/validations/common";

export type {
  FiltrosHistoricoPrestamos,
  HistoricoPrestamoItem,
  HistoricoSolicitudesDatos,
  MisPrestamosDatos,
  PagoPrestamoRegistro,
  PersonaPorCedulaDatos,
  PrestamoConDetalle,
  PrestamoRegistro,
  ProgresoVotosPrestamo,
  ResultadoConsulta,
  ResultadoMutacion,
  ResultadoVotoPrestamoDatos,
  VotoPendienteItem,
  VotosPendientesDatos,
} from "@/lib/prestamos/tipos";

const TAMANO_PAGINA_POSTGREST = 1000;
const SOLO_ADMIN: readonly RolUsuario[] = ["ADMIN"];

const CAMPOS_PRESTAMO =
  "id, socio_id, monto_solicitado, saldo_capital, tasa_interes_mensual, estado, motivo_solicitud, motivo_excepcion, fecha_solicitud, fecha_desembolso, observaciones";
const CAMPOS_PAGO =
  "id, prestamo_id, abono_capital, pago_intereses, fecha_pago, periodo_interes, observaciones";
const CAMPOS_APROBACION = "id, prestamo_id, comite_perfil_id, voto, comentario";

type FilaDb = Record<string, unknown>;
type ClienteDb = ReturnType<typeof createAdminSupabaseClient>;

interface RespuestaLoteDb {
  data: unknown;
  error: { message: string; code?: string } | null;
}

interface InfoSocio {
  id: string;
  nombre_completo: string;
  identificacion: string;
  telefono: string | null;
  estado: EstadoSocio;
}

function fallo(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function esObjeto(valor: unknown): valor is FilaDb {
  return typeof valor === "object" && valor !== null;
}

function primerMensajeValidacion(
  issues: ReadonlyArray<{ message: string }>,
  predeterminado: string,
): string {
  return issues[0]?.message ?? predeterminado;
}

function aEnteroCOP(valor: unknown): number | null {
  if (typeof valor === "number") {
    return Number.isSafeInteger(valor) ? valor : null;
  }
  if (typeof valor === "string") {
    const limpio = valor.trim();
    if (!/^-?\d+$/.test(limpio)) return null;
    const numero = Number(limpio);
    return Number.isSafeInteger(numero) ? numero : null;
  }
  return null;
}

function aTasaNumero(valor: unknown): number | null {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? valor : null;
  }
  if (typeof valor === "string") {
    const limpio = valor.trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpio)) return null;
    const numero = Number(limpio);
    return Number.isFinite(numero) ? numero : null;
  }
  return null;
}

function textoONull(valor: unknown): string | null {
  return typeof valor === "string" ? valor : null;
}

function esEstadoPrestamo(valor: unknown): valor is EstadoPrestamo {
  return (
    typeof valor === "string" &&
    (ESTADOS_PRESTAMO as readonly string[]).includes(valor)
  );
}

function esEstadoSocio(valor: unknown): valor is EstadoSocio {
  return (
    typeof valor === "string" &&
    (ESTADOS_SOCIO as readonly string[]).includes(valor)
  );
}

function esVotoComite(valor: unknown): valor is VotoComite {
  return valor === "APROBADO" || valor === "RECHAZADO";
}

function mapearPrestamo(fila: unknown): PrestamoRegistro | null {
  if (!esObjeto(fila)) return null;
  if (typeof fila.id !== "string" || typeof fila.socio_id !== "string") {
    return null;
  }
  const monto = aEnteroCOP(fila.monto_solicitado);
  const saldo = aEnteroCOP(fila.saldo_capital);
  const tasa = aTasaNumero(fila.tasa_interes_mensual);
  if (monto === null || saldo === null || tasa === null) return null;
  if (!esEstadoPrestamo(fila.estado)) return null;
  if (typeof fila.fecha_solicitud !== "string") return null;

  return {
    id: fila.id,
    socio_id: fila.socio_id,
    monto_solicitado: monto,
    saldo_capital: saldo,
    tasa_interes_mensual: tasa,
    estado: fila.estado,
    motivo_solicitud: textoONull(fila.motivo_solicitud),
    motivo_excepcion: textoONull(fila.motivo_excepcion),
    fecha_solicitud: fila.fecha_solicitud,
    fecha_desembolso: textoONull(fila.fecha_desembolso),
    observaciones: textoONull(fila.observaciones),
  };
}

function mapearPago(fila: unknown): PagoPrestamoRegistro | null {
  if (!esObjeto(fila)) return null;
  if (
    typeof fila.id !== "string" ||
    typeof fila.prestamo_id !== "string" ||
    typeof fila.fecha_pago !== "string"
  ) {
    return null;
  }
  const abono = aEnteroCOP(fila.abono_capital);
  const interes = aEnteroCOP(fila.pago_intereses);
  if (abono === null || interes === null) return null;
  return {
    id: fila.id,
    prestamo_id: fila.prestamo_id,
    abono_capital: abono,
    pago_intereses: interes,
    fecha_pago: fila.fecha_pago,
    periodo_interes: textoONull(fila.periodo_interes),
    observaciones: textoONull(fila.observaciones),
  };
}

function revalidarRutasPrestamos(): void {
  revalidatePath("/admin");
  revalidatePath("/socio");
  revalidatePath("/comite");
  revalidatePath("/usuario");
}

async function obtenerFilasPaginadas(
  ejecutarPagina: (desde: number, hasta: number) => PromiseLike<RespuestaLoteDb>,
  mensajeErrorConsulta: string,
): Promise<{ filas: FilaDb[] } | { error: string }> {
  const acumulado: FilaDb[] = [];
  let desde = 0;
  while (true) {
    const { data, error } = await ejecutarPagina(
      desde,
      desde + TAMANO_PAGINA_POSTGREST - 1,
    );
    if (error || !Array.isArray(data)) {
      return { error: mensajeErrorConsulta };
    }
    for (const fila of data as unknown[]) {
      if (!esObjeto(fila)) {
        return { error: mensajeErrorConsulta };
      }
      acumulado.push(fila);
    }
    if (data.length < TAMANO_PAGINA_POSTGREST) {
      break;
    }
    desde += TAMANO_PAGINA_POSTGREST;
  }
  return { filas: acumulado };
}

async function exigirSesion(): Promise<
  { ok: true; sesion: SesionUsuario } | { ok: false; error: string }
> {
  let sesion: SesionUsuario | null = null;
  try {
    sesion = await obtenerSesionActual();
  } catch {
    sesion = null;
  }
  if (!sesion) {
    return fallo(
      "Debes iniciar sesión para continuar. Por favor, ingresa nuevamente a la aplicación.",
    );
  }
  return { ok: true, sesion };
}

async function exigirRoles(
  rolesPermitidos: readonly RolUsuario[],
): Promise<{ ok: true; sesion: SesionUsuario } | { ok: false; error: string }> {
  const resultado = await exigirSesion();
  if (!resultado.ok) return resultado;
  if (!rolesPermitidos.includes(resultado.sesion.rol)) {
    return fallo(
      rolesPermitidos.length === 1 && rolesPermitidos[0] === "ADMIN"
        ? "Esta operación está reservada al administrador (tesorero) de la cooperativa."
        : "Tu rol de usuario no tiene permiso para realizar esta operación.",
    );
  }
  return resultado;
}

async function exigirVotanteComite(): Promise<
  { ok: true; sesion: SesionUsuario } | { ok: false; error: string }
> {
  const resultado = await exigirSesion();
  if (!resultado.ok) return resultado;
  if (!puedeVotarPrestamo(resultado.sesion.rol, resultado.sesion.esComite)) {
    return fallo(
      "Solo los miembros activos del comité pueden votar y consultar las solicitudes de préstamo pendientes.",
    );
  }
  return resultado;
}

async function obtenerMapaSocios(
  supabase: ClienteDb,
): Promise<{ socios: Map<string, InfoSocio> } | { error: string }> {
  const lote = await obtenerFilasPaginadas(
    (desde, hasta) =>
      supabase
        .from("socios")
        .select("id, nombre_completo, identificacion, telefono, estado")
        .order("id", { ascending: true })
        .range(desde, hasta),
    "No fue posible consultar la información de los socios.",
  );
  if ("error" in lote) return lote;

  const mapa = new Map<string, InfoSocio>();
  for (const fila of lote.filas) {
    if (
      typeof fila.id === "string" &&
      typeof fila.nombre_completo === "string" &&
      typeof fila.identificacion === "string" &&
      esEstadoSocio(fila.estado)
    ) {
      mapa.set(fila.id, {
        id: fila.id,
        nombre_completo: fila.nombre_completo,
        identificacion: fila.identificacion,
        telefono: textoONull(fila.telefono),
        estado: fila.estado,
      });
    }
  }
  return { socios: mapa };
}

async function obtenerMiembrosComiteDb(
  supabase: ClienteDb,
  mapaSocios: ReadonlyMap<string, InfoSocio>,
): Promise<{ miembros: MiembroComite[] } | { error: string }> {
  const lote = await obtenerFilasPaginadas(
    (desde, hasta) =>
      supabase
        .from("perfiles")
        .select("id, socio_id, rol, es_comite")
        .eq("es_comite", true)
        .order("id", { ascending: true })
        .range(desde, hasta),
    "No fue posible consultar la lista de miembros del comité.",
  );
  if ("error" in lote) return lote;

  const miembros: MiembroComite[] = [];
  for (const fila of lote.filas) {
    if (typeof fila.id !== "string" || !esRolUsuario(fila.rol)) continue;
    const socioId =
      typeof fila.socio_id === "string" && fila.socio_id.length > 0
        ? fila.socio_id
        : null;
    const activo =
      socioId !== null && mapaSocios.get(socioId)?.estado === "ACTIVO";
    miembros.push({
      perfil_id: fila.id,
      socio_id: socioId,
      rol: fila.rol,
      es_comite: fila.es_comite === true,
      activo,
    });
  }
  return { miembros };
}

async function obtenerVotosPorPrestamo(
  supabase: ClienteDb,
): Promise<{
  votosPorPrestamo: Map<string, VotoEmitido[]>;
} | { error: string }> {
  const lote = await obtenerFilasPaginadas(
    (desde, hasta) =>
      supabase
        .from("aprobaciones_prestamo")
        .select(CAMPOS_APROBACION)
        .order("id", { ascending: true })
        .range(desde, hasta),
    "No fue posible consultar los votos registrados.",
  );
  if ("error" in lote) return lote;

  const mapa = new Map<string, VotoEmitido[]>();
  for (const fila of lote.filas) {
    if (
      typeof fila.prestamo_id !== "string" ||
      typeof fila.comite_perfil_id !== "string" ||
      !esVotoComite(fila.voto)
    ) {
      continue;
    }
    const lista = mapa.get(fila.prestamo_id) ?? [];
    lista.push({ comite_perfil_id: fila.comite_perfil_id, voto: fila.voto });
    mapa.set(fila.prestamo_id, lista);
  }
  return { votosPorPrestamo: mapa };
}

async function obtenerPagosPorPrestamo(
  supabase: ClienteDb,
): Promise<{
  pagosPorPrestamo: Map<string, PagoPrestamoRegistro[]>;
} | { error: string }> {
  const lote = await obtenerFilasPaginadas(
    (desde, hasta) =>
      supabase
        .from("pagos_prestamo")
        .select(CAMPOS_PAGO)
        .order("id", { ascending: true })
        .range(desde, hasta),
    "No fue posible consultar el historial de pagos de los préstamos.",
  );
  if ("error" in lote) return lote;

  const mapa = new Map<string, PagoPrestamoRegistro[]>();
  for (const fila of lote.filas) {
    const pago = mapearPago(fila);
    if (!pago) continue;
    const lista = mapa.get(pago.prestamo_id) ?? [];
    lista.push(pago);
    mapa.set(pago.prestamo_id, lista);
  }
  for (const lista of mapa.values()) {
    lista.sort((a, b) => {
      if (a.fecha_pago !== b.fecha_pago) return b.fecha_pago.localeCompare(a.fecha_pago);
      return b.id.localeCompare(a.id);
    });
  }
  return { pagosPorPrestamo: mapa };
}

function ordenarPrestamosDescendente(
  prestamos: PrestamoRegistro[],
): PrestamoRegistro[] {
  return [...prestamos].sort((a, b) => {
    if (a.fecha_solicitud !== b.fecha_solicitud) {
      return b.fecha_solicitud.localeCompare(a.fecha_solicitud);
    }
    return b.id.localeCompare(a.id);
  });
}

export async function createLoanRequestAction(
  payload: unknown,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  const autorizacion = await exigirSesion();
  if (!autorizacion.ok) return autorizacion;
  const { sesion } = autorizacion;

  const validacion = crearPrestamoRequestSchema.safeParse(payload);
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos de la solicitud de préstamo.",
      ),
    );
  }
  const datos = validacion.data;
  const esAdmin = sesion.rol === "ADMIN";

  if (!esAdmin && datos.socio_id !== undefined && datos.socio_id !== sesion.socioId) {
    return fallo("Solo puedes crear solicitudes de préstamo a nombre propio.");
  }

  try {
    const supabase = createAdminSupabaseClient();
    let consultaPersona = supabase.from("socios").select("id, estado");
    if (esAdmin && datos.socio_id !== undefined) {
      consultaPersona = consultaPersona.eq("id", datos.socio_id);
    } else if (esAdmin && datos.identificacion !== undefined) {
      consultaPersona = consultaPersona.eq("identificacion", datos.identificacion);
    } else {
      consultaPersona = consultaPersona.eq("id", sesion.socioId);
    }

    const { data: personaData, error: errorPersona } =
      await consultaPersona.maybeSingle();

    if (errorPersona) {
      return fallo("No fue posible verificar la persona solicitante. Intenta nuevamente.");
    }
    if (!esObjeto(personaData) || typeof personaData.id !== "string") {
      return fallo("La persona indicada no existe en el registro de socios.");
    }
    if (personaData.estado !== "ACTIVO") {
      return fallo(
        "No se pueden registrar préstamos para personas en estado RETIRADO.",
      );
    }

    const tasaAplicada = esAdmin
      ? datos.tasa_interes_mensual
      : TASA_INTERES_MENSUAL_DEFECTO;

    const { data: insertado, error: errorInsert } = await supabase
      .from("prestamos")
      .insert({
        socio_id: personaData.id,
        monto_solicitado: datos.monto_solicitado,
        saldo_capital: 0,
        tasa_interes_mensual: tasaAplicada,
        estado: "PENDIENTE_APROBACION",
        motivo_solicitud: datos.motivo_solicitud,
      })
      .select(CAMPOS_PRESTAMO);

    if (errorInsert || !Array.isArray(insertado) || insertado.length === 0) {
      return fallo(
        "No fue posible registrar la solicitud de préstamo. Intenta nuevamente.",
      );
    }

    const prestamo = mapearPrestamo(insertado[0]);
    if (!prestamo) {
      return fallo("La solicitud se registró, pero no fue posible leer sus datos.");
    }

    revalidarRutasPrestamos();
    return {
      ok: true,
      mensaje:
        "Solicitud de préstamo registrada correctamente en estado pendiente de aprobación del comité.",
      data: prestamo,
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado en el servidor al registrar la solicitud. Intenta nuevamente.",
    );
  }
}

export async function solicitarPrestamoAction(
  payload: unknown,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  return createLoanRequestAction(payload);
}

export async function castCommitteeVoteAction(
  prestamoId: string,
  voto: string,
  comentario?: string | null,
): Promise<ResultadoMutacion<ResultadoVotoPrestamoDatos>> {
  const autorizacion = await exigirVotanteComite();
  if (!autorizacion.ok) return autorizacion;
  const { sesion } = autorizacion;

  const validacion = votarPrestamoSchema.safeParse({
    prestamo_id: prestamoId,
    voto,
    comentario: comentario ?? null,
  });
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos del voto del comité.",
      ),
    );
  }
  const datos = validacion.data;

  try {
    const supabase = createAdminSupabaseClient();

    const { data: filaPrestamo, error: errorPrestamo } = await supabase
      .from("prestamos")
      .select(CAMPOS_PRESTAMO)
      .eq("id", datos.prestamo_id)
      .maybeSingle();

    if (errorPrestamo) {
      return fallo("No fue posible consultar la solicitud de préstamo. Intenta nuevamente.");
    }
    const prestamo = mapearPrestamo(filaPrestamo);
    if (!prestamo) {
      return fallo("La solicitud de préstamo indicada no existe.");
    }

    const [mapaRes, votosRes] = await Promise.all([
      obtenerMapaSocios(supabase),
      obtenerVotosPorPrestamo(supabase),
    ]);
    if ("error" in mapaRes) return fallo(mapaRes.error);
    if ("error" in votosRes) return fallo(votosRes.error);

    const miembrosRes = await obtenerMiembrosComiteDb(supabase, mapaRes.socios);
    if ("error" in miembrosRes) return fallo(miembrosRes.error);

    const miembrosComite = miembrosRes.miembros;
    const votanteDb = miembrosComite.find((m) => m.perfil_id === sesion.userId);
    const votante: MiembroComite = votanteDb ?? {
      perfil_id: sesion.userId,
      socio_id: sesion.socioId,
      rol: sesion.rol,
      es_comite: false,
      activo: false,
    };

    const votosPrevios = votosRes.votosPorPrestamo.get(datos.prestamo_id) ?? [];

    let evaluacion: ReturnType<typeof evaluarVotoComite>;
    try {
      evaluacion = evaluarVotoComite({
        prestamo: { socio_id: prestamo.socio_id, estado: prestamo.estado },
        votante,
        voto: datos.voto,
        miembrosComite,
        votosPrevios,
      });
    } catch (errorDominio) {
      if (errorDominio instanceof ErrorDominio) {
        return fallo(errorDominio.message);
      }
      throw errorDominio;
    }

    const { error: errorVoto } = await supabase
      .from("aprobaciones_prestamo")
      .insert({
        prestamo_id: datos.prestamo_id,
        comite_perfil_id: sesion.userId,
        voto: datos.voto,
        comentario: datos.comentario,
      });

    if (errorVoto) {
      if (errorVoto.code === "23505") {
        return fallo("Ya registraste tu voto para esta solicitud de préstamo.");
      }
      return fallo("No fue posible registrar tu voto. Intenta nuevamente.");
    }

    if (evaluacion.estado !== "PENDIENTE_APROBACION") {
      const { error: errorEstado } = await supabase
        .from("prestamos")
        .update({ estado: evaluacion.estado })
        .eq("id", datos.prestamo_id)
        .eq("estado", "PENDIENTE_APROBACION");

      if (errorEstado) {
        return fallo(
          "Tu voto quedó guardado, pero no fue posible actualizar el estado de la solicitud. Recarga la página para verificarlo.",
        );
      }
    }

    revalidarRutasPrestamos();

    const mensaje =
      evaluacion.estado === "RECHAZADO"
        ? "Voto registrado. La solicitud fue rechazada por decisión del comité."
        : evaluacion.estado === "APROBADO"
          ? "Voto registrado. La solicitud fue aprobada por unanimidad de los miembros elegibles del comité."
          : "Tu voto fue registrado correctamente. La solicitud sigue pendiente de aprobación.";

    return {
      ok: true,
      mensaje,
      data: { estado: evaluacion.estado, voto: datos.voto },
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al registrar el voto del comité. Intenta nuevamente.",
    );
  }
}

export async function votarPrestamoAction(
  prestamoId: string,
  voto: string,
  comentario?: string | null,
): Promise<ResultadoMutacion<ResultadoVotoPrestamoDatos>> {
  return castCommitteeVoteAction(prestamoId, voto, comentario);
}

export async function overrideRejectedLoanAction(
  prestamoId: string,
  motivoExcepcion?: string | null,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  const autorizacion = await exigirRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;
  const { sesion } = autorizacion;

  const validacion = overridePrestamoSchema.safeParse({
    prestamo_id: prestamoId,
    motivo_excepcion: motivoExcepcion ?? null,
  });
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos de la excepción del préstamo.",
      ),
    );
  }
  const datos = validacion.data;

  try {
    const supabase = createAdminSupabaseClient();
    const { data: fila, error: errorConsulta } = await supabase
      .from("prestamos")
      .select(CAMPOS_PRESTAMO)
      .eq("id", datos.prestamo_id)
      .maybeSingle();

    if (errorConsulta) {
      return fallo("No fue posible consultar el préstamo. Intenta nuevamente.");
    }
    const prestamo = mapearPrestamo(fila);
    if (!prestamo) {
      return fallo("El préstamo indicado no existe.");
    }

    let resultadoOverride: ReturnType<typeof overridePrestamoRechazado>;
    try {
      resultadoOverride = overridePrestamoRechazado({
        rol: sesion.rol,
        estadoActual: prestamo.estado,
        motivo_excepcion: datos.motivo_excepcion,
      });
    } catch (errorDominio) {
      if (errorDominio instanceof ErrorDominio) return fallo(errorDominio.message);
      throw errorDominio;
    }

    const { data: actualizado, error: errorActualizar } = await supabase
      .from("prestamos")
      .update({
        estado: resultadoOverride.estado,
        motivo_excepcion: resultadoOverride.motivo_excepcion,
      })
      .eq("id", prestamo.id)
      .eq("estado", "RECHAZADO")
      .select(CAMPOS_PRESTAMO);

    if (errorActualizar || !Array.isArray(actualizado) || actualizado.length === 0) {
      return fallo(
        "No fue posible actualizar el préstamo porque su estado cambió. Recarga la página e inténtalo de nuevo.",
      );
    }

    const actualizadoMapeado = mapearPrestamo(actualizado[0]);
    if (!actualizadoMapeado) {
      return fallo("No fue posible leer los datos actualizados del préstamo.");
    }

    revalidarRutasPrestamos();
    return {
      ok: true,
      mensaje:
        "Excepción aplicada correctamente. El préstamo rechazado ahora está APROBADO.",
      data: actualizadoMapeado,
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al aplicar la excepción. Intenta nuevamente.",
    );
  }
}

export async function overridePrestamoRechazadoAction(
  prestamoId: string,
  motivoExcepcion?: string | null,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  return overrideRejectedLoanAction(prestamoId, motivoExcepcion);
}

export async function disburseLoanAction(
  prestamoId: string,
  tasaInteresMensual?: number | string,
  fechaDesembolso?: string,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  const autorizacion = await exigirRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const idValidacion = uuidSchema.safeParse(prestamoId);
  if (!idValidacion.success) {
    return fallo(idValidacion.error.issues[0]?.message ?? "El identificador del préstamo no es válido.");
  }

  const tasaValidacion = tasaInteresMensualSchema.safeParse(tasaInteresMensual);
  if (!tasaValidacion.success) {
    return fallo(
      primerMensajeValidacion(
        tasaValidacion.error.issues,
        "La tasa de interés mensual indicada no es válida.",
      ),
    );
  }

  const fechaValidacion = fechaIsoOpcionalSchema.safeParse(fechaDesembolso);
  if (!fechaValidacion.success) {
    return fallo(
      primerMensajeValidacion(
        fechaValidacion.error.issues,
        "La fecha de desembolso indicada no es válida.",
      ),
    );
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data: fila, error: errorConsulta } = await supabase
      .from("prestamos")
      .select(CAMPOS_PRESTAMO)
      .eq("id", idValidacion.data)
      .maybeSingle();

    if (errorConsulta) {
      return fallo("No fue posible consultar el préstamo. Intenta nuevamente.");
    }
    const prestamo = mapearPrestamo(fila);
    if (!prestamo) {
      return fallo("El préstamo indicado no existe.");
    }

    const fecha = fechaValidacion.data ?? obtenerFechaHoyColombia();
    let preparacion: ReturnType<typeof prepararDesembolsoPrestamo>;
    try {
      preparacion = prepararDesembolsoPrestamo(
        {
          estado: prestamo.estado,
          monto_solicitado: prestamo.monto_solicitado,
        },
        tasaValidacion.data,
        fecha,
      );
    } catch (errorDominio) {
      if (errorDominio instanceof ErrorDominio) return fallo(errorDominio.message);
      throw errorDominio;
    }

    const { data: actualizado, error: errorActualizar } = await supabase
      .from("prestamos")
      .update({
        estado: preparacion.estado,
        saldo_capital: preparacion.saldo_capital,
        tasa_interes_mensual: preparacion.tasa_interes_mensual,
        fecha_desembolso: preparacion.fecha_desembolso,
      })
      .eq("id", prestamo.id)
      .eq("estado", "APROBADO")
      .select(CAMPOS_PRESTAMO);

    if (errorActualizar || !Array.isArray(actualizado) || actualizado.length === 0) {
      return fallo(
        "No fue posible desembolsar porque el estado del préstamo cambió. Recarga la página e inténtalo de nuevo.",
      );
    }

    const actualizadoMapeado = mapearPrestamo(actualizado[0]);
    if (!actualizadoMapeado) {
      return fallo("No fue posible leer los datos del préstamo desembolsado.");
    }

    revalidarRutasPrestamos();
    return {
      ok: true,
      mensaje: `Préstamo desembolsado correctamente por ${formatearCOP(actualizadoMapeado.saldo_capital)} y pasó a estado ACTIVO.`,
      data: actualizadoMapeado,
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al desembolsar el préstamo. Intenta nuevamente.",
    );
  }
}

export async function registerLoanPaymentAction(
  payload: unknown,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  const autorizacion = await exigirRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const validacion = registrarPagoPrestamoSchema.safeParse(payload);
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos del pago o abono del préstamo.",
      ),
    );
  }
  const datos = validacion.data;

  try {
    const supabase = createAdminSupabaseClient();
    const { data: fila, error: errorConsulta } = await supabase
      .from("prestamos")
      .select(CAMPOS_PRESTAMO)
      .eq("id", datos.prestamo_id)
      .maybeSingle();

    if (errorConsulta) {
      return fallo("No fue posible consultar el préstamo. Intenta nuevamente.");
    }
    const prestamo = mapearPrestamo(fila);
    if (!prestamo) {
      return fallo("El préstamo indicado no existe.");
    }

    let aplicacion: ReturnType<typeof aplicarPagoPrestamo>;
    try {
      aplicacion = aplicarPagoPrestamo({
        saldo_capital: prestamo.saldo_capital,
        estado: prestamo.estado,
        abono_capital: datos.abono_capital,
        pago_intereses: datos.pago_intereses,
      });
    } catch (errorDominio) {
      if (errorDominio instanceof ErrorDominio) return fallo(errorDominio.message);
      throw errorDominio;
    }

    const { error: errorPago } = await supabase.from("pagos_prestamo").insert({
      prestamo_id: prestamo.id,
      abono_capital: datos.abono_capital,
      pago_intereses: datos.pago_intereses,
      fecha_pago: datos.fecha_pago ?? obtenerFechaHoyColombia(),
      periodo_interes: datos.periodo_interes,
      observaciones: datos.observaciones,
    });

    if (errorPago) {
      return fallo("No fue posible registrar el pago en el historial. Intenta nuevamente.");
    }

    const { data: actualizado, error: errorActualizar } = await supabase
      .from("prestamos")
      .update({
        saldo_capital: aplicacion.saldo_capital,
        estado: aplicacion.estado,
      })
      .eq("id", prestamo.id)
      .select(CAMPOS_PRESTAMO);

    if (errorActualizar || !Array.isArray(actualizado) || actualizado.length === 0) {
      return fallo(
        "El pago fue registrado, pero no fue posible actualizar el saldo del préstamo. Verifica la cartera del préstamo.",
      );
    }

    const prestamoActualizado = mapearPrestamo(actualizado[0]);
    if (!prestamoActualizado) {
      return fallo("No fue posible leer el saldo actualizado del préstamo.");
    }

    revalidarRutasPrestamos();
    const mensaje =
      prestamoActualizado.estado === "CANCELADO"
        ? "Pago registrado correctamente. El préstamo quedó en estado CANCELADO al saldar el capital."
        : "Pago de préstamo registrado correctamente.";

    return { ok: true, mensaje, data: prestamoActualizado };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al registrar el pago. Intenta nuevamente.",
    );
  }
}

export async function marcarPrestamoEnMoraAction(
  prestamoId: string,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  const autorizacion = await exigirRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const idValidacion = uuidSchema.safeParse(prestamoId);
  if (!idValidacion.success) {
    return fallo("El identificador del préstamo no es válido.");
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data: fila, error: errorConsulta } = await supabase
      .from("prestamos")
      .select(CAMPOS_PRESTAMO)
      .eq("id", idValidacion.data)
      .maybeSingle();

    if (errorConsulta) {
      return fallo("No fue posible consultar el préstamo. Intenta nuevamente.");
    }
    const prestamo = mapearPrestamo(fila);
    if (!prestamo) {
      return fallo("El préstamo indicado no existe.");
    }

    let resultadoMora: ReturnType<typeof marcarPrestamoEnMora>;
    try {
      resultadoMora = marcarPrestamoEnMora({ estado: prestamo.estado });
    } catch (errorDominio) {
      if (errorDominio instanceof ErrorDominio) return fallo(errorDominio.message);
      throw errorDominio;
    }

    const { data: actualizado, error: errorActualizar } = await supabase
      .from("prestamos")
      .update({ estado: resultadoMora.estado })
      .eq("id", prestamo.id)
      .eq("estado", "ACTIVO")
      .select(CAMPOS_PRESTAMO);

    if (errorActualizar || !Array.isArray(actualizado) || actualizado.length === 0) {
      return fallo(
        "No fue posible marcar en mora porque el estado del préstamo cambió. Recarga la página e inténtalo de nuevo.",
      );
    }

    const actualizadoMapeado = mapearPrestamo(actualizado[0]);
    if (!actualizadoMapeado) {
      return fallo("No fue posible leer los datos actualizados del préstamo.");
    }

    revalidarRutasPrestamos();
    return {
      ok: true,
      mensaje: "El préstamo fue marcado en estado EN_MORA correctamente.",
      data: actualizadoMapeado,
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al marcar la mora del préstamo. Intenta nuevamente.",
    );
  }
}

export async function buscarPersonaPorCedulaAction(
  identificacion: string,
): Promise<ResultadoConsulta<PersonaPorCedulaDatos>> {
  const autorizacion = await exigirRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const validacion = cedulaSchema.safeParse(identificacion);
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "La cédula indicada no tiene un formato válido.",
      ),
    );
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data: fila, error } = await supabase
      .from("socios")
      .select("id, nombre_completo, identificacion, telefono, estado")
      .eq("identificacion", validacion.data)
      .maybeSingle();

    if (error) {
      return fallo("No fue posible buscar la cédula indicada. Intenta nuevamente.");
    }

    if (!esObjeto(fila) || typeof fila.id !== "string") {
      return {
        ok: true,
        data: {
          found: false,
          socio_id: null,
          identificacion: validacion.data,
          nombre_completo: null,
          telefono: null,
          estado: null,
        },
      };
    }

    return {
      ok: true,
      data: {
        found: true,
        socio_id: fila.id,
        identificacion:
          typeof fila.identificacion === "string"
            ? fila.identificacion
            : validacion.data,
        nombre_completo: textoONull(fila.nombre_completo),
        telefono: textoONull(fila.telefono),
        estado: esEstadoSocio(fila.estado) ? fila.estado : null,
      },
    };
  } catch {
    return fallo("Ocurrió un error inesperado al buscar por cédula. Intenta nuevamente.");
  }
}

async function asegurarPerfilAccesoPrestatario(
  supabase: ClienteDb,
  socioId: string,
  identificacion: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: perfilExistente, error: errorPerfil } = await supabase
    .from("perfiles")
    .select("id")
    .eq("socio_id", socioId)
    .maybeSingle();

  if (errorPerfil) {
    return {
      ok: false,
      error: "No fue posible verificar el perfil de acceso de la persona.",
    };
  }
  if (esObjeto(perfilExistente) && typeof perfilExistente.id === "string") {
    return { ok: true };
  }

  const emailAcceso = `prestatario${identificacion}@usuarios.cooperativa-itpc.local`;
  const { data: authData, error: authError } =
    await supabase.auth.admin.createUser({
      email: emailAcceso,
      email_confirm: true,
    });

  if (authError || !authData?.user?.id) {
    return {
      ok: false,
      error:
        "No fue posible crear el usuario de acceso para la persona. Intenta nuevamente.",
    };
  }

  const userId = authData.user.id;
  const { error: errorInsertPerfil } = await supabase.from("perfiles").insert({
    id: userId,
    socio_id: socioId,
    rol: "USUARIO",
    pin_hash: null,
    es_comite: false,
  });

  if (errorInsertPerfil) {
    await supabase.auth.admin.deleteUser(userId);
    return {
      ok: false,
      error: "No fue posible crear el perfil de usuario para la persona registrada.",
    };
  }

  return { ok: true };
}

export async function crearYDesembolsarPrestamoAction(
  payload: unknown,
): Promise<ResultadoMutacion<PrestamoRegistro>> {
  const autorizacion = await exigirRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const validacion = crearYDesembolsarPrestamoSchema.safeParse(payload);
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos para crear y desembolsar el préstamo.",
      ),
    );
  }
  const datos = validacion.data;
  const fechaDesembolso = datos.fecha_desembolso ?? obtenerFechaHoyColombia();

  try {
    const supabase = createAdminSupabaseClient();
    const { data: socioData, error: errorSocio } = await supabase
      .from("socios")
      .select("id, estado")
      .eq("identificacion", datos.identificacion)
      .maybeSingle();

    if (errorSocio) {
      return fallo("No fue posible consultar la cédula indicada. Intenta nuevamente.");
    }

    let socioId: string;
    let socioCreadoAhora = false;

    if (esObjeto(socioData) && typeof socioData.id === "string") {
      if (socioData.estado !== "ACTIVO") {
        return fallo(
          "No se pueden desembolsar préstamos a personas con estado RETIRADO.",
        );
      }
      socioId = socioData.id;
    } else {
      if (!datos.nombre_completo) {
        return fallo(
          "El nombre completo es obligatorio para registrar una persona nueva.",
        );
      }

      const { data: nuevoSocio, error: errorNuevoSocio } = await supabase
        .from("socios")
        .insert({
          identificacion: datos.identificacion,
          nombre_completo: datos.nombre_completo,
          telefono: datos.telefono,
          es_socio_activo: false,
          estado: "ACTIVO",
        })
        .select("id, estado");

      if (errorNuevoSocio || !Array.isArray(nuevoSocio) || nuevoSocio.length === 0) {
        if (errorNuevoSocio?.code === "23505") {
          return fallo(
            "Ya existe una persona registrada con esa cédula. Verifica la cédula e inténtalo nuevamente.",
          );
        }
        return fallo("No fue posible registrar a la nueva persona. Intenta nuevamente.");
      }

      const primeraFila: unknown = nuevoSocio[0];
      if (!esObjeto(primeraFila) || typeof primeraFila.id !== "string") {
        return fallo("No fue posible leer la persona recién registrada.");
      }
      socioId = primeraFila.id;
      socioCreadoAhora = true;
    }

    const acceso = await asegurarPerfilAccesoPrestatario(
      supabase,
      socioId,
      datos.identificacion,
    );
    if (!acceso.ok) {
      if (socioCreadoAhora) {
        await supabase.from("socios").delete().eq("id", socioId);
      }
      return fallo(acceso.error);
    }

    if (datos.prestamo_id !== undefined) {
      const { data: fila, error: errorPrestamo } = await supabase
        .from("prestamos")
        .select(CAMPOS_PRESTAMO)
        .eq("id", datos.prestamo_id)
        .maybeSingle();

      if (errorPrestamo) {
        return fallo("No fue posible consultar el préstamo indicado.");
      }
      const prestamo = mapearPrestamo(fila);
      if (!prestamo) {
        return fallo("La solicitud de préstamo indicada no existe.");
      }
      if (prestamo.socio_id !== socioId) {
        return fallo(
          "El préstamo indicado no pertenece a la persona identificada por esa cédula.",
        );
      }

      let preparacion: ReturnType<typeof prepararDesembolsoPrestamo>;
      try {
        preparacion = prepararDesembolsoPrestamo(
          {
            estado: prestamo.estado,
            monto_solicitado: prestamo.monto_solicitado,
          },
          datos.tasa_interes_mensual,
          fechaDesembolso,
        );
      } catch (errorDominio) {
        if (errorDominio instanceof ErrorDominio) return fallo(errorDominio.message);
        throw errorDominio;
      }

      const { data: actualizado, error: errorActualizar } = await supabase
        .from("prestamos")
        .update({
          estado: preparacion.estado,
          saldo_capital: preparacion.saldo_capital,
          tasa_interes_mensual: preparacion.tasa_interes_mensual,
          fecha_desembolso: preparacion.fecha_desembolso,
          motivo_solicitud: datos.motivo_solicitud ?? prestamo.motivo_solicitud,
          observaciones: datos.observaciones ?? prestamo.observaciones,
        })
        .eq("id", prestamo.id)
        .eq("estado", "APROBADO")
        .select(CAMPOS_PRESTAMO);

      if (errorActualizar || !Array.isArray(actualizado) || actualizado.length === 0) {
        return fallo(
          "No fue posible desembolsar porque el estado del préstamo cambió. Recarga la página e inténtalo de nuevo.",
        );
      }

      const mapeado = mapearPrestamo(actualizado[0]);
      if (!mapeado) {
        return fallo("No fue posible leer los datos del préstamo desembolsado.");
      }

      revalidarRutasPrestamos();
      return {
        ok: true,
        mensaje: `Préstamo desembolsado correctamente por ${formatearCOP(mapeado.saldo_capital)} en estado ACTIVO.`,
        data: mapeado,
      };
    }

    const { data: nuevoPrestamo, error: errorCrearPrestamo } = await supabase
      .from("prestamos")
      .insert({
        socio_id: socioId,
        monto_solicitado: datos.monto_solicitado,
        saldo_capital: datos.monto_solicitado,
        tasa_interes_mensual: datos.tasa_interes_mensual,
        estado: "ACTIVO",
        motivo_solicitud: datos.motivo_solicitud,
        fecha_desembolso: fechaDesembolso,
        observaciones: datos.observaciones,
      })
      .select(CAMPOS_PRESTAMO);

    if (
      errorCrearPrestamo ||
      !Array.isArray(nuevoPrestamo) ||
      nuevoPrestamo.length === 0
    ) {
      return fallo("No fue posible crear y desembolsar el préstamo. Intenta nuevamente.");
    }

    const mapeado = mapearPrestamo(nuevoPrestamo[0]);
    if (!mapeado) {
      return fallo("El préstamo fue creado, pero no fue posible leer sus datos.");
    }

    revalidarRutasPrestamos();
    return {
      ok: true,
      mensaje: `Préstamo creado y desembolsado correctamente por ${formatearCOP(mapeado.saldo_capital)} en estado ACTIVO.`,
      data: mapeado,
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al crear y desembolsar el préstamo. Intenta nuevamente.",
    );
  }
}

export async function getMisPrestamosAction(): Promise<
  ResultadoConsulta<MisPrestamosDatos>
> {
  const autorizacion = await exigirSesion();
  if (!autorizacion.ok) return autorizacion;
  const { sesion } = autorizacion;

  try {
    const supabase = await createServerSupabaseClient();
    const lotePrestamos = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("prestamos")
          .select(CAMPOS_PRESTAMO)
          .eq("socio_id", sesion.socioId)
          .order("fecha_solicitud", { ascending: false })
          .range(desde, hasta),
      "No fue posible consultar tus préstamos.",
    );
    if ("error" in lotePrestamos) return fallo(lotePrestamos.error);

    const misPrestamosBase: PrestamoRegistro[] = [];
    for (const fila of lotePrestamos.filas) {
      const p = mapearPrestamo(fila);
      if (p && p.socio_id === sesion.socioId) misPrestamosBase.push(p);
    }

    const [pagosRes, votosRes] = await Promise.all([
      obtenerPagosPorPrestamo(supabase),
      obtenerVotosPorPrestamo(supabase),
    ]);
    if ("error" in pagosRes) return fallo(pagosRes.error);
    if ("error" in votosRes) return fallo(votosRes.error);

    let miembrosComite: MiembroComite[] = [];
    try {
      const admin = createAdminSupabaseClient();
      const mapaRes = await obtenerMapaSocios(admin);
      if (!("error" in mapaRes)) {
        const miembrosRes = await obtenerMiembrosComiteDb(admin, mapaRes.socios);
        if (!("error" in miembrosRes)) miembrosComite = miembrosRes.miembros;
      }
    } catch {
      miembrosComite = [];
    }

    const prestamos: PrestamoConDetalle[] = ordenarPrestamosDescendente(
      misPrestamosBase,
    ).map((prestamo) => {
      const votos = votosRes.votosPorPrestamo.get(prestamo.id) ?? [];
      return {
        ...prestamo,
        pagos: pagosRes.pagosPorPrestamo.get(prestamo.id) ?? [],
        progreso_votos: calcularProgresoVotos(
          prestamo.socio_id,
          miembrosComite,
          votos,
        ),
      };
    });

    return { ok: true, data: { prestamos } };
  } catch {
    return fallo("No fue posible consultar tus préstamos en este momento.");
  }
}

export async function getPrestamoDetalleAction(
  prestamoId: string,
): Promise<ResultadoConsulta<PrestamoConDetalle>> {
  const autorizacion = await exigirSesion();
  if (!autorizacion.ok) return autorizacion;
  const { sesion } = autorizacion;

  const idValidacion = uuidSchema.safeParse(prestamoId);
  if (!idValidacion.success) {
    return fallo("El identificador del préstamo indicado no es válido.");
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data: fila, error: errorPrestamo } = await supabase
      .from("prestamos")
      .select(CAMPOS_PRESTAMO)
      .eq("id", idValidacion.data)
      .maybeSingle();

    if (errorPrestamo) {
      return fallo("No fue posible consultar el detalle del préstamo.");
    }
    const prestamo = mapearPrestamo(fila);
    if (!prestamo) {
      return fallo("El préstamo indicado no existe.");
    }

    const esDueno = prestamo.socio_id === sesion.socioId;
    const esAdmin = sesion.rol === "ADMIN";
    const comitePendiente =
      prestamo.estado === "PENDIENTE_APROBACION" &&
      puedeVotarPrestamo(sesion.rol, sesion.esComite);

    if (!esDueno && !esAdmin && !comitePendiente) {
      return fallo("No tienes permiso para consultar el detalle de este préstamo.");
    }

    const [pagosRes, votosRes, mapaRes] = await Promise.all([
      obtenerPagosPorPrestamo(supabase),
      obtenerVotosPorPrestamo(supabase),
      obtenerMapaSocios(supabase),
    ]);
    if ("error" in pagosRes) return fallo(pagosRes.error);
    if ("error" in votosRes) return fallo(votosRes.error);
    if ("error" in mapaRes) return fallo(mapaRes.error);

    const miembrosRes = await obtenerMiembrosComiteDb(supabase, mapaRes.socios);
    if ("error" in miembrosRes) return fallo(miembrosRes.error);

    return {
      ok: true,
      data: {
        ...prestamo,
        pagos: pagosRes.pagosPorPrestamo.get(prestamo.id) ?? [],
        progreso_votos: calcularProgresoVotos(
          prestamo.socio_id,
          miembrosRes.miembros,
          votosRes.votosPorPrestamo.get(prestamo.id) ?? [],
        ),
      },
    };
  } catch {
    return fallo("No fue posible consultar el detalle del préstamo en este momento.");
  }
}

export async function getVotosPendientesAction(): Promise<
  ResultadoConsulta<VotosPendientesDatos>
> {
  const autorizacion = await exigirVotanteComite();
  if (!autorizacion.ok) return autorizacion;
  const { sesion } = autorizacion;

  try {
    const supabase = createAdminSupabaseClient();
    const [lotePrestamos, mapaRes, votosRes] = await Promise.all([
      obtenerFilasPaginadas(
        (desde, hasta) =>
          supabase
            .from("prestamos")
            .select(CAMPOS_PRESTAMO)
            .eq("estado", "PENDIENTE_APROBACION")
            .order("fecha_solicitud", { ascending: true })
            .range(desde, hasta),
        "No fue posible consultar las solicitudes pendientes de votación.",
      ),
      obtenerMapaSocios(supabase),
      obtenerVotosPorPrestamo(supabase),
    ]);

    if ("error" in lotePrestamos) return fallo(lotePrestamos.error);
    if ("error" in mapaRes) return fallo(mapaRes.error);
    if ("error" in votosRes) return fallo(votosRes.error);

    const miembrosRes = await obtenerMiembrosComiteDb(supabase, mapaRes.socios);
    if ("error" in miembrosRes) return fallo(miembrosRes.error);

    const pendientes: VotoPendienteItem[] = [];
    for (const fila of lotePrestamos.filas) {
      const prestamo = mapearPrestamo(fila);
      if (!prestamo || prestamo.estado !== "PENDIENTE_APROBACION") continue;
      if (prestamo.socio_id === sesion.socioId) continue;

      const votos = votosRes.votosPorPrestamo.get(prestamo.id) ?? [];
      if (votos.some((v) => v.comite_perfil_id === sesion.userId)) continue;

      pendientes.push({
        ...prestamo,
        nombre_solicitante:
          mapaRes.socios.get(prestamo.socio_id)?.nombre_completo ??
          "Solicitante de la cooperativa",
        progreso_votos: calcularProgresoVotos(
          prestamo.socio_id,
          miembrosRes.miembros,
          votos,
        ),
      });
    }

    pendientes.sort((a, b) =>
      a.fecha_solicitud.localeCompare(b.fecha_solicitud),
    );

    return { ok: true, data: { prestamos: pendientes } };
  } catch {
    return fallo(
      "No fue posible consultar los votos pendientes en este momento.",
    );
  }
}

export async function getHistoricoSolicitudesAction(
  filtros?: FiltrosHistoricoPrestamos | null,
): Promise<ResultadoConsulta<HistoricoSolicitudesDatos>> {
  const autorizacion = await exigirRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const estadoFiltro = filtros?.estado ?? null;
  if (
    estadoFiltro !== null &&
    estadoFiltro !== "TODOS" &&
    !esEstadoPrestamo(estadoFiltro)
  ) {
    return fallo("El filtro de estado de préstamo indicado no es válido.");
  }

  try {
    const supabase = createAdminSupabaseClient();
    const [lotePrestamos, mapaRes, pagosRes, votosRes] = await Promise.all([
      obtenerFilasPaginadas(
        (desde, hasta) =>
          supabase
            .from("prestamos")
            .select(CAMPOS_PRESTAMO)
            .order("fecha_solicitud", { ascending: false })
            .range(desde, hasta),
        "No fue posible consultar el histórico de solicitudes de préstamo.",
      ),
      obtenerMapaSocios(supabase),
      obtenerPagosPorPrestamo(supabase),
      obtenerVotosPorPrestamo(supabase),
    ]);

    if ("error" in lotePrestamos) return fallo(lotePrestamos.error);
    if ("error" in mapaRes) return fallo(mapaRes.error);
    if ("error" in pagosRes) return fallo(pagosRes.error);
    if ("error" in votosRes) return fallo(votosRes.error);

    const miembrosRes = await obtenerMiembrosComiteDb(supabase, mapaRes.socios);
    if ("error" in miembrosRes) return fallo(miembrosRes.error);

    const prestamosBase: PrestamoRegistro[] = [];
    for (const fila of lotePrestamos.filas) {
      const p = mapearPrestamo(fila);
      if (!p) continue;
      if (
        estadoFiltro !== null &&
        estadoFiltro !== "TODOS" &&
        p.estado !== estadoFiltro
      ) {
        continue;
      }
      prestamosBase.push(p);
    }

    const prestamos: HistoricoPrestamoItem[] = ordenarPrestamosDescendente(
      prestamosBase,
    ).map((prestamo) => {
      const info = mapaRes.socios.get(prestamo.socio_id);
      return {
        ...prestamo,
        nombre_solicitante: info?.nombre_completo ?? "Solicitante sin nombre",
        identificacion: info?.identificacion ?? "",
        telefono: info?.telefono ?? null,
        pagos: pagosRes.pagosPorPrestamo.get(prestamo.id) ?? [],
        progreso_votos: calcularProgresoVotos(
          prestamo.socio_id,
          miembrosRes.miembros,
          votosRes.votosPorPrestamo.get(prestamo.id) ?? [],
        ),
      };
    });

    return { ok: true, data: { prestamos } };
  } catch {
    return fallo(
      "No fue posible consultar el histórico de solicitudes en este momento.",
    );
  }
}
