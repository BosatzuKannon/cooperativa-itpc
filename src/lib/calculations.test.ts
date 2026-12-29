import { describe, expect, it } from "vitest";

import {
  aplicarPagoPrestamo,
  calcularEstadoAprobacion,
  calcularInteresMensual,
  calcularLiquidacionRetiro,
  calcularResumenCooperativa,
  evaluarVotoComite,
  obtenerCuotaMensual,
  overridePrestamoRechazado,
  puedeVerResumenCooperativa,
  puedeVotarPrestamo,
  requierePin,
} from "./calculations";
import { ErrorDominio, ErrorRetiroBloqueado } from "./errors";
import type { EstadoPrestamo, MiembroComite, VotoEmitido } from "./types";

const UUID_P1 = "11111111-1111-4111-8111-111111111111";
const UUID_P2 = "22222222-2222-4222-8222-222222222222";
const UUID_P3 = "33333333-3333-4333-8333-333333333333";
const UUID_P4 = "44444444-4444-4444-8444-444444444444";
const UUID_P5 = "55555555-5555-4555-8555-555555555555";

describe("obtenerCuotaMensual", () => {
  it.each([
    [2013, 50_000],
    [2014, 50_000],
    [2015, 60_000],
    [2016, 60_000],
    [2017, 70_000],
    [2018, 70_000],
    [2019, 70_000],
    [2020, 100_000],
    [2024, 100_000],
    [2025, 150_000],
    [2026, 150_000],
    [2027, 150_000],
  ])("devuelve la cuota histórica para %i de %i COP", (anio, esperado) => {
    expect(obtenerCuotaMensual(anio)).toBe(esperado);
  });

  it("reproduce el acumulado histórico exacto de $14.760.000 por socio a 2026", () => {
    let totalPorSocio = 0;
    for (let anio = 2013; anio <= 2026; anio += 1) {
      totalPorSocio += obtenerCuotaMensual(anio) * 12;
    }
    expect(totalPorSocio).toBe(14_760_000);
    expect(totalPorSocio * 12).toBe(177_120_000);
  });

  it("rechaza años anteriores a la fundación (2013) o no enteros", () => {
    expect(() => obtenerCuotaMensual(2012)).toThrow(ErrorDominio);
    expect(() => obtenerCuotaMensual(2026.5)).toThrow(ErrorDominio);
    expect(() => obtenerCuotaMensual(Number.NaN)).toThrow(ErrorDominio);
  });
});

describe("calcularInteresMensual", () => {
  it("usa 3% mensual por defecto y acepta number o string NUMERIC de Supabase", () => {
    expect(calcularInteresMensual(1_000_000)).toBe(30_000);
    expect(calcularInteresMensual(1_000_000, 3)).toBe(30_000);
    expect(calcularInteresMensual(1_000_000, "3.00")).toBe(30_000);
  });

  it("permite tasas editables por el ADMIN, incluyendo decimales y 0%", () => {
    expect(calcularInteresMensual(2_000_000, 1.5)).toBe(30_000);
    expect(calcularInteresMensual(2_000_000, "1.50")).toBe(30_000);
    expect(calcularInteresMensual(1_000_000, "0.75")).toBe(7_500);
    expect(calcularInteresMensual(1_000_000, 0)).toBe(0);
    expect(calcularInteresMensual(1_000_000, "0.00")).toBe(0);
    expect(calcularInteresMensual(1_000_000, 999.99)).toBe(9_999_900);
  });

  it("redondea cada mes al peso entero más cercano (mitad hacia arriba) sin floats", () => {
    expect(calcularInteresMensual(123_456, 3)).toBe(3_704);
    expect(calcularInteresMensual(3_333, 1.5)).toBe(50);
    expect(calcularInteresMensual(50, 1)).toBe(1);
  });

  it("multiplica el interés mensual por el número de meses indicado", () => {
    expect(calcularInteresMensual(100_000, 3, 3)).toBe(9_000);
    expect(calcularInteresMensual(123_456, 3, 2)).toBe(7_408);
    expect(calcularInteresMensual(0, 3, 5)).toBe(0);
  });

  it("rechaza capitales flotantes o negativos y meses inválidos", () => {
    expect(() => calcularInteresMensual(100.5)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(-1)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(Number.NaN)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, 3, 0)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, 3, -1)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, 3, 1.5)).toThrow(ErrorDominio);
  });

  it("rechaza tasas fuera de NUMERIC(5,2) o con más de dos decimales", () => {
    expect(() => calcularInteresMensual(100_000, -1)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, 1000)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, "1000.00")).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, 1.234)).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, "1.234")).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, "abc")).toThrow(ErrorDominio);
    expect(() => calcularInteresMensual(100_000, "")).toThrow(ErrorDominio);
  });
});

describe("aplicarPagoPrestamo", () => {
  it("descuenta únicamente abono_capital y mantiene ACTIVO si queda saldo", () => {
    expect(
      aplicarPagoPrestamo({
        saldo_capital: 1_000_000,
        estado: "ACTIVO",
        abono_capital: 200_000,
        pago_intereses: 30_000,
      }),
    ).toEqual({ saldo_capital: 800_000, estado: "ACTIVO" });
  });

  it("un pago solo de intereses no reduce el saldo de capital", () => {
    expect(
      aplicarPagoPrestamo({
        saldo_capital: 500_000,
        estado: "EN_MORA",
        abono_capital: 0,
        pago_intereses: 15_000,
      }),
    ).toEqual({ saldo_capital: 500_000, estado: "EN_MORA" });
  });

  it("marca CANCELADO cuando saldo_capital llega exactamente a 0", () => {
    expect(
      aplicarPagoPrestamo({
        saldo_capital: 150_000,
        estado: "ACTIVO",
        abono_capital: 150_000,
        pago_intereses: 4_500,
      }),
    ).toEqual({ saldo_capital: 0, estado: "CANCELADO" });

    expect(
      aplicarPagoPrestamo({
        saldo_capital: 150_000,
        estado: "EN_MORA",
        abono_capital: 150_000,
        pago_intereses: 0,
      }),
    ).toEqual({ saldo_capital: 0, estado: "CANCELADO" });
  });

  it("rechaza pagos que superan el saldo de capital sin permitir saldos negativos", () => {
    expect(() =>
      aplicarPagoPrestamo({
        saldo_capital: 100_000,
        estado: "ACTIVO",
        abono_capital: 100_001,
        pago_intereses: 0,
      }),
    ).toThrow(ErrorDominio);
  });

  it("rechaza pagos vacíos, negativos o con decimales en COP", () => {
    expect(() =>
      aplicarPagoPrestamo({
        saldo_capital: 100_000,
        estado: "ACTIVO",
        abono_capital: 0,
        pago_intereses: 0,
      }),
    ).toThrow(ErrorDominio);
    expect(() =>
      aplicarPagoPrestamo({
        saldo_capital: 100_000,
        estado: "ACTIVO",
        abono_capital: -1,
        pago_intereses: 50_000,
      }),
    ).toThrow(ErrorDominio);
    expect(() =>
      aplicarPagoPrestamo({
        saldo_capital: 100_000,
        estado: "ACTIVO",
        abono_capital: 100.25,
        pago_intereses: 0,
      }),
    ).toThrow(ErrorDominio);
    expect(() =>
      aplicarPagoPrestamo({
        saldo_capital: 100_000,
        estado: "ACTIVO",
        abono_capital: 10_000,
        pago_intereses: 0.5,
      }),
    ).toThrow(ErrorDominio);
  });

  it.each<EstadoPrestamo>([
    "PENDIENTE_APROBACION",
    "APROBADO",
    "RECHAZADO",
    "CANCELADO",
  ])("rechaza abonos sobre préstamos en estado %s", (estado) => {
    expect(() =>
      aplicarPagoPrestamo({
        saldo_capital: estado === "CANCELADO" ? 0 : 100_000,
        estado,
        abono_capital: estado === "CANCELADO" ? 0 : 10_000,
        pago_intereses: estado === "CANCELADO" ? 1_000 : 3_000,
      }),
    ).toThrow(ErrorDominio);
  });
});

describe("calcularLiquidacionRetiro", () => {
  it("calcula cruce de cuentas y saldo a devolver cuando las aportaciones cubren la deuda", () => {
    expect(
      calcularLiquidacionRetiro({
        total_aportes: 14_760_000,
        capital_pendiente: 2_000_000,
        intereses_pendientes: 60_000,
      }),
    ).toEqual({
      tipo_novedad: "RETIRO",
      total_aportes_liquidados: 14_760_000,
      deuda_cruzada: 2_060_000,
      saldo_a_devolver: 12_700_000,
      estado_socio: "RETIRADO",
      estado_prestamos: "CANCELADO",
    });
  });

  it("permite el retiro cuando saldo_a_devolver es exactamente 0", () => {
    const resultado = calcularLiquidacionRetiro({
      total_aportes: 1_000_000,
      capital_pendiente: 900_000,
      intereses_pendientes: 100_000,
    });
    expect(resultado.saldo_a_devolver).toBe(0);
    expect(resultado.deuda_cruzada).toBe(1_000_000);
    expect(resultado.estado_socio).toBe("RETIRADO");
  });

  it("devuelve la totalidad de aportes cuando el socio no tiene deudas", () => {
    const resultado = calcularLiquidacionRetiro({
      total_aportes: 14_760_000,
      capital_pendiente: 0,
      intereses_pendientes: 0,
    });
    expect(resultado.deuda_cruzada).toBe(0);
    expect(resultado.saldo_a_devolver).toBe(14_760_000);
  });

  it("BLOQUEA el retiro con ErrorRetiroBloqueado cuando saldo_a_devolver < 0", () => {
    const ejecutar = () =>
      calcularLiquidacionRetiro({
        total_aportes: 1_000_000,
        capital_pendiente: 900_000,
        intereses_pendientes: 100_001,
      });

    expect(ejecutar).toThrow(ErrorRetiroBloqueado);
    expect(ejecutar).toThrow(ErrorDominio);
    expect(ejecutar).toThrow(/bloquead/i);
  });

  it("rechaza montos negativos o decimales con ErrorDominio (no ErrorRetiroBloqueado)", () => {
    for (const entrada of [
      { total_aportes: -1, capital_pendiente: 0, intereses_pendientes: 0 },
      { total_aportes: 100.5, capital_pendiente: 0, intereses_pendientes: 0 },
      { total_aportes: 1000, capital_pendiente: -5, intereses_pendientes: 0 },
      { total_aportes: 1000, capital_pendiente: 0, intereses_pendientes: 0.1 },
    ]) {
      let capturado: unknown;
      try {
        calcularLiquidacionRetiro(entrada);
      } catch (error) {
        capturado = error;
      }
      expect(capturado).toBeInstanceOf(ErrorDominio);
      expect(capturado).not.toBeInstanceOf(ErrorRetiroBloqueado);
    }
  });
});

function crearComiteBase(): MiembroComite[] {
  return [
    {
      perfil_id: UUID_P1,
      socio_id: "socio-1",
      rol: "ADMIN",
      es_comite: true,
      activo: true,
    },
    {
      perfil_id: UUID_P2,
      socio_id: "socio-2",
      rol: "SOCIO",
      es_comite: true,
      activo: true,
    },
    {
      perfil_id: UUID_P3,
      socio_id: "socio-3",
      rol: "SOCIO",
      es_comite: true,
      activo: true,
    },
    {
      perfil_id: UUID_P4,
      socio_id: "socio-4",
      rol: "SOCIO",
      es_comite: false,
      activo: true,
    },
    {
      perfil_id: UUID_P5,
      socio_id: "socio-5",
      rol: "SOCIO",
      es_comite: true,
      activo: false,
    },
  ];
}

describe("calcularEstadoAprobacion", () => {
  it("exige voto APROBADO de todos los miembros activos del comité", () => {
    const miembros = crearComiteBase();
    const unVoto: VotoEmitido[] = [{ comite_perfil_id: UUID_P1, voto: "APROBADO" }];
    const dosVotos: VotoEmitido[] = [
      ...unVoto,
      { comite_perfil_id: UUID_P2, voto: "APROBADO" },
    ];
    const tresVotos: VotoEmitido[] = [
      ...dosVotos,
      { comite_perfil_id: UUID_P3, voto: "APROBADO" },
    ];

    expect(calcularEstadoAprobacion("socio-ext", miembros, [])).toBe(
      "PENDIENTE_APROBACION",
    );
    expect(calcularEstadoAprobacion("socio-ext", miembros, unVoto)).toBe(
      "PENDIENTE_APROBACION",
    );
    expect(calcularEstadoAprobacion("socio-ext", miembros, dosVotos)).toBe(
      "PENDIENTE_APROBACION",
    );
    expect(calcularEstadoAprobacion("socio-ext", miembros, tresVotos)).toBe(
      "APROBADO",
    );
  });

  it("excluye al solicitante del conteo de unanimidad (votan todos los demás)", () => {
    const miembros = crearComiteBase();
    const votosOtros: VotoEmitido[] = [
      { comite_perfil_id: UUID_P2, voto: "APROBADO" },
      { comite_perfil_id: UUID_P3, voto: "APROBADO" },
    ];
    expect(calcularEstadoAprobacion("socio-1", miembros, votosOtros)).toBe(
      "APROBADO",
    );
  });

  it("nunca aprueba por unanimidad vacía cuando no hay comité elegible", () => {
    const sinOtros: MiembroComite[] = [
      {
        perfil_id: UUID_P1,
        socio_id: "socio-1",
        rol: "SOCIO",
        es_comite: true,
        activo: true,
      },
    ];
    expect(calcularEstadoAprobacion("socio-1", sinOtros, [])).toBe(
      "PENDIENTE_APROBACION",
    );
    expect(calcularEstadoAprobacion("socio-ext", [], [])).toBe(
      "PENDIENTE_APROBACION",
    );
  });

  it("rechaza inmediatamente ante cualquier voto RECHAZADO de comité elegible", () => {
    const miembros = crearComiteBase();
    const votos: VotoEmitido[] = [
      { comite_perfil_id: UUID_P1, voto: "APROBADO" },
      { comite_perfil_id: UUID_P2, voto: "RECHAZADO" },
      { comite_perfil_id: UUID_P3, voto: "APROBADO" },
    ];
    expect(calcularEstadoAprobacion("socio-ext", miembros, votos)).toBe(
      "RECHAZADO",
    );
  });
});

describe("evaluarVotoComite", () => {
  const prestamoAjeno = {
    socio_id: "socio-ext",
    estado: "PENDIENTE_APROBACION" as const,
  };

  it("emite voto válido de forma inmutable y mantiene pendiente hasta unanimidad", () => {
    const miembros = crearComiteBase();
    const votosPrevios: VotoEmitido[] = [];
    const r1 = evaluarVotoComite({
      prestamo: prestamoAjeno,
      votante: miembros[0],
      voto: "APROBADO",
      miembrosComite: miembros,
      votosPrevios,
    });

    expect(r1.estado).toBe("PENDIENTE_APROBACION");
    expect(r1.votos).toEqual([{ comite_perfil_id: UUID_P1, voto: "APROBADO" }]);
    expect(votosPrevios).toHaveLength(0);

    const r2 = evaluarVotoComite({
      prestamo: prestamoAjeno,
      votante: miembros[1],
      voto: "APROBADO",
      miembrosComite: miembros,
      votosPrevios: r1.votos,
    });
    expect(r2.estado).toBe("PENDIENTE_APROBACION");

    const r3 = evaluarVotoComite({
      prestamo: prestamoAjeno,
      votante: miembros[2],
      voto: "APROBADO",
      miembrosComite: miembros,
      votosPrevios: r2.votos,
    });
    expect(r3.estado).toBe("APROBADO");
  });

  it("impide el autovoto tanto para APROBADO como para RECHAZADO", () => {
    const miembros = crearComiteBase();
    const prestamoPropio = {
      socio_id: "socio-1",
      estado: "PENDIENTE_APROBACION" as const,
    };

    for (const voto of ["APROBADO", "RECHAZADO"] as const) {
      expect(() =>
        evaluarVotoComite({
          prestamo: prestamoPropio,
          votante: miembros[0],
          voto,
          miembrosComite: miembros,
        }),
      ).toThrow(ErrorDominio);
    }
  });

  it("aprueba por unanimidad a los demás miembros cuando el solicitante es del comité", () => {
    const miembros = crearComiteBase();
    const prestamoPropio = {
      socio_id: "socio-1",
      estado: "PENDIENTE_APROBACION" as const,
    };

    const r1 = evaluarVotoComite({
      prestamo: prestamoPropio,
      votante: miembros[1],
      voto: "APROBADO",
      miembrosComite: miembros,
    });
    expect(r1.estado).toBe("PENDIENTE_APROBACION");

    const r2 = evaluarVotoComite({
      prestamo: prestamoPropio,
      votante: miembros[2],
      voto: "APROBADO",
      miembrosComite: miembros,
      votosPrevios: r1.votos,
    });
    expect(r2.estado).toBe("APROBADO");
  });

  it("rechaza votantes sin es_comite o inactivos", () => {
    const miembros = crearComiteBase();
    expect(() =>
      evaluarVotoComite({
        prestamo: prestamoAjeno,
        votante: miembros[3],
        voto: "APROBADO",
        miembrosComite: miembros,
      }),
    ).toThrow(ErrorDominio);

    expect(() =>
      evaluarVotoComite({
        prestamo: prestamoAjeno,
        votante: miembros[4],
        voto: "APROBADO",
        miembrosComite: miembros,
      }),
    ).toThrow(ErrorDominio);
  });

  it("rechaza a perfiles USUARIO con es_comite=true y no los cuenta como elegibles", () => {
    const miembros = crearComiteBase();
    const usuarioConComite: MiembroComite = {
      perfil_id: "66666666-6666-4666-8666-666666666666",
      socio_id: "socio-ext-2",
      rol: "USUARIO",
      es_comite: true,
      activo: true,
    };

    expect(() =>
      evaluarVotoComite({
        prestamo: prestamoAjeno,
        votante: usuarioConComite,
        voto: "APROBADO",
        miembrosComite: [...miembros, usuarioConComite],
      }),
    ).toThrow(ErrorDominio);

    const votosUnanimesSocios: VotoEmitido[] = [
      { comite_perfil_id: UUID_P1, voto: "APROBADO" },
      { comite_perfil_id: UUID_P2, voto: "APROBADO" },
      { comite_perfil_id: UUID_P3, voto: "APROBADO" },
    ];
    expect(
      calcularEstadoAprobacion(
        "socio-ext",
        [...miembros, usuarioConComite],
        votosUnanimesSocios,
      ),
    ).toBe("APROBADO");
  });

  it("impide votos duplicados del mismo perfil del comité", () => {
    const miembros = crearComiteBase();
    expect(() =>
      evaluarVotoComite({
        prestamo: prestamoAjeno,
        votante: miembros[0],
        voto: "RECHAZADO",
        miembrosComite: miembros,
        votosPrevios: [{ comite_perfil_id: UUID_P1, voto: "APROBADO" }],
      }),
    ).toThrow(ErrorDominio);
  });

  it("produce RECHAZADO instantáneo en el primer voto negativo", () => {
    const miembros = crearComiteBase();
    const resultado = evaluarVotoComite({
      prestamo: prestamoAjeno,
      votante: miembros[0],
      voto: "RECHAZADO",
      miembrosComite: miembros,
    });
    expect(resultado.estado).toBe("RECHAZADO");
    expect(resultado.votos).toHaveLength(1);
  });

  it.each<EstadoPrestamo>([
    "APROBADO",
    "RECHAZADO",
    "ACTIVO",
    "EN_MORA",
    "CANCELADO",
  ])("no permite votar cuando el préstamo está en estado %s", (estado) => {
    const miembros = crearComiteBase();
    expect(() =>
      evaluarVotoComite({
        prestamo: { socio_id: "socio-ext", estado },
        votante: miembros[0],
        voto: "APROBADO",
        miembrosComite: miembros,
      }),
    ).toThrow(ErrorDominio);
  });
});

describe("overridePrestamoRechazado", () => {
  it("permite al ADMIN cambiar RECHAZADO a APROBADO y normaliza motivo_excepcion", () => {
    expect(
      overridePrestamoRechazado({
        rol: "ADMIN",
        estadoActual: "RECHAZADO",
        motivo_excepcion: "  Acuerdo especial con el socio  ",
      }),
    ).toEqual({
      estado: "APROBADO",
      motivo_excepcion: "Acuerdo especial con el socio",
    });

    for (const motivo of [undefined, null, "", "   "]) {
      expect(
        overridePrestamoRechazado({
          rol: "ADMIN",
          estadoActual: "RECHAZADO",
          motivo_excepcion: motivo,
        }),
      ).toEqual({ estado: "APROBADO", motivo_excepcion: null });
    }
  });

  it("impide el override a roles distintos de ADMIN", () => {
    for (const rol of ["SOCIO", "USUARIO"] as const) {
      expect(() =>
        overridePrestamoRechazado({
          rol,
          estadoActual: "RECHAZADO",
          motivo_excepcion: "Intento no autorizado",
        }),
      ).toThrow(ErrorDominio);
    }
  });

  it.each<EstadoPrestamo>([
    "PENDIENTE_APROBACION",
    "APROBADO",
    "ACTIVO",
    "EN_MORA",
    "CANCELADO",
  ])("impide override de ADMIN sobre préstamos en estado %s", (estadoActual) => {
    expect(() =>
      overridePrestamoRechazado({ rol: "ADMIN", estadoActual }),
    ).toThrow(ErrorDominio);
  });
});

describe("calcularResumenCooperativa", () => {
  it("devuelve ceros cuando no hay movimientos", () => {
    expect(
      calcularResumenCooperativa({
        aportes: [],
        prestamos: [],
        pagos: [],
        movimientosReserva: [],
      }),
    ).toEqual({
      total_aportes: 0,
      cartera_activa: 0,
      intereses_cobrados: 0,
      fondo_reserva: 0,
      efectivo_disponible: 0,
    });
  });

  it("calcula cartera, rendimientos, reserva y efectivo con ecuación contable exacta", () => {
    const resumen = calcularResumenCooperativa({
      aportes: [{ monto: 150_000 }, { monto: 150_000 }],
      prestamos: [
        {
          monto_solicitado: 200_000,
          saldo_capital: 120_000,
          estado: "ACTIVO",
          fecha_desembolso: "2026-01-15",
        },
        {
          monto_solicitado: 50_000,
          saldo_capital: 20_000,
          estado: "EN_MORA",
          fecha_desembolso: "2026-02-10",
        },
        {
          monto_solicitado: 100_000,
          saldo_capital: 0,
          estado: "CANCELADO",
          fecha_desembolso: "2025-06-01",
        },
        {
          monto_solicitado: 80_000,
          saldo_capital: 0,
          estado: "PENDIENTE_APROBACION",
          fecha_desembolso: null,
        },
        {
          monto_solicitado: 70_000,
          saldo_capital: 0,
          estado: "RECHAZADO",
          fecha_desembolso: null,
        },
        {
          monto_solicitado: 90_000,
          saldo_capital: 0,
          estado: "APROBADO",
          fecha_desembolso: null,
        },
      ],
      pagos: [
        { abono_capital: 80_000, pago_intereses: 6_000 },
        { abono_capital: 100_000, pago_intereses: 10_000 },
        { abono_capital: 30_000, pago_intereses: 4_000 },
      ],
      movimientosReserva: [
        { tipo_movimiento: "APORTE", monto: 60_000 },
        { tipo_movimiento: "APORTE", monto: 40_000 },
        { tipo_movimiento: "USO", monto: 20_000 },
        { tipo_movimiento: "AJUSTE", monto: -5_000 },
      ],
      liquidacionesRetiroPagadas: 50_000,
    });

    expect(resumen).toEqual({
      total_aportes: 300_000,
      cartera_activa: 140_000,
      intereses_cobrados: 20_000,
      fondo_reserva: 75_000,
      efectivo_disponible: 55_000,
    });

    expect(
      resumen.cartera_activa +
        resumen.efectivo_disponible +
        resumen.fondo_reserva +
        50_000,
    ).toBe(resumen.total_aportes + resumen.intereses_cobrados);
  });

  it("rechaza movimientos de reserva APORTE/USO negativos o montos decimales", () => {
    expect(() =>
      calcularResumenCooperativa({
        aportes: [],
        prestamos: [],
        pagos: [],
        movimientosReserva: [{ tipo_movimiento: "APORTE", monto: -10_000 }],
      }),
    ).toThrow(ErrorDominio);

    expect(() =>
      calcularResumenCooperativa({
        aportes: [{ monto: 100.5 }],
        prestamos: [],
        pagos: [],
        movimientosReserva: [],
      }),
    ).toThrow(ErrorDominio);
  });
});

describe("Reglas RBAC de rol (BUSINESS_RULES §5)", () => {
  it("requiere PIN solo para ADMIN y SOCIO", () => {
    expect(requierePin("ADMIN")).toBe(true);
    expect(requierePin("SOCIO")).toBe(true);
    expect(requierePin("USUARIO")).toBe(false);
  });

  it("permite ver el resumen de la cooperativa solo a SOCIO y ADMIN", () => {
    expect(puedeVerResumenCooperativa("SOCIO")).toBe(true);
    expect(puedeVerResumenCooperativa("ADMIN")).toBe(true);
    expect(puedeVerResumenCooperativa("USUARIO")).toBe(false);
  });

  it("permite votar solo a quien tenga es_comite en true (incluso ADMIN)", () => {
    expect(puedeVotarPrestamo("ADMIN", true)).toBe(true);
    expect(puedeVotarPrestamo("ADMIN", false)).toBe(false);
    expect(puedeVotarPrestamo("SOCIO", true)).toBe(true);
    expect(puedeVotarPrestamo("SOCIO", false)).toBe(false);
    expect(puedeVotarPrestamo("USUARIO", true)).toBe(false);
  });
});
