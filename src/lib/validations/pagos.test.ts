import { describe, expect, it } from "vitest";

import { registrarPagoPrestamoSchema } from "./pagos";
import { esperarFalloEnEspanol } from "./__tests__/helpers";

const UUID_PRESTAMO = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

describe("registrarPagoPrestamoSchema", () => {
  it("separa abono_capital y pago_intereses y admite cadenas numéricas de formulario", () => {
    const parsed = registrarPagoPrestamoSchema.parse({
      prestamo_id: UUID_PRESTAMO,
      abono_capital: "100000",
      pago_intereses: "30000",
      periodo_interes: " ENERO 2026 ",
      observaciones: "  Pago en efectivo ",
      fecha_pago: "2026-01-31",
    });
    expect(parsed).toEqual({
      prestamo_id: UUID_PRESTAMO,
      abono_capital: 100_000,
      pago_intereses: 30_000,
      fecha_pago: "2026-01-31",
      periodo_interes: "ENERO 2026",
      observaciones: "Pago en efectivo",
    });
  });

  it("aplica 0 por defecto cuando abono_capital o pago_intereses vienen vacíos, pero exige al menos uno > 0", () => {
    expect(
      registrarPagoPrestamoSchema.parse({
        prestamo_id: UUID_PRESTAMO,
        abono_capital: "",
        pago_intereses: "15000",
      }),
    ).toMatchObject({ abono_capital: 0, pago_intereses: 15_000 });

    expect(
      registrarPagoPrestamoSchema.parse({
        prestamo_id: UUID_PRESTAMO,
        pago_intereses: 0,
        abono_capital: 50_000,
      }),
    ).toMatchObject({ abono_capital: 50_000, pago_intereses: 0 });

    esperarFalloEnEspanol(registrarPagoPrestamoSchema, {
      prestamo_id: UUID_PRESTAMO,
    });
    esperarFalloEnEspanol(registrarPagoPrestamoSchema, {
      prestamo_id: UUID_PRESTAMO,
      abono_capital: 0,
      pago_intereses: 0,
    });
  });

  it("rechaza abonos o intereses negativos, decimales o con texto no numérico", () => {
    for (const parcial of [
      { abono_capital: -1, pago_intereses: 10_000 },
      { abono_capital: 100.5, pago_intereses: 10_000 },
      { abono_capital: "100.25", pago_intereses: 10_000 },
      { abono_capital: 10_000, pago_intereses: -5 },
      { abono_capital: 10_000, pago_intereses: 10.1 },
      { abono_capital: "abc", pago_intereses: 10_000 },
      { abono_capital: "1.000.000", pago_intereses: 0 },
    ]) {
      esperarFalloEnEspanol(registrarPagoPrestamoSchema, {
        prestamo_id: UUID_PRESTAMO,
        ...parcial,
      });
    }
  });

  it("rechaza prestamo_id inválido y fechas imposibles", () => {
    esperarFalloEnEspanol(registrarPagoPrestamoSchema, {
      prestamo_id: "uuid-malo",
      abono_capital: 10_000,
    });
    esperarFalloEnEspanol(registrarPagoPrestamoSchema, {
      prestamo_id: UUID_PRESTAMO,
      abono_capital: 10_000,
      fecha_pago: "2026-02-29",
    });
  });

  it("descarta campos desconocidos (defensa contra mass assignment)", () => {
    const parsed = registrarPagoPrestamoSchema.parse({
      prestamo_id: UUID_PRESTAMO,
      abono_capital: 10_000,
      estado: "CANCELADO",
      rol: "ADMIN",
    }) as Record<string, unknown>;
    expect("estado" in parsed).toBe(false);
    expect("rol" in parsed).toBe(false);
  });
});
