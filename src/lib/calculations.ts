import { formatearCOP } from "./aportes/formato";
import { ErrorDominio, ErrorRetiroBloqueado } from "./errors";
import { TIPOS_MOVIMIENTO_RESERVA } from "./types";
import type {
  EstadoPrestamo,
  EstadoSocio,
  MiembroComite,
  RolUsuario,
  TipoMovimientoReserva,
  TipoNovedadSocio,
  VotoComite,
  VotoEmitido,
} from "./types";

export const TASA_INTERES_MENSUAL_DEFECTO = 3.0;
export const ANIO_INICIO_COOPERATIVA = 2013;

function assertEnteroSeguro(valor: number, etiqueta: string): void {
  if (!Number.isSafeInteger(valor)) {
    throw new ErrorDominio(
      `El valor de ${etiqueta} debe ser un número entero válido (en COP no se permiten decimales).`,
    );
  }
}

function assertEnteroCOPNoNegativo(valor: number, etiqueta: string): void {
  assertEnteroSeguro(valor, etiqueta);
  if (valor < 0) {
    throw new ErrorDominio(`El monto de ${etiqueta} no puede ser negativo.`);
  }
}

function aEnteroSeguro(desdeBigInt: bigint, etiqueta: string): number {
  if (
    desdeBigInt > BigInt(Number.MAX_SAFE_INTEGER) ||
    desdeBigInt < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new ErrorDominio(
      `El valor calculado de ${etiqueta} excede el rango entero seguro permitido.`,
    );
  }
  return Number(desdeBigInt);
}

export function obtenerCuotaMensual(anio: number): number {
  assertEnteroSeguro(anio, "el año");
  if (anio < ANIO_INICIO_COOPERATIVA) {
    throw new ErrorDominio(
      `No existe cuota mensual registrada antes de ${ANIO_INICIO_COOPERATIVA}.`,
    );
  }
  if (anio <= 2014) return 50_000;
  if (anio <= 2016) return 60_000;
  if (anio <= 2019) return 70_000;
  if (anio <= 2024) return 100_000;
  return 150_000;
}

function tasaABasisPoints(tasa: number | string): bigint {
  let texto: string;
  if (typeof tasa === "number") {
    if (!Number.isFinite(tasa) || tasa < 0 || tasa > 999.99) {
      throw new ErrorDominio(
        "La tasa de interés mensual debe estar entre 0 y 999.99 %.",
      );
    }
    texto = String(tasa);
    if (/e/i.test(texto)) {
      texto = tasa.toFixed(2);
    }
  } else {
    texto = tasa.trim();
  }

  if (!/^\d{1,3}(\.\d{1,2})?$/.test(texto)) {
    throw new ErrorDominio(
      "La tasa de interés mensual debe ser un número con máximo dos decimales (ejemplo: 3.00 o 1.5).",
    );
  }

  const [parteEntera, parteDecimal = ""] = texto.split(".");
  const centesimasTexto = `${parteEntera}${parteDecimal.padEnd(2, "0")}`;
  const basisPoints = BigInt(centesimasTexto);
  if (basisPoints > BigInt(99_999)) {
    throw new ErrorDominio(
      "La tasa de interés mensual no puede superar 999.99 %.",
    );
  }
  return basisPoints;
}

/**
 * Interés devengado sobre un capital constante durante `meses` meses.
 * Cada mes se redondea al peso entero más cercano (mitad hacia arriba) y luego
 * se multiplica por `meses`. Toda la aritmética intermedia es exacta (BigInt).
 */
export function calcularInteresMensual(
  saldoCapital: number,
  tasa: number | string = TASA_INTERES_MENSUAL_DEFECTO,
  meses = 1,
): number {
  assertEnteroCOPNoNegativo(saldoCapital, "el saldo de capital");
  if (!Number.isSafeInteger(meses) || meses < 1) {
    throw new ErrorDominio(
      "El número de meses para calcular intereses debe ser un entero mayor o igual a 1.",
    );
  }
  const basisPoints = tasaABasisPoints(tasa);
  const interesUnMes =
    (BigInt(saldoCapital) * basisPoints + BigInt(5_000)) / BigInt(10_000);
  return aEnteroSeguro(interesUnMes * BigInt(meses), "el interés mensual");
}

export interface DatosPagoPrestamo {
  saldo_capital: number;
  estado: EstadoPrestamo;
  abono_capital: number;
  pago_intereses: number;
}

export interface ResultadoPagoPrestamo {
  saldo_capital: number;
  estado: EstadoPrestamo;
}

export function aplicarPagoPrestamo(
  datos: DatosPagoPrestamo,
): ResultadoPagoPrestamo {
  if (datos.estado !== "ACTIVO" && datos.estado !== "EN_MORA") {
    throw new ErrorDominio(
      "Solo se pueden registrar pagos sobre préstamos en estado ACTIVO o EN_MORA.",
    );
  }

  assertEnteroCOPNoNegativo(datos.saldo_capital, "el saldo de capital");
  assertEnteroCOPNoNegativo(datos.abono_capital, "el abono a capital");
  assertEnteroCOPNoNegativo(datos.pago_intereses, "el pago de intereses");

  if (datos.abono_capital === 0 && datos.pago_intereses === 0) {
    throw new ErrorDominio(
      "El pago debe incluir un abono a capital o un pago de intereses mayor que cero.",
    );
  }

  if (datos.abono_capital > datos.saldo_capital) {
    throw new ErrorDominio(
      "El abono a capital no puede superar el saldo de capital pendiente del préstamo.",
    );
  }

  const nuevoSaldo = datos.saldo_capital - datos.abono_capital;
  return {
    saldo_capital: nuevoSaldo,
    estado: nuevoSaldo === 0 ? "CANCELADO" : datos.estado,
  };
}

export interface DatosLiquidacionRetiro {
  total_aportes: number;
  capital_pendiente: number;
  intereses_pendientes: number;
}

export interface ResultadoLiquidacionRetiro {
  tipo_novedad: TipoNovedadSocio;
  total_aportes_liquidados: number;
  deuda_cruzada: number;
  saldo_a_devolver: number;
  estado_socio: EstadoSocio;
  estado_prestamos: EstadoPrestamo;
}

export function calcularLiquidacionRetiro(
  datos: DatosLiquidacionRetiro,
): ResultadoLiquidacionRetiro {
  assertEnteroCOPNoNegativo(datos.total_aportes, "los aportes acumulados");
  assertEnteroCOPNoNegativo(datos.capital_pendiente, "el capital pendiente");
  assertEnteroCOPNoNegativo(
    datos.intereses_pendientes,
    "los intereses pendientes",
  );

  const deudaCruzada = aEnteroSeguro(
    BigInt(datos.capital_pendiente) + BigInt(datos.intereses_pendientes),
    "la deuda cruzada",
  );
  const saldoADevolver = datos.total_aportes - deudaCruzada;

  if (saldoADevolver < 0) {
    throw new ErrorRetiroBloqueado(
      `El retiro está bloqueado: los aportes acumulados (${datos.total_aportes} COP) no cubren la deuda pendiente (${deudaCruzada} COP). El socio debe abonar a su deuda antes de retirarse.`,
    );
  }

  return {
    tipo_novedad: "RETIRO",
    total_aportes_liquidados: datos.total_aportes,
    deuda_cruzada: deudaCruzada,
    saldo_a_devolver: saldoADevolver,
    estado_socio: "RETIRADO",
    estado_prestamos: "CANCELADO",
  };
}

function obtenerMiembrosElegibles(
  prestamoSocioId: string,
  miembrosComite: readonly MiembroComite[],
  votanteExtra?: MiembroComite,
): MiembroComite[] {
  const porId = new Map<string, MiembroComite>();
  const candidatos =
    votanteExtra !== undefined
      ? [...miembrosComite, votanteExtra]
      : [...miembrosComite];

  for (const miembro of candidatos) {
    if (
      puedeVotarPrestamo(miembro.rol, miembro.es_comite) &&
      miembro.activo &&
      miembro.socio_id !== prestamoSocioId &&
      !porId.has(miembro.perfil_id)
    ) {
      porId.set(miembro.perfil_id, miembro);
    }
  }
  return [...porId.values()];
}

/**
 * Tally puro de votos:
 * - RECHAZADO si algún miembro elegible del comité votó RECHAZADO.
 * - APROBADO solo si hay al menos un miembro elegible y todos votaron APROBADO
 *   (excluyendo al solicitante cuando pertenece al comité).
 * - En cualquier otro caso, PENDIENTE_APROBACION.
 */
function tallarVotos(
  elegibles: readonly MiembroComite[],
  votos: readonly VotoEmitido[],
): Extract<EstadoPrestamo, "PENDIENTE_APROBACION" | "APROBADO" | "RECHAZADO"> {
  const elegiblesIds = new Set(elegibles.map((m) => m.perfil_id));

  const hayRechazo = votos.some(
    (v) => v.voto === "RECHAZADO" && elegiblesIds.has(v.comite_perfil_id),
  );
  if (hayRechazo) {
    return "RECHAZADO";
  }

  const aprobaron = new Set(
    votos
      .filter((v) => v.voto === "APROBADO")
      .map((v) => v.comite_perfil_id),
  );

  if (
    elegiblesIds.size > 0 &&
    [...elegiblesIds].every((id) => aprobaron.has(id))
  ) {
    return "APROBADO";
  }

  return "PENDIENTE_APROBACION";
}

export function calcularEstadoAprobacion(
  prestamoSocioId: string,
  miembrosComite: readonly MiembroComite[],
  votos: readonly VotoEmitido[],
): Extract<EstadoPrestamo, "PENDIENTE_APROBACION" | "APROBADO" | "RECHAZADO"> {
  const elegibles = obtenerMiembrosElegibles(prestamoSocioId, miembrosComite);
  return tallarVotos(elegibles, votos);
}

export interface ProgresoVotosComite {
  total_elegibles: number;
  aprobados: number;
  rechazados: number;
  emitidos: number;
}

export function calcularProgresoVotos(
  prestamoSocioId: string,
  miembrosComite: readonly MiembroComite[],
  votos: readonly VotoEmitido[],
): ProgresoVotosComite {
  const elegibles = obtenerMiembrosElegibles(prestamoSocioId, miembrosComite);
  const elegiblesIds = new Set(elegibles.map((m) => m.perfil_id));
  const aprobaron = new Set<string>();
  const rechazaron = new Set<string>();

  for (const voto of votos) {
    if (!elegiblesIds.has(voto.comite_perfil_id)) continue;
    if (voto.voto === "APROBADO") aprobaron.add(voto.comite_perfil_id);
    if (voto.voto === "RECHAZADO") rechazaron.add(voto.comite_perfil_id);
  }

  return {
    total_elegibles: elegibles.length,
    aprobados: aprobaron.size,
    rechazados: rechazaron.size,
    emitidos: new Set([...aprobaron, ...rechazaron]).size,
  };
}

export interface DatosEvaluacionVoto {
  prestamo: {
    socio_id: string;
    estado: EstadoPrestamo;
  };
  votante: MiembroComite;
  voto: VotoComite;
  miembrosComite: readonly MiembroComite[];
  votosPrevios?: readonly VotoEmitido[];
}

export interface ResultadoEvaluacionVoto {
  estado: EstadoPrestamo;
  votos: VotoEmitido[];
}

export function evaluarVotoComite(
  datos: DatosEvaluacionVoto,
): ResultadoEvaluacionVoto {
  const { prestamo, votante, voto, miembrosComite } = datos;
  const votosPrevios = datos.votosPrevios ?? [];

  if (prestamo.estado !== "PENDIENTE_APROBACION") {
    throw new ErrorDominio(
      "Solo se puede votar sobre solicitudes de préstamo en estado PENDIENTE_APROBACION.",
    );
  }

  if (!puedeVotarPrestamo(votante.rol, votante.es_comite) || !votante.activo) {
    throw new ErrorDominio(
      "Solo los miembros activos del comité pueden votar las solicitudes de préstamo.",
    );
  }

  if (votante.socio_id !== null && votante.socio_id === prestamo.socio_id) {
    throw new ErrorDominio(
      "Un miembro del comité no puede votar sobre su propia solicitud de préstamo.",
    );
  }

  if (voto !== "APROBADO" && voto !== "RECHAZADO") {
    throw new ErrorDominio(
      "El voto debe ser APROBADO o RECHAZADO.",
    );
  }

  if (votosPrevios.some((v) => v.comite_perfil_id === votante.perfil_id)) {
    throw new ErrorDominio(
      "Este miembro del comité ya registró su voto para esta solicitud de préstamo.",
    );
  }

  const nuevosVotos: VotoEmitido[] = [
    ...votosPrevios.map((v) => ({ ...v })),
    { comite_perfil_id: votante.perfil_id, voto },
  ];

  const elegibles = obtenerMiembrosElegibles(
    prestamo.socio_id,
    miembrosComite,
    votante,
  );
  const estado = tallarVotos(elegibles, nuevosVotos);

  return { estado, votos: nuevosVotos };
}

export interface DatosOverridePrestamo {
  rol: RolUsuario;
  estadoActual: EstadoPrestamo;
  motivo_excepcion?: string | null;
}

export interface ResultadoOverridePrestamo {
  estado: "APROBADO";
  motivo_excepcion: string | null;
}

export function overridePrestamoRechazado(
  datos: DatosOverridePrestamo,
): ResultadoOverridePrestamo {
  if (datos.rol !== "ADMIN") {
    throw new ErrorDominio(
      "Solo el administrador (tesorero) puede excepcionar un préstamo rechazado.",
    );
  }
  if (datos.estadoActual !== "RECHAZADO") {
    throw new ErrorDominio(
      "Solo se puede aplicar una excepción sobre un préstamo en estado RECHAZADO.",
    );
  }

  const motivoLimpio = datos.motivo_excepcion?.trim() ?? "";
  return {
    estado: "APROBADO",
    motivo_excepcion: motivoLimpio.length > 0 ? motivoLimpio : null,
  };
}

export interface DatosPrestamoParaDesembolso {
  estado: EstadoPrestamo;
  monto_solicitado: number;
}

export interface ResultadoPreparacionDesembolso {
  estado: "ACTIVO";
  saldo_capital: number;
  tasa_interes_mensual: number;
  fecha_desembolso: string;
}

function esFechaCalendarioDesembolso(texto: string): boolean {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!coincidencia) return false;
  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  if (anio < 1900 || anio > 2100) return false;
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

export function prepararDesembolsoPrestamo(
  datos: DatosPrestamoParaDesembolso,
  tasa: number | string = TASA_INTERES_MENSUAL_DEFECTO,
  fechaDesembolso: string,
): ResultadoPreparacionDesembolso {
  if (datos.estado !== "APROBADO") {
    throw new ErrorDominio(
      "Solo se pueden desembolsar préstamos en estado APROBADO.",
    );
  }

  assertEnteroSeguro(datos.monto_solicitado, "el monto solicitado");
  if (datos.monto_solicitado <= 0) {
    throw new ErrorDominio(
      "El monto solicitado del préstamo debe ser mayor que cero.",
    );
  }

  const basisPoints = tasaABasisPoints(tasa);

  if (!esFechaCalendarioDesembolso(fechaDesembolso)) {
    throw new ErrorDominio(
      "La fecha de desembolso debe tener formato AAAA-MM-DD y ser una fecha válida del calendario.",
    );
  }

  return {
    estado: "ACTIVO",
    saldo_capital: datos.monto_solicitado,
    tasa_interes_mensual: Number(basisPoints) / 100,
    fecha_desembolso: fechaDesembolso,
  };
}

export function marcarPrestamoEnMora(datos: {
  estado: EstadoPrestamo;
}): { estado: "EN_MORA" } {
  if (datos.estado !== "ACTIVO") {
    throw new ErrorDominio(
      "Solo se pueden marcar como EN_MORA los préstamos que están en estado ACTIVO.",
    );
  }
  return { estado: "EN_MORA" };
}

export interface DatosResumenCooperativa {
  aportes: ReadonlyArray<{ monto: number }>;
  prestamos: ReadonlyArray<{
    monto_solicitado: number;
    saldo_capital: number;
    estado: EstadoPrestamo;
    fecha_desembolso?: string | null;
  }>;
  pagos: ReadonlyArray<{ abono_capital: number; pago_intereses: number }>;
  movimientosReserva: ReadonlyArray<{
    monto: number;
    tipo_movimiento: TipoMovimientoReserva;
  }>;
  liquidacionesRetiroPagadas?: number;
}

export interface ResumenCooperativa {
  total_aportes: number;
  cartera_activa: number;
  intereses_cobrados: number;
  fondo_reserva: number;
  efectivo_disponible: number;
}

export function calcularResumenCooperativa(
  datos: DatosResumenCooperativa,
): ResumenCooperativa {
  let totalAportes = BigInt(0);
  for (const aporte of datos.aportes) {
    assertEnteroCOPNoNegativo(aporte.monto, "los aportes");
    totalAportes += BigInt(aporte.monto);
  }

  let carteraActiva = BigInt(0);
  let capitalDesembolsado = BigInt(0);
  for (const prestamo of datos.prestamos) {
    assertEnteroCOPNoNegativo(
      prestamo.monto_solicitado,
      "el monto solicitado",
    );
    assertEnteroCOPNoNegativo(prestamo.saldo_capital, "el saldo de capital");

    if (prestamo.estado === "ACTIVO" || prestamo.estado === "EN_MORA") {
      carteraActiva += BigInt(prestamo.saldo_capital);
    }

    const estaDesembolsado =
      prestamo.estado === "ACTIVO" ||
      prestamo.estado === "EN_MORA" ||
      prestamo.estado === "CANCELADO" ||
      (prestamo.fecha_desembolso !== null &&
        prestamo.fecha_desembolso !== undefined);
    if (estaDesembolsado) {
      capitalDesembolsado += BigInt(prestamo.monto_solicitado);
    }
  }

  let abonosCapital = BigInt(0);
  let interesesCobrados = BigInt(0);
  for (const pago of datos.pagos) {
    assertEnteroCOPNoNegativo(pago.abono_capital, "el abono a capital");
    assertEnteroCOPNoNegativo(pago.pago_intereses, "el pago de intereses");
    abonosCapital += BigInt(pago.abono_capital);
    interesesCobrados += BigInt(pago.pago_intereses);
  }

  const fondoReserva = BigInt(
    calcularSaldoFondoReserva(datos.movimientosReserva),
  );

  const liquidacionesPagadas = BigInt(datos.liquidacionesRetiroPagadas ?? 0);
  assertEnteroCOPNoNegativo(
    datos.liquidacionesRetiroPagadas ?? 0,
    "las liquidaciones de retiro pagadas",
  );

  const efectivoDisponible =
    totalAportes +
    abonosCapital +
    interesesCobrados -
    capitalDesembolsado -
    fondoReserva -
    liquidacionesPagadas;

  return {
    total_aportes: aEnteroSeguro(totalAportes, "el total de aportes"),
    cartera_activa: aEnteroSeguro(carteraActiva, "la cartera activa"),
    intereses_cobrados: aEnteroSeguro(
      interesesCobrados,
      "los intereses cobrados",
    ),
    fondo_reserva: aEnteroSeguro(fondoReserva, "el fondo de reserva"),
    efectivo_disponible: aEnteroSeguro(
      efectivoDisponible,
      "el efectivo disponible",
    ),
  };
}

function assertTipoMovimientoReserva(
  tipoMovimiento: TipoMovimientoReserva,
): void {
  if (
    !TIPOS_MOVIMIENTO_RESERVA.includes(
      tipoMovimiento as (typeof TIPOS_MOVIMIENTO_RESERVA)[number],
    )
  ) {
    throw new ErrorDominio(
      "El tipo de movimiento del fondo de reserva debe ser APORTE, USO o AJUSTE.",
    );
  }
}

export function calcularTotalAportesPersonales(
  aportes: ReadonlyArray<{ monto: number }>,
): number {
  let total = BigInt(0);
  for (const aporte of aportes) {
    assertEnteroCOPNoNegativo(aporte.monto, "los aportes personales");
    total += BigInt(aporte.monto);
  }
  return aEnteroSeguro(total, "el total de aportes personales");
}

export function calcularSaldoFondoReserva(
  movimientos: ReadonlyArray<{
    monto: number;
    tipo_movimiento: TipoMovimientoReserva;
  }>,
): number {
  let saldo = BigInt(0);
  for (const movimiento of movimientos) {
    assertTipoMovimientoReserva(movimiento.tipo_movimiento);
    assertEnteroSeguro(movimiento.monto, "el movimiento del fondo de reserva");
    if (
      (movimiento.tipo_movimiento === "APORTE" ||
        movimiento.tipo_movimiento === "USO") &&
      movimiento.monto < 0
    ) {
      throw new ErrorDominio(
        "Los movimientos de tipo APORTE o USO del fondo de reserva deben tener un monto mayor o igual a cero.",
      );
    }
    if (movimiento.tipo_movimiento === "USO") {
      saldo -= BigInt(movimiento.monto);
    } else {
      saldo += BigInt(movimiento.monto);
    }
  }
  return aEnteroSeguro(saldo, "el saldo del fondo de reserva");
}

export function validarMovimientoContraSaldoReserva(
  movimientosExistentes: ReadonlyArray<{
    monto: number;
    tipo_movimiento: TipoMovimientoReserva;
  }>,
  tipoMovimiento: TipoMovimientoReserva,
  monto: number,
): number {
  assertTipoMovimientoReserva(tipoMovimiento);
  assertEnteroSeguro(monto, "el monto del movimiento del fondo de reserva");
  if (
    (tipoMovimiento === "APORTE" || tipoMovimiento === "USO") &&
    monto <= 0
  ) {
    throw new ErrorDominio(
      tipoMovimiento === "APORTE"
        ? "El monto de un aporte al fondo de reserva debe ser mayor que cero."
        : "El monto de un uso del fondo de reserva debe ser mayor que cero.",
    );
  }
  if (tipoMovimiento === "AJUSTE" && monto === 0) {
    throw new ErrorDominio(
      "El monto de un ajuste al fondo de reserva no puede ser cero.",
    );
  }

  const saldoActual = BigInt(
    calcularSaldoFondoReserva(movimientosExistentes),
  );
  const saldoResultante =
    tipoMovimiento === "USO"
      ? saldoActual - BigInt(monto)
      : saldoActual + BigInt(monto);

  if (saldoResultante < BigInt(0)) {
    throw new ErrorDominio(
      `El movimiento deja un saldo negativo en el fondo de reserva. El saldo disponible actual es ${formatearCOP(aEnteroSeguro(saldoActual, "el saldo disponible del fondo de reserva"))} y no alcanza para cubrir el valor indicado.`,
    );
  }

  return aEnteroSeguro(
    saldoResultante,
    "el saldo resultante del fondo de reserva",
  );
}

export interface DatosPlanAportesMensuales {
  anio: number;
  mes: number;
  sociosActivosIds: readonly string[];
  socioIdsSeleccionados: readonly string[];
  sociosConAporteMensualIds: readonly string[];
  monto?: number;
}

export interface PlanAportesMensuales {
  monto: number;
  insertarIds: string[];
  omitidosIds: string[];
  noActivosIds: string[];
}

export function planificarAportesMensuales(
  datos: DatosPlanAportesMensuales,
): PlanAportesMensuales {
  assertEnteroSeguro(datos.anio, "el año");
  if (datos.anio < ANIO_INICIO_COOPERATIVA || datos.anio > 2100) {
    throw new ErrorDominio(
      `El año debe estar entre ${ANIO_INICIO_COOPERATIVA} y 2100.`,
    );
  }
  assertEnteroSeguro(datos.mes, "el mes");
  if (datos.mes < 1 || datos.mes > 12) {
    throw new ErrorDominio("El mes debe estar entre 1 y 12.");
  }

  const montoCuota = datos.monto ?? obtenerCuotaMensual(datos.anio);
  assertEnteroSeguro(montoCuota, "el monto del aporte mensual");
  if (montoCuota <= 0) {
    throw new ErrorDominio("El monto del aporte mensual debe ser mayor que cero.");
  }

  const activos = new Set(datos.sociosActivosIds);
  const conAporteMensual = new Set(datos.sociosConAporteMensualIds);
  const procesados = new Set<string>();
  const insertarIds: string[] = [];
  const omitidosIds: string[] = [];
  const noActivosIds: string[] = [];

  for (const socioId of datos.socioIdsSeleccionados) {
    if (procesados.has(socioId)) continue;
    procesados.add(socioId);

    if (!activos.has(socioId)) {
      noActivosIds.push(socioId);
    } else if (conAporteMensual.has(socioId)) {
      omitidosIds.push(socioId);
    } else {
      insertarIds.push(socioId);
    }
  }

  return { monto: montoCuota, insertarIds, omitidosIds, noActivosIds };
}

export function requierePin(rol: RolUsuario): boolean {
  return rol !== "USUARIO";
}

export function puedeVerResumenCooperativa(rol: RolUsuario): boolean {
  return rol === "SOCIO" || rol === "ADMIN";
}

export function puedeVotarPrestamo(
  rol: RolUsuario,
  esComite: boolean,
): boolean {
  return (rol === "ADMIN" || rol === "SOCIO") && esComite;
}
