import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import type {
  ChecklistAportesDatos,
  MisAportesDatos,
  MovimientoReservaRegistro,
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

import { ResumenCooperativaSection } from "./resumen-cooperativa-section";
import { HistorialAportesSection } from "./historial-aportes-section";
import { ChecklistAportesMensuales } from "./checklist-aportes-mensuales";
import { FormularioAporteIndividual } from "./formulario-aporte-individual";
import { FormularioMovimientoReserva } from "./formulario-movimiento-reserva";

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";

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
      socio_id: S1,
      anio: 2026,
      mes: 2,
      tipo: "MENSUAL",
      monto: 150_000,
      fecha_pago: "2026-02-05",
      observaciones: null,
    },
    {
      id: "a2",
      socio_id: S1,
      anio: 2026,
      mes: 1,
      tipo: "IGUALACION",
      monto: 1_000_000,
      fecha_pago: "2026-01-20",
      observaciones: "Aporte extraordinario",
    },
  ],
};

const CHECKLIST: ChecklistAportesDatos = {
  anio: 2027,
  mes: 3,
  cuota_sugerida: 150_000,
  socios: [
    {
      socio_id: S1,
      nombre_completo: "Socio Uno",
      identificacion: "1000000001",
      pagado: true,
      aporte_id: "ap-1",
      monto: 150_000,
      fecha_pago: "2027-03-02",
    },
    {
      socio_id: S2,
      nombre_completo: "Socio Dos",
      identificacion: "1000000002",
      pagado: false,
      aporte_id: null,
      monto: null,
      fecha_pago: null,
    },
    {
      socio_id: S3,
      nombre_completo: "Socio Tres",
      identificacion: "1000000003",
      pagado: false,
      aporte_id: null,
      monto: null,
      fecha_pago: null,
    },
  ],
  total_pagados: 1,
  total_pendientes: 2,
};

const SOCIOS_OPCIONES = CHECKLIST.socios.map((s) => ({
  socio_id: s.socio_id,
  nombre_completo: s.nombre_completo,
  identificacion: s.identificacion,
}));

const MOVIMIENTOS: MovimientoReservaRegistro[] = [
  {
    id: "m1",
    socio_id: null,
    anio: 2026,
    monto: 200_000,
    tipo_movimiento: "USO",
    fecha: "2026-06-15",
    observaciones: "Apoyo de emergencia",
  },
  {
    id: "m2",
    socio_id: null,
    anio: 2026,
    monto: 2_400_000,
    tipo_movimiento: "APORTE",
    fecha: "2026-01-01",
    observaciones: null,
  },
];

describe("ResumenCooperativaSection", () => {
  it("muestra las 5 tarjetas KPI en español con valores formateados en COP y fondo de reserva", () => {
    const html = renderToString(
      createElement(ResumenCooperativaSection, { resumen: RESUMEN }),
    );

    for (const etiqueta of [
      "Total de Aportes",
      "Cartera Activa",
      "Intereses Cobrados",
      "Fondo de Reserva",
      "Efectivo Disponible",
    ]) {
      expect(html).toContain(etiqueta);
    }
    for (const valor of [
      "$177.120.000",
      "$45.000.000",
      "$8.500.000",
      "$2.400.000",
      "$143.220.000",
    ]) {
      expect(html).toContain(valor);
    }
    expect(html).toContain("solo lectura");
    expect(html).not.toMatch(/Total Assets|Dashboard|Cash Available/i);
  });

  it("muestra alerta en español cuando falla la consulta del resumen", () => {
    const html = renderToString(
      createElement(ResumenCooperativaSection, {
        resumen: null,
        errorResumen: "No está disponible el resumen consolidado en este momento.",
      }),
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain(
      "No está disponible el resumen consolidado en este momento.",
    );
  });
});

describe("HistorialAportesSection", () => {
  it("muestra el total personal en COP y tabla responsiva con tipos, fechas y montos en español", () => {
    const html = renderToString(
      createElement(HistorialAportesSection, { misAportes: MIS_APORTES }),
    );

    expect(html).toContain("Total acumulado");
    expect(html).toContain("$14.760.000");
    expect(html).toContain("overflow-x-auto");
    for (const columna of ["Período", "Tipo", "Fecha de pago", "Monto", "Observaciones"]) {
      expect(html).toContain(columna);
    }
    expect(html).toContain("Febrero 2026");
    expect(html).toContain("Enero 2026");
    expect(html).toContain("Mensual");
    expect(html).toContain("Igualación");
    expect(html).toContain("05/02/2026");
    expect(html).toContain("20/01/2026");
    expect(html).toContain("$1.000.000");
    expect(html).toContain("Aporte extraordinario");
  });

  it("muestra estado vacío en español y alertas de error", () => {
    const vacio = renderToString(
      createElement(HistorialAportesSection, {
        misAportes: { aportes: [], total_aportes: 0 },
      }),
    );
    expect(vacio).toContain("$0");
    expect(vacio).toMatch(/Aún no tienes aportes registrados/i);

    const conError = renderToString(
      createElement(HistorialAportesSection, {
        misAportes: null,
        errorMisAportes: "No fue posible consultar tus aportes.",
      }),
    );
    expect(conError).toContain('role="alert"');
    expect(conError).toContain("No fue posible consultar tus aportes.");
  });
});

describe("ChecklistAportesMensuales", () => {
  it("renderiza selector de mes y año, cuota sugerida y filas con botón de un clic solo para pendientes", () => {
    const html = renderToString(
      createElement(ChecklistAportesMensuales, { inicial: CHECKLIST }),
    );

    expect(html).toContain("Cuota sugerida");
    expect(html).toContain("$150.000");
    expect(html).toContain("Pagados: 1");
    expect(html).toContain("Pendientes: 2");
    expect(html).toContain("Enero");
    expect(html).toContain("Marzo");
    expect(html).toContain("Diciembre");
    expect(html).toContain("Socio Uno");
    expect(html).toContain("Socio Dos");
    expect(html).toContain("Socio Tres");
    expect(html).toContain("1000000002");
    expect(html).toContain("overflow-x-auto");
    expect(html).toContain("Registrar todos los pendientes");

    const coincidenciasBotones =
      html.match(/aria-label="Marcar como pagado a [^"]+"/g) ?? [];
    expect(coincidenciasBotones).toHaveLength(2);
    expect(html).toContain('aria-label="Marcar como pagado a Socio Dos en Marzo de 2027"');
    expect(html).not.toContain(
      'aria-label="Marcar como pagado a Socio Uno en Marzo de 2027"',
    );
    expect(html).toContain(">Pendiente</span>");
    expect(html).toContain(">Pagado</span>");
  });

  it("desactiva el botón de lote cuando todos están al día y muestra errores iniciales", () => {
    const todoPagado: ChecklistAportesDatos = {
      ...CHECKLIST,
      socios: CHECKLIST.socios.map((s) => ({ ...s, pagado: true })),
      total_pagados: 3,
      total_pendientes: 0,
    };
    const htmlTodoPagado = renderToString(
      createElement(ChecklistAportesMensuales, { inicial: todoPagado }),
    );
    expect(
      htmlTodoPagado.match(/aria-label="Marcar como pagado a [^"]+"/g) ?? [],
    ).toHaveLength(0);
    expect(htmlTodoPagado).toContain("Pendientes: 0");

    const conError = renderToString(
      createElement(ChecklistAportesMensuales, {
        inicial: null,
        errorInicial: "No fue posible cargar el listado mensual.",
      }),
    );
    expect(conError).toContain('role="alert"');
    expect(conError).toContain("No fue posible cargar el listado mensual.");
  });
});

describe("FormularioAporteIndividual", () => {
  it("muestra campos en español con tipos de aporte y selector de socios", () => {
    const html = renderToString(
      createElement(FormularioAporteIndividual, {
        socios: SOCIOS_OPCIONES,
        periodoInicial: { anio: 2027, mes: 3 },
      }),
    );

    for (const texto of [
      "Socio",
      "Tipo de aporte",
      "Igualación",
      "Liquidación",
      "Mensual",
      "Año",
      "Mes",
      "Monto",
      "Fecha de pago",
      "Observaciones",
      "Registrar aporte individual",
    ]) {
      expect(html).toContain(texto);
    }
    expect(html).toContain("Socio Uno");
    expect(html).toContain("Igualación");
  });
});

describe("FormularioMovimientoReserva", () => {
  it("muestra saldo actual, tipos APORTE/USO/AJUSTE en español y tabla de movimientos recientes", () => {
    const html = renderToString(
      createElement(FormularioMovimientoReserva, {
        saldoInicial: 2_400_000,
        movimientosIniciales: MOVIMIENTOS,
        socios: SOCIOS_OPCIONES,
        periodoInicial: { anio: 2027, mes: 3 },
      }),
    );

    expect(html).toContain("Saldo actual del fondo de reserva");
    expect(html).toContain("$2.400.000");
    for (const texto of [
      "Aporte al fondo",
      "Uso del fondo",
      "Ajuste de saldo",
      "Registrar movimiento",
      "Movimientos recientes",
      "15/06/2026",
      "01/01/2026",
      "$200.000",
      "Apoyo de emergencia",
    ]) {
      expect(html).toContain(texto);
    }
    expect(html).toContain("overflow-x-auto");
  });
});
