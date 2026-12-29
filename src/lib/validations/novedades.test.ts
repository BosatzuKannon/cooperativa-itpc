import { describe, expect, it } from "vitest";

import {
  registrarIngresoSocioSchema,
  retirarSocioSchema,
  toggleComiteSchema,
} from "./novedades";
import { esperarFalloEnEspanol } from "./__tests__/helpers";

const UUID_SOCIO = "11111111-1111-4111-8111-111111111111";
const UUID_PERFIL = "22222222-2222-4222-8222-222222222222";

describe("registrarIngresoSocioSchema", () => {
  const valido = {
    nombre_completo: "María Fernanda Ríos",
    identificacion: "1034567890",
    pin: "1234",
    modalidad_pago: "CUOTAS_IGUALACION",
    monto_igualacion_esperado: 14_760_000,
  };

  it("valida ingreso con modalidad CUOTAS_IGUALACION y normaliza opcionales", () => {
    expect(registrarIngresoSocioSchema.parse(valido)).toEqual({
      ...valido,
      telefono: null,
      email: null,
      fecha_ingreso: undefined,
      observaciones: null,
    });
  });

  it("valida ingreso al contado (CONTADO) y limpia teléfono y email", () => {
    const parsed = registrarIngresoSocioSchema.parse({
      ...valido,
      modalidad_pago: "CONTADO",
      telefono: "300 123 4567",
      email: "  MARIA@Ejemplo.COM ",
      fecha_ingreso: "2026-12-29",
      observaciones: "  Ingreso al contado ",
    });
    expect(parsed.telefono).toBe("3001234567");
    expect(parsed.email).toBe("maria@ejemplo.com");
    expect(parsed.fecha_ingreso).toBe("2026-12-29");
    expect(parsed.observaciones).toBe("Ingreso al contado");
  });

  it("acepta email vacío como null y teléfono internacional con +57", () => {
    const parsed = registrarIngresoSocioSchema.parse({
      ...valido,
      email: "   ",
      telefono: "+57-300-123-4567",
    });
    expect(parsed.email).toBeNull();
    expect(parsed.telefono).toBe("+573001234567");
  });

  it("rechaza campos obligatorios inválidos con mensajes en español", () => {
    for (const parcial of [
      { nombre_completo: "Al" },
      { nombre_completo: "   " },
      { identificacion: "ABC123" },
      { pin: "12" },
      { pin: "abcd" },
      { modalidad_pago: "TARJETA" },
      { modalidad_pago: undefined },
      { monto_igualacion_esperado: 0 },
      { monto_igualacion_esperado: 14760000.5 },
      { monto_igualacion_esperado: "14,760,000" },
      { email: "correo-sin-arroba" },
      { telefono: "12" },
      { telefono: "abcdefghij" },
      { fecha_ingreso: "2025-02-29" },
    ]) {
      esperarFalloEnEspanol(registrarIngresoSocioSchema, {
        ...valido,
        ...parcial,
      });
    }
  });

  it("descarta propiedades privilegiadas no declaradas (defensa en profundidad)", () => {
    const parsed = registrarIngresoSocioSchema.parse({
      ...valido,
      rol: "ADMIN",
      es_comite: true,
      es_socio_activo: false,
      pin_hash: "hash-falso",
    }) as Record<string, unknown>;

    expect("rol" in parsed).toBe(false);
    expect("es_comite" in parsed).toBe(false);
    expect("es_socio_activo" in parsed).toBe(false);
    expect("pin_hash" in parsed).toBe(false);
  });
});

describe("retirarSocioSchema y toggleComiteSchema", () => {
  it("valida retiro con socio_id UUID y observaciones opcionales", () => {
    expect(retirarSocioSchema.parse({ socio_id: UUID_SOCIO })).toEqual({
      socio_id: UUID_SOCIO,
      observaciones: null,
    });
    esperarFalloEnEspanol(retirarSocioSchema, { socio_id: "invalido" });
  });

  it("valida toggleComite con perfil_id UUID y booleano estricto", () => {
    expect(
      toggleComiteSchema.parse({ perfil_id: UUID_PERFIL, es_comite: true }),
    ).toEqual({ perfil_id: UUID_PERFIL, es_comite: true });
    expect(
      toggleComiteSchema.parse({ perfil_id: UUID_PERFIL, es_comite: false }),
    ).toEqual({ perfil_id: UUID_PERFIL, es_comite: false });

    esperarFalloEnEspanol(toggleComiteSchema, {
      perfil_id: UUID_PERFIL,
      es_comite: "true",
    });
    esperarFalloEnEspanol(toggleComiteSchema, {
      perfil_id: "no-uuid",
      es_comite: true,
    });
  });
});
