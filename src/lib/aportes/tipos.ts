import type { TipoAporte, TipoMovimientoReserva } from "@/lib/types";

export type { ResumenCooperativa } from "@/lib/calculations";

export interface AporteRegistro {
  id: string;
  socio_id: string;
  anio: number;
  mes: number;
  tipo: TipoAporte;
  monto: number;
  fecha_pago: string;
  observaciones: string | null;
}

export interface MisAportesDatos {
  aportes: AporteRegistro[];
  total_aportes: number;
}

export interface ItemChecklistAportes {
  socio_id: string;
  nombre_completo: string;
  identificacion: string;
  pagado: boolean;
  aporte_id: string | null;
  monto: number | null;
  fecha_pago: string | null;
}

export interface ChecklistAportesDatos {
  anio: number;
  mes: number;
  cuota_sugerida: number;
  socios: ItemChecklistAportes[];
  total_pagados: number;
  total_pendientes: number;
}

export interface MovimientoReservaRegistro {
  id: string;
  socio_id: string | null;
  anio: number;
  monto: number;
  tipo_movimiento: TipoMovimientoReserva;
  fecha: string;
  observaciones: string | null;
}

export interface MovimientosReservaDatos {
  movimientos: MovimientoReservaRegistro[];
}

export interface DatosRegistroAporteMensual {
  registrados: number;
  omitidos: number;
  monto: number;
}

export interface DatosRegistroAporteIndividual {
  anio: number;
  mes: number;
  tipo: TipoAporte;
  monto: number;
}

export interface DatosRegistroMovimientoReserva {
  tipo_movimiento: TipoMovimientoReserva;
  monto: number;
  saldo_resultante: number;
}

export type ResultadoConsulta<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type ResultadoMutacion<T> =
  | { ok: true; mensaje: string; data: T }
  | { ok: false; error: string };

export interface SocioSeleccionable {
  id: string;
  nombre_completo: string;
  identificacion: string;
}
