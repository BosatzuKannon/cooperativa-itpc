import { describe, expect, it } from "vitest";

import {
  crearPrestamoRequestSchema,
  crearYDesembolsarPrestamoSchema,
  overridePrestamoSchema,
  solicitarPrestamoSchema,
  votarPrestamoSchema,
} from "./prestamos";
import { esperarFalloEnEspanol } from "./__tests__/helpers";

const UUID_PRESTAMO = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

describe("solicitarPrestamoSchema", () => {
  it("acepta monto entero positivo en COP (number o string de formulario) y motivo opcional", () => {
    expect(solicitarPrestamoSchema.parse({ monto_solicitado: 1_500_000 })).toEqual({
      monto_solicitado: 1_500_000,
      motivo_solicitud: null,
    });
    expect(
      solicitarPrestamoSchema.parse({
        monto_solicitado: "1500000",
        motivo_solicitud: "  Mejoramiento de vivienda  ",
      }),
    ).toEqual({
      monto_solicitado: 1_500_000,
      motivo_solicitud: "Mejoramiento de vivienda",
    });
    expect(
      solicitarPrestamoSchema.parse({
        monto_solicitado: 500_000,
        motivo_solicitud: "   ",
      }).motivo_solicitud,
    ).toBeNull();
  });

  it("rechaza montos flotantes, cero, negativos o no numéricos", () => {
    for (const monto of [0, -1, 100.5, "100.50", "abc", "", undefined, Number.NaN, Infinity, 2 ** 53]) {
      esperarFalloEnEspanol(solicitarPrestamoSchema, { monto_solicitado: monto });
    }
  });

  it("rechaza motivo_solicitud demasiado largo", () => {
    esperarFalloEnEspanol(solicitarPrestamoSchema, {
      monto_solicitado: 100_000,
      motivo_solicitud: "x".repeat(501),
    });
  });
});

describe("votarPrestamoSchema", () => {
  it("acepta APROBADO o RECHAZADO con UUID válido y comentario opcional", () => {
    expect(
      votarPrestamoSchema.parse({
        prestamo_id: UUID_PRESTAMO,
        voto: "APROBADO",
      }),
    ).toEqual({
      prestamo_id: UUID_PRESTAMO,
      voto: "APROBADO",
      comentario: null,
    });

    expect(
      votarPrestamoSchema.parse({
        prestamo_id: UUID_PRESTAMO,
        voto: "RECHAZADO",
        comentario: " Capacidad de pago insuficiente ",
      }),
    ).toEqual({
      prestamo_id: UUID_PRESTAMO,
      voto: "RECHAZADO",
      comentario: "Capacidad de pago insuficiente",
    });
  });

  it("rechaza UUID inválidos, votos ajenos y comentarios largos en español", () => {
    esperarFalloEnEspanol(votarPrestamoSchema, {
      prestamo_id: "no-es-uuid",
      voto: "APROBADO",
    });
    esperarFalloEnEspanol(votarPrestamoSchema, {
      prestamo_id: UUID_PRESTAMO,
      voto: "ABSTENCION",
    });
    esperarFalloEnEspanol(votarPrestamoSchema, {
      prestamo_id: UUID_PRESTAMO,
      voto: undefined,
    });
    esperarFalloEnEspanol(votarPrestamoSchema, {
      prestamo_id: UUID_PRESTAMO,
      voto: "APROBADO",
      comentario: "x".repeat(501),
    });
  });
});

describe("overridePrestamoSchema", () => {
  it("acepta override sin motivo (motivo_excepcion null) o con motivo recortado", () => {
    expect(
      overridePrestamoSchema.parse({ prestamo_id: UUID_PRESTAMO }),
    ).toEqual({ prestamo_id: UUID_PRESTAMO, motivo_excepcion: null });

    expect(
      overridePrestamoSchema.parse({
        prestamo_id: UUID_PRESTAMO,
        motivo_excepcion: "  Acuerdo directo con el tesorero  ",
      }).motivo_excepcion,
    ).toBe("Acuerdo directo con el tesorero");
  });

  it("rechaza UUID inválido", () => {
    esperarFalloEnEspanol(overridePrestamoSchema, {
      prestamo_id: "123",
      motivo_excepcion: "Motivo",
    });
  });
});

describe("crearYDesembolsarPrestamoSchema", () => {
  it("aplica tasa por defecto 3.00 cuando no se envía o viene vacía", () => {
    for (const entrada of [
      { identificacion: "1000000099", monto_solicitado: 2_000_000 },
      { identificacion: "1000000099", monto_solicitado: "2000000", tasa_interes_mensual: "" },
      { identificacion: "1000000099", monto_solicitado: 2_000_000, tasa_interes_mensual: null },
    ]) {
      const parsed = crearYDesembolsarPrestamoSchema.parse(entrada);
      expect(parsed.tasa_interes_mensual).toBe(3);
      expect(parsed.monto_solicitado).toBe(2_000_000);
      expect(parsed.identificacion).toBe("1000000099");
    }
  });

  it("acepta tasa editable numérica o string con máximo 2 decimales y fecha ISO", () => {
    expect(
      crearYDesembolsarPrestamoSchema.parse({
        identificacion: "1000000099",
        monto_solicitado: 5_000_000,
        tasa_interes_mensual: "1.50",
        nombre_completo: " Juan Pérez ",
        telefono: "+57 300 123 4567",
        fecha_desembolso: "2026-12-29",
        prestamo_id: UUID_PRESTAMO,
      }),
    ).toEqual({
      prestamo_id: UUID_PRESTAMO,
      identificacion: "1000000099",
      nombre_completo: "Juan Pérez",
      telefono: "+573001234567",
      monto_solicitado: 5_000_000,
      tasa_interes_mensual: 1.5,
      motivo_solicitud: null,
      fecha_desembolso: "2026-12-29",
      observaciones: null,
    });
  });

  it("permite nombre_completo vacío/omitido (auto-llenado cuando el prestatario ya existe)", () => {
    const parsed = crearYDesembolsarPrestamoSchema.parse({
      identificacion: "1000000099",
      monto_solicitado: 1_000_000,
      nombre_completo: "   ",
    });
    expect(parsed.nombre_completo).toBeUndefined();
  });

  it("rechaza tasas negativas, >999.99, con 3+ decimales o texto, y fechas inexistentes", () => {
    const base = { identificacion: "1000000099", monto_solicitado: 1_000_000 };
    for (const tasa of [-1, "1000.00", 1000, "1.234", 1.234, "abc", "3,5"]) {
      esperarFalloEnEspanol(crearYDesembolsarPrestamoSchema, {
        ...base,
        tasa_interes_mensual: tasa,
      });
    }

    for (const fecha of ["2026-02-30", "2026-13-01", "2026-00-10", "29-12-2026", "ayer", "2026-2-5"]) {
      esperarFalloEnEspanol(crearYDesembolsarPrestamoSchema, {
        ...base,
        fecha_desembolso: fecha,
      });
    }
  });
});

describe("crearPrestamoRequestSchema", () => {
  const UUID_SOCIO = "11111111-1111-4111-8111-111111111111";

  it("aplica tasa por defecto 3% y motivo null cuando solo se envía monto", () => {
    expect(crearPrestamoRequestSchema.parse({ monto_solicitado: "1500000" })).toEqual({
      monto_solicitado: 1_500_000,
      motivo_solicitud: null,
      tasa_interes_mensual: 3,
      socio_id: undefined,
      identificacion: undefined,
    });
  });

  it("acepta socio_id UUID, cédula identificacion y tasa editable para ADMIN", () => {
    expect(
      crearPrestamoRequestSchema.parse({
        monto_solicitado: 2_500_000,
        motivo_solicitud: "  Insumos de trabajo ",
        tasa_interes_mensual: "2.50",
        socio_id: UUID_SOCIO,
        identificacion: "1000000099",
      }),
    ).toEqual({
      monto_solicitado: 2_500_000,
      motivo_solicitud: "Insumos de trabajo",
      tasa_interes_mensual: 2.5,
      socio_id: UUID_SOCIO,
      identificacion: "1000000099",
    });
  });

  it("normaliza cadenas vacías de socio_id e identificacion a undefined", () => {
    const parsed = crearPrestamoRequestSchema.parse({
      monto_solicitado: 500_000,
      socio_id: "   ",
      identificacion: "",
      tasa_interes_mensual: "",
    });
    expect(parsed.socio_id).toBeUndefined();
    expect(parsed.identificacion).toBeUndefined();
    expect(parsed.tasa_interes_mensual).toBe(3);
  });

  it("descarta campos de asignación masiva como estado, saldo_capital o rol", () => {
    const parsed = crearPrestamoRequestSchema.parse({
      monto_solicitado: 1_000_000,
      estado: "ACTIVO",
      saldo_capital: 999_999_999,
      rol: "ADMIN",
      motivo_excepcion: "inyectado",
    });
    expect(parsed).not.toHaveProperty("estado");
    expect(parsed).not.toHaveProperty("saldo_capital");
    expect(parsed).not.toHaveProperty("rol");
    expect(parsed).not.toHaveProperty("motivo_excepcion");
  });

  it("rechaza entradas inválidas con mensajes exclusivamente en español", () => {
    esperarFalloEnEspanol(crearPrestamoRequestSchema, { monto_solicitado: 0 });
    esperarFalloEnEspanol(crearPrestamoRequestSchema, { monto_solicitado: "10.5" });
    esperarFalloEnEspanol(crearPrestamoRequestSchema, {
      monto_solicitado: 100_000,
      tasa_interes_mensual: "1.234",
    });
    esperarFalloEnEspanol(crearPrestamoRequestSchema, {
      monto_solicitado: 100_000,
      tasa_interes_mensual: -0.5,
    });
    esperarFalloEnEspanol(crearPrestamoRequestSchema, {
      monto_solicitado: 100_000,
      socio_id: "no-es-uuid",
    });
    esperarFalloEnEspanol(crearPrestamoRequestSchema, {
      monto_solicitado: 100_000,
      identificacion: "12ab",
    });
    esperarFalloEnEspanol(crearPrestamoRequestSchema, {
      monto_solicitado: 100_000,
      motivo_solicitud: "x".repeat(501),
    });
  });
});
