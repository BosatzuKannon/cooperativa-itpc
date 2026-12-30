import { describe, expect, it, vi } from "vitest";

import {
  ejecutarDesembolsoPrestamo,
  ejecutarMarcarEnMora,
  ejecutarOverridePrestamo,
  ejecutarRegistroPagoPrestamo,
  ejecutarSolicitudPrestamo,
  ejecutarVotoComite,
  filtrarPrestamosPorEstado,
} from "./flujos-prestamos";

describe("flujos-prestamos", () => {
  it("ejecutarSolicitudPrestamo cancela si no se confirma", async () => {
    const solicitar = vi.fn();
    const resultado = await ejecutarSolicitudPrestamo({
      payload: { monto_solicitado: 100000, motivo_solicitud: "Emergencia" },
      nombreSolicitante: "Ana",
      confirmar: () => false,
      solicitar,
    });
    expect(resultado).toEqual({ tipo: "cancelado" });
    expect(solicitar).not.toHaveBeenCalled();
  });

  it("ejecutarSolicitudPrestamo valida antes de confirmar", async () => {
    const confirmar = vi.fn(() => true);
    const solicitar = vi.fn();
    const resultado = await ejecutarSolicitudPrestamo({
      payload: { monto_solicitado: 0, motivo_solicitud: "" },
      nombreSolicitante: "Ana",
      confirmar,
      solicitar,
    });
    expect(resultado.tipo).toBe("error");
    expect(confirmar).not.toHaveBeenCalled();
    expect(solicitar).not.toHaveBeenCalled();
  });

  it("ejecutarVotoComite confirma y registra voto", async () => {
    const votar = vi.fn(async () => ({
      ok: true as const,
      mensaje: "Voto registrado.",
      data: { estado: "PENDIENTE_APROBACION" as const, voto: "APROBADO" as const },
    }));
    const resultado = await ejecutarVotoComite({
      prestamoId: "11111111-1111-4111-8111-111111111111",
      voto: "APROBADO",
      comentario: "ok",
      nombreSolicitante: "Socio Dos",
      monto: 500000,
      confirmar: () => true,
      votar,
    });
    expect(votar).toHaveBeenCalled();
    expect(resultado.tipo).toBe("registrado");
  });

  it("ejecutarOverridePrestamo requiere confirmacion", async () => {
    const override = vi.fn();
    const resultado = await ejecutarOverridePrestamo({
      prestamoId: "11111111-1111-4111-8111-111111111111",
      motivoExcepcion: "Caso especial",
      nombreSolicitante: "Socio",
      monto: 100000,
      confirmar: () => false,
      override,
    });
    expect(resultado).toEqual({ tipo: "cancelado" });
    expect(override).not.toHaveBeenCalled();
  });

  it("ejecutarDesembolsoPrestamo reporta error de red en español", async () => {
    const desembolsar = vi.fn(async () => { throw new Error("network"); });
    const resultado = await ejecutarDesembolsoPrestamo({
      prestamoId: "11111111-1111-4111-8111-111111111111",
      tasaInteresMensual: 3,
      fechaDesembolso: "2026-12-29",
      nombreSolicitante: "Socio",
      monto: 100000,
      confirmar: () => true,
      desembolsar,
    });
    expect(resultado.tipo).toBe("error");
    if (resultado.tipo === "error") {
      expect(resultado.error).toMatch(/conexi/i);
      expect(resultado.error).not.toMatch(/network/i);
    }
  });

  it("ejecutarRegistroPagoPrestamo valida monto cero antes de confirmar", async () => {
    const confirmar = vi.fn(() => true);
    const registrar = vi.fn();
    const resultado = await ejecutarRegistroPagoPrestamo({
      payload: { prestamo_id: "11111111-1111-4111-8111-111111111111", abono_capital: 0, pago_intereses: 0 },
      nombreSolicitante: "Socio",
      confirmar,
      registrar,
    });
    expect(resultado.tipo).toBe("error");
    expect(confirmar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });

  it("ejecutarMarcarEnMora confirma antes de llamar accion", async () => {
    const marcar = vi.fn();
    const cancelado = await ejecutarMarcarEnMora({
      prestamoId: "11111111-1111-4111-8111-111111111111",
      nombreSolicitante: "Socio",
      confirmar: () => false,
      marcar,
    });
    expect(cancelado).toEqual({ tipo: "cancelado" });
    expect(marcar).not.toHaveBeenCalled();
  });

  it("filtrarPrestamosPorEstado filtra por estado", () => {
    const prestamos = [
      { estado: "ACTIVO" },
      { estado: "RECHAZADO" },
      { estado: "ACTIVO" },
    ] as const;
    expect(filtrarPrestamosPorEstado(prestamos, "ACTIVO")).toHaveLength(2);
    expect(filtrarPrestamosPorEstado(prestamos, "TODOS")).toHaveLength(3);
  });
});
