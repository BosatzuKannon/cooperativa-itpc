import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  requerirRolParaRuta: vi.fn(),
  requerirSesion: vi.fn(),
  getResumenCooperativaAction: vi.fn(),
  getMisAportesAction: vi.fn(),
  getChecklistAportesMensualesAction: vi.fn(),
  getMovimientosFondoReservaAction: vi.fn(),
  registrarAportesMensualesAction: vi.fn(),
  registrarAporteIndividualAction: vi.fn(),
  registrarMovimientoFondoReservaAction: vi.fn(),
  solicitarPrestamoAction: vi.fn(),
  getMisPrestamosAction: vi.fn(),
  getVotosPendientesAction: vi.fn(),
  getHistoricoSolicitudesAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requerirRolParaRuta: mocks.requerirRolParaRuta,
  requerirSesion: mocks.requerirSesion,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mocks.refresh,
    push: vi.fn(),
  }),
}));

vi.mock("@/app/actions/aportes", () => ({
  getResumenCooperativaAction: mocks.getResumenCooperativaAction,
  getMisAportesAction: mocks.getMisAportesAction,
  getChecklistAportesMensualesAction: mocks.getChecklistAportesMensualesAction,
  getMovimientosFondoReservaAction: mocks.getMovimientosFondoReservaAction,
  registrarAportesMensualesAction: mocks.registrarAportesMensualesAction,
  registrarAporteIndividualAction: mocks.registrarAporteIndividualAction,
  registrarMovimientoFondoReservaAction: mocks.registrarMovimientoFondoReservaAction,
}));

vi.mock("@/app/actions/prestamos", () => ({
  solicitarPrestamoAction: mocks.solicitarPrestamoAction,
  getMisPrestamosAction: mocks.getMisPrestamosAction,
  getVotosPendientesAction: mocks.getVotosPendientesAction,
  getHistoricoSolicitudesAction: mocks.getHistoricoSolicitudesAction,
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
  getPrestamoDetalleAction: vi.fn(),
}));

import UsuarioDashboardPage from "./usuario/page";
import SocioDashboardPage from "./socio/page";
import ComiteDashboardPage from "./comite/page";
import AdminDashboardPage from "./admin/page";

function configurarRespuestasOk() {
  mocks.getResumenCooperativaAction.mockResolvedValue({
    ok: true,
    data: {
      total_aportes: 177_120_000,
      cartera_activa: 45_000_000,
      intereses_cobrados: 8_500_000,
      fondo_reserva: 2_400_000,
      efectivo_disponible: 143_220_000,
    },
  });
  mocks.getMisAportesAction.mockResolvedValue({
    ok: true,
    data: {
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
    },
  });
  mocks.getChecklistAportesMensualesAction.mockImplementation(
    async (anio: number | string, mes: number | string) => ({
      ok: true,
      data: {
        anio: Number(anio),
        mes: Number(mes),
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
      },
    }),
  );
  mocks.getMovimientosFondoReservaAction.mockResolvedValue({
    ok: true,
    data: { movimientos: [] },
  });
  mocks.getMisPrestamosAction.mockResolvedValue({
    ok: true,
    data: {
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
          pagos: [],
          progreso_votos: { total_elegibles: 3, aprobados: 3, rechazados: 0, emitidos: 3 },
        },
      ],
    },
  });
  mocks.getVotosPendientesAction.mockResolvedValue({
    ok: true,
    data: {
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
    },
  });
  mocks.getHistoricoSolicitudesAction.mockResolvedValue({
    ok: true,
    data: { prestamos: [] },
  });
}

function expectCeroLlamadasAportes() {
  expect(mocks.getResumenCooperativaAction).not.toHaveBeenCalled();
  expect(mocks.getMisAportesAction).not.toHaveBeenCalled();
  expect(mocks.getChecklistAportesMensualesAction).not.toHaveBeenCalled();
  expect(mocks.getMovimientosFondoReservaAction).not.toHaveBeenCalled();
}

function expectCeroLlamadasPrestamosAdmin() {
  expect(mocks.getVotosPendientesAction).not.toHaveBeenCalled();
  expect(mocks.getHistoricoSolicitudesAction).not.toHaveBeenCalled();
}

describe("páginas protegidas por rol", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configurarRespuestasOk();
  });

  it("/usuario exige acceso a /usuario y no consulta ni renderiza ningún dato de aportes", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u1",
      socioId: "s1",
      nombreCompleto: "Ana Usuario",
      rol: "USUARIO",
      esComite: false,
    });
    const html = renderToString(await UsuarioDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/usuario");
    expect(html).toContain("Ana Usuario");
    expect(html).toContain("Mis Préstamos Activos");
    expect(html).not.toContain('id="aportes"');
    expect(html).not.toContain('id="resumen-cooperativa"');
    expect(html).not.toContain('id="aportes-mensuales"');
    expectCeroLlamadasAportes();
  });

  it("/socio consulta aportes, resumen y sus prǸstamos y muestra ambos m��dulos", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u2",
      socioId: "s2",
      nombreCompleto: "Ana Socia",
      rol: "SOCIO",
      esComite: false,
    });
    const html = renderToString(await SocioDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/socio");
    expect(html).toContain("Historial de Aportes Mensuales");
    expect(html).toContain('id="aportes"');
    expect(html).toContain('id="resumen-cooperativa"');
    expect(html).toContain("$14.760.000");
    expect(html).toContain("$177.120.000");
    expect(html).toContain("Mis préstamos");
    expect(html).not.toContain('id="aportes-mensuales"');
    expect(mocks.getResumenCooperativaAction).toHaveBeenCalledTimes(1);
    expect(mocks.getMisAportesAction).toHaveBeenCalledTimes(1);
    expect(mocks.getMisPrestamosAction).toHaveBeenCalledTimes(1);
    expect(mocks.getChecklistAportesMensualesAction).not.toHaveBeenCalled();
    expect(mocks.getMovimientosFondoReservaAction).not.toHaveBeenCalled();
    expectCeroLlamadasPrestamosAdmin();
  });

  it("/comite (rol SOCIO esComite) incluye votos pendientes y sus aportes sin consultas ADMIN", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u3",
      socioId: "s3",
      nombreCompleto: "Ana Comité",
      rol: "SOCIO",
      esComite: true,
    });
    const html = renderToString(await ComiteDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/comite");
    expect(html).toContain("Votos Pendientes de Préstamos");
    expect(html).toContain('id="votos-pendientes"');
    expect(html).toContain("$14.760.000");
    expect(html).not.toContain('id="aportes-mensuales"');
    expect(mocks.getResumenCooperativaAction).toHaveBeenCalledTimes(1);
    expect(mocks.getMisAportesAction).toHaveBeenCalledTimes(1);
    expect(mocks.getChecklistAportesMensualesAction).not.toHaveBeenCalled();
    expect(mocks.getMovimientosFondoReservaAction).not.toHaveBeenCalled();
  });

  it("/admin consulta checklist, resumen, aportes propios y fondo de reserva y renderiza los módulos", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u4",
      socioId: "s4",
      nombreCompleto: "Ana Admin",
      rol: "ADMIN",
      esComite: false,
    });
    const html = renderToString(await AdminDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/admin");
    expect(html).toContain("Gestión de Socios y Novedades");
    expect(html).toContain('id="aportes-mensuales"');
    expect(html).toContain('id="resumen-cooperativa"');
    expect(html).toContain('id="aportes"');
    expect(html).toContain("Registrar todos los pendientes");
    expect(html).toContain("$177.120.000");
    expect(html).toContain("$14.760.000");
    expect(mocks.getResumenCooperativaAction).toHaveBeenCalledTimes(1);
    expect(mocks.getMisAportesAction).toHaveBeenCalledTimes(1);
    expect(mocks.getChecklistAportesMensualesAction).toHaveBeenCalledTimes(1);
    expect(mocks.getMovimientosFondoReservaAction).toHaveBeenCalledTimes(1);
  });

  it("las páginas no explotan si falla la consulta del resumen y muestran alerta en español", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u2",
      socioId: "s2",
      nombreCompleto: "Ana Socia",
      rol: "SOCIO",
      esComite: false,
    });
    mocks.getResumenCooperativaAction.mockResolvedValue({
      ok: false,
      error: "No está disponible el resumen consolidado en este momento.",
    });

    const html = renderToString(await SocioDashboardPage());
    expect(html).toContain('role="alert"');
    expect(html).toContain(
      "No está disponible el resumen consolidado en este momento.",
    );
    expect(html).toContain("$14.760.000");
  });
});
