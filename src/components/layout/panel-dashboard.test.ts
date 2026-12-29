import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import type { SesionUsuario } from "@/lib/auth/session";
import type {
  ChecklistAportesDatos,
  MisAportesDatos,
  ResumenCooperativa,
} from "@/lib/aportes/tipos";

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
