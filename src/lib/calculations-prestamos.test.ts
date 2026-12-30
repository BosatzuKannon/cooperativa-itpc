import { describe, expect, it } from "vitest";

import {
  calcularProgresoVotos,
  marcarPrestamoEnMora,
  prepararDesembolsoPrestamo,
} from "./calculations";
import { ErrorDominio } from "./errors";
import type { MiembroComite, VotoEmitido } from "./types";

const SOLICITANTE = "b1000000-0000-4000-8000-000000000010";
const MIEMBRO_1 = "a1000000-0000-4000-8000-000000000001";
const MIEMBRO_2 = "a1000000-0000-4000-8000-000000000002";
const MIEMBRO_3 = "a1000000-0000-4000-8000-000000000003";
const RETIRADO = "a1000000-0000-4000-8000-000000000004";
const USUARIO_FLAG = "a1000000-0000-4000-8000-000000000005";

function comiteBase(): MiembroComite[] {
  return [
    {
      perfil_id: MIEMBRO_1,
      socio_id: "b1000000-0000-4000-8000-000000000001",
      rol: "ADMIN",
      es_comite: true,
      activo: true,
    },
    {
      perfil_id: MIEMBRO_2,
      socio_id: SOLICITANTE,
      rol: "SOCIO",
      es_comite: true,
      activo: true,
    },
    {
      perfil_id: MIEMBRO_3,
      socio_id: "b1000000-0000-4000-8000-000000000003",
      rol: "SOCIO",
      es_comite: true,
      activo: true,
    },
    {
      perfil_id: RETIRADO,
      socio_id: "b1000000-0000-4000-8000-000000000004",
      rol: "SOCIO",
      es_comite: true,
      activo: false,
    },
    {
      perfil_id: USUARIO_FLAG,
      socio_id: "b1000000-0000-4000-8000-000000000005",
      rol: "USUARIO",
      es_comite: true,
      activo: true,
    },
  ];
}

describe("calcularProgresoVotos", () => {
  it("cuenta solo miembros elegibles activos del comité excluyendo al solicitante", () => {
    const miembros = comiteBase();
    const votos: VotoEmitido[] = [
      { comite_perfil_id: MIEMBRO_1, voto: "APROBADO" },
      { comite_perfil_id: MIEMBRO_3, voto: "APROBADO" },
    ];

    expect(calcularProgresoVotos(SOLICITANTE, miembros, votos)).toEqual({
      total_elegibles: 2,
      aprobados: 2,
      rechazados: 0,
      emitidos: 2,
    });
  });

  it("ignora votos de perfiles no elegibles, retirados, solicitante o USUARIO con flag", () => {
    const miembros: MiembroComite[] = [
      ...comiteBase(),
      {
        perfil_id: SOLICITANTE,
        socio_id: SOLICITANTE,
        rol: "SOCIO",
        es_comite: true,
        activo: true,
      },
    ];
    const votos: VotoEmitido[] = [
      { comite_perfil_id: SOLICITANTE, voto: "RECHAZADO" },
      { comite_perfil_id: RETIRADO, voto: "RECHAZADO" },
      { comite_perfil_id: USUARIO_FLAG, voto: "RECHAZADO" },
      { comite_perfil_id: MIEMBRO_1, voto: "RECHAZADO" },
      { comite_perfil_id: MIEMBRO_1, voto: "RECHAZADO" },
    ];

    expect(calcularProgresoVotos(SOLICITANTE, miembros, votos)).toEqual({
      total_elegibles: 2,
      aprobados: 0,
      rechazados: 1,
      emitidos: 1,
    });
  });

  it("devuelve progreso en cero cuando no hay votos elegibles emitidos", () => {
    expect(calcularProgresoVotos(SOLICITANTE, comiteBase(), [])).toEqual({
      total_elegibles: 2,
      aprobados: 0,
      rechazados: 0,
      emitidos: 0,
    });
  });
});

describe("prepararDesembolsoPrestamo", () => {
  it("pasa de APROBADO a ACTIVO con saldo_capital igual al monto, tasa editable y fecha", () => {
    expect(
      prepararDesembolsoPrestamo(
        { estado: "APROBADO", monto_solicitado: 5_000_000 },
        "1.50",
        "2026-12-29",
      ),
    ).toEqual({
      estado: "ACTIVO",
      saldo_capital: 5_000_000,
      tasa_interes_mensual: 1.5,
      fecha_desembolso: "2026-12-29",
    });
  });

  it("aplica tasa por defecto 3% cuando no se indica tasa", () => {
    const resultado = prepararDesembolsoPrestamo(
      { estado: "APROBADO", monto_solicitado: 1_000_000 },
      undefined,
      "2026-12-30",
    );
    expect(resultado.tasa_interes_mensual).toBe(3);
  });

  it("acepta tasa 0% para acuerdos especiales sin interés", () => {
    expect(
      prepararDesembolsoPrestamo(
        { estado: "APROBADO", monto_solicitado: 2_000_000 },
        0,
        "2026-12-29",
      ).tasa_interes_mensual,
    ).toBe(0);
  });

  it.each([
    "PENDIENTE_APROBACION",
    "RECHAZADO",
    "ACTIVO",
    "EN_MORA",
    "CANCELADO",
  ] as const)("rechaza desembolso desde estado %s", (estado) => {
    expect(() =>
      prepararDesembolsoPrestamo(
        { estado, monto_solicitado: 1_000_000 },
        3,
        "2026-12-29",
      ),
    ).toThrow(ErrorDominio);
  });

  it("rechaza tasas inválidas, montos no positivos y fechas de calendario inexistentes en español", () => {
    for (const tasa of [-1, "3,5", "1.234", "1000", Number.NaN]) {
      expect(() =>
        prepararDesembolsoPrestamo(
          { estado: "APROBADO", monto_solicitado: 1_000_000 },
          tasa,
          "2026-12-29",
        ),
      ).toThrow(/tasa de interés/i);
    }

    for (const monto of [0, -500, 10.5]) {
      expect(() =>
        prepararDesembolsoPrestamo(
          { estado: "APROBADO", monto_solicitado: monto },
          3,
          "2026-12-29",
        ),
      ).toThrow(ErrorDominio);
    }

    for (const fecha of ["2026-02-30", "29-12-2026", "2026-12-29T10:00:00Z", ""]) {
      expect(() =>
        prepararDesembolsoPrestamo(
          { estado: "APROBADO", monto_solicitado: 1_000_000 },
          3,
          fecha,
        ),
      ).toThrow(/fecha de desembolso/i);
    }
  });
});

describe("marcarPrestamoEnMora", () => {
  it("marca un préstamo ACTIVO como EN_MORA", () => {
    expect(marcarPrestamoEnMora({ estado: "ACTIVO" })).toEqual({
      estado: "EN_MORA",
    });
  });

  it.each([
    "PENDIENTE_APROBACION",
    "APROBADO",
    "RECHAZADO",
    "EN_MORA",
    "CANCELADO",
  ] as const)("rechaza marcar como mora un préstamo en estado %s", (estado) => {
    expect(() => marcarPrestamoEnMora({ estado })).toThrow(ErrorDominio);
    expect(() => marcarPrestamoEnMora({ estado })).toThrow(/EN_MORA|ACTIVO/);
  });
});
