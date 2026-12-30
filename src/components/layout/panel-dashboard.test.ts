import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import type { SesionUsuario } from "@/lib/auth/session";
import type {
  ChecklistAportesDatos,
  MisAportesDatos,
  ResumenCooperativa,
} from "@/lib/aportes/tipos";

import type {
  HistoricoPrestamoItem,
  MisPrestamosDatos,
  VotosPendientesDatos,
} from "@/lib/prestamos/tipos";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

vi.mock("@/app/actions/aportes", () => ({
  getMisAportesAction: vi.fn(),
  getResumenCooperativaAction: vi.fn(),
  getChecklistAportesMensualesAction: vi.fn(),
  getMovimientosFondoReservaAction: vi.fn(),
  registrarAportesMensualesAction: vi.fn(),
  registrarAporteIndividualAction: vi.fn(),
  registrarMovimientoFondoReservaAction: vi.fn(),
}));

vi.mock("@/app/actions/prestamos", () => ({
  solicitarPrestamoAction: vi.fn(),
  createLoanRequestAction: vi.fn(),
  castCommitteeVoteAction: vi.fn(),
  votarPrestamoAction: vi.fn(),
  overrideRejectedLoanAction: vi.fn(),
  overridePrestamoRechazadoAction: vi.fn(),
  disburseLoanAction: vi.fn(),
  registerLoanPaymentAction: vi.fn(),
  marcarPrestamoEnMoraAction: vi.fn(),
  buscarPersonaPorCedulaAction: vi.fn(),
  crearYDesembolsarPrestamoAction: vi.fn(),
  getMisPrestamosAction: vi.fn(),
  getPrestamoDetalleAction: vi.fn(),
  getVotosPendientesAction: vi.fn(),
  getHistoricoSolicitudesAction: vi.fn(),
}));

import { PanelDashboard } from "./panel-dashboard";

const RESUMEN: ResumenCooperativa = {
  total_aportes: 177_120_000,
  cartera_activa: 45_000_000,
  intereses_cobrados: 8_500_000,
  fondo_reserva: 2_400_000,
  efectivo_disponible: 143_220_000,
};

const MIS_APORTES: MisAportesDatos = {
  total_aportes: 14_760_000,
  aportes: [
    {
      id: "a1",
      socio_id: "s2",
      anio: 2026,
      mes: 1,
      tipo: "MENSUAL",
      monto: 150_000,
      fecha_pago: "2026-01-05",
      observaciones: null,
    },
  ],
};

const MIS_PRESTAMOS: MisPrestamosDatos = {
  prestamos: [
    {
      id: "p1",
      socio_id: "s2",
      monto_solicitado: 500000,
      saldo_capital: 300000,
      tasa_interes_mensual: 3,
      estado: "ACTIVO",
      motivo_solicitud: "Emergencia",
      motivo_excepcion: null,
      fecha_solicitud: "2026-12-01",
      fecha_desembolso: "2026-12-02",
      observaciones: null,
      pagos: [
        {
          id: "pg1",
          prestamo_id: "p1",
          abono_capital: 200000,
          pago_intereses: 15000,
          fecha_pago: "2026-12-20",
          periodo_interes: "2026-12",
          observaciones: null,
        },
      ],
      progreso_votos: { total_elegibles: 3, aprobados: 3, rechazados: 0, emitidos: 3 },
    },
  ],
};

const VOTOS_PENDIENTES: VotosPendientesDatos = {
  prestamos: [
    {
      id: "p2",
      socio_id: "s9",
      monto_solicitado: 200000,
      saldo_capital: 0,
      tasa_interes_mensual: 3,
      estado: "PENDIENTE_APROBACION",
      motivo_solicitud: "Salud",
      motivo_excepcion: null,
      fecha_solicitud: "2026-12-10",
      fecha_desembolso: null,
      observaciones: null,
      nombre_solicitante: "Socio Nueve",
      progreso_votos: { total_elegibles: 3, aprobados: 1, rechazados: 0, emitidos: 1 },
    },
  ],
};

const HISTORICO: HistoricoPrestamoItem[] = [
  {
    id: "p3",
    socio_id: "s8",
    monto_solicitado: 100000,
    saldo_capital: 0,
    tasa_interes_mensual: 3,
    estado: "RECHAZADO",
    motivo_solicitud: "Viaje",
    motivo_excepcion: null,
    fecha_solicitud: "2026-11-01",
    fecha_desembolso: null,
    observaciones: null,
    nombre_solicitante: "Socio Ocho",
    identificacion: "1000000008",
    telefono: "3000000008",
    pagos: [],
    progreso_votos: { total_elegibles: 3, aprobados: 0, rechazados: 1, emitidos: 1 },
  },
];

const CHECKLIST: ChecklistAportesDatos = {
  anio: 2026,
  mes: 12,
  cuota_sugerida: 150_000,
  socios: [
    {
      socio_id: "11111111-1111-4111-8111-111111111111",
      nombre_completo: "Socio Uno",
      identificacion: "1000000001",
      pagado: false,
      aporte_id: null,
      monto: null,
      fecha_pago: null,
    },
  ],
  total_pagados: 0,
  total_pendientes: 1,
};

function contar(html: string, fragmento: string): number {
  return html.split(fragmento).length - 1;
}

function renderPanel(
  sesion: SesionUsuario,
  extras?: Partial<Parameters<typeof PanelDashboard>[0]>,
): string {
  return renderToString(createElement(PanelDashboard, { sesion, ...extras }));
}

describe("PanelDashboard por rol", () => {
  it("USUARIO solo ve sus préstamos y solicitar préstamo (sin aportes, resumen, comité ni admin)", () => {
    const html = renderPanel(
      {
        userId: "u1",
        socioId: "s1",
        nombreCompleto: "Juan Pérez",
        rol: "USUARIO",
        esComite: false,
      },
      { resumen: RESUMEN, misAportes: MIS_APORTES },
    );

    expect(html).toContain("Juan Pérez");
    expect(html).toContain("Mis Préstamos Activos");
    expect(html).toContain("Solicitar Nuevo Préstamo");
    expect(html).not.toContain('id="aportes"');
    expect(html).not.toContain('id="resumen-cooperativa"');
    expect(html).not.toContain('id="aportes-mensuales"');
    expect(html).not.toContain('id="votos-pendientes"');
    expect(html).not.toContain('id="crear-prestamo"');
    expect(html).not.toContain('id="novedades-socios"');
    expect(html).not.toContain("Historial de Aportes Mensuales");
    expect(html).not.toContain("Fondo de Reserva");
    expect(html).not.toContain("$177.120.000");
    expect(html).not.toContain("$14.760.000");
  });

  it("SOCIO ve aportes propios y resumen de cooperativa (anclas únicas) sin funciones de ADMIN", () => {
    const html = renderPanel(
      {
        userId: "u2",
        socioId: "s2",
        nombreCompleto: "Marta López",
        rol: "SOCIO",
        esComite: false,
      },
      { resumen: RESUMEN, misAportes: MIS_APORTES },
    );

    expect(html).toContain('id="aportes"');
    expect(html).toContain('id="resumen-cooperativa"');
    expect(contar(html, 'id="aportes"')).toBe(1);
    expect(contar(html, 'id="resumen-cooperativa"')).toBe(1);
    expect(html).toContain("Historial de Aportes Mensuales");
    expect(html).toContain("$14.760.000");
    expect(html).toContain("$177.120.000");
    expect(html).toContain("$2.400.000");
    expect(html).not.toContain('id="votos-pendientes"');
    expect(html).not.toContain('id="crear-prestamo"');
    expect(html).not.toContain('id="aportes-mensuales"');
    expect(html).not.toContain("Registrar todos los pendientes");
  });

  it("SOCIO del comité incluye votos pendientes (ancla única) y todas las secciones de SOCIO sin ADMIN", () => {
    const html = renderPanel({
      userId: "u3",
      socioId: "s3",
      nombreCompleto: "Sofía Gómez",
      rol: "SOCIO",
      esComite: true,
    });

    expect(html).toContain("Socio del Comité");
    expect(html).toContain('id="votos-pendientes"');
    expect(contar(html, 'id="votos-pendientes"')).toBe(1);
    expect(html).toContain('id="aportes"');
    expect(html).toContain('id="resumen-cooperativa"');
    expect(html).not.toContain('id="crear-prestamo"');
    expect(html).not.toContain('id="novedades-socios"');
  });

  it("ADMIN incluye checklist 1-clic, formularios de aporte y fondo de reserva, y anclas únicas", () => {
    const base: SesionUsuario = {
      userId: "u4",
      socioId: "s4",
      nombreCompleto: "Carlos Mendoza",
      rol: "ADMIN",
      esComite: false,
    };

    const sinComite = renderPanel(base, {
      resumen: RESUMEN,
      misAportes: MIS_APORTES,
      checklistInicial: CHECKLIST,
      movimientosReserva: [],
    });
    expect(sinComite).toContain('id="crear-prestamo"');
    expect(sinComite).toContain('id="abonos-pagos"');
    expect(sinComite).toContain('id="historico-solicitudes"');
    expect(sinComite).toContain('id="aportes-mensuales"');
    expect(sinComite).toContain('id="novedades-socios"');
    expect(sinComite).not.toContain('id="votos-pendientes"');

    for (const id of [
      'id="aportes"',
      'id="resumen-cooperativa"',
      'id="aportes-mensuales"',
      'id="crear-prestamo"',
      'id="novedades-socios"',
    ]) {
      expect(contar(sinComite, id)).toBe(1);
    }

    expect(sinComite).toContain("Registrar todos los pendientes");
    expect(sinComite).toContain("Registrar aporte individual");
    expect(sinComite).toContain("Registrar movimiento");
    expect(sinComite).toContain("Fondo de Reserva");
    expect(sinComite).toContain("$2.400.000");
    expect(sinComite).toContain("$14.760.000");
    expect(sinComite).toContain("Gestión de Socios y Novedades");
    expect(sinComite).toContain("Crear y Desembolsar Préstamos");

    const conComite = renderPanel({ ...base, esComite: true });
    expect(conComite).toContain('id="votos-pendientes"');
    expect(contar(conComite, 'id="votos-pendientes"')).toBe(1);
  });
});
