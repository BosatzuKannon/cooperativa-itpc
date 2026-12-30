import type {
  EstadoPrestamo,
  EstadoSocio,
  VotoComite,
} from "@/lib/types";
import type {
  ResultadoConsulta,
  ResultadoMutacion,
} from "@/lib/aportes/tipos";

export type { ResultadoConsulta, ResultadoMutacion };

export interface PagoPrestamoRegistro {
  id: string;
  prestamo_id: string;
  abono_capital: number;
  pago_intereses: number;
  fecha_pago: string;
  periodo_interes: string | null;
  observaciones: string | null;
}

export interface ProgresoVotosPrestamo {
  total_elegibles: number;
  aprobados: number;
  rechazados: number;
  emitidos: number;
}

export interface PrestamoRegistro {
  id: string;
  socio_id: string;
  monto_solicitado: number;
  saldo_capital: number;
  tasa_interes_mensual: number;
  estado: EstadoPrestamo;
  motivo_solicitud: string | null;
  motivo_excepcion: string | null;
  fecha_solicitud: string;
  fecha_desembolso: string | null;
  observaciones: string | null;
}

export interface PrestamoConDetalle extends PrestamoRegistro {
  pagos: PagoPrestamoRegistro[];
  progreso_votos: ProgresoVotosPrestamo;
}

export interface MisPrestamosDatos {
  prestamos: PrestamoConDetalle[];
}

export interface VotoPendienteItem extends PrestamoRegistro {
  nombre_solicitante: string;
  progreso_votos: ProgresoVotosPrestamo;
}

export interface VotosPendientesDatos {
  prestamos: VotoPendienteItem[];
}

export interface HistoricoPrestamoItem extends PrestamoRegistro {
  nombre_solicitante: string;
  identificacion: string;
  telefono: string | null;
  pagos: PagoPrestamoRegistro[];
  progreso_votos: ProgresoVotosPrestamo;
}

export interface HistoricoSolicitudesDatos {
  prestamos: HistoricoPrestamoItem[];
}

export interface FiltrosHistoricoPrestamos {
  estado?: EstadoPrestamo | "TODOS" | null;
}

export interface PersonaPorCedulaDatos {
  found: boolean;
  socio_id: string | null;
  identificacion: string;
  nombre_completo: string | null;
  telefono: string | null;
  estado: EstadoSocio | null;
}

export interface ResultadoVotoPrestamoDatos {
  estado: EstadoPrestamo;
  voto: VotoComite;
}

export interface SolicitarPrestamoFormularioDatos {
  monto_solicitado: number | string;
  motivo_solicitud?: string | null;
}
