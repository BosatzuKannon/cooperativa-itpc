import { describe, expect, it } from "vitest";

import { ErrorDominio } from "@/lib/errors";
import {
  etiquetaTipoAporte,
  etiquetaTipoMovimientoReserva,
  formatearCOP,
  formatearFechaISO,
  obtenerNombreMes,
  obtenerPeriodoActualColombia,
} from "./formato";

describe("formatearCOP", () => {
  it("formatea enteros en pesos colombianos con punto de miles y signo pesos", () => {
    expect(formatearCOP(14_760_000)).toBe("$14.760.000");
    expect(formatearCOP(150_000)).toBe("$150.000");
    expect(formatearCOP(177_120_000)).toBe("$177.120.000");
    expect(formatearCOP(1_000)).toBe("$1.000");
    expect(formatearCOP(999)).toBe("$999");
    expect(formatearCOP(0)).toBe("$0");
  });

  it("no sufre desbordamiento de 32 bits en montos grandes ni en negativos", () => {
    expect(formatearCOP(3_000_000_000)).toBe("$3.000.000.000");
    expect(formatearCOP(-200_000)).toBe("-$200.000");
    expect(formatearCOP(-1_500_000)).toBe("-$1.500.000");
  });

  it("rechaza valores decimales o no numéricos con ErrorDominio en español", () => {
    for (const valor of [1500.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => formatearCOP(valor)).toThrow(ErrorDominio);
    }
  });
});

describe("obtenerNombreMes", () => {
  it("devuelve el nombre en español de cada mes de 1 a 12", () => {
    const esperados = [
      "Enero",
      "Febrero",
      "Marzo",
      "Abril",
      "Mayo",
      "Junio",
      "Julio",
      "Agosto",
      "Septiembre",
      "Octubre",
      "Noviembre",
      "Diciembre",
    ];
    esperados.forEach((nombre, indice) => {
      expect(obtenerNombreMes(indice + 1)).toBe(nombre);
    });
  });

  it("lanza ErrorDominio en español si el mes está fuera de 1 a 12", () => {
    for (const mes of [0, 13, -1, 2.5]) {
      expect(() => obtenerNombreMes(mes)).toThrow(ErrorDominio);
    }
  });
});

describe("etiquetas de tipos", () => {
  it("traduce los tipos de aporte a español legible", () => {
    expect(etiquetaTipoAporte("MENSUAL")).toBe("Mensual");
    expect(etiquetaTipoAporte("IGUALACION")).toBe("Igualación");
    expect(etiquetaTipoAporte("LIQUIDACION")).toBe("Liquidación");
  });

  it("traduce los tipos de movimiento del fondo de reserva a español legible", () => {
    expect(etiquetaTipoMovimientoReserva("APORTE")).toBe("Aporte al fondo");
    expect(etiquetaTipoMovimientoReserva("USO")).toBe("Uso del fondo");
    expect(etiquetaTipoMovimientoReserva("AJUSTE")).toBe("Ajuste de saldo");
  });
});

describe("formatearFechaISO", () => {
  it("convierte fechas ISO en formato DD/MM/AAAA sin desfases de zona horaria", () => {
    expect(formatearFechaISO("2026-01-05")).toBe("05/01/2026");
    expect(formatearFechaISO("2026-12-31T00:00:00.000Z")).toBe("31/12/2026");
  });

  it("conserva el texto original cuando no tiene formato ISO reconocible", () => {
    expect(formatearFechaISO("fecha pendiente")).toBe("fecha pendiente");
    expect(formatearFechaISO("")).toBe("");
  });
});

describe("obtenerPeriodoActualColombia", () => {
  it("usa la zona horaria de Colombia (UTC-5 sin horario de verano)", () => {
    expect(
      obtenerPeriodoActualColombia(new Date("2026-12-29T15:00:00.000Z")),
    ).toEqual({ anio: 2026, mes: 12 });
    expect(
      obtenerPeriodoActualColombia(new Date("2027-01-01T04:59:59.000Z")),
    ).toEqual({ anio: 2026, mes: 12 });
    expect(
      obtenerPeriodoActualColombia(new Date("2027-01-01T05:00:00.000Z")),
    ).toEqual({ anio: 2027, mes: 1 });
    expect(
      obtenerPeriodoActualColombia(new Date("2026-07-15T05:00:00.000Z")),
    ).toEqual({ anio: 2026, mes: 7 });
  });
});
