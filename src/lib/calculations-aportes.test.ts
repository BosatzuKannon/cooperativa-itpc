import { describe, expect, it } from "vitest";

import {
  calcularSaldoFondoReserva,
  calcularTotalAportesPersonales,
  planificarAportesMensuales,
  validarMovimientoContraSaldoReserva,
} from "./calculations";
import { ErrorDominio } from "./errors";
import type { TipoMovimientoReserva } from "./types";

const MOVIMIENTOS_BASE = [
  { monto: 2_400_000, tipo_movimiento: "APORTE" as TipoMovimientoReserva },
  { monto: 200_000, tipo_movimiento: "APORTE" as TipoMovimientoReserva },
];

describe("calcularTotalAportesPersonales", () => {
  it("suma todos los montos enteros de aportes de la persona en COP", () => {
    expect(
      calcularTotalAportesPersonales([
        { monto: 150_000 },
        { monto: 150_000 },
        { monto: 1_000_000 },
        { monto: 14_460_000 },
      ]),
    ).toBe(15_760_000);
    expect(calcularTotalAportesPersonales([])).toBe(0);
  });

  it("rechaza montos negativos o decimales con ErrorDominio", () => {
    expect(() =>
      calcularTotalAportesPersonales([{ monto: -1 }]),
    ).toThrow(ErrorDominio);
    expect(() =>
      calcularTotalAportesPersonales([{ monto: 100.5 }]),
    ).toThrow(ErrorDominio);
  });
});

describe("calcularSaldoFondoReserva", () => {
  it("suma APORTE, resta USO y aplica el signo de AJUSTE", () => {
    const saldo = calcularSaldoFondoReserva([
      ...MOVIMIENTOS_BASE,
      { monto: 400_000, tipo_movimiento: "USO" },
      { monto: -100_000, tipo_movimiento: "AJUSTE" },
      { monto: 50_000, tipo_movimiento: "AJUSTE" },
    ]);
    expect(saldo).toBe(2_150_000);
    expect(calcularSaldoFondoReserva([])).toBe(0);
  });

  it("rechaza montos negativos en APORTE/USO, decimales o tipos desconocidos", () => {
    expect(() =>
      calcularSaldoFondoReserva([
        { monto: -10, tipo_movimiento: "APORTE" },
      ]),
    ).toThrow(ErrorDominio);
    expect(() =>
      calcularSaldoFondoReserva([
        { monto: -10, tipo_movimiento: "USO" },
      ]),
    ).toThrow(ErrorDominio);
    expect(() =>
      calcularSaldoFondoReserva([
        { monto: 10.5, tipo_movimiento: "AJUSTE" },
      ]),
    ).toThrow(ErrorDominio);
    expect(() =>
      calcularSaldoFondoReserva([
        {
          monto: 10,
          tipo_movimiento: "OTRO" as unknown as TipoMovimientoReserva,
        },
      ]),
    ).toThrow(ErrorDominio);
  });
});

describe("validarMovimientoContraSaldoReserva", () => {
  it("devuelve el saldo resultante para APORTE, USO y AJUSTE válidos", () => {
    expect(
      validarMovimientoContraSaldoReserva(MOVIMIENTOS_BASE, "APORTE", 300_000),
    ).toBe(2_900_000);
    expect(
      validarMovimientoContraSaldoReserva(MOVIMIENTOS_BASE, "USO", 400_000),
    ).toBe(2_200_000);
    expect(
      validarMovimientoContraSaldoReserva(MOVIMIENTOS_BASE, "AJUSTE", -200_000),
    ).toBe(2_400_000);
    expect(
      validarMovimientoContraSaldoReserva(MOVIMIENTOS_BASE, "AJUSTE", 50_000),
    ).toBe(2_650_000);
  });

  it("permite usar exactamente todo el saldo dejando el fondo en cero", () => {
    expect(
      validarMovimientoContraSaldoReserva(MOVIMIENTOS_BASE, "USO", 2_600_000),
    ).toBe(0);
  });

  it("bloquea USO o AJUSTE que dejarían el saldo del fondo por debajo de cero", () => {
    for (const [tipo, monto] of [
      ["USO", 2_600_001],
      ["AJUSTE", -2_600_001],
    ] as const) {
      try {
        validarMovimientoContraSaldoReserva(MOVIMIENTOS_BASE, tipo, monto);
        throw new Error("Se esperaba ErrorDominio por saldo insuficiente.");
      } catch (error) {
        expect(error).toBeInstanceOf(ErrorDominio);
        const mensaje = (error as Error).message;
        expect(mensaje).toMatch(/fondo de reserva/i);
        expect(mensaje).toMatch(/saldo/i);
        expect(mensaje).toContain("$2.600.000");
      }
    }
  });

  it("rechaza APORTE/USO no positivos, AJUSTE en cero y decimales", () => {
    for (const [tipo, monto] of [
      ["APORTE", 0],
      ["APORTE", -5_000],
      ["USO", 0],
      ["USO", -5_000],
      ["AJUSTE", 0],
      ["USO", 100.5],
      ["APORTE", Number.NaN],
    ] as const) {
      expect(() =>
        validarMovimientoContraSaldoReserva(MOVIMIENTOS_BASE, tipo, monto),
      ).toThrow(ErrorDominio);
    }
  });
});

describe("planificarAportesMensuales", () => {
  const S1 = "11111111-1111-4111-8111-111111111111";
  const S2 = "22222222-2222-4222-8222-222222222222";
  const S3 = "33333333-3333-4333-8333-333333333333";
  const S4 = "44444444-4444-4444-8444-444444444444";

  it("usa la cuota del año por defecto ($150.000 en 2025+, $50.000 en 2013) y admite override", () => {
    const planActual = planificarAportesMensuales({
      anio: 2026,
      mes: 5,
      sociosActivosIds: [S1, S2],
      socioIdsSeleccionados: [S1],
      sociosConAporteMensualIds: [],
    });
    expect(planActual.monto).toBe(150_000);

    const planHistorico = planificarAportesMensuales({
      anio: 2013,
      mes: 5,
      sociosActivosIds: [S1],
      socioIdsSeleccionados: [S1],
      sociosConAporteMensualIds: [],
    });
    expect(planHistorico.monto).toBe(50_000);

    const planOverride = planificarAportesMensuales({
      anio: 2026,
      mes: 5,
      sociosActivosIds: [S1],
      socioIdsSeleccionados: [S1],
      sociosConAporteMensualIds: [],
      monto: 175_000,
    });
    expect(planOverride.monto).toBe(175_000);
  });

  it("separa nuevos registros, socios ya pagados y seleccionados que no son socios activos sin duplicar IDs", () => {
    const plan = planificarAportesMensuales({
      anio: 2027,
      mes: 3,
      sociosActivosIds: [S1, S2, S3],
      socioIdsSeleccionados: [S2, S1, S4, S2, S3],
      sociosConAporteMensualIds: [S1],
    });
    expect(plan.insertarIds).toEqual([S2, S3]);
    expect(plan.omitidosIds).toEqual([S1]);
    expect(plan.noActivosIds).toEqual([S4]);
  });

  it("lanza ErrorDominio para año, mes o monto inválidos", () => {
    const base = {
      sociosActivosIds: [S1],
      socioIdsSeleccionados: [S1],
      sociosConAporteMensualIds: [],
    };
    for (const parcial of [
      { anio: 2012, mes: 1 },
      { anio: 2101, mes: 1 },
      { anio: 2026, mes: 0 },
      { anio: 2026, mes: 13 },
      { anio: 2026, mes: 1.5 },
      { anio: 2026, mes: 1, monto: 0 },
      { anio: 2026, mes: 1, monto: -10 },
      { anio: 2026, mes: 1, monto: 10.5 },
    ]) {
      expect(() =>
        planificarAportesMensuales({ ...base, ...parcial }),
      ).toThrow(ErrorDominio);
    }
  });
});
