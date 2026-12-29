import { describe, expect, it, vi } from "vitest";

import type { ChecklistAportesDatos, ItemChecklistAportes } from "./tipos";
import {
  aplicarPagoEnChecklist,
  ejecutarRegistroAporteIndividual,
  ejecutarRegistroMovimientoReserva,
  marcarSocioPagadoChecklist,
  registrarPendientesLoteChecklist,
} from "./flujos-admin";

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";

function item(
  socio_id: string,
  nombre_completo: string,
  pagado: boolean,
  monto: number | null = null,
): ItemChecklistAportes {
  return {
    socio_id,
    nombre_completo,
    identificacion: "10000000",
    pagado,
    aporte_id: pagado ? `aporte-${socio_id}` : null,
    monto: pagado ? (monto ?? 150_000) : null,
    fecha_pago: pagado ? "2027-03-05" : null,
  };
}

function checklistBase(): ChecklistAportesDatos {
  return {
    anio: 2027,
    mes: 3,
    cuota_sugerida: 150_000,
    socios: [
      item(S1, "Socio Uno", true, 150_000),
      item(S2, "Socio Dos", false),
      item(S3, "Socio Tres", false),
    ],
    total_pagados: 1,
    total_pendientes: 2,
  };
}

describe("marcarSocioPagadoChecklist", () => {
  it("solicita confirmación en español con nombre, valor y período antes de registrar", async () => {
    const confirmar = vi.fn<(mensaje: string) => boolean>(() => true);
    const registrar = vi.fn(async () => ({
      ok: true as const,
      mensaje: "Aporte mensual registrado correctamente.",
      data: { registrados: 1, omitidos: 0, monto: 150_000 },
    }));

    const resultado = await marcarSocioPagadoChecklist({
      socio: item(S2, "Socio Dos", false),
      anio: 2027,
      mes: 3,
      cuotaSugerida: 150_000,
      confirmar,
      registrar,
    });

    expect(resultado).toEqual({
      tipo: "actualizado",
      mensaje: "Aporte mensual registrado correctamente.",
      socioIdsRegistrados: [S2],
      montoRegistrado: 150_000,
    });
    expect(confirmar).toHaveBeenCalledTimes(1);
    const mensajeConfirmacion = confirmar.mock.calls[0]?.[0] ?? "";
    expect(mensajeConfirmacion).toContain("Socio Dos");
    expect(mensajeConfirmacion).toContain("$150.000");
    expect(mensajeConfirmacion).toContain("Marzo");
    expect(mensajeConfirmacion).toContain("2027");
    expect(registrar).toHaveBeenCalledWith(2027, 3, [S2]);
  });

  it("no llama al servidor si el usuario cancela la confirmación", async () => {
    const registrar = vi.fn();
    const resultado = await marcarSocioPagadoChecklist({
      socio: item(S2, "Socio Dos", false),
      anio: 2027,
      mes: 3,
      cuotaSugerida: 150_000,
      confirmar: () => false,
      registrar,
    });

    expect(resultado).toEqual({ tipo: "cancelado" });
    expect(registrar).not.toHaveBeenCalled();
  });

  it("no vuelve a registrar un socio que ya figura como pagado", async () => {
    const confirmar = vi.fn<(mensaje: string) => boolean>(() => true);
    const registrar = vi.fn();
    const resultado = await marcarSocioPagadoChecklist({
      socio: item(S1, "Socio Uno", true),
      anio: 2027,
      mes: 3,
      cuotaSugerida: 150_000,
      confirmar,
      registrar,
    });

    expect(resultado).toEqual({ tipo: "cancelado" });
    expect(confirmar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });

  it("propaga errores del servidor en español y captura excepciones sin romper la interfaz", async () => {
    const confirmar = () => true;
    const falloServidor = await marcarSocioPagadoChecklist({
      socio: item(S2, "Socio Dos", false),
      anio: 2027,
      mes: 3,
      cuotaSugerida: 150_000,
      confirmar,
      registrar: async () => ({
        ok: false,
        error: "El socio ya tiene registrado este aporte mensual.",
      }),
    });
    expect(falloServidor).toEqual({
      tipo: "error",
      error: "El socio ya tiene registrado este aporte mensual.",
    });

    const excepcion = await marcarSocioPagadoChecklist({
      socio: item(S2, "Socio Dos", false),
      anio: 2027,
      mes: 3,
      cuotaSugerida: 150_000,
      confirmar,
      registrar: async () => {
        throw new Error("network socket hang up");
      },
    });
    expect(excepcion.tipo).toBe("error");
    if (excepcion.tipo === "error") {
      expect(excepcion.error).not.toMatch(/network|socket|hang up/i);
      expect(excepcion.error).toMatch(/[a-záéíóúñ]/i);
    }
  });
});

describe("registrarPendientesLoteChecklist y aplicarPagoEnChecklist", () => {
  it("envía únicamente los socios pendientes después de confirmar", async () => {
    const confirmar = vi.fn<(mensaje: string) => boolean>(() => true);
    const registrar = vi.fn(async () => ({
      ok: true as const,
      mensaje: "Se registraron 2 aportes mensuales.",
      data: { registrados: 2, omitidos: 0, monto: 150_000 },
    }));

    const resultado = await registrarPendientesLoteChecklist({
      checklist: checklistBase(),
      confirmar,
      registrar,
    });

    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(confirmar.mock.calls[0]?.[0]).toContain("2");
    expect(registrar).toHaveBeenCalledWith(2027, 3, [S2, S3]);
    expect(resultado).toEqual({
      tipo: "actualizado",
      mensaje: "Se registraron 2 aportes mensuales.",
      socioIdsRegistrados: [S2, S3],
      montoRegistrado: 150_000,
    });
  });

  it("informa cuando no hay pendientes o se cancela el lote sin llamar al servidor", async () => {
    const registrar = vi.fn();
    const sinPendientes = await registrarPendientesLoteChecklist({
      checklist: {
        ...checklistBase(),
        socios: [item(S1, "Socio Uno", true)],
        total_pagados: 1,
        total_pendientes: 0,
      },
      confirmar: () => true,
      registrar,
    });
    expect(sinPendientes.tipo).toBe("error");

    const cancelado = await registrarPendientesLoteChecklist({
      checklist: checklistBase(),
      confirmar: () => false,
      registrar,
    });
    expect(cancelado).toEqual({ tipo: "cancelado" });
    expect(registrar).not.toHaveBeenCalled();
  });

  it("aplica los pagos al estado del checklist de forma inmutable y recalcula totales", () => {
    const original = checklistBase();
    const actualizado = aplicarPagoEnChecklist(original, [S2], 150_000);

    expect(original.total_pagados).toBe(1);
    expect(original.socios[1]?.pagado).toBe(false);
    expect(actualizado).not.toBe(original);
    expect(actualizado.total_pagados).toBe(2);
    expect(actualizado.total_pendientes).toBe(1);
    expect(actualizado.socios.find((s) => s.socio_id === S2)).toMatchObject({
      pagado: true,
      monto: 150_000,
    });
    expect(actualizado.socios.find((s) => s.socio_id === S3)?.pagado).toBe(false);
  });
});

describe("ejecutarRegistroAporteIndividual", () => {
  const payloadValido = {
    socio_id: S1,
    anio: "2027",
    mes: "4",
    tipo: "IGUALACION",
    monto: "2000000",
    fecha_pago: "",
    observaciones: "Aporte de igualación",
  };

  it("valida antes de confirmar y no muestra diálogo cuando hay errores de formato", async () => {
    const confirmar = vi.fn<(mensaje: string) => boolean>(() => true);
    const registrar = vi.fn();

    for (const monto of ["0", "-50", "abc", "100.5"]) {
      const resultado = await ejecutarRegistroAporteIndividual({
        payload: { ...payloadValido, monto },
        nombreSocio: "Socio Uno",
        confirmar,
        registrar,
      });
      expect(resultado.tipo).toBe("error");
    }

    expect(confirmar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });

  it("convierte monto a entero numérico, confirma en español y registra al confirmar", async () => {
    const confirmar = vi.fn<(mensaje: string) => boolean>(() => true);
    const registrar = vi.fn(async () => ({
      ok: true as const,
      mensaje: "Aporte individual registrado.",
      data: { anio: 2027, mes: 4, tipo: "IGUALACION" as const, monto: 2_000_000 },
    }));

    const resultado = await ejecutarRegistroAporteIndividual({
      payload: payloadValido,
      nombreSocio: "Socio Uno",
      confirmar,
      registrar,
    });

    expect(resultado).toEqual({
      tipo: "registrado",
      mensaje: "Aporte individual registrado.",
      datos: expect.objectContaining({ monto: 2_000_000 }),
    });
    const mensaje = confirmar.mock.calls[0]?.[0] ?? "";
    expect(mensaje).toContain("Socio Uno");
    expect(mensaje).toContain("$2.000.000");
    expect(mensaje).toMatch(/Igualaci/i);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        socio_id: S1,
        anio: 2027,
        mes: 4,
        tipo: "IGUALACION",
        monto: 2_000_000,
        observaciones: "Aporte de igualación",
      }),
    );
  });

  it("respeta cancelación, errores de acción y excepciones inesperadas", async () => {
    const registrarOk = vi.fn();
    const cancelado = await ejecutarRegistroAporteIndividual({
      payload: payloadValido,
      nombreSocio: "Socio Uno",
      confirmar: () => false,
      registrar: registrarOk,
    });
    expect(cancelado).toEqual({ tipo: "cancelado" });
    expect(registrarOk).not.toHaveBeenCalled();

    const errorServidor = await ejecutarRegistroAporteIndividual({
      payload: payloadValido,
      nombreSocio: "Socio Uno",
      confirmar: () => true,
      registrar: async () => ({
        ok: false,
        error: "Este socio ya tiene registrado el aporte mensual.",
      }),
    });
    expect(errorServidor).toEqual({
      tipo: "error",
      error: "Este socio ya tiene registrado el aporte mensual.",
    });

    const excepcion = await ejecutarRegistroAporteIndividual({
      payload: payloadValido,
      nombreSocio: "Socio Uno",
      confirmar: () => true,
      registrar: async () => {
        throw new Error("fetch failed");
      },
    });
    expect(excepcion.tipo).toBe("error");
  });
});

describe("ejecutarRegistroMovimientoReserva", () => {
  it("permite AJUSTE negativo válido y devuelve saldo_resultante tras confirmar", async () => {
    const confirmar = vi.fn<(mensaje: string) => boolean>(() => true);
    const registrar = vi.fn(async () => ({
      ok: true as const,
      mensaje: "Movimiento registrado en el fondo de reserva.",
      data: {
        tipo_movimiento: "AJUSTE" as const,
        monto: -50_000,
        saldo_resultante: 2_350_000,
      },
    }));

    const resultado = await ejecutarRegistroMovimientoReserva({
      payload: {
        tipo_movimiento: "AJUSTE",
        monto: "-50000",
        anio: "2027",
        socio_id: "",
        observaciones: "Ajuste de conciliación",
      },
      confirmar,
      registrar,
    });

    expect(resultado).toEqual({
      tipo: "registrado",
      mensaje: "Movimiento registrado en el fondo de reserva.",
      datos: {
        tipo_movimiento: "AJUSTE",
        monto: -50_000,
        saldo_resultante: 2_350_000,
      },
    });
    const mensaje = confirmar.mock.calls[0]?.[0] ?? "";
    expect(mensaje).toMatch(/reserva/i);
    expect(mensaje).toContain("$50.000");
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo_movimiento: "AJUSTE",
        monto: -50_000,
        socio_id: null,
      }),
    );
  });

  it("bloquea signos inválidos antes de confirmar y respeta cancelación y saldo insuficiente", async () => {
    const confirmar = vi.fn<(mensaje: string) => boolean>(() => true);
    const registrar = vi.fn();

    for (const entrada of [
      { tipo_movimiento: "USO", monto: "-100", anio: "2027" },
      { tipo_movimiento: "APORTE", monto: "0", anio: "2027" },
      { tipo_movimiento: "AJUSTE", monto: "0", anio: "2027" },
    ]) {
      const resultado = await ejecutarRegistroMovimientoReserva({
        payload: entrada,
        confirmar,
        registrar,
      });
      expect(resultado.tipo).toBe("error");
    }
    expect(confirmar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();

    const cancelado = await ejecutarRegistroMovimientoReserva({
      payload: { tipo_movimiento: "APORTE", monto: "100000", anio: "2027" },
      confirmar: () => false,
      registrar,
    });
    expect(cancelado).toEqual({ tipo: "cancelado" });
    expect(registrar).not.toHaveBeenCalled();

    const saldoInsuficiente = await ejecutarRegistroMovimientoReserva({
      payload: { tipo_movimiento: "USO", monto: "999999999", anio: "2027" },
      confirmar: () => true,
      registrar: async () => ({
        ok: false,
        error: "El fondo de reserva no tiene saldo suficiente para este uso.",
      }),
    });
    expect(saldoInsuficiente).toEqual({
      tipo: "error",
      error: "El fondo de reserva no tiene saldo suficiente para este uso.",
    });
  });
});
