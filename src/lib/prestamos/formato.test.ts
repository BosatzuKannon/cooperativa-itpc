import { describe, expect, it } from "vitest";

import { ESTADOS_PRESTAMO } from "@/lib/types";
import {
  clasesBadgeEstadoPrestamo,
  etiquetaEstadoPrestamo,
  formatearPeriodoInteres,
  formatearTasaInteres,
  obtenerFechaHoyColombia,
} from "./formato";

describe("etiquetaEstadoPrestamo", () => {
  it("traduce los seis estados a texto legible en español", () => {
    expect(etiquetaEstadoPrestamo("PENDIENTE_APROBACION")).toBe(
      "Pendiente de aprobación",
    );
    expect(etiquetaEstadoPrestamo("APROBADO")).toBe("Aprobado");
    expect(etiquetaEstadoPrestamo("RECHAZADO")).toBe("Rechazado");
    expect(etiquetaEstadoPrestamo("ACTIVO")).toBe("Activo");
    expect(etiquetaEstadoPrestamo("EN_MORA")).toBe("En mora");
    expect(etiquetaEstadoPrestamo("CANCELADO")).toBe("Cancelado");
  });
});

describe("clasesBadgeEstadoPrestamo", () => {
  it("devuelve clases visuales para cada estado y diferencia pendiente de rechazado", () => {
    for (const estado of ESTADOS_PRESTAMO) {
      expect(clasesBadgeEstadoPrestamo(estado).length).toBeGreaterThan(0);
    }
    expect(clasesBadgeEstadoPrestamo("RECHAZADO")).not.toBe(
      clasesBadgeEstadoPrestamo("APROBADO"),
    );
    expect(clasesBadgeEstadoPrestamo("EN_MORA")).not.toBe(
      clasesBadgeEstadoPrestamo("ACTIVO"),
    );
  });
});

describe("formatearTasaInteres", () => {
  it("formatea porcentajes enteros y decimales con coma decimal en español", () => {
    expect(formatearTasaInteres(3)).toBe("3%");
    expect(formatearTasaInteres(0)).toBe("0%");
    expect(formatearTasaInteres(1.5)).toBe("1,5%");
    expect(formatearTasaInteres("2.50")).toBe("2,5%");
    expect(formatearTasaInteres("2.25")).toBe("2,25%");
  });
});

describe("obtenerFechaHoyColombia", () => {
  it("convierte instantes UTC al día calendario en Colombia (UTC-5)", () => {
    expect(
      obtenerFechaHoyColombia(new Date("2026-12-30T03:30:00.000Z")),
    ).toBe("2026-12-29");
    expect(
      obtenerFechaHoyColombia(new Date("2026-12-30T05:00:00.000Z")),
    ).toBe("2026-12-30");
  });
});

describe("formatearPeriodoInteres", () => {
  it("genera periodo AAAA-MM con mes de dos dígitos", () => {
    expect(formatearPeriodoInteres(2026, 12)).toBe("2026-12");
    expect(formatearPeriodoInteres(2027, 1)).toBe("2027-01");
  });
});
