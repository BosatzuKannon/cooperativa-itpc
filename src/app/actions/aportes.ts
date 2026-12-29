"use server";

import { revalidatePath } from "next/cache";

import { obtenerNombreMes } from "@/lib/aportes/formato";
import type {
  AporteRegistro,
  ChecklistAportesDatos,
  DatosRegistroAporteIndividual,
  DatosRegistroAporteMensual,
  DatosRegistroMovimientoReserva,
  ItemChecklistAportes,
  MisAportesDatos,
  MovimientoReservaRegistro,
  MovimientosReservaDatos,
  ResumenCooperativa,
  ResultadoConsulta,
  ResultadoMutacion,
} from "@/lib/aportes/tipos";
import {
  calcularResumenCooperativa,
  calcularTotalAportesPersonales,
  obtenerCuotaMensual,
  planificarAportesMensuales,
  puedeVerResumenCooperativa,
  validarMovimientoContraSaldoReserva,
} from "@/lib/calculations";
import { ErrorDominio } from "@/lib/errors";
import { obtenerSesionActual, type SesionUsuario } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  ESTADOS_PRESTAMO,
  TIPOS_APORTE,
  TIPOS_MOVIMIENTO_RESERVA,
  type EstadoPrestamo,
  type RolUsuario,
  type TipoAporte,
  type TipoMovimientoReserva,
} from "@/lib/types";
import {
  registrarAporteIndividualSchema,
  registrarAportesMensualesSchema,
  registrarMovimientoReservaSchema,
} from "@/lib/validations/aportes";
import { anioSchema, mesSchema } from "@/lib/validations/common";

export type {
  AporteRegistro,
  ChecklistAportesDatos,
  DatosRegistroAporteIndividual,
  DatosRegistroAporteMensual,
  DatosRegistroMovimientoReserva,
  ItemChecklistAportes,
  MisAportesDatos,
  MovimientoReservaRegistro,
  MovimientosReservaDatos,
  ResumenCooperativa,
  ResultadoConsulta,
  ResultadoMutacion,
} from "@/lib/aportes/tipos";

const TAMANO_PAGINA_POSTGREST = 1000;
const ROLES_CON_APORTES_PROPIOS: readonly RolUsuario[] = ["SOCIO", "ADMIN"];
const SOLO_ADMIN: readonly RolUsuario[] = ["ADMIN"];

type FilaDb = Record<string, unknown>;

interface RespuestaLoteDb {
  data: unknown;
  error: { message: string } | null;
}

function fallo(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function esObjeto(valor: unknown): valor is FilaDb {
  return typeof valor === "object" && valor !== null;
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

function esTipoAporte(valor: unknown): valor is TipoAporte {
  return (
    typeof valor === "string" &&
    (TIPOS_APORTE as readonly string[]).includes(valor)
  );
}

function esTipoMovimientoReserva(
  valor: unknown,
): valor is TipoMovimientoReserva {
  return (
    typeof valor === "string" &&
    (TIPOS_MOVIMIENTO_RESERVA as readonly string[]).includes(valor)
  );
}

function esEstadoPrestamo(valor: unknown): valor is EstadoPrestamo {
  return (
    typeof valor === "string" &&
    (ESTADOS_PRESTAMO as readonly string[]).includes(valor)
  );
}

function primerMensajeValidacion(
  issues: ReadonlyArray<{ message: string }>,
  predeterminado: string,
): string {
  return issues[0]?.message ?? predeterminado;
}

function revalidarRutasAportes(): void {
  revalidatePath("/admin");
  revalidatePath("/socio");
  revalidatePath("/comite");
}

async function exigirSesionConRoles(
  rolesPermitidos: readonly RolUsuario[],
): Promise<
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
  if (!rolesPermitidos.includes(sesion.rol)) {
    return fallo(
      rolesPermitidos.length === 1 && rolesPermitidos[0] === "ADMIN"
        ? "Esta operación está reservada al administrador (tesorero) de la cooperativa."
        : "Tu rol de usuario no tiene permiso para consultar ni gestionar esta información.",
    );
  }
  return { ok: true, sesion };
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
    for (const fila of data) {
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

export async function registrarAportesMensualesAction(
  anio: number | string,
  mes: number | string,
  socioIds: string[],
  monto?: number | string,
): Promise<ResultadoMutacion<DatosRegistroAporteMensual>> {
  const autorizacion = await exigirSesionConRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const validacion = registrarAportesMensualesSchema.safeParse({
    anio,
    mes,
    socio_ids: socioIds,
    monto,
  });
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos del registro mensual de aportes.",
      ),
    );
  }
  const datos = validacion.data;

  try {
    const supabase = await createServerSupabaseClient();

    const { data: filasSocios, error: errorSocios } = await supabase
      .from("socios")
      .select("id, es_socio_activo, estado")
      .in("id", datos.socio_ids)
      .eq("es_socio_activo", true)
      .eq("estado", "ACTIVO");

    if (errorSocios || !Array.isArray(filasSocios)) {
      return fallo(
        "No fue posible verificar los socios activos seleccionados. Intenta nuevamente.",
      );
    }

    const sociosActivosIds: string[] = [];
    for (const fila of filasSocios as unknown[]) {
      if (
        esObjeto(fila) &&
        typeof fila.id === "string" &&
        fila.es_socio_activo === true &&
        fila.estado === "ACTIVO"
      ) {
        sociosActivosIds.push(fila.id);
      }
    }
    const conjuntoActivos = new Set(sociosActivosIds);
    if (datos.socio_ids.some((id) => !conjuntoActivos.has(id))) {
      return fallo(
        "Solo se pueden registrar cuotas mensuales a socios activos de la cooperativa. Retira de la selección a los socios retirados o externos.",
      );
    }

    const { data: filasExistentes, error: errorExistentes } = await supabase
      .from("aportes")
      .select("socio_id")
      .eq("anio", datos.anio)
      .eq("mes", datos.mes)
      .eq("tipo", "MENSUAL")
      .in("socio_id", datos.socio_ids);

    if (errorExistentes || !Array.isArray(filasExistentes)) {
      return fallo(
        "No fue posible verificar los aportes mensuales ya registrados en el período.",
      );
    }

    const sociosConAporteMensualIds: string[] = [];
    for (const fila of filasExistentes as unknown[]) {
      if (esObjeto(fila) && typeof fila.socio_id === "string") {
        sociosConAporteMensualIds.push(fila.socio_id);
      }
    }

    const plan = planificarAportesMensuales({
      anio: datos.anio,
      mes: datos.mes,
      sociosActivosIds,
      socioIdsSeleccionados: datos.socio_ids,
      sociosConAporteMensualIds,
      monto: datos.monto,
    });

    if (plan.insertarIds.length === 0) {
      return fallo(
        `Todos los socios seleccionados ya tienen registrado el aporte mensual de ${obtenerNombreMes(datos.mes)} de ${datos.anio}.`,
      );
    }

    const filasInsert = plan.insertarIds.map((socio_id) => ({
      socio_id,
      anio: datos.anio,
      mes: datos.mes,
      tipo: "MENSUAL" as const,
      monto: plan.monto,
    }));

    const { error: errorInsert } = await supabase
      .from("aportes")
      .insert(filasInsert);

    if (errorInsert) {
      if (errorInsert.code === "23505") {
        return fallo(
          "Uno o más socios ya tenían registrado este aporte mensual por una operación simultánea. Actualiza el listado para verificar el estado.",
        );
      }
      return fallo(
        "No fue posible guardar los aportes mensuales en este momento. Intenta nuevamente.",
      );
    }

    revalidarRutasAportes();
    return {
      ok: true,
      mensaje: `Se registraron ${plan.insertarIds.length} aporte(s) mensual(es) de ${obtenerNombreMes(datos.mes)} de ${datos.anio}${plan.omitidosIds.length > 0 ? ` (${plan.omitidosIds.length} ya estaban al día)` : ""}.`,
      data: {
        registrados: plan.insertarIds.length,
        omitidos: plan.omitidosIds.length,
        monto: plan.monto,
      },
    };
  } catch (error) {
    if (error instanceof ErrorDominio) return fallo(error.message);
    return fallo(
      "Ocurrió un error inesperado al registrar los aportes mensuales. Intenta nuevamente.",
    );
  }
}

export async function registrarAporteIndividualAction(
  payload: unknown,
): Promise<ResultadoMutacion<DatosRegistroAporteIndividual>> {
  const autorizacion = await exigirSesionConRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const validacion = registrarAporteIndividualSchema.safeParse(payload);
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos del aporte individual.",
      ),
    );
  }
  const datos = validacion.data;

  try {
    const supabase = await createServerSupabaseClient();

    const { data: socioData, error: errorSocio } = await supabase
      .from("socios")
      .select("id, es_socio_activo, estado")
      .eq("id", datos.socio_id)
      .maybeSingle();

    if (errorSocio) {
      return fallo(
        "No fue posible consultar la información del socio seleccionado.",
      );
    }
    if (!esObjeto(socioData)) {
      return fallo(
        "El socio seleccionado no existe en el registro de socios de la cooperativa.",
      );
    }

    const tieneBanderaActiva = socioData.es_socio_activo === true;
    const estadoSocio = socioData.estado;

    if (datos.tipo === "MENSUAL" || datos.tipo === "IGUALACION") {
      if (!tieneBanderaActiva || estadoSocio !== "ACTIVO") {
        return fallo(
          "Los aportes mensuales y de igualación solo aplican a socios activos de la cooperativa.",
        );
      }
    } else if (datos.tipo === "LIQUIDACION") {
      if (!tieneBanderaActiva && estadoSocio !== "RETIRADO") {
        return fallo(
          "Las liquidaciones solo aplican a socios de la cooperativa (activos o retirados), no a préstamistas externos.",
        );
      }
    }

    if (datos.tipo === "MENSUAL") {
      const { data: existentes, error: errorExistentes } = await supabase
        .from("aportes")
        .select("id")
        .eq("socio_id", datos.socio_id)
        .eq("anio", datos.anio)
        .eq("mes", datos.mes)
        .eq("tipo", "MENSUAL")
        .limit(1);

      if (errorExistentes) {
        return fallo(
          "No fue posible verificar si el socio ya tiene registrado el aporte mensual.",
        );
      }
      if (Array.isArray(existentes) && existentes.length > 0) {
        return fallo(
          `Este socio ya tiene registrado el aporte mensual de ${obtenerNombreMes(datos.mes)} de ${datos.anio}.`,
        );
      }
    }

    const fila: FilaDb = {
      socio_id: datos.socio_id,
      anio: datos.anio,
      mes: datos.mes,
      tipo: datos.tipo,
      monto: datos.monto,
      observaciones: datos.observaciones,
    };
    if (datos.fecha_pago !== undefined) {
      fila.fecha_pago = datos.fecha_pago;
    }

    const { error: errorInsert } = await supabase.from("aportes").insert(fila);

    if (errorInsert) {
      if (errorInsert.code === "23505") {
        return fallo(
          `El socio ya tiene registrado un aporte mensual para ${obtenerNombreMes(datos.mes)} de ${datos.anio}; no se permiten duplicados.`,
        );
      }
      if (errorInsert.code === "23503") {
        return fallo(
          "El socio seleccionado no corresponde a un registro válido de la cooperativa.",
        );
      }
      return fallo(
        "No fue posible registrar el aporte individual en este momento. Intenta nuevamente.",
      );
    }

    revalidarRutasAportes();
    return {
      ok: true,
      mensaje: `Se registró el aporte ${datos.tipo.toLowerCase()} por valor de $${datos.monto.toLocaleString("es-CO")} correspondiente a ${obtenerNombreMes(datos.mes)} de ${datos.anio}.`,
      data: {
        anio: datos.anio,
        mes: datos.mes,
        tipo: datos.tipo,
        monto: datos.monto,
      },
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al registrar el aporte individual. Intenta nuevamente.",
    );
  }
}

export async function registrarMovimientoFondoReservaAction(
  payload: unknown,
): Promise<ResultadoMutacion<DatosRegistroMovimientoReserva>> {
  const autorizacion = await exigirSesionConRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const validacion = registrarMovimientoReservaSchema.safeParse(payload);
  if (!validacion.success) {
    return fallo(
      primerMensajeValidacion(
        validacion.error.issues,
        "Revisa los datos del movimiento del fondo de reserva.",
      ),
    );
  }
  const datos = validacion.data;

  try {
    const supabase = await createServerSupabaseClient();

    if (datos.socio_id !== null) {
      const { data: socioData, error: errorSocio } = await supabase
        .from("socios")
        .select("id")
        .eq("id", datos.socio_id)
        .maybeSingle();

      if (errorSocio) {
        return fallo(
          "No fue posible verificar el socio asociado al movimiento del fondo de reserva.",
        );
      }
      if (!esObjeto(socioData)) {
        return fallo(
          "El socio indicado en el movimiento del fondo de reserva no existe en el registro de socios.",
        );
      }
    }

    const historico = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("fondo_reserva")
          .select("id, monto, tipo_movimiento")
          .order("id", { ascending: true })
          .range(desde, hasta),
      "No fue posible consultar el saldo actual del fondo de reserva.",
    );
    if ("error" in historico) return fallo(historico.error);

    const movimientosExistentes: Array<{
      monto: number;
      tipo_movimiento: TipoMovimientoReserva;
    }> = [];
    for (const fila of historico.filas) {
      const monto = aEnteroCOP(fila.monto);
      if (monto === null || !esTipoMovimientoReserva(fila.tipo_movimiento)) {
        return fallo(
          "Se encontraron movimientos previos del fondo de reserva con valores inconsistentes.",
        );
      }
      movimientosExistentes.push({
        monto,
        tipo_movimiento: fila.tipo_movimiento,
      });
    }

    let saldoResultante: number;
    try {
      saldoResultante = validarMovimientoContraSaldoReserva(
        movimientosExistentes,
        datos.tipo_movimiento,
        datos.monto,
      );
    } catch (error) {
      return fallo(
        error instanceof ErrorDominio
          ? error.message
          : "No fue posible validar el saldo del fondo de reserva.",
      );
    }

    const fila: FilaDb = {
      socio_id: datos.socio_id,
      anio: datos.anio,
      monto: datos.monto,
      tipo_movimiento: datos.tipo_movimiento,
      observaciones: datos.observaciones,
    };
    if (datos.fecha !== undefined) {
      fila.fecha = datos.fecha;
    }

    const { error: errorInsert } = await supabase
      .from("fondo_reserva")
      .insert(fila);

    if (errorInsert) {
      if (errorInsert.code === "23503") {
        return fallo(
          "El socio asociado al movimiento del fondo de reserva no existe o ya no está disponible.",
        );
      }
      return fallo(
        "No fue posible registrar el movimiento del fondo de reserva. Intenta nuevamente.",
      );
    }

    revalidarRutasAportes();
    return {
      ok: true,
      mensaje: "Se registró el movimiento en el fondo de reserva correctamente.",
      data: {
        tipo_movimiento: datos.tipo_movimiento,
        monto: datos.monto,
        saldo_resultante: saldoResultante,
      },
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al registrar el movimiento del fondo de reserva. Intenta nuevamente.",
    );
  }
}

export async function getMisAportesAction(): Promise<
  ResultadoConsulta<MisAportesDatos>
> {
  const autorizacion = await exigirSesionConRoles(ROLES_CON_APORTES_PROPIOS);
  if (!autorizacion.ok) return autorizacion;
  const { sesion } = autorizacion;

  try {
    const supabase = await createServerSupabaseClient();
    const resultado = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("aportes")
          .select(
            "id, socio_id, anio, mes, tipo, monto, fecha_pago, observaciones",
          )
          .eq("socio_id", sesion.socioId)
          .order("anio", { ascending: false })
          .order("mes", { ascending: false })
          .order("fecha_pago", { ascending: false })
          .order("id", { ascending: false })
          .range(desde, hasta),
      "No fue posible consultar tus aportes en este momento. Intenta nuevamente más tarde.",
    );
    if ("error" in resultado) return fallo(resultado.error);

    const aportes: AporteRegistro[] = [];
    for (const fila of resultado.filas) {
      const anioFila = aEnteroCOP(fila.anio);
      const mesFila = aEnteroCOP(fila.mes);
      const montoFila = aEnteroCOP(fila.monto);
      if (
        typeof fila.id !== "string" ||
        fila.socio_id !== sesion.socioId ||
        anioFila === null ||
        mesFila === null ||
        montoFila === null ||
        montoFila < 0 ||
        !esTipoAporte(fila.tipo) ||
        typeof fila.fecha_pago !== "string"
      ) {
        return fallo(
          "Se encontraron registros de aportes con datos inconsistentes.",
        );
      }
      aportes.push({
        id: fila.id,
        socio_id: fila.socio_id,
        anio: anioFila,
        mes: mesFila,
        tipo: fila.tipo,
        monto: montoFila,
        fecha_pago: fila.fecha_pago,
        observaciones:
          typeof fila.observaciones === "string" ? fila.observaciones : null,
      });
    }

    aportes.sort(
      (a, b) =>
        b.anio - a.anio ||
        b.mes - a.mes ||
        b.fecha_pago.localeCompare(a.fecha_pago) ||
        b.id.localeCompare(a.id),
    );

    return {
      ok: true,
      data: {
        aportes,
        total_aportes: calcularTotalAportesPersonales(aportes),
      },
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al consultar tus aportes. Intenta nuevamente.",
    );
  }
}

export async function getResumenCooperativaAction(): Promise<
  ResultadoConsulta<ResumenCooperativa>
> {
  let sesion: SesionUsuario | null = null;
  try {
    sesion = await obtenerSesionActual();
  } catch {
    sesion = null;
  }
  if (!sesion) {
    return fallo(
      "Debes iniciar sesión para consultar el resumen financiero de la cooperativa.",
    );
  }
  if (!puedeVerResumenCooperativa(sesion.rol)) {
    return fallo(
      "Tu rol de usuario no tiene permiso para consultar el resumen financiero de la cooperativa.",
    );
  }

  try {
    const supabase = createAdminSupabaseClient();
    const mensajeError =
      "No fue posible calcular el resumen financiero de la cooperativa en este momento.";

    const loteAportes = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("aportes")
          .select("id, monto")
          .order("id", { ascending: true })
          .range(desde, hasta),
      mensajeError,
    );
    if ("error" in loteAportes) return fallo(loteAportes.error);

    const lotePrestamos = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("prestamos")
          .select(
            "id, monto_solicitado, saldo_capital, estado, fecha_desembolso",
          )
          .order("id", { ascending: true })
          .range(desde, hasta),
      mensajeError,
    );
    if ("error" in lotePrestamos) return fallo(lotePrestamos.error);

    const lotePagos = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("pagos_prestamo")
          .select("id, abono_capital, pago_intereses")
          .order("id", { ascending: true })
          .range(desde, hasta),
      mensajeError,
    );
    if ("error" in lotePagos) return fallo(lotePagos.error);

    const loteReserva = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("fondo_reserva")
          .select("id, monto, tipo_movimiento")
          .order("id", { ascending: true })
          .range(desde, hasta),
      mensajeError,
    );
    if ("error" in loteReserva) return fallo(loteReserva.error);

    const aportes: Array<{ monto: number }> = [];
    for (const fila of loteAportes.filas) {
      const monto = aEnteroCOP(fila.monto);
      if (monto === null || monto < 0) {
        return fallo("Se encontraron aportes con montos inválidos en la base de datos.");
      }
      aportes.push({ monto });
    }

    const prestamos: Array<{
      monto_solicitado: number;
      saldo_capital: number;
      estado: EstadoPrestamo;
      fecha_desembolso: string | null;
    }> = [];
    for (const fila of lotePrestamos.filas) {
      const montoSolicitado = aEnteroCOP(fila.monto_solicitado);
      const saldoCapital = aEnteroCOP(fila.saldo_capital);
      if (
        montoSolicitado === null ||
        saldoCapital === null ||
        !esEstadoPrestamo(fila.estado)
      ) {
        return fallo("Se encontraron préstamos con datos inválidos en la base de datos.");
      }
      prestamos.push({
        monto_solicitado: montoSolicitado,
        saldo_capital: saldoCapital,
        estado: fila.estado,
        fecha_desembolso:
          typeof fila.fecha_desembolso === "string"
            ? fila.fecha_desembolso
            : null,
      });
    }

    const pagos: Array<{ abono_capital: number; pago_intereses: number }> = [];
    for (const fila of lotePagos.filas) {
      const abonoCapital = aEnteroCOP(fila.abono_capital);
      const pagoIntereses = aEnteroCOP(fila.pago_intereses);
      if (abonoCapital === null || pagoIntereses === null) {
        return fallo("Se encontraron pagos de préstamo con montos inválidos.");
      }
      pagos.push({
        abono_capital: abonoCapital,
        pago_intereses: pagoIntereses,
      });
    }

    const movimientosReserva: Array<{
      monto: number;
      tipo_movimiento: TipoMovimientoReserva;
    }> = [];
    for (const fila of loteReserva.filas) {
      const monto = aEnteroCOP(fila.monto);
      if (monto === null || !esTipoMovimientoReserva(fila.tipo_movimiento)) {
        return fallo("Se encontraron movimientos del fondo de reserva inválidos.");
      }
      movimientosReserva.push({
        monto,
        tipo_movimiento: fila.tipo_movimiento,
      });
    }

    const resumen = calcularResumenCooperativa({
      aportes,
      prestamos,
      pagos,
      movimientosReserva,
      liquidacionesRetiroPagadas: 0,
    });

    return { ok: true, data: resumen };
  } catch (error) {
    if (error instanceof ErrorDominio) return fallo(error.message);
    return fallo(
      "No está disponible el resumen consolidado de la cooperativa en este momento. Intenta nuevamente más tarde.",
    );
  }
}

export async function getChecklistAportesMensualesAction(
  anio: number | string,
  mes: number | string,
): Promise<ResultadoConsulta<ChecklistAportesDatos>> {
  const autorizacion = await exigirSesionConRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const validacionAnio = anioSchema.safeParse(anio);
  if (!validacionAnio.success) {
    return fallo(
      primerMensajeValidacion(
        validacionAnio.error.issues,
        "El año indicado no es válido.",
      ),
    );
  }
  const validacionMes = mesSchema.safeParse(mes);
  if (!validacionMes.success) {
    return fallo(
      primerMensajeValidacion(
        validacionMes.error.issues,
        "El mes indicado no es válido.",
      ),
    );
  }
  const anioPeriodo = validacionAnio.data;
  const mesPeriodo = validacionMes.data;

  try {
    const supabase = await createServerSupabaseClient();

    const { data: filasSocios, error: errorSocios } = await supabase
      .from("socios")
      .select("id, nombre_completo, identificacion, es_socio_activo, estado")
      .eq("es_socio_activo", true)
      .eq("estado", "ACTIVO")
      .order("nombre_completo", { ascending: true });

    if (errorSocios || !Array.isArray(filasSocios)) {
      return fallo(
        "No fue posible consultar los socios activos para el listado mensual.",
      );
    }

    const loteAportes = await obtenerFilasPaginadas(
      (desde, hasta) =>
        supabase
          .from("aportes")
          .select("id, socio_id, anio, mes, tipo, monto, fecha_pago")
          .eq("anio", anioPeriodo)
          .eq("mes", mesPeriodo)
          .eq("tipo", "MENSUAL")
          .order("id", { ascending: true })
          .range(desde, hasta),
      "No fue posible consultar los aportes mensuales del período seleccionado.",
    );
    if ("error" in loteAportes) return fallo(loteAportes.error);

    const aportesPorSocio = new Map<
      string,
      { aporte_id: string; monto: number; fecha_pago: string | null }
    >();
    for (const fila of loteAportes.filas) {
      const monto = aEnteroCOP(fila.monto);
      if (
        typeof fila.socio_id === "string" &&
        typeof fila.id === "string" &&
        monto !== null
      ) {
        aportesPorSocio.set(fila.socio_id, {
          aporte_id: fila.id,
          monto,
          fecha_pago:
            typeof fila.fecha_pago === "string" ? fila.fecha_pago : null,
        });
      }
    }

    const sociosActivos: Array<{
      id: string;
      nombre_completo: string;
      identificacion: string;
    }> = [];
    for (const fila of filasSocios as unknown[]) {
      if (
        esObjeto(fila) &&
        fila.es_socio_activo === true &&
        fila.estado === "ACTIVO" &&
        typeof fila.id === "string" &&
        typeof fila.nombre_completo === "string" &&
        typeof fila.identificacion === "string"
      ) {
        sociosActivos.push({
          id: fila.id,
          nombre_completo: fila.nombre_completo,
          identificacion: fila.identificacion,
        });
      }
    }

    sociosActivos.sort((a, b) =>
      a.nombre_completo.localeCompare(b.nombre_completo, "es"),
    );

    const socios: ItemChecklistAportes[] = sociosActivos.map((socio) => {
      const aporte = aportesPorSocio.get(socio.id);
      return {
        socio_id: socio.id,
        nombre_completo: socio.nombre_completo,
        identificacion: socio.identificacion,
        pagado: aporte !== undefined,
        aporte_id: aporte?.aporte_id ?? null,
        monto: aporte?.monto ?? null,
        fecha_pago: aporte?.fecha_pago ?? null,
      };
    });

    const totalPagados = socios.filter((item) => item.pagado).length;

    return {
      ok: true,
      data: {
        anio: anioPeriodo,
        mes: mesPeriodo,
        cuota_sugerida: obtenerCuotaMensual(anioPeriodo),
        socios,
        total_pagados: totalPagados,
        total_pendientes: socios.length - totalPagados,
      },
    };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al consultar el listado mensual de aportes.",
    );
  }
}

export async function getMovimientosFondoReservaAction(
  limite?: number,
): Promise<ResultadoConsulta<MovimientosReservaDatos>> {
  const autorizacion = await exigirSesionConRoles(SOLO_ADMIN);
  if (!autorizacion.ok) return autorizacion;

  const limiteFinal = limite ?? 20;
  if (
    !Number.isInteger(limiteFinal) ||
    limiteFinal < 1 ||
    limiteFinal > 100
  ) {
    return fallo(
      "El límite de movimientos a consultar debe ser un número entero entre 1 y 100.",
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("fondo_reserva")
      .select(
        "id, socio_id, anio, monto, tipo_movimiento, fecha, observaciones, created_at",
      )
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(limiteFinal);

    if (error || !Array.isArray(data)) {
      return fallo(
        "No fue posible consultar el historial de movimientos del fondo de reserva.",
      );
    }

    const movimientos: MovimientoReservaRegistro[] = [];
    for (const fila of data as unknown[]) {
      if (!esObjeto(fila)) {
        return fallo("Se encontraron movimientos del fondo de reserva con formato inválido.");
      }
      const monto = aEnteroCOP(fila.monto);
      const anioFila = aEnteroCOP(fila.anio);
      if (
        typeof fila.id !== "string" ||
        monto === null ||
        anioFila === null ||
        !esTipoMovimientoReserva(fila.tipo_movimiento) ||
        typeof fila.fecha !== "string"
      ) {
        return fallo("Se encontraron movimientos del fondo de reserva con datos inconsistentes.");
      }
      movimientos.push({
        id: fila.id,
        socio_id: typeof fila.socio_id === "string" ? fila.socio_id : null,
        anio: anioFila,
        monto,
        tipo_movimiento: fila.tipo_movimiento,
        fecha: fila.fecha,
        observaciones:
          typeof fila.observaciones === "string" ? fila.observaciones : null,
      });
    }

    movimientos.sort(
      (a, b) =>
        b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id),
    );

    return { ok: true, data: { movimientos } };
  } catch {
    return fallo(
      "Ocurrió un error inesperado al consultar los movimientos del fondo de reserva.",
    );
  }
}
