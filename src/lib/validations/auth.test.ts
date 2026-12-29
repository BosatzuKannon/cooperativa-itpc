import { describe, expect, it } from "vitest";

import {
  cedulaSchema,
  crearLoginSchemaPorRol,
  loginSchema,
  pinConfirmacionSchema,
  pinSchema,
} from "./auth";
import { esperarFalloEnEspanol } from "./__tests__/helpers";

describe("cedulaSchema y pinSchema", () => {
  it("acepta cédulas numéricas válidas y recorta espacios externos", () => {
    expect(cedulaSchema.parse(" 1000000001 ")).toBe("1000000001");
    expect(cedulaSchema.parse("12345")).toBe("12345");
  });

  it("rechaza cédulas con letras, muy cortas, muy largas o vacías en español", () => {
    for (const valor of ["", "abc123", "1234", "1234567890123456", "12.345", undefined, null, 12345]) {
      esperarFalloEnEspanol(cedulaSchema, valor);
    }
  });

  it("acepta PIN de exactamente 4 dígitos (conserva ceros a la izquierda)", () => {
    expect(pinSchema.parse("0123")).toBe("0123");
    expect(pinSchema.parse("1234")).toBe("1234");
    expect(pinSchema.parse(" 4321 ")).toBe("4321");
  });

  it("rechaza PIN inválidos o no numéricos con mensajes en español", () => {
    for (const valor of ["", "123", "12345", "abcd", "12a4", 1234, undefined, null]) {
      esperarFalloEnEspanol(pinSchema, valor);
    }
  });
});

describe("loginSchema y crearLoginSchemaPorRol (Two-Tier Login)", () => {
  it("permite login con solo cédula para USUARIO", () => {
    const schema = crearLoginSchemaPorRol("USUARIO");
    expect(schema.parse({ identificacion: "1000000099" })).toEqual({
      identificacion: "1000000099",
      pin: undefined,
    });
    expect(schema.parse({ identificacion: "1000000099", pin: "" }).pin).toBeUndefined();
  });

  it("exige PIN de 4 dígitos para SOCIO y ADMIN", () => {
    for (const rol of ["SOCIO", "ADMIN"] as const) {
      const schema = crearLoginSchemaPorRol(rol);
      const mensajes = esperarFalloEnEspanol(schema, {
        identificacion: "1000000001",
      });
      expect(mensajes.some((m) => /PIN/i.test(m))).toBe(true);

      esperarFalloEnEspanol(schema, {
        identificacion: "1000000001",
        pin: "",
      });
      esperarFalloEnEspanol(schema, {
        identificacion: "1000000001",
        pin: "12",
      });

      expect(
        schema.parse({ identificacion: "1000000001", pin: "1234" }),
      ).toEqual({ identificacion: "1000000001", pin: "1234" });
    }
  });

  it("loginSchema base valida cédula y PIN opcional con formato correcto", () => {
    expect(loginSchema.parse({ identificacion: "987654321" })).toEqual({
      identificacion: "987654321",
      pin: undefined,
    });
    esperarFalloEnEspanol(loginSchema, {
      identificacion: "no-numero",
      pin: "123",
    });
  });
});

describe("pinConfirmacionSchema", () => {
  it("acepta PIN coincidentes y rechaza cuando confirmarPin difiere", () => {
    expect(
      pinConfirmacionSchema.parse({ pin: "1234", confirmarPin: "1234" }),
    ).toEqual({ pin: "1234", confirmarPin: "1234" });

    const mensajes = esperarFalloEnEspanol(pinConfirmacionSchema, {
      pin: "1234",
      confirmarPin: "4321",
    });
    expect(mensajes.some((m) => /coincid/i.test(m))).toBe(true);
  });
});
