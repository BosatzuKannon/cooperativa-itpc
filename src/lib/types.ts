export const ROLES_USUARIO = ["ADMIN", "SOCIO", "USUARIO"] as const;
export type RolUsuario = (typeof ROLES_USUARIO)[number];

export const ESTADOS_PRESTAMO = [
  "PENDIENTE_APROBACION",
  "APROBADO",
  "RECHAZADO",
  "ACTIVO",
  "EN_MORA",
  "CANCELADO",
] as const;
export type EstadoPrestamo = (typeof ESTADOS_PRESTAMO)[number];

export const TIPOS_APORTE = ["MENSUAL", "IGUALACION", "LIQUIDACION"] as const;
export type TipoAporte = (typeof TIPOS_APORTE)[number];

export const MODALIDADES_PAGO_IGUALACION = [
  "CONTADO",
  "CUOTAS_IGUALACION",
] as const;
export type ModalidadPagoIgualacion =
  (typeof MODALIDADES_PAGO_IGUALACION)[number];

export const TIPOS_NOVEDAD_SOCIO = ["INGRESO", "RETIRO"] as const;
export type TipoNovedadSocio = (typeof TIPOS_NOVEDAD_SOCIO)[number];

export const ESTADOS_SOCIO = ["ACTIVO", "RETIRADO"] as const;
export type EstadoSocio = (typeof ESTADOS_SOCIO)[number];

export const TIPOS_MOVIMIENTO_RESERVA = ["APORTE", "USO", "AJUSTE"] as const;
export type TipoMovimientoReserva = (typeof TIPOS_MOVIMIENTO_RESERVA)[number];

export const VOTOS_COMITE = ["APROBADO", "RECHAZADO"] as const;
export type VotoComite = (typeof VOTOS_COMITE)[number];

export interface MiembroComite {
  perfil_id: string;
  socio_id: string | null;
  rol: RolUsuario;
  es_comite: boolean;
  activo: boolean;
}

export interface VotoEmitido {
  comite_perfil_id: string;
  voto: VotoComite;
}
