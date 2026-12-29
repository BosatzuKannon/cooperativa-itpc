import { describe, expect, it } from "vitest";

import {
  registrarAporteIndividualSchema,
  registrarAportesMensualesSchema,
  registrarMovimientoReservaSchema,
} from "./aportes";
import { registrarMovimientoReservaSchema as registrarMovimientoReservaSchemaBarril } from "./index";
import { esperarFalloEnEspanol } from "./__tests__/helpers";

const UUID_S1 = "11111111-1111-4111-8111-111111111111";
const UUID_S2 = "22222222-2222-4222-8222-222222222222";

describe("registrarAportesMensualesSchema", () => {
  it("usa la cuota mensual del año por defecto ($150.000 en 2026, $50.000 en 2013)", () => {
    expect(
      registrarAportesMensualesSchema.parse({
        anio: "2026",
        mes: "12",
        socio_ids: [UUID_S1, UUID_S2],
      }),
    ).toEqual({
      anio: 2026,
      mes: 12,
      socio_ids: [UUID_S1, UUID_S2],
      monto: 150_000,
    });

    expect(
      registrarAportesMensualesSchema.parse({
        anio: 2013,
        mes: 1,
        socio_ids: [UUID_S1],
        monto: "",
      }).monto,
    ).toBe(50_000);
  });

  it("permite override de monto entero positivo cuando el ADMIN lo indica", () => {
    const parsed = registrarAportesMensualesSchema.parse({
      anio: 2026,
      mes: 3,
      socio_ids: [UUID_S1],
      monto: "200000",
    });
    expect(parsed.monto).toBe(200_000);
  });

  it("rechaza mes fuera de 1–12, año < 2013 o no entero, y arrays vacíos", () => {
    for (const parcial of [
      { anio: 2026, mes: 0 },
      { anio: 2026, mes: 13 },
      { anio: 2026, mes: 1.5 },
      { anio: 2012, mes: 1 },
      { anio: 2026.5, mes: 1 },
      { anio: 2026, mes: "doce" },
    ]) {
      esperarFalloEnEspanol(registrarAportesMensualesSchema, {
        ...parcial,
        socio_ids: [UUID_S1],
      });
    }

    esperarFalloEnEspanol(registrarAportesMensualesSchema, {
      anio: 2026,
      mes: 1,
      socio_ids: [],
    });
  });

  it("rechaza socio_ids duplicados o que no sean UUID válidos", () => {
    esperarFalloEnEspanol(registrarAportesMensualesSchema, {
      anio: 2026,
      mes: 1,
      socio_ids: [UUID_S1, UUID_S1],
    });
    esperarFalloEnEspanol(registrarAportesMensualesSchema, {
      anio: 2026,
      mes: 1,
      socio_ids: ["no-uuid"],
    });
  });
});

describe("registrarAporteIndividualSchema", () => {
  it("valida una fila de aportes con tipo por defecto MENSUAL", () => {
    const parsed = registrarAporteIndividualSchema.parse({
      socio_id: UUID_S1,
      anio: 2026,
      mes: 6,
      monto: 150_000,
    });
    expect(parsed).toEqual({
      socio_id: UUID_S1,
      anio: 2026,
      mes: 6,
      tipo: "MENSUAL",
      monto: 150_000,
      fecha_pago: undefined,
      observaciones: null,
    });
  });

  it("acepta tipos IGUALACION y LIQUIDACION y rechaza tipos inventados", () => {
    expect(
      registrarAporteIndividualSchema.parse({
        socio_id: UUID_S1,
        anio: 2026,
        mes: 6,
        tipo: "IGUALACION",
        monto: 1_000_000,
      }).tipo,
    ).toBe("IGUALACION");

    esperarFalloEnEspanol(registrarAporteIndividualSchema, {
      socio_id: UUID_S1,
      anio: 2026,
      mes: 6,
      tipo: "EXTRA",
      monto: 150_000,
    });
  });
});

describe("registrarMovimientoReservaSchema", () => {
  it("se exporta también desde el barril src/lib/validations/index.ts", () => {
    expect(registrarMovimientoReservaSchemaBarril).toBe(
      registrarMovimientoReservaSchema,
    );
  });

  it("acepta APORTE y USO con monto entero positivo y normaliza campos opcionales", () => {
    const aporte = registrarMovimientoReservaSchema.parse({
      tipo_movimiento: "APORTE",
      monto: "200000",
      anio: "2027",
    });
    expect(aporte).toEqual({
      tipo_movimiento: "APORTE",
      monto: 200_000,
      anio: 2027,
      socio_id: null,
      fecha: undefined,
      observaciones: null,
    });

    const uso = registrarMovimientoReservaSchema.parse({
      tipo_movimiento: "USO",
      monto: 500_000,
      anio: 2027,
      socio_id: UUID_S1,
      observaciones: "  Apoyo extraordinario aprobado  ",
    });
    expect(uso).toEqual({
      tipo_movimiento: "USO",
      monto: 500_000,
      anio: 2027,
      socio_id: UUID_S1,
      fecha: undefined,
      observaciones: "Apoyo extraordinario aprobado",
    });
  });

  it("acepta AJUSTE con montos positivos o negativos distintos de cero y fecha ISO válida", () => {
    expect(
      registrarMovimientoReservaSchema.parse({
        tipo_movimiento: "AJUSTE",
        monto: -50_000,
        anio: 2027,
        fecha: "2027-01-31",
        observaciones: "",
      }),
    ).toEqual({
      tipo_movimiento: "AJUSTE",
      monto: -50_000,
      anio: 2027,
      socio_id: null,
      fecha: "2027-01-31",
      observaciones: null,
    });

    expect(
      registrarMovimientoReservaSchema.parse({
        tipo_movimiento: "AJUSTE",
        monto: "75000",
        anio: 2027,
      }).monto,
    ).toBe(75_000);
  });

  it("rechaza signos o montos inválidos según el tipo de movimiento con mensajes en español", () => {
    for (const entrada of [
      { tipo_movimiento: "APORTE", monto: 0 },
      { tipo_movimiento: "APORTE", monto: -100 },
      { tipo_movimiento: "USO", monto: 0 },
      { tipo_movimiento: "USO", monto: -100 },
      { tipo_movimiento: "AJUSTE", monto: 0 },
      { tipo_movimiento: "APORTE", monto: 1500.75 },
      { tipo_movimiento: "USO", monto: "abc" },
      { tipo_movimiento: "APORTE", monto: Number.NaN },
      { tipo_movimiento: "APORTE", monto: null },
      { tipo_movimiento: "APORTE", monto: "200000.5" },
      { tipo_movimiento: "RETIRO", monto: 1000 },
      { tipo_movimiento: undefined, monto: 1000 },
    ]) {
      esperarFalloEnEspanol(registrarMovimientoReservaSchema, {
        anio: 2027,
        ...entrada,
      });
    }
  });

  it("rechaza años fuera de rango, UUID inválido, fechas imposibles y observaciones largas", () => {
    const base = { tipo_movimiento: "APORTE", monto: 100_000, anio: 2027 };
    for (const parcial of [
      { anio: 2012 },
      { anio: 2101 },
      { socio_id: "no-es-uuid" },
      { fecha: "2026-02-29" },
      { fecha: "15/01/2026" },
      { observaciones: "a".repeat(501) },
    ]) {
      esperarFalloEnEspanol(registrarMovimientoReservaSchema, {
        ...base,
        ...parcial,
      });
    }
  });
});
