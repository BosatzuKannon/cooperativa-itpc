import { describe, expect, it } from "vitest";

import { interpretarResultadoCedula, esPinValidoIngreso } from "./login-flow";

describe("interpretarResultadoCedula", () => {
  it("pide PIN cuando la cédula existe y requiresPin es true (SOCIO o ADMIN)", () => {
    expect(
      interpretarResultadoCedula({ exists: true, requiresPin: true }),
    ).toEqual({ accion: "solicitar_pin" });
  });

  it("inicia sesión directo sin PIN cuando requiresPin es false (USUARIO)", () => {
    expect(
      interpretarResultadoCedula({ exists: true, requiresPin: false }),
    ).toEqual({ accion: "iniciar_sesion_directo" });
  });

  it("muestra mensaje en español cuando la cédula no existe", () => {
    const decision = interpretarResultadoCedula({
      exists: false,
      requiresPin: false,
    });
    expect(decision.accion).toBe("mostrar_error");
    if (decision.accion === "mostrar_error") {
      expect(decision.mensaje).toMatch(/cédula/i);
      expect(decision.mensaje).toMatch(/registrad|encontramos/i);
    }
  });

  it("prioriza el error de validación del servidor cuando viene presente", () => {
    expect(
      interpretarResultadoCedula({
        exists: false,
        requiresPin: false,
        error: "La cédula debe contener solo números.",
      }),
    ).toEqual({
      accion: "mostrar_error",
      mensaje: "La cédula debe contener solo números.",
    });
  });
});

describe("esPinValidoIngreso", () => {
  it("acepta solo exactamente 4 dígitos numéricos", () => {
    expect(esPinValidoIngreso("1234")).toBe(true);
    expect(esPinValidoIngreso(" 9876 ")).toBe(true);
    expect(esPinValidoIngreso("123")).toBe(false);
    expect(esPinValidoIngreso("12345")).toBe(false);
    expect(esPinValidoIngreso("12a4")).toBe(false);
    expect(esPinValidoIngreso("")).toBe(false);
  });
});
